// Minimal WebGPU sanity harness.
// Goals:
//  - Verify adapter/device creation stability.
//  - Run short controlled workloads (basic render, allocation churn, simple compute) to see if
//    DXGI_ERROR_DEVICE_HUNG / DEVICE_REMOVED occurs independent of app code.
//  - Provide coarse timings & loss classification hints.
//  - Zero dependencies on project engine.

// Fallback minimal typings if global WebGPU types not present (keeps TS build quiet).
// These are structural any aliases; browsers with real types will ignore this.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type GPUDevice = any;
interface LossInfo {
  reason?: string;
  message?: string;
}

const logEl = document.getElementById('log')!;
function log(msg: string, cls = '') {
  const line = document.createElement('div');
  if (cls) line.className = cls;
  line.textContent = `[${new Date().toLocaleTimeString()}] ${msg}`;
  logEl.appendChild(line);
  logEl.scrollTop = logEl.scrollHeight;
  console.log('[sanity]', msg);
}

function classifyLoss(reason: string | undefined, ctx: any) {
  if (reason === 'unknown' && ctx.validationErrors > 0)
    return 'Likely validation misuse before loss';
  if (ctx.longFrameMs > 150) return 'Long frame >150ms preceded loss (TDR candidate)';
  if (!ctx.didHeavyWork && ctx.totalFrames < 30)
    return 'Early light workload loss → external driver reset / hardware instability';
  return 'Unclassified; collect repro & driver info';
}

async function getDevice() {
  if (!('gpu' in navigator)) throw new Error('WebGPU not supported in this browser');
  const adapter = await (navigator as any).gpu.requestAdapter();
  if (!adapter) throw new Error('No adapter');
  const device = await adapter.requestDevice({});
  return { adapter, device };
}

async function runBasic(canvas: HTMLCanvasElement, ms: number, ctx: any, abort: AbortSignal) {
  log('Basic render test start');
  const { device } = await getDevice();
  const format = (navigator as any).gpu.getPreferredCanvasFormat();
  const cctx = canvas.getContext('webgpu') as any;
  cctx.configure({ device, format, alphaMode: 'opaque' });
  const pipeline = device.createRenderPipeline({
    layout: 'auto',
    vertex: {
      module: device.createShaderModule({
        code: `@vertex fn main(@builtin(vertex_index) i:u32)->@builtin(position) vec4f { var p=array<vec2f,3>(vec2f(-1,-3),vec2f(3,1),vec2f(-1,1)); let q=p[i]; return vec4f(q,0,1); }`,
      }),
      entryPoint: 'main',
    },
    fragment: {
      module: device.createShaderModule({
        code: `@fragment fn main()->@location(0) vec4f { return vec4f(0.2,0.6,0.9,1.); }`,
      }),
      entryPoint: 'main',
      targets: [{ format }],
    },
    primitive: { topology: 'triangle-list' },
  });
  let frames = 0;
  let last = performance.now();
  let maxFrameMs = 0;
  ctx.didHeavyWork = false;
  device.lost.then((info: LossInfo) => {
    ctx.lost = { when: performance.now(), reason: info.reason, message: info.message };
    log('Device lost: ' + info.reason + ' ' + (info.message || ''), 'err');
  });
  while (performance.now() - last < ms && !abort.aborted && !ctx.lost) {
    const t0 = performance.now();
    const encoder = device.createCommandEncoder();
    const pass = encoder.beginRenderPass({
      colorAttachments: [
        {
          view: cctx.getCurrentTexture().createView(),
          loadOp: 'clear',
          storeOp: 'store',
          clearValue: { r: 0, g: 0, b: 0, a: 1 },
        },
      ],
    });
    pass.setPipeline(pipeline);
    pass.draw(3);
    pass.end();
    device.queue.submit([encoder.finish()]);
    frames++;
    const dt = performance.now() - t0;
    if (dt > maxFrameMs) maxFrameMs = dt;
    await new Promise((r) => requestAnimationFrame(r));
  }
  ctx.totalFrames += frames;
  ctx.longFrameMs = Math.max(ctx.longFrameMs, maxFrameMs);
  log('Basic render test done: ' + frames + ' frames, max frame ms ' + maxFrameMs.toFixed(2), 'ok');
}

