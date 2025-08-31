/// <reference path="../types/webgpu-shim.d.ts" />
/** CanvasSurface: owns <canvas>, WebGPU context configuration, and DPR resize.
 * Invariant: after each configure() call, canvas.width/height == round(client * DPR).
 */
// Fallback ambient types if shim not picked up
// @ts-ignore
type GPUDevice = any; // eslint-disable-line
// @ts-ignore
type GPUCanvasContext = any; // eslint-disable-line
// @ts-ignore
type GPUTextureFormat = any; // eslint-disable-line
export interface CanvasSurfaceConfig {
  canvas: HTMLCanvasElement;
  device: GPUDevice;
  format?: GPUTextureFormat;
}
export class CanvasSurface {
  readonly canvas: HTMLCanvasElement;
  readonly ctx: GPUCanvasContext;
  readonly device: GPUDevice;
  format: GPUTextureFormat;
  private ro: ResizeObserver;
  private lastW = 0;
  private lastH = 0;
  private disposed = false;
  constructor(cfg: CanvasSurfaceConfig) {
    this.canvas = cfg.canvas;
    this.device = cfg.device;
    const ctx = this.canvas.getContext('webgpu') as unknown as GPUCanvasContext;
    if (!ctx) throw new Error('WebGPU context unavailable');
    this.ctx = ctx;
    this.format = cfg.format || (navigator as any).gpu.getPreferredCanvasFormat();
    this.configure();
    this.ro = new ResizeObserver(() => this.ensureSize());
    this.ro.observe(this.canvas);
    window
      .matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`)
      .addEventListener('change', () => this.ensureSize());
  }
  private ensureSize() {
    if (this.disposed) return;
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.floor(this.canvas.clientWidth * dpr));
    const h = Math.max(1, Math.floor(this.canvas.clientHeight * dpr));
    if (w === this.lastW && h === this.lastH) return;
    this.canvas.width = w;
    this.canvas.height = h;
    this.lastW = w;
    this.lastH = h;
    this.configure();
  }
  private configure() {
    this.ctx.configure({ device: this.device, format: this.format, alphaMode: 'premultiplied' });
  }
  get currentTexture() {
    return this.ctx.getCurrentTexture();
  }
  dispose() {
    if (this.disposed) return;
    this.ro.disconnect();
    this.disposed = true;
  }
}
