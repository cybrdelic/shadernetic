// Advanced GPU isolation harness.
// Improvements:
//  - Reuses a SINGLE device across tests (better attribution of loss phase).
//  - Clear phase tagging and structured loss report.
//  - More accurate texture flood accounting (live vs destroyed).
//  - Classification refined.

const logEl = document.getElementById('log');
function log(msg, cls = '') {
  const d = document.createElement('div');
  if (cls) d.className = cls;
  d.textContent = '[' + new Date().toLocaleTimeString() + '] ' + msg;
  logEl.appendChild(d);
  logEl.scrollTop = logEl.scrollHeight;
  console.log('[iso]', msg);
}

let globalDevice = null;
let globalAdapter = null;
let globalFeatures = new Set();
async function initGlobalDevice() {
  if (globalDevice) return { adapter: globalAdapter, device: globalDevice };
  if (!('gpu' in navigator)) throw new Error('No WebGPU');
  const adapter = await navigator.gpu.requestAdapter();
  if (!adapter) throw new Error('No adapter');
  // Try to enable timestamp-query if present.
  const wantFeatures = [];
  if (adapter.features && adapter.features.has('timestamp-query'))
    wantFeatures.push('timestamp-query');
  const device = await adapter.requestDevice({ requiredFeatures: wantFeatures });
  globalDevice = device;
  globalAdapter = adapter;
  globalFeatures = new Set(wantFeatures);
  device.lost.then((info) => {
    log('GLOBAL DEVICE LOST reason=' + (info.reason || 'unknown'), 'err');
  });
  log('Global device created (features: ' + [...globalFeatures].join(', ') + ')', 'ok');
  return { adapter, device };
}

function classify(ctx) {
  if (ctx.validationErrors > 0) return 'Validation/API misuse path';
  if (ctx.lossReason && ctx.lossReason !== 'unknown') return 'Driver reported ' + ctx.lossReason;
  if (ctx.category === 'timestamps') return 'Potential timestamp-query instability';
  if (ctx.category.startsWith('pmrem') && ctx.longFrameMs > 80)
    return 'Long per-frame compute (possible TDR)';
  if (ctx.category === 'textures' && ctx.liveBytes > 512 * 1024 * 1024)
    return 'High transient VRAM pressure';
  if (!ctx.didHeavy && ctx.totalFrames < 30) return 'External reset (light workload)';
  return 'Indeterminate – collect driver events';
}

const canvas = document.getElementById('cv');
let abortCtl = null;

async function basic(duration, ctx) {
  ctx.category = 'basic';
  log('Basic start');
  const { device } = await initGlobalDevice();
  const fmt = navigator.gpu.getPreferredCanvasFormat();
  const cctx = canvas.getContext('webgpu');
  cctx.configure({ device, format: fmt, alphaMode: 'opaque' });
  const pipe = device.createRenderPipeline({
    layout: 'auto',
    vertex: {
      module: device.createShaderModule({
        code: `@vertex fn main(@builtin(vertex_index) i:u32)->@builtin(position) vec4f{var p=array<vec2f,3>(vec2f(-1.,-3.),vec2f(3.,1.),vec2f(-1.,1.));let q=p[i];return vec4f(q,0.,1.);}`,
      }),
      entryPoint: 'main',
    },
    fragment: {
      module: device.createShaderModule({
        code: `@fragment fn main()->@location(0) vec4f{return vec4f(0.1,0.55,0.9,1.);}`,
      }),
      entryPoint: 'main',
      targets: [{ format: fmt }],
    },
    primitive: { topology: 'triangle-list' },
  });
  let start = performance.now();
  let maxFrame = 0;
  device.lost.then((info) => {
    ctx.lost = info;
    ctx.lossReason = info.reason;
    ctx.lossPhase = 'basic';
    log('Device lost (basic)', 'err');
  });
  while (performance.now() - start < duration && !abortCtl.signal.aborted && !ctx.lost) {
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
    pass.setPipeline(pipe);
    pass.draw(3);
    pass.end();
    device.queue.submit([enc.finish()]);
    ctx.totalFrames++;
    const dt = performance.now() - t0;
    if (dt > maxFrame) maxFrame = dt;
    await new Promise((r) => requestAnimationFrame(r));
  }
  ctx.longFrameMs = Math.max(ctx.longFrameMs, maxFrame);
  log('Basic done frames=' + ctx.totalFrames + ' maxFrame=' + maxFrame.toFixed(2), 'ok');
}

