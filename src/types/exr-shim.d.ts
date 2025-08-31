declare module 'exr' {
  // Minimal type surface; library dynamically parsed so we stay loose.
  export interface EXRFrame {
    width?: number;
    height?: number;
    dataWindow?: { width?: number; height?: number };
    size?: { width?: number; height?: number };
    channelData?: Record<string, Float32Array | number[]>;
    channels?: Record<string, Float32Array | number[]>;
    channel_map?: Record<string, Float32Array | number[]>;
  }
  export interface EXRParsed {
    frames?: EXRFrame[];
    [k: string]: any;
  }
  export function parse(ab: ArrayBuffer | Uint8Array): EXRParsed | EXRFrame;
  const def: typeof parse;
  export default def;
}
