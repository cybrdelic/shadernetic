import { remoteLog } from '../util/remoteLog.ts';
import { DebugSnapshot, DeviceCaps } from './types.ts';

export type Engine = {
  canvas: HTMLCanvasElement;
  context: any; // GPUCanvasContext
  device: any;  // GPUDevice
  format: string; // GPUTextureFormat
  caps: DeviceCaps;
  drawOnce(): void;
  debugSnapshot(): DebugSnapshot;
  run(): void;
  stop(): void;
  record(seconds: number): Promise<Uint8Array>;
  replay(blob: Uint8Array): Promise<void>;
};

function makeConstColorPipeline(device: any, format: string, rgba: [number,number,number,number]) {
  const VS = `@vertex fn main(@builtin(vertex_index) vid:u32)->@builtin(position) vec4f{var p=array<vec2f,3>(vec2f(-1,-3),vec2f(3,1),vec2f(-1,1));let q=p[vid];return vec4f(q,0,1);}`;
  const FS = `@fragment fn main()->@location(0) vec4f{return vec4f(${rgba[0]},${rgba[1]},${rgba[2]},${rgba[3]});}`;
  return device.createRenderPipeline({
    layout: 'auto',
    vertex: { module: device.createShaderModule({ code: VS }), entryPoint: 'main' },
    fragment: { module: device.createShaderModule({ code: FS }), entryPoint: 'main', targets: [{ format }] },
    primitive: { topology: 'triangle-list' }
  });
}

export async function createEngine(canvas: HTMLCanvasElement): Promise<Engine> {
  if (!("gpu" in navigator)) throw new Error('WebGPU not available.');
  const adapter: any = await (navigator as any).gpu.requestAdapter();
  if (!adapter) throw new Error('No GPU adapter.');
  const device = await adapter.requestDevice();
  const context = canvas.getContext('webgpu') as any;
  const format = (navigator as any).gpu.getPreferredCanvasFormat();
  context.configure({ device, format, alphaMode: 'premultiplied' });

  const caps: DeviceCaps = {
    preferredColorFormat: format,
    timestampSupported: adapter.features.has('timestamp-query'),
    limits: adapter.limits as any
  };

  const pipeline = makeConstColorPipeline(device, format, [0.1,0.6,0.9,0]);

  let raf = 0; let frames = 0; let t0 = performance.now(); let fps = 0;
  const drawOnce = () => {
    const enc = device.createCommandEncoder();
    const pass = enc.beginRenderPass({
      colorAttachments: [{ view: context.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store', clearValue: { r:0,g:0,b:0,a:0 } }]
    });
    pass.setPipeline(pipeline); pass.draw(3,1,0,0); pass.end();
    device.queue.submit([enc.finish()]);
    // After first few frames check if underlying body background is still black (could happen if stylesheet failed) by sampling computed style.
    if(frames < 4){
      const bodyBg = getComputedStyle(document.body).backgroundColor;
      if(bodyBg === 'rgb(0, 0, 0)') {
        remoteLog('body-black-bg', { bodyBg, canvasAlpha: true });
      }
    }
  };
  const tick = () => { drawOnce(); frames++; const t = performance.now(); if (t - t0 > 500) { fps = (frames*1000)/(t-t0); frames = 0; t0 = t; } raf = requestAnimationFrame(tick); };
  const run = () => { if (!raf) raf = requestAnimationFrame(tick); };
  const stop = () => { if (raf) cancelAnimationFrame(raf); raf = 0 as any; };

  const debugSnapshot = (): DebugSnapshot => ({
    timeMs: performance.now(),
    fps,
    passes: [{ id:'render_main', kind:'render', cpuMs:0.2, gpuMs:undefined, reads:[], writes:['swapchain'], targets:[format], errors:[] }],
    resources: [{ id:'swapchain', kind:'texture', info: format }],
    errors: []
  });

  const record = async (seconds:number) => new TextEncoder().encode(`TESSELARITY_CAPTURE_${seconds}s_${Date.now()}`);
  const replay = async (_blob:Uint8Array) => { /* stub */ };

  return { canvas, context, device, format, caps, drawOnce, debugSnapshot, run, stop, record, replay };
}