async function timestamps(duration, tsPerFrame, ctx) {
  ctx.category = 'timestamps';
  const { device } = await initGlobalDevice();
  if (!globalFeatures.has('timestamp-query')) {
    log('Timestamp feature not available on global device', 'warn');
    return;
  }
  log('Timestamp spam start');
  const fmt = navigator.gpu.getPreferredCanvasFormat();
  const cctx = canvas.getContext('webgpu');
  cctx.configure({ device, format: fmt, alphaMode: 'opaque' });
  const qs = device.createQuerySet({ type: 'timestamp', count: tsPerFrame });
  const buf = device.createBuffer({ size: tsPerFrame * 8, usage: 0x4 | 0x200 });
  const read = device.createBuffer({ size: tsPerFrame * 8, usage: 0x1 | 0x8 });
  let start = performance.now();
  device.lost.then((info) => {
    ctx.lost = info;
    ctx.lossReason = info.reason;
    ctx.lossPhase = 'timestamps';
    log('Device lost (timestamps)', 'err');
  });
  while (performance.now() - start < duration && !abortCtl.signal.aborted && !ctx.lost) {
    const enc = device.createCommandEncoder();
    for (let i = 0; i < tsPerFrame; i++) {
      enc.writeTimestamp(qs, i);
    }
    enc.resolveQuerySet(qs, 0, tsPerFrame, buf, 0);
    enc.copyBufferToBuffer(buf, 0, read, 0, tsPerFrame * 8);
    device.queue.submit([enc.finish()]);
    ctx.totalFrames++;
    await new Promise((r) => requestAnimationFrame(r));
  }
  log('Timestamp spam done frames=' + ctx.totalFrames, 'ok');
}

async function textureFlood(duration, texCount, ctx) {
  ctx.category = 'textures';
  log('Texture flood start');
  const { device } = await initGlobalDevice();
  ctx.liveBytes = 0;
  ctx.peakLiveBytes = 0;
  const live = [];
  const size = 1024; // 4MB each
  device.lost.then((info) => {
    ctx.lost = info;
    ctx.lossReason = info.reason;
    ctx.lossPhase = 'textures';
    log('Device lost (textures)', 'err');
  });
  let start = performance.now();
  while (performance.now() - start < duration && !abortCtl.signal.aborted && !ctx.lost) {
    for (let i = 0; i < texCount; i++) {
      const t = device.createTexture({
        size: { width: size, height: size },
        format: 'rgba8unorm',
        usage: 0x4 | 0x8 | 0x10,
      });
      live.push(t);
      ctx.liveBytes += size * size * 4;
      ctx.peakLiveBytes = Math.max(ctx.peakLiveBytes, ctx.liveBytes);
      if (live.length > 64) {
        const old = live.shift();
        old.destroy?.();
        ctx.liveBytes -= size * size * 4;
      }
    }
    await new Promise((r) => requestAnimationFrame(r));
  }
  log('Texture flood done peakLive=' + (ctx.peakLiveBytes / 1024 / 1024).toFixed(1) + 'MB', 'ok');
}

function fakePMREMWork(device, cubeSize, immediate) {
  // simulate compute style dispatch cost
  const module = device.createShaderModule({
    code: `@compute @workgroup_size(8,8,1) fn c(@builtin(global_invocation_id) id:vec3<u32>){}`,
  });
  const pipe = device.createComputePipeline({
    layout: 'auto',
    compute: { module, entryPoint: 'c' },
  });
  const dispatch = Math.max(1, Math.floor(cubeSize / 8));
  const enc = device.createCommandEncoder();
  const pass = enc.beginComputePass();
  pass.setPipeline(pipe);
  for (let f = 0; f < (immediate ? 48 : 4); f++) {
    pass.dispatchWorkgroups(dispatch, dispatch, 6);
  }
  pass.end();
  device.queue.submit([enc.finish()]);
}

async function pmremProgressive(duration, cubeSize, ctx) {
  ctx.category = 'pmrem-progressive';
  log('PMREM progressive sim start');
  const { device } = await initGlobalDevice();
  let start = performance.now();
  let step = 0;
  let maxFrame = 0;
  device.lost.then((info) => {
    ctx.lost = info;
    ctx.lossReason = info.reason;
    ctx.lossPhase = 'pmrem-progressive';
    log('Device lost (pmrem-prog)', 'err');
  });
  while (performance.now() - start < duration && !abortCtl.signal.aborted && !ctx.lost) {
    const t0 = performance.now();
    fakePMREMWork(device, cubeSize, false);
    ctx.totalFrames++;
    step++;
    const dt = performance.now() - t0;
    if (dt > maxFrame) maxFrame = dt;
    await new Promise((r) => requestAnimationFrame(r));
  }
  ctx.longFrameMs = Math.max(ctx.longFrameMs, maxFrame);
  log(
    'PMREM progressive sim done frames=' + ctx.totalFrames + ' maxFrame=' + maxFrame.toFixed(2),
    'ok'
  );
}

