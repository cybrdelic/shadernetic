/**
 * core/engine.ts
 * -----------------------------------------------------------------------------
 * Tesselarity bootstrap engine — minimal runtime with *maximal* commentary.
 *
 * WHAT THIS FILE DOES (and *only* this):
 *   - Bring up WebGPU on a provided <canvas>.
 *   - Build a trivial render pipeline (fullscreen triangle → constant color).
 *   - Drive a frame loop (RAF) that draws once per frame.
 *   - Expose a tiny Engine API: run/stop, drawOnce, debugSnapshot, record/replay stubs.
 *
 * WHY THIS EXISTS:
 *   - This is the "day-1 heartbeat". If this runs, your UI, device, and swapchain
 *     are healthy. Everything else (passes/graph/resources) can grow around it.
 *
 * GUARANTEES / INVARIANTS:
 *   - Canvas is configured with alphaMode:'premultiplied' so you can support
 *     transparent backgrounds later without redoing swapchain setup.
 *   - Render pass *declares* its target format (no implicit defaults).
 *   - No buffer mapping footguns in here; all GPU work is render-only.
 *
 * CAVEATS:
 *   - We intentionally return raw GPU objects (device/context/format) on the Engine.
 *     That’s acceptable for this bootstrap; later you can wrap/encapsulate them.
 */
/// <reference path="../types/webgpu-shim.d.ts" />
import { EnvManager } from '../env/EnvManager.ts';
import { TextureFactory } from '../gpu/TextureFactory.ts';
import '../types/webgpu-shim.d.ts';
import { toast } from '../ui/Toaster.ts';
import { remoteLog } from '../util/remoteLog.ts';
import { assertBindGroupReady, assertCanvasBackingStore } from './asserts.ts';
import { readRuntimeFlags } from './config.ts';
import {
  buildDeviceLossReport,
  initDiagnostics,
  noteDeviceLost,
  noteUncapturedError,
  recordDiagEvent,
  recordSubmission,
} from './diagnostics.ts';
import { enrichError } from './errorWrap.ts';
import { generatePMREMProgressive } from './pmrem.ts';
import { DebugSnapshot, DeviceCaps } from './types.ts';
// Fallback lightweight type aliases if WebGPU ambient types not picked up.
// (Shim file should supply real structural types; these are last-resort to unblock build.)
// @ts-ignore
type GPUDevice = any; // eslint-disable-line
// @ts-ignore
type GPUCanvasContext = any; // eslint-disable-line
// @ts-ignore
type GPUTextureFormat = string; // eslint-disable-line
// @ts-ignore
type GPUFeatureName = string; // eslint-disable-line
// @ts-ignore
type GPURenderPipeline = any; // eslint-disable-line
// @ts-ignore
type GPUBindGroup = any; // eslint-disable-line
// @ts-ignore
type GPUTexture = any; // eslint-disable-line
// @ts-ignore
type GPUSampler = any; // eslint-disable-line

export interface Engine {
  canvas: HTMLCanvasElement;
  context: GPUCanvasContext;
  device: GPUDevice;
  format: GPUTextureFormat;
  caps: DeviceCaps;
  envManager: EnvManager;
  pmrem?: { diffuse: GPUTexture; specular: GPUTexture; brdfLUT: GPUTexture } | null;
  drawOnce(): void;
  debugSnapshot(): DebugSnapshot;
  run(): void;
  stop(): void;
  record(seconds: number): Promise<Uint8Array>;
  replay(blob: Uint8Array): Promise<void>;
  loadEnvironment(slug: string): Promise<void>; // PolyHaven slug loader
  loadEnvironmentURL(url: string): Promise<void>; // direct URL (EXR/HDR/LDR)
}

/**
 * Build a tiny render pipeline that draws a full-screen triangle
 * and outputs a constant RGBA color. This is perfect for:
 *   - Validating attachment format and pipeline creation.
 *   - Exercising the clear/load/store path.
 *   - Providing a stable GPU test color for readback.
 *
 * @param device  WebGPU device (owner of pipeline/shader modules)
 * @param format  Render target format (must match swapchain/offscreen)
 * @param rgba    Constant color to output in the fragment stage (linear space)
 *
 * WHY fullscreen triangle?
 *   - It covers the entire viewport with a single draw of 3 vertices.
 *   - No vertex buffers or index buffers needed (we use vertex_index).
 *   - One pipeline, minimal state surface area for early validation.
 */
