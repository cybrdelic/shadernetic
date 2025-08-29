// Minimal WebGPU type shims to satisfy TypeScript in environments
// where lib.dom.d.ts doesn't yet include full WebGPU declarations.
// Replace by removing this file once native WebGPU types are present.

// Basic nominal string types
export type GPUTextureFormat = string;

// Forward declarations (loose 'any' to avoid blocking dev)
export interface GPU {}
export interface GPUAdapter { features: Set<string>; limits: GPUSupportedLimits; requestDevice(): Promise<GPUDevice>; }
export interface GPUSupportedLimits { [k: string]: number; }
export interface GPUDevice { createShaderModule(desc:any): any; createRenderPipeline(desc:any): any; createCommandEncoder(desc?:any): any; queue: { submit(cmds:any[]): void; onSubmittedWorkDone(): Promise<void>; }; createTexture(desc:any): any; createBuffer(desc:any): any; }
export interface GPUCanvasContext { configure(desc:any): void; getCurrentTexture(): any; }
export interface GPUTexture { createView(desc?:any): any; }
export interface GPUBuffer { mapAsync(mode:number): Promise<void>; getMappedRange(): ArrayBuffer; unmap(): void; }

// Extend global navigator
declare global {
  interface Navigator { gpu: GPU | any; }
}

// Allow usage of global names without full typing
export { };