async function runAlloc(device: GPUDevice, seconds: number, ctx: any, abort: AbortSignal) {
  log('Allocation churn start');
  const end = performance.now() + seconds * 1000;
  let bytes = 0;
  ctx.didHeavyWork = true;
  while (performance.now() < end && !abort.aborted && !ctx.lost) {
    const sz = 256 * 1024; // 256 KB
    const buf = device.createBuffer({ size: sz, usage: 0x4 | 0x8 }); // COPY_SRC | COPY_DST
    bytes += sz;
    // small GPU op to keep queue active
    const enc = device.createCommandEncoder();
    enc.copyBufferToBuffer(buf, 0, buf, 0, 0); // no-op copy
    device.queue.submit([enc.finish()]);
    if (bytes > 64 * 1024 * 1024) break; // cap 64MB to stay light
    await new Promise((r) => setTimeout(r, 0));
  }
  log(
    'Allocation churn done; total ~' + (bytes / 1024 / 1024).toFixed(1) + ' MB temp buffers',
    'ok'
  );
}

async function runCompute(device: GPUDevice, seconds: number, ctx: any, abort: AbortSignal) {
  log('Compute stress start');
  const module = device.createShaderModule({
    code: `@compute @workgroup_size(64) fn c(@builtin(global_invocation_id) id:vec3<u32>) { }`,
  });
  const pipeline = device.createComputePipeline({
    layout: 'auto',
    compute: { module, entryPoint: 'c' },
  });
  const end = performance.now() + seconds * 1000;
  ctx.didHeavyWork = true;
  let dispatches = 0;
  while (performance.now() < end && !abort.aborted && !ctx.lost) {
    const enc = device.createCommandEncoder();
    const pass = enc.beginComputePass();
    pass.setPipeline(pipeline);
    pass.dispatchWorkgroups(512);
    pass.end();
    device.queue.submit([enc.finish()]);
    dispatches++;
    await new Promise((r) => setTimeout(r, 0));
  }
  log('Compute stress done: ' + dispatches + ' dispatches', 'ok');
}

async function runSuite(kind: string) {
  log('--- Suite: ' + kind + ' ---', 'warn');
  const controller = new AbortController();
  currentAbort = controller;
  let ctx: any = { totalFrames: 0, validationErrors: 0, longFrameMs: 0 };
  try {
    if (kind === 'basic' || kind === 'all') {
      await runBasic(canvas, 5000, ctx, controller.signal);
    }
    if (kind === 'alloc' || kind === 'all') {
      const { device } = await getDevice();
      device.lost.then((i: LossInfo) => {
        ctx.lost = i;
        log('Device lost (alloc): ' + (i.reason || ''), 'err');
      });
      await runAlloc(device, 5, ctx, controller.signal);
    }
    if (kind === 'compute' || kind === 'all') {
      const { device } = await getDevice();
      device.lost.then((i: LossInfo) => {
        ctx.lost = i;
        log('Device lost (compute): ' + (i.reason || ''), 'err');
      });
      await runCompute(device, 5, ctx, controller.signal);
    }
  } catch (e: any) {
    log('Exception: ' + (e.message || e), 'err');
  } finally {
    if (ctx.lost) {
      log('Loss classification: ' + classifyLoss((ctx.lost as any).reason, ctx), 'err');
    } else {
      log('Suite finished without device loss', 'ok');
    }
  }
}

const canvas = document.getElementById('c') as HTMLCanvasElement;
let currentAbort: AbortController | null = null;

(document.getElementById('btn-basic') as HTMLButtonElement).onclick = () => runSuite('basic');
(document.getElementById('btn-alloc') as HTMLButtonElement).onclick = () => runSuite('alloc');
(document.getElementById('btn-compute') as HTMLButtonElement).onclick = () => runSuite('compute');
(document.getElementById('btn-all') as HTMLButtonElement).onclick = () => runSuite('all');
(document.getElementById('btn-cancel') as HTMLButtonElement).onclick = () => {
  currentAbort?.abort();
  log('Canceled current run', 'warn');
};

log('Ready. Choose a test.');
