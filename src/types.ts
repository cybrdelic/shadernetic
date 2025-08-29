/* ============================================================================
   Core Types - The Frozen Contract
   These types NEVER change. Everything else is implementation detail.
   ============================================================================ */

export type Unsub = () => void;

export enum ErrorCode {
  FormatMismatch = "FormatMismatch",
  IllegalUsage = "IllegalUsage", 
  MissingAttachment = "MissingAttachment",
  CapabilityLack = "CapabilityLack",
  SymbolConflict = "SymbolConflict",
  LayoutDrift = "LayoutDrift",
  DeviceLost = "DeviceLost",
}

export type Diagnostic = {
  code: ErrorCode;
  message: string;
  hint?: string;
  where?: string;
  passId?: string;
};

// Unified Binding Layout (frozen slots 0-15)
export enum BindSlot {
  Frame = 0,        // time, dt, resolution 
  SimParams = 1,    // simulation parameters
  RO_A = 2,         // read-only buffer A
  RW_B = 3,         // read-write buffer B  
  Indirect = 4,     // indirect draw commands
  LUTs = 5,         // lookup tables
  TexRO = 6,        // read-only textures
  TexRW = 7,        // read-write textures
  Samplers = 8,     // texture samplers
  Debug = 9,        // debug info
  Material = 10,    // material properties
  Scene = 11,       // scene geometry  
  Skin = 12,        // animation/skinning data
  Staging = 13,     // staging buffers
  SpareRO = 14,     // spare read-only slot
  SpareRW = 15,     // spare read-write slot
}

export type TextureTarget = {
  view: GPUTextureView;
  format: GPUTextureFormat;
  load: "clear" | "load";
  store: "store" | "discard"; 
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
  defines?: Record<string, string | number | boolean>;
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
  defines?: Record<string, string | number | boolean>;
  label?: string;
};

export type PassDesc = RenderPassDesc | ComputePassDesc;

export type DeviceCaps = {
  preferredColorFormat: GPUTextureFormat;
  timestampSupported: boolean;
  limits: GPUSupportedLimits;
};

export type DebugSnapshot = {
  timeMs: number;
  fps: number;
  passes: Array<{
    id: string;
    kind: "render" | "compute";
    gpuMs?: number;
    cpuMs?: number;
    reads: string[];
    writes: string[];
    targets?: string[];
    errors?: Diagnostic[];
  }>;
  resources: Array<{
    id: string;
    kind: "buffer" | "texture";
    info: string;
  }>;
  errors: Diagnostic[];
};