async function pmremImmediate(duration, cubeSize, ctx) {
  ctx.category = 'pmrem-immediate';
  log('PMREM immediate sim start');
  const { device } = await initGlobalDevice();
  device.lost.then((info) => {
    ctx.lost = info;
    ctx.lossReason = info.reason;
    ctx.lossPhase = 'pmrem-immediate';
    log('Device lost (pmrem-imm)', 'err');
  });
  let start = performance.now();
  let submissions = 0;
  while (performance.now() - start < duration && !abortCtl.signal.aborted && !ctx.lost) {
    fakePMREMWork(device, cubeSize, true);
    submissions++;
    await new Promise((r) => requestAnimationFrame(r));
  }
  log('PMREM immediate sim done submissions=' + submissions, 'ok');
}

async function simulateEXR(duration, ctx) {
  ctx.category = 'exr';
  log('Sim EXR decode (CPU) start'); // Just allocate ArrayBuffers to mimic large HDR decode cost
  let start = performance.now();
  let bytes = 0;
  while (performance.now() - start < duration && !abortCtl.signal.aborted) {
    const w = 2048,
      h = 1024;
    const buf = new ArrayBuffer(w * h * 8);
    bytes += buf.byteLength; // keep only a few
    if (bytes > 256 * 1024 * 1024) break;
    await new Promise((r) => setTimeout(r, 0));
  }
  log(
    'Sim EXR decode done bytesAllocated=' + (bytes / 1024 / 1024).toFixed(1) + 'MB (CPU only)',
    'ok'
  );
}

async function run(kind) {
  if (abortCtl) abortCtl.abort();
  abortCtl = new AbortController();
  const ctx = {
    totalFrames: 0,
    validationErrors: 0,
    longFrameMs: 0,
    didHeavy: false,
    lossReason: null,
    category: kind,
    lossPhase: null,
    liveBytes: 0,
    peakLiveBytes: 0,
  };
  const durSec = parseInt(document.getElementById('dur').value, 10) || 5;
  const pmSize = parseInt(document.getElementById('pmSize').value, 10) || 512;
  const texCount = parseInt(document.getElementById('texCount').value, 10) || 64;
  const tsCount = parseInt(document.getElementById('tsCount').value, 10) || 32;
  try {
    if (kind === 'basic') await basic(durSec * 1000, ctx);
    else if (kind === 'timestamps') await timestamps(durSec * 1000, tsCount, ctx);
    else if (kind === 'textures') await textureFlood(durSec * 1000, texCount, ctx);
    else if (kind === 'exr') await simulateEXR(durSec * 1000, ctx);
    else if (kind === 'pmrem-progressive') await pmremProgressive(durSec * 1000, pmSize, ctx);
    else if (kind === 'pmrem-immediate') await pmremImmediate(durSec * 1000, pmSize, ctx);
    else if (kind === 'sequence') {
      await basic(durSec * 1000, ctx);
      if (ctx.lost) return;
      await timestamps(Math.min(3000, durSec * 1000), tsCount, ctx);
      if (ctx.lost) return;
      await textureFlood(Math.min(3000, durSec * 1000), texCount, ctx);
      if (ctx.lost) return;
      await pmremProgressive(Math.min(3000, durSec * 1000), pmSize, ctx);
      if (ctx.lost) return;
      await pmremImmediate(Math.min(3000, durSec * 1000), pmSize, ctx);
      if (ctx.lost) return;
      await simulateEXR(Math.min(2000, durSec * 1000), ctx);
    }
  } catch (e) {
    log('Exception: ' + ((e && e.message) || e), 'err');
  }
  if (ctx.lost) {
    log(
      'LOSS phase=' + (ctx.lossPhase || ctx.category) + ' classification: ' + classify(ctx),
      'err'
    );
  } else {
    log('Test complete w/o device loss (' + kind + ')', 'ok');
  }
}

document.getElementById('btn-basic').onclick = () => run('basic');
document.getElementById('btn-ts').onclick = () => run('timestamps');
document.getElementById('btn-tex').onclick = () => run('textures');
document.getElementById('btn-exr').onclick = () => run('exr');
document.getElementById('btn-pmrem-prog').onclick = () => run('pmrem-progressive');
document.getElementById('btn-pmrem-imm').onclick = () => run('pmrem-immediate');
document.getElementById('btn-seq').onclick = () => run('sequence');
document.getElementById('btn-cancel').onclick = () => {
  if (abortCtl) {
    abortCtl.abort();
    log('Canceled', 'warn');
  }
};
document.getElementById('btn-clear').onclick = () => {
  logEl.textContent = '';
  log('Log cleared', 'warn');
};

log('Isolation harness ready. Pick a test.');