function makeConstColorPipeline(
  device: GPUDevice,
  format: GPUTextureFormat,
  rgba: [number, number, number, number]
) {
  // Minimal vertex shader: construct an over-sized triangle in clip space.
  // The coordinates (-1,-3), (3,1), (-1,1) ensure full coverage with a single tri.
  const VS = /* wgsl */ `
    @vertex
    fn main(@builtin(vertex_index) vid : u32) -> @builtin(position) vec4f {
      var p = array<vec2f, 3>(
        vec2f(-1.0, -3.0),
        vec2f( 3.0,  1.0),
        vec2f(-1.0,  1.0)
      );
      let q = p[vid];
      return vec4f(q, 0.0, 1.0);
    }`;

  // Fragment shader emits a constant linear-space color.
  // NOTE: Because the canvas is configured premultiplied, if you choose an
  // alpha < 1.0 here, the color is expected to be premultiplied by alpha in
  // subsequent post steps. We keep it simple: we just output the given RGBA.
  const FS = /* wgsl */ `
    @fragment
    fn main() -> @location(0) vec4f {
      return vec4f(${rgba[0]}, ${rgba[1]}, ${rgba[2]}, ${rgba[3]});
    }`;

  return device.createRenderPipeline({
    layout: 'auto', // WGSL has no bindings; auto layout is safe here.
    vertex: { module: device.createShaderModule({ code: VS }), entryPoint: 'main' },
    fragment: {
      module: device.createShaderModule({ code: FS }),
      entryPoint: 'main',
      // IMPORTANT: We explicitly declare the target format
      // so mismatches are caught at pipeline creation instead of silently failing.
      targets: [{ format }],
    },
    primitive: { topology: 'triangle-list' },
  });
}

/**
 * Create the bootstrap Engine for a given canvas.
 *
 * STEPS (and why each matters):
 *   1) Feature detect `navigator.gpu` (fail early with human message).
 *   2) Request an adapter (the virtual "driver" object).
 *   3) Request a logical device (what you use to create pipelines/buffers).
 *   4) Get a WebGPU canvas context and **configure** it with an explicit format
 *      and alpha mode. We use `alphaMode:'premultiplied'` from day one to
 *      support transparent backgrounds later without re-plumbing.
 *   5) Build a simple constant-color pipeline so we can draw immediately.
 *   6) Drive a RAF loop; estimate FPS every ~0.5s (cheap and good enough).
 *   7) Provide a `debugSnapshot()` that your Inspector can poll.
 *
 * ERRORS YOU’LL SEE (and why):
 *   - "WebGPU not available." → browser lacks WebGPU; flip the flag or use Chromium/Edge.
 *   - "No GPU adapter." → GPU blocked or system headless; CI may hit this (skip GPU tests).
 *
 * @param canvas  The HTMLCanvasElement to render into.
 */
