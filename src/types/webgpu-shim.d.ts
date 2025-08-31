// Minimal WebGPU type shims to satisfy TypeScript in environments
// where lib.dom.d.ts doesn't yet include full WebGPU declarations.
// Replace by removing this file once native WebGPU types are present.

// Basic nominal string types
export type GPUTextureFormat = string;
export type GPUFeatureName = string;

// Forward declarations with proper interfaces
export interface GPU {
  requestAdapter(): Promise<GPUAdapter | null>;
  getPreferredCanvasFormat(): GPUTextureFormat;
}

export interface GPUAdapter {
  features: Set<string>;
  limits: GPUSupportedLimits;
  requestDevice(): Promise<GPUDevice>;
}

export interface GPUSupportedLimits {
  [k: string]: number;
}

export interface GPUDevice {
  createShaderModule(desc: any): GPUShaderModule;
  createRenderPipeline(desc: any): GPURenderPipeline;
  createComputePipeline(desc: any): GPUComputePipeline;
  createCommandEncoder(desc?: any): GPUCommandEncoder;
  createBuffer(desc: any): GPUBuffer;
  createTexture(desc: any): GPUTexture;
  createBindGroup(desc: any): GPUBindGroup;
  createBindGroupLayout(desc: any): GPUBindGroupLayout;
  createPipelineLayout(desc: any): GPUPipelineLayout;
  createQuerySet(desc: any): GPUQuerySet;
  createSampler(desc?: any): GPUSampler;
  queue: GPUQueue;
  lost: Promise<any>;
  onuncapturederror: ((event: any) => void) | null;
  pushErrorScope(filter: string): void;
  popErrorScope(): Promise<any>;
  label?: string;
}

export interface GPUQueue {
  submit(commandBuffers: GPUCommandBuffer[]): void;
  writeBuffer(buffer: GPUBuffer, bufferOffset: number, data: ArrayBufferView): void;
  writeTexture(destination: any, data: ArrayBufferView, dataLayout: any, size: any): void;
  onSubmittedWorkDone(): Promise<void>;
}

export interface GPUCanvasContext {
  configure(desc: any): void;
  getCurrentTexture(): GPUTexture;
  label?: string;
}

export interface GPUTexture {
  createView(desc?: any): GPUTextureView;
  destroy(): void;
  label?: string;
}

export interface GPUTextureView {
  label?: string;
}

export interface GPUBuffer {
  mapAsync(mode: number, offset?: number, size?: number): Promise<void>;
  getMappedRange(offset?: number, size?: number): ArrayBuffer;
  unmap(): void;
  destroy(): void;
  size: number;
  usage: number;
  label?: string;
}

export interface GPUShaderModule {
  label?: string;
}

export interface GPURenderPipeline {
  label?: string;
}

export interface GPUComputePipeline {
  label?: string;
}

export interface GPUCommandEncoder {
  beginRenderPass(desc: any): GPURenderPassEncoder;
  beginComputePass(desc?: any): GPUComputePassEncoder;
  copyBufferToBuffer(
    source: GPUBuffer,
    sourceOffset: number,
    destination: GPUBuffer,
    destinationOffset: number,
    size: number
  ): void;
  resolveQuerySet(
    querySet: GPUQuerySet,
    firstQuery: number,
    queryCount: number,
    destination: GPUBuffer,
    destinationOffset: number
  ): void;
  writeTimestamp(querySet: GPUQuerySet, queryIndex: number): void;
  finish(): GPUCommandBuffer;
  label?: string;
}

export interface GPUCommandBuffer {
  label?: string;
}

export interface GPURenderPassEncoder {
  setPipeline(pipeline: GPURenderPipeline): void;
  setVertexBuffer(slot: number, buffer: GPUBuffer, offset?: number, size?: number): void;
  setIndexBuffer(buffer: GPUBuffer, format: string, offset?: number, size?: number): void;
  setBindGroup(index: number, bindGroup: GPUBindGroup, dynamicOffsets?: number[]): void;
  draw(
    vertexCount: number,
    instanceCount?: number,
    firstVertex?: number,
    firstInstance?: number
  ): void;
  drawIndexed(
    indexCount: number,
    instanceCount?: number,
    firstIndex?: number,
    baseVertex?: number,
    firstInstance?: number
  ): void;
  drawIndirect(indirectBuffer: GPUBuffer, indirectOffset: number): void;
  drawIndexedIndirect(indirectBuffer: GPUBuffer, indirectOffset: number): void;
  writeTimestamp(querySet: GPUQuerySet, queryIndex: number): void;
  end(): void;
  label?: string;
}

export interface GPUComputePassEncoder {
  setPipeline(pipeline: GPUComputePipeline): void;
  setBindGroup(index: number, bindGroup: GPUBindGroup, dynamicOffsets?: number[]): void;
  dispatchWorkgroups(
    workgroupCountX: number,
    workgroupCountY?: number,
    workgroupCountZ?: number
  ): void;
  dispatchWorkgroupsIndirect(indirectBuffer: GPUBuffer, indirectOffset: number): void;
  writeTimestamp(querySet: GPUQuerySet, queryIndex: number): void;
  end(): void;
  label?: string;
}

export interface GPUBindGroup {
  label?: string;
}

export interface GPUBindGroupLayout {
  label?: string;
}

export interface GPUPipelineLayout {
  label?: string;
}

export interface GPUQuerySet {
  destroy(): void;
  type: string;
  count: number;
  label?: string;
}

export interface GPUSampler {
  label?: string;
}

// Extend global navigator
declare global {
  interface Navigator {
    gpu: GPU;
  }
}

// Allow usage of global names without full typing
export { };
