// Core shared types & enums (extracted from boot.ts)
export type KV = Record<string, string | number | boolean>;

export enum ErrorCode {
  FormatMismatch = 'FormatMismatch',
  IllegalUsage = 'IllegalUsage',
  MissingAttachment = 'MissingAttachment',
  CapabilityLack = 'CapabilityLack',
  SymbolConflict = 'SymbolConflict',
  LayoutDrift = 'LayoutDrift',
  DeviceLost = 'DeviceLost'
}

export type Diagnostic = {
  code: ErrorCode;
  message: string;
  hint?: string;
  where?: string;
  passId?: string;
};

export enum BindSlot {
  Frame = 0, SimParams, RO_A, RW_B, Indirect,
  LUTs, TexRO, TexRW, Samplers, Debug,
  Material, Scene, Skin, Staging, SpareRO, SpareRW
}

export type TextureTarget = {
  view: any; // GPUTextureView
  format: string; // GPUTextureFormat
  load: 'clear' | 'load';
  store: 'store' | 'discard';
  clear?: [number, number, number, number];
};

export type RenderPassDesc = {
  id: string;
  reads?: string[];
  writes?: string[];
  targets: TextureTarget[];
  bindSlots: BindSlot[];
  vsWGSL: string;
  fsWGSL: string;
  defines?: KV;
  label?: string;
};

export type ComputePassDesc = {
  id: string;
  reads?: string[];
  writes?: string[];
  bindSlots: BindSlot[];
  entry: string;
  workgroups: [number, number, number];
  csWGSL: string;
  defines?: KV;
  label?: string;
};

export type DeviceCaps = {
  preferredColorFormat: string;
  timestampSupported: boolean;
  limits: Record<string, number>;
};

export type DebugSnapshot = {
  timeMs: number;
  fps: number;
  passes: Array<{
    id: string; kind: 'render' | 'compute';
    gpuMs?: number; cpuMs?: number;
    reads: string[]; writes: string[];
    targets?: string[]; errors?: Diagnostic[];
  }>;
  resources: Array<{ id: string; kind: 'buffer' | 'texture'; info: string }>;
  errors: Diagnostic[];
};
