// Plain JS (no TypeScript) GPU sanity harness.
// Load via <script type="module" src="/src/gpu-sanity.js"></script>

const logEl = document.getElementById('log');
function log(msg, cls = '') {
  const line = document.createElement('div');
  if (cls) line.className = cls;
  line.textContent = `[${new Date().toLocaleTimeString()}] ${msg}`;
  logEl.appendChild(line);
  logEl.scrollTop = logEl.scrollHeight;
  console.log('[sanity]', msg);
}

function classifyLoss(reason, ctx) {
  if (reason === 'unknown' && ctx.validationErrors > 0)
    return 'Likely validation misuse before loss';
  if (ctx.longFrameMs > 150) return 'Long frame >150ms preceded loss (TDR candidate)';
  if (!ctx.didHeavyWork && ctx.totalFrames < 30)
    return 'Early light workload loss → external driver reset / hardware instability';
  return 'Unclassified; collect repro & driver info';
}

async function getDevice() {
  if (!('gpu' in navigator)) throw new Error('WebGPU not supported in this browser');
  const adapter = await navigator.gpu.requestAdapter();
  if (!adapter) throw new Error('No adapter');
  const device = await adapter.requestDevice({});
  return { adapter, device };
}

async function runBasic(canvas, ms, ctx, abort) {
  log('Basic render test start');
  const { device } = await getDevice();
  const format = navigator.gpu.getPreferredCanvasFormat();
  const cctx = canvas.getContext('webgpu');
  cctx.configure({ device, format, alphaMode: 'opaque' });
  const pipeline = device.createRenderPipeline({
    layout: 'auto',
    vertex: {
      module: device.createShaderModule({
        code: `@vertex fn main(@builtin(vertex_index) i:u32)->@builtin(position) vec4f { var p=array<vec2f,3>(vec2f(-1.,-3.),vec2f(3.,1.),vec2f(-1.,1.)); let q=p[i]; return vec4f(q,0.,1.); }`,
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
  let start = performance.now();
  let maxFrameMs = 0;
  ctx.didHeavyWork = false;
  device.lost.then((info) => {
    ctx.lost = { when: performance.now(), reason: info.reason, message: info.message };
    log('Device lost (basic): ' + (info.reason || 'unknown'), 'err');
  });
  while (performance.now() - start < ms && !abort.aborted && !ctx.lost) {
    const t0 = performance.now();
    const enc = device.createCommandEncoder();
    const pass = enc.beginRenderPass({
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
    device.queue.submit([enc.finish()]);
    frames++;
    const dt = performance.now() - t0;
    if (dt > maxFrameMs) maxFrameMs = dt;
    await new Promise((r) => requestAnimationFrame(r));
  }
  ctx.totalFrames += frames;
  ctx.longFrameMs = Math.max(ctx.longFrameMs, maxFrameMs);
  log(
    'Basic render test done: ' + frames + ' frames (max frame ' + maxFrameMs.toFixed(2) + ' ms)',
    'ok'
  );
}

async function runAlloc(device, seconds, ctx, abort) {
  log('Allocation churn start');
  const end = performance.now() + seconds * 1000;
  let bytes = 0;
  ctx.didHeavyWork = true;
  while (performance.now() < end && !abort.aborted && !ctx.lost) {
    const sz = 256 * 1024;
    const buf = device.createBuffer({ size: sz, usage: 0x4 | 0x8 });
    bytes += sz;
    const enc = device.createCommandEncoder();
    enc.copyBufferToBuffer(buf, 0, buf, 0, 0);
    device.queue.submit([enc.finish()]);
    if (bytes > 64 * 1024 * 1024) break;
    await new Promise((r) => setTimeout(r, 0));
  }
  log('Allocation churn done (~' + (bytes / 1024 / 1024).toFixed(1) + ' MB transient)', 'ok');
}

async function runCompute(device, seconds, ctx, abort) {
  log('Compute stress start');
  const module = device.createShaderModule({
    code: `@compute @workgroup_size(64) fn c(@builtin(global_invocation_id) g:vec3<u32>) { }`,
  });
  const pipeline = device.createComputePipeline({
    layout: 'auto',
    compute: { module, entryPoint: 'c' },
  });
  const end = performance.now() + seconds * 1000;
  let dispatches = 0;
  ctx.didHeavyWork = true;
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

async function runSuite(kind) {
  log('--- Suite: ' + kind + ' ---', 'warn');
  const controller = new AbortController();
  currentAbort = controller;
  const ctx = { totalFrames: 0, validationErrors: 0, longFrameMs: 0 };
  try {
    if (kind === 'basic' || kind === 'all') await runBasic(canvas, 5000, ctx, controller.signal);
    if (!ctx.lost && (kind === 'alloc' || kind === 'all')) {
      const { device } = await getDevice();
      device.lost.then((i) => {
        ctx.lost = i;
        log('Device lost (alloc): ' + (i.reason || ''), 'err');
      });
      await runAlloc(device, 5, ctx, controller.signal);
    }
    if (!ctx.lost && (kind === 'compute' || kind === 'all')) {
      const { device } = await getDevice();
      device.lost.then((i) => {
        ctx.lost = i;
        log('Device lost (compute): ' + (i.reason || ''), 'err');
      });
      await runCompute(device, 5, ctx, controller.signal);
    }
  } catch (e) {
    log('Exception: ' + ((e && e.message) || e), 'err');
  }
  if (ctx.lost) log('Loss classification: ' + classifyLoss(ctx.lost.reason, ctx), 'err');
  else log('Suite finished without device loss', 'ok');
}

const canvas = document.getElementById('c');
let currentAbort = null;

document.getElementById('btn-basic').onclick = () => runSuite('basic');
document.getElementById('btn-alloc').onclick = () => runSuite('alloc');
document.getElementById('btn-compute').onclick = () => runSuite('compute');
document.getElementById('btn-all').onclick = () => runSuite('all');
document.getElementById('btn-cancel').onclick = () => {
  if (currentAbort) {
    currentAbort.abort();
    log('Canceled current run', 'warn');
  }
};

log('Ready. Choose a test.');