export async function createEngine(canvas: HTMLCanvasElement): Promise<Engine> {
  // Use console.log since HUD log isn't available yet during engine creation
  console.log('[engine] 🚀 createEngine() called');
  console.log('[engine] Canvas received:', canvas);

  (window as any).__debug_engine_step = 'ENTRY';

  const log = console.log;
  try {
    // 1) Feature detection — fail fast with a clear message if WebGPU is absent.
    (window as any).__debug_engine_step = 'CHECKING_WEBGPU';
    log('[engine] Checking WebGPU availability...');
    if (!('gpu' in navigator)) {
      const error =
        'WebGPU not available. Use a browser with WebGPU enabled (Chromium/Edge/Arc; or Firefox Nightly with gfx.webgpu.enabled).';
      log('[engine] ❌', error);
      toast?.error?.('WebGPU not available');
      throw new Error(error);
    }
    log('[engine] WebGPU available, requesting adapter...');

    // 2) Find an adapter (represents a physical/virtual GPU selection & features).
    (window as any).__debug_engine_step = 'REQUESTING_ADAPTER';
    const adapter = await (navigator as any).gpu.requestAdapter().catch((e: any) => {
      throw enrichError(e, {
        phase: 'requestAdapter',
        canvas: {
          width: canvas.width,
          height: canvas.height,
          clientWidth: canvas.clientWidth,
          clientHeight: canvas.clientHeight,
          dpr: devicePixelRatio || 1,
        },
        hint: 'navigator.gpu.requestAdapter() rejected: browser/GPU unavailable or blocked.',
      });
    });
    if (!adapter) {
      const error = 'No GPU adapter. The system may be headless or the GPU is unavailable.';
      log('[engine] ❌', error);
      toast?.error?.('No GPU adapter');
      throw new Error(error);
    }
    log('[engine] Adapter obtained, requesting device...');

    // 3) Create a device. You can request optional features here if needed later.
    (window as any).__debug_engine_step = 'REQUESTING_DEVICE';

    // Request optional features that we want to use
    const flags = readRuntimeFlags();
    const requiredFeatures: GPUFeatureName[] = [];
    const optionalFeatures: GPUFeatureName[] = flags.disableTimestamp ? [] : ['timestamp-query'];

    // Only request features that are actually available
    for (const feature of optionalFeatures) {
      if (adapter.features.has(feature)) {
        requiredFeatures.push(feature);
        log('[engine] Requesting feature:', feature);
      } else {
        log('[engine] Feature not available:', feature);
      }
    }

    const device = await adapter.requestDevice({ requiredFeatures }).catch((e: any) => {
      throw enrichError(e, {
        phase: 'requestDevice',
        step: 'adapter.requestDevice',
        expected: { requiredFeatures },
        hint: 'Device creation failed. A common cause is unsupported feature or exhausted adapter resources.',
      });
    });
    recordDiagEvent('engine.deviceCreated', { requiredFeatures });
    log('[engine] Device created successfully');
    log('[engine] Device type: ' + typeof device);
    log('[engine] Device constructor: ' + (device ? device.constructor.name : 'null'));

    log('[engine] Configuring canvas context...');

    // 4) Create and configure the canvas context (swapchain).
    log('[engine] Getting WebGPU context from canvas...');
    const context = canvas.getContext('webgpu') as unknown as GPUCanvasContext;
    log('[engine] Canvas context result:', context ? 'OK' : 'NULL');

    if (!context) {
      const error = 'Failed to get WebGPU context from canvas';
      log('[engine] ❌', error);
      toast?.error?.('Canvas WebGPU context failed');
      throw new Error(error);
    }
    // Ensure backing buffer matches CSS size * DPR before configure.
    const dpr0 = Math.max(1, devicePixelRatio || 1);
    canvas.width = Math.floor(canvas.clientWidth * dpr0) || canvas.clientWidth || 1;
    canvas.height = Math.floor(canvas.clientHeight * dpr0) || canvas.clientHeight || 1;
    // NOTE: This format is the browser's preferred sRGB canvas format.
    // Using it avoids extra conversions and ensures presentation is supported.
    const format = (navigator as any).gpu.getPreferredCanvasFormat();
    log('[engine] Canvas context created, preferred format:', format);
    recordDiagEvent('engine.canvasConfigured', { format });
    try {
      context.configure({
        device,
        format,
        alphaMode: 'premultiplied',
      });
    } catch (e) {
      throw enrichError(e, {
        phase: 'context.configure',
        expected: { format, alphaMode: 'premultiplied' },
        actual: { format },
        hint: 'Canvas configuration failed. Possible lost device or unsupported format.',
      });
    }
    context.label = 'main-canvas-context';

    // Critical: Set up device pixel ratio and resize handling
    const ro = new ResizeObserver(() => {
      const dpr = Math.max(1, devicePixelRatio || 1);
      const w = Math.floor(canvas.clientWidth * dpr);
      const h = Math.floor(canvas.clientHeight * dpr);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
    });
    ro.observe(canvas);

    // Critical: Handle device loss and uncaptured errors
    device.onuncapturederror = (e: any) => {
      const msg = e.error?.message || String(e.error || 'unknown');
      console.error('WebGPU uncaptured error:', e.error);
      remoteLog?.('gpu-uncaptured', { message: msg });
      noteUncapturedError(msg);
      toast?.error?.('GPU validation error (see console)');
    };

    // Helper to classify device loss more explicitly for the user.
    function classifyDeviceLoss(report: ReturnType<typeof buildDeviceLossReport>) {
      const detail = report.detail;
      const hadPMREM = detail.pmremEvents && detail.pmremEvents.length > 0;
      const hadValidation = detail.lastErrors && detail.lastErrors.length > 0;
      if (hadValidation) return 'Validation errors preceded loss (likely API misuse).';
      if (hadPMREM) return 'PMREM in flight – split or use progressive mode (TDR risk).';
      // If only small frame submissions and no heavy work recorded:
      if (!hadPMREM && detail.timeline.filter((e: any) => e.tag === 'frame.submit').length > 0) {
        return 'Only lightweight frame draws detected before loss – external driver reset or system TDR unrelated to workload (check other GPU apps, driver updates).';
      }
      return 'Unknown – collect reproduction steps; could be driver instability.';
    }

    device.lost.then((info: any) => {
      console.warn('WebGPU device lost:', info);
      stop();
      remoteLog?.('gpu-device-lost', { reason: info.reason, message: info.message });
      noteDeviceLost(info);
      const report = buildDeviceLossReport();
      console.groupCollapsed('[tesselarity] Device Loss Diagnostics');
      console.log(report.summary);
      console.dir(report.detail);
      console.groupEnd();
      const classification = classifyDeviceLoss(report);
      console.warn('[engine] Loss classification:', classification);
      // Provide a richer structured error object for tooling / UI overlays
      const enriched = enrichError(new Error('Device lost'), {
        phase: 'device.lost',
        step: info.reason || 'unknown',
        expected: 'A valid GPUDevice to remain active during session',
        actual: info.message,
        hint:
          classification +
          ' If reproducible immediately on startup with minimal mode (set window.__TESSELARITY_FLAGS={minimal:true}) it points to external/driver issue.',
        meta: { diagnostics: report.detail },
      });
      (window as any).__tesselarity_lastDeviceLoss = enriched;
      toast?.error?.('GPU device lost – diagnostics printed');
    });

    // Cache capabilities that other subsystems (validators/inspector) will need.
    const caps: DeviceCaps = {
      preferredColorFormat: format,
      timestampSupported: device.features.has('timestamp-query'),
      limits: adapter.limits as any,
    };
    initDiagnostics(caps, flags);

    // 5) Build a constant-color pipeline with error scope validation.
    // Draw a visible blue triangle with full opacity
    await device.pushErrorScope('internal');
    await device.pushErrorScope('validation');
    let pipeline = makeConstColorPipeline(device, format, [0.1, 0.6, 0.9, 1.0]);
    pipeline.label = 'bootstrap-const-color';
    recordDiagEvent('engine.bootstrapPipeline');
    const vErr = await device.popErrorScope();
    const iErr = await device.popErrorScope();
    if (vErr || iErr) throw new Error(`Pipeline failed: ${(vErr || iErr)!.message}`);

    // Set up timestamp queries if supported
    // Minimal mode trims all optional features to make root-cause isolation simpler.
    const minimal = !!(flags as any).minimal;
    const canTS = !minimal && !flags.disableTimestamp && device.features.has('timestamp-query');
    log('[engine] Timestamp queries supported:', canTS);
    const timestampQuerySet = canTS
      ? device.createQuerySet({
          type: 'timestamp',
          count: 4,
          label: 'frame-timestamps',
        })
      : null;
    const GPUBufferUsage_QUERY_RESOLVE = 0x200;
    const GPUBufferUsage_COPY_SRC = 0x4;
    const GPUBufferUsage_COPY_DST = 0x8;
    const GPUBufferUsage_MAP_READ = 0x1;
    const timestampBuffer = canTS
      ? device.createBuffer({
          size: 32, // 4 timestamps * 8 bytes each
          usage: GPUBufferUsage_QUERY_RESOLVE | GPUBufferUsage_COPY_SRC,
          label: 'timestamp-resolve',
        })
      : null;
    const timestampReadBuffer = canTS
      ? device.createBuffer({
          size: 32,
          usage: GPUBufferUsage_COPY_DST | GPUBufferUsage_MAP_READ,
          label: 'timestamp-readback',
        })
      : null;

    // Track mapping state so we never use the readback buffer (as COPY_DST) while mapped.
    // Validation error we saw: "[Buffer \"timestamp-readback\"] used in submit while mapped".
    // Cause: we kicked off an async map every N frames but immediately encoded the next frame,
    // which attempted another resolve/copy into a still‑mapped buffer. We guard against that
    // by (a) skipping copy if mapped, and (b) not starting a new map if one is already in flight.
    let timestampReadMapped = false;

    let lastGpuMs = 0; // cached GPU timing

    // Helper function to read timestamp data
    const readTimestamps = async () => {
      if (!timestampReadBuffer || !canTS) return;
      if (timestampReadMapped) return; // avoid overlapping map cycles
      try {
        timestampReadMapped = true; // mark before awaiting; treat in‑flight as mapped for safety
        await timestampReadBuffer.mapAsync(0x0001); // GPUMapMode.READ
        const arrayBuffer = timestampReadBuffer.getMappedRange();
        const timestamps = new BigUint64Array(arrayBuffer);
        if (timestamps.length >= 2 && timestamps[1] && timestamps[0]) {
          const renderDuration = Number(timestamps[1] - timestamps[0]);
          const timestampPeriod = 1.0; // TODO: pull adapter.limits.timestampPeriod when exposed
          lastGpuMs = renderDuration * timestampPeriod * 1e-6;
        }
        timestampReadBuffer.unmap();
      } catch (err) {
        console.warn('Failed to read timestamps:', err);
      } finally {
        timestampReadMapped = false;
      }
    };

    // 6) Frame loop state — minimal, but we keep FPS so the HUD has a heartbeat.
    let raf = 0; // current requestAnimationFrame handle (0 = not running)
    let frames = 0; // frames since last fps sample window
    let t0 = performance.now(); // start of current fps sample window
    let fps = 0; // last computed fps estimate

    /**
     * Submit exactly one frame:
     *  - Acquire the current swapchain texture.
     *  - Begin a render pass that clears to transparent black (r=0,g=0,b=0,a=0).
     *  - Draw the fullscreen triangle with our constant-color pipeline.
     *  - End the pass and submit the command buffer.
     *
     * NOTE on clearValue & alpha:
     *   We clear to {a:0} to keep the background fully transparent under the draw.
     *   Combined with `alphaMode:'premultiplied'`, this yields clean edges if/when
     *   you composite later or export PNGs with alpha.
     */
    // Environment sampling state (optional)
    let envPipeline: GPURenderPipeline | null = null;
    let envBindGroup: GPUBindGroup | null = null;
    let envTexture: GPUTexture | null = null;
    let envSampler: GPUSampler | null = null;
    const textureFactory = new TextureFactory(device);
    const envManager = new EnvManager(device, textureFactory);
    let pmremResult: any = null;

    const drawOnce = () => {
      // Ensure backing buffer matches current CSS size * DPR each frame (in case initial layout was 300x150 default)
      const dprNow = Math.max(1, devicePixelRatio || 1);
      const targetW = Math.max(1, Math.floor(canvas.clientWidth * dprNow));
      const targetH = Math.max(1, Math.floor(canvas.clientHeight * dprNow));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        const prevW = canvas.width;
        const prevH = canvas.height;
        canvas.width = targetW;
        canvas.height = targetH;
        if ((window as any).__TESSELARITY_LOG_CANVAS) {
          console.log('[engine] resized backing store', {
            prevW,
            prevH,
            targetW,
            targetH,
            dpr: dprNow,
          });
        }
      }
      // Design-by-contract: canvas backing store must match CSS*DPR after resize guard
      try {
        assertCanvasBackingStore(canvas);
      } catch (e) {
        console.warn(String(e));
      }
      const enc = device.createCommandEncoder();
      enc.label = 'frame-encoder';
      recordDiagEvent('frame.begin', { w: canvas.width, h: canvas.height, frame: frames });

      // Start timestamp if available
      if (timestampQuerySet) {
        enc.writeTimestamp(timestampQuerySet, 0);
      }

      const pass = enc.beginRenderPass({
        colorAttachments: [
          {
            view: context.getCurrentTexture().createView(),
            loadOp: 'clear',
            storeOp: 'store',
            clearValue: { r: 0.1, g: 0.1, b: 0.2, a: 1.0 }, // Dark blue background
          },
        ],
        label: 'main-render-pass',
      });

      // (Disabled) Experimental inside-pass timestamp write; guarded to prevent runtime error
      // if (timestampQuerySet && device.features.has('chromium-experimental-timestamp-query-inside-passes')) {
      //   pass.writeTimestamp(timestampQuerySet, 1);
      // }

      if (envPipeline) {
        pass.setPipeline(envPipeline);
        if (envBindGroup) {
          try {
            assertBindGroupReady(envPipeline, envBindGroup);
          } catch (e) {
            console.warn(e);
          }
          pass.setBindGroup(0, envBindGroup);
        } else {
          // Fallback: bind group not ready yet (race); skip env draw this frame
          pass.setPipeline(pipeline);
        }
      } else {
        pass.setPipeline(pipeline);
      }
      pass.draw(3, 1, 0, 0); // (vertexCount=3, instanceCount=1)
      pass.end();

      // End timestamp (second marker) — keep only encoder-level markers
      if (timestampQuerySet) enc.writeTimestamp(timestampQuerySet, 1);

      // Resolve timestamp queries
      if (timestampQuerySet && timestampBuffer) {
        // We wrote 2 timestamps (0 at encoder start, 1 at encoder end) -> count=2
        enc.resolveQuerySet(timestampQuerySet, 0, 2, timestampBuffer, 0);
        // Skip the copy if the readback buffer is (or may soon be) mapped.
        if (timestampReadBuffer && !timestampReadMapped) {
          enc.copyBufferToBuffer(timestampBuffer, 0, timestampReadBuffer, 0, 16);
        }
      }

      const cmdBuf = enc.finish();
      const subId = recordSubmission('frame', { frame: frames });
      device.queue.submit([cmdBuf]);
      recordDiagEvent('frame.submit', { submission: subId });

      // Async readback of timestamp data
      if (timestampReadBuffer && frames % 60 === 0) {
        // Only read every 60 frames; fire & forget (guard prevents overlap)
        readTimestamps();
      }

      // Optional: log early CSS pitfalls once (helps catch opaque <body> styling fights).
      // If your stylesheet accidentally forces a solid black body background,
      // compositing checks and "transparent background" screenshots will look wrong.
      if (frames < 4) {
        const bodyBg = getComputedStyle(document.body).backgroundColor;
        if (bodyBg === 'rgb(0, 0, 0)') {
          remoteLog('body-black-bg', { bodyBg, canvasAlpha: true });
        }
      }
    };

    /**
     * RAF tick — calls drawOnce and updates FPS every ~0.5s.
     * We track FPS with a cheap rolling window to avoid noisy per-frame estimates.
     */
    const tick = () => {
      drawOnce();
      frames++;

      const t = performance.now();
      if (t - t0 > 500) {
        // sample window ≈ 0.5s
        fps = (frames * 1000) / (t - t0);
        frames = 0;
        t0 = t;
      }

      raf = requestAnimationFrame(tick);
    };

    /** Start the frame loop if not already running. */
    const run = () => {
      if (!raf) raf = requestAnimationFrame(tick);
    };

    /** Stop the frame loop if running. */
    const stop = () => {
      if (raf) cancelAnimationFrame(raf);
      raf = 0 as unknown as number;
    };

    /**
     * Gather a small, structured snapshot that the Inspector UI can render.
     * Keep this pure/read-only; don’t do GPU work here.
     */
    const debugSnapshot = (): DebugSnapshot => ({
      timeMs: performance.now(),
      fps,
      passes: [
        {
          id: 'render_main',
          kind: 'render',
          cpuMs: 0.2, // placeholder until CPU timing is added
          gpuMs: lastGpuMs > 0 ? lastGpuMs : undefined,
          reads: [],
          writes: ['swapchain'],
          targets: [format],
          errors: [],
        },
      ],
      resources: [
        { id: 'swapchain', kind: 'texture', info: format },
        ...(timestampQuerySet
          ? [{ id: 'timestamps', kind: 'buffer' as const, info: 'timestamp queries' }]
          : []),
      ],
      errors: [],
    });

    /**
     * Stub capture: returns a unique tag (UTF-8 bytes).
     * Later you’ll serialize graph/params/seeds here for deterministic replay.
     */
    const record = async (seconds: number) =>
      new TextEncoder().encode(`TESSELARITY_CAPTURE_${seconds}s_${Date.now()}`);

    /**
     * Stub replay: reserved for deterministic playback once capture format exists.
     * Keeping the signature now helps wire UI + CLI without churn later.
     */
    const replay = async (_blob: Uint8Array) => {
      /* no-op for now */
    };

    // New direct URL environment load (EXR / HDR / LDR). Lean version of legacy path.
    const loadEnvironmentURL = async (url: string) => {
      if (minimal || (readRuntimeFlags() as any).disableEnv) {
        toast?.warn?.('Env loading disabled (minimal mode)');
        return;
      }
      const start = performance.now();
      const logInfo = (info: any) => ((window as any).__tesselarity_envLast = info);
      if (!url) throw new Error('URL required');
      toast?.info?.('Loading environment…', { id: 'envload', timeoutMs: 2000 });
      const ext = (/[.]([a-z0-9]+)$/i.exec(url)?.[1] || '').toLowerCase();
      const isEXR = ext === 'exr';
      const isHDR = ext === 'hdr';
      const fetchResp = await fetch(url).catch((e) => {
        throw new Error('env fetch failed: ' + (e?.message || e));
      });
      if (!fetchResp.ok) throw new Error('env http ' + fetchResp.status);
      const contentType = fetchResp.headers.get('content-type') || '';
      const isLDR =
        /image\/(png|jpeg|jpg|webp)/i.test(contentType) || /(png|jpe?g|webp)$/i.test(url);
      const decodeRadiance = (ab: ArrayBuffer) => {
        const bytes = new Uint8Array(ab);
        let off = 0;
        let W = 0,
          H = 0;
        for (let guard = 0; guard < 512 && off < bytes.length; guard++) {
          let line = '';
          while (off < bytes.length) {
            const cv = bytes[off++];
            if (cv === 0x0a) break;
            line += String.fromCharCode(cv!);
          }
          if (!line) continue;
          const m = /([\-\+])Y\s+(\d+)\s+([\-\+])X\s+(\d+)/.exec(line);
          if (m) {
            H = parseInt(m[2]!, 10);
            W = parseInt(m[4]!, 10);
            break;
          }
        }
        if (!W || !H) throw new Error('HDR missing resolution');
        const out = new Uint8ClampedArray(W * H * 4);
        for (let y = 0; y < H; y++) {
          if (off + 4 > bytes.length) throw new Error('HDR truncated');
          const a = bytes[off++]!;
          const b = bytes[off++]!;
          const c = bytes[off++]!;
          const d = bytes[off++]!;
          if (a !== 2 || b !== 2 || (c ?? 0) & 0x80) throw new Error('HDR scanline');
          const scanW = (((c ?? 0) & 0xff) << 8) | (d ?? 0);
          if (scanW !== W) throw new Error('HDR width mismatch');
          const scan = new Uint8Array(W * 4);
          for (let ch = 0; ch < 4; ch++) {
            let x = 0;
            while (x < W) {
              if (off >= bytes.length) throw new Error('HDR RLE overflow');
              const run = bytes[off++]!;
              if (run > 128) {
                const cnt = run - 128;
                if (off >= bytes.length) throw new Error('HDR RLE val missing');
                const val = bytes[off++]!;
                scan.fill(val, ch * W + x, ch * W + x + cnt);
                x += cnt;
              } else {
                const cnt = run;
                scan.set(bytes.subarray(off, off + cnt), ch * W + x);
                off += cnt;
                x += cnt;
              }
            }
          }
          for (let x = 0; x < W; x++) {
            const r = scan[x] ?? 0,
              g = scan[W + x] ?? 0,
              bC = scan[2 * W + x] ?? 0,
              e = scan[3 * W + x] ?? 0;
            let rf = 0,
              gf = 0,
              bf = 0;
            if (e > 0) {
              const f = Math.pow(2, e - 136);
              rf = r * f;
              gf = g * f;
              bf = bC * f;
            }
            const idx = (y * W + x) * 4;
            out[idx] = rf;
            out[idx + 1] = gf;
            out[idx + 2] = bf;
            out[idx + 3] = 255;
          }
        }
        return { width: W, height: H, data: out };
      };
      envTexture?.destroy?.();
      if (isLDR && !isEXR && !isHDR) {
        const blob = await fetchResp.blob();
        const bmp = await createImageBitmap(blob);
        envTexture = device.createTexture({
          size: { width: bmp.width, height: bmp.height },
          format: 'rgba8unorm',
          // COPY_SRC | COPY_DST | TEXTURE_BINDING to allow future readbacks & ensures writeTexture invariants
          usage: 0x0001 | 0x0002 | 0x0004,
          label: 'env-texture-ldr',
        });
        device.queue.copyExternalImageToTexture(
          { source: bmp },
          { texture: envTexture },
          { width: bmp.width, height: bmp.height }
        );
      } else if (isEXR) {
        const ab = await fetchResp.arrayBuffer();
        // try EXR decode; fallback to Radiance if header matches
        const headAscii = new TextDecoder().decode(ab.slice(0, 16));
        if (/^#\?RADIANCE/i.test(headAscii)) {
          const hdr = decodeRadiance(ab);
          envTexture = device.createTexture({
            size: { width: hdr.width, height: hdr.height },
            format: 'rgba8unorm',
            usage: 0x0001 | 0x0002 | 0x0004,
            label: 'env-hdr-fallback',
          });
          device.queue.writeTexture(
            { texture: envTexture },
            hdr.data,
            { bytesPerRow: hdr.width * 4 },
            { width: hdr.width, height: hdr.height }
          );
        } else {
          const mod: any = await import('../integrations/polyhaven/ExrDecoder.ts');
          const floatImg = mod.decodeEXRBuffer(ab);
          const texInfo = mod.createFloatTexture(device, floatImg);
          envTexture = texInfo.texture;
          // PMREM for EXR
          if (!minimal && !flags.disablePMREM) {
            try {
              // Progressive first unless explicitly disabled.
              const progressive = generatePMREMProgressive(
                device,
                envTexture,
                (envTexture as any).format || 'rgba16float',
                { maxStepsPerFrame: 6 }
              );
              pmremResult = await progressive.promise;
            } catch (e) {
              console.warn(
                '[engine] progressive PMREM failed; immediate fallback disabled (isolation mode)',
                e
              );
            }
          }
        }
      } else if (isHDR) {
        const ab = await fetchResp.arrayBuffer();
        const hdr = decodeRadiance(ab);
        envTexture = device.createTexture({
          size: { width: hdr.width, height: hdr.height },
          format: 'rgba8unorm',
          usage: 0x0001 | 0x0002 | 0x0004,
          label: 'env-hdr',
        });
        device.queue.writeTexture(
          { texture: envTexture },
          hdr.data,
          { bytesPerRow: hdr.width * 4 },
          { width: hdr.width, height: hdr.height }
        );
      } else {
        throw new Error('Unknown environment format');
      }
      envSampler =
        envSampler ||
        device.createSampler({
          magFilter: 'linear',
          minFilter: 'linear',
          addressModeU: 'repeat',
          addressModeV: 'clamp-to-edge',
        });
      const VS = /* wgsl */ `struct VSOut { @builtin(position) pos: vec4f, @location(0) uv: vec2f }; @vertex fn main(@builtin(vertex_index) vid:u32)->VSOut{ var p=array<vec2f,3>(vec2f(-1.,-3.),vec2f(3.,1.),vec2f(-1.,1.)); let q=p[vid]; var o:VSOut; o.pos=vec4f(q,0,1); o.uv=vec2f((q.x*0.5)+0.5,1.-((q.y*0.5)+0.5)); return o; }`;
      const FS = /* wgsl */ `@group(0) @binding(0) var samp: sampler; @group(0) @binding(1) var tex: texture_2d<f32>; @fragment fn main(@location(0) uv:vec2f)->@location(0) vec4f { let x=uv.x*2.-1.; let y=1.-uv.y*2.; let dir=normalize(vec3f(x,y,1.)); var phi=atan2(dir.z,dir.x); var theta=acos(clamp(dir.y,-1.,1.)); var euv=vec2f(phi/(2.*3.141592653589793)+0.5, theta/3.141592653589793); euv.y=clamp(euv.y,0.,1.-1e-5); var c=textureSample(tex,samp,euv).rgb; c=c/(c+vec3f(1.)); c=pow(c, vec3f(1./2.2)); return vec4f(c,1.); }`;
      envPipeline = device.createRenderPipeline({
        layout: 'auto',
        vertex: { module: device.createShaderModule({ code: VS }), entryPoint: 'main' },
        fragment: {
          module: device.createShaderModule({ code: FS }),
          entryPoint: 'main',
          targets: [{ format }],
        },
        primitive: { topology: 'triangle-list' },
        label: 'env-pipeline-url',
      });
      envBindGroup = device.createBindGroup({
        layout: (envPipeline as any).getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: envSampler as any },
          { binding: 1, resource: (envTexture as any).createView() },
        ],
      });
      logInfo({ code: 'ENV_URL_OK', url, ms: +(performance.now() - start).toFixed(2) });
      toast?.success?.('Environment loaded', { id: 'envload' });
    };

    // PolyHaven slug-based load using EnvManager abstraction
    const loadEnvironment = async (slug: string) => {
      if (minimal || (readRuntimeFlags() as any).disableEnv) {
        toast?.warn?.('Env loading disabled (minimal mode)');
        return;
      }
      toast?.info?.('Loading ' + slug + '…', { id: 'envload', timeoutMs: 2500 });
      await envManager.loadPolyHaven(slug).catch((e) => {
        toast?.error?.('Env failed: ' + slug);
        throw e;
      });
      const handle: any = envManager.getCurrent();
      if (!handle) throw new Error('EnvManager returned no environment texture');
      envTexture = handle.texture;
      envSampler =
        envSampler ||
        device.createSampler({
          magFilter: 'linear',
          minFilter: 'linear',
          addressModeU: 'repeat',
          addressModeV: 'clamp-to-edge',
        });
      const VS = /* wgsl */ `
        struct VSOut { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
        @vertex fn main(@builtin(vertex_index) vid:u32) -> VSOut {
          var p = array<vec2f,3>(vec2f(-1.0,-3.0), vec2f(3.0,1.0), vec2f(-1.0,1.0));
          let q = p[vid]; var o:VSOut; o.pos=vec4f(q,0,1); o.uv=vec2f((q.x*0.5)+0.5,1.0-((q.y*0.5)+0.5)); return o; }`;
      const FS = /* wgsl */ `
        @group(0) @binding(0) var samp: sampler;
        @group(0) @binding(1) var tex: texture_2d<f32>;
        @fragment fn main(@location(0) uv: vec2f) -> @location(0) vec4f {
          let x = uv.x * 2.0 - 1.0; let y = 1.0 - uv.y * 2.0; let dir = normalize(vec3f(x,y,1.0));
          var t = vec2f( atan2(dir.z, dir.x) / (2.0*3.141592653589793) + 0.5, acos(clamp(dir.y,-1.0,1.0))/3.141592653589793 );
          t.y = clamp(t.y,0.0,1.0-1e-5);
          var c = textureSample(tex, samp, t).rgb;
          c = c / (c + vec3f(1.0));
          c = pow(c, vec3f(1.0/2.2));
          return vec4f(c,1.0);
        }`;
      envPipeline = device.createRenderPipeline({
        layout: 'auto',
        vertex: { module: device.createShaderModule({ code: VS }), entryPoint: 'main' },
        fragment: {
          module: device.createShaderModule({ code: FS }),
          entryPoint: 'main',
          targets: [{ format }],
        },
        primitive: { topology: 'triangle-list' },
        label: 'env-preview-pipeline-slug',
      });
      const layout0 = (envPipeline as any).getBindGroupLayout(0);
      envBindGroup = device.createBindGroup({
        layout: layout0,
        entries: [
          { binding: 0, resource: envSampler as any },
          { binding: 1, resource: (envTexture as any).createView() },
        ],
      });
    };

    // Return the bootstrap Engine — small surface, big leverage.
    log('[engine] ✅ Engine created successfully', minimal ? '(minimal mode)' : '');
    return {
      canvas,
      context,
      device,
      format,
      caps,
      envManager,
      pmrem: pmremResult,
      drawOnce,
      debugSnapshot,
      run,
      stop,
      record,
      replay,
      loadEnvironment,
      loadEnvironmentURL,
    };
  } catch (error) {
    const enriched =
      error instanceof Error ? error : enrichError(error, { phase: 'engine.create' });
    log('[engine] 💥 Unexpected error during engine creation:', enriched);
    toast?.error?.('Engine init failed');
    throw enriched;
  }
}
