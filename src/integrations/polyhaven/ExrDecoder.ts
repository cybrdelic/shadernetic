import parseExr from 'parse-exr';
import type { GPUDevice, GPUTextureFormat } from '../../types/webgpu-shim.d.ts';

export type FloatRGBA = { width: number; height: number; data: Float32Array };

// EXR component type constants (mirroring parse-exr expectations)
// (Values chosen to match the library; if they differ, library will fallback internally.)
const FLOAT_COMPONENT = 1015; // matches parse-exr constants
const HALF_COMPONENT = 1016; // kept for potential future half decode selection

function parseBufferToFloatRGBA(buf: ArrayBuffer): FloatRGBA {
  // Validate OpenEXR magic number (20000630 decimal = 0x762F3101)
  const dv = new DataView(buf);
  // OpenEXR magic (little-endian 32-bit integer) = 20000630 (bytes: 76 2F 31 01)
  const OPENEXR_MAGIC = 20000630;
  const magicLE = dv.byteLength >= 4 ? dv.getUint32(0, true) : 0;
  if (magicLE !== OPENEXR_MAGIC) {
    // Sniff for Radiance HDR mislabel '#?RADIANCE' (ASCII) and decode if present.
    const headBytes = new Uint8Array(buf.slice(0, 12));
    const ascii = Array.from(headBytes)
      .map((b) => (b >= 32 && b < 127 ? String.fromCharCode(b) : ''))
      .join('');
    if (/^#\?RADIANCE/i.test(ascii)) {
      // Minimal RGBE decode (returns tone mapped linear-ish floats 0..1)
      const bytes = new Uint8Array(buf);
      let off = 0;
      // Read lines until resolution
      let W = 0,
        H = 0;
      for (;;) {
        let line = '';
        while (off < bytes.length) {
          const c = bytes[off++];
          if (c === 0x0a) break;
          line += String.fromCharCode(c ?? 0);
        }
        if (!line) continue;
        if (/(?:\-|\+)Y\s+\d+\s+(?:\-|\+)X\s+\d+/i.test(line)) {
          const m = /([\-\+])Y\s+(\d+)\s+([\-\+])X\s+(\d+)/.exec(line);
          if (m) {
            H = parseInt(m[2]!, 10);
            W = parseInt(m[4]!, 10);
            break;
          }
        }
        if (off >= bytes.length) break;
      }
      if (!W || !H) throw new Error('Radiance HDR mislabel decode failed (no resolution)');
      const out = new Float32Array(W * H * 4);
      for (let y = 0; y < H; y++) {
        if (off + 4 > bytes.length) throw new Error('HDR truncated');
        const a = bytes[off++],
          b = bytes[off++],
          c = bytes[off++],
          d = bytes[off++];
        if (a !== 2 || b !== 2 || (c ?? 0) & 0x80) throw new Error('HDR scanline marker');
        const scanW = (((c ?? 0) & 0xff) << 8) | (d ?? 0);
        if (scanW !== W) throw new Error('HDR width mismatch');
        const scan = new Uint8Array(W * 4);
        for (let ch = 0; ch < 4; ch++) {
          let x = 0;
          while (x < W) {
            const run = bytes[off++];
            if (run === undefined) throw new Error('HDR RLE');
            if (run > 128) {
              const count = run - 128;
              const val = bytes[off++];
              if (val === undefined) throw new Error('HDR RLE val');
              scan.fill(val, ch * W + x, ch * W + x + count);
              x += count;
            } else {
              const count = run;
              scan.set(bytes.subarray(off, off + count), ch * W + x);
              off += count;
              x += count;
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
          out[idx + 3] = 1;
        }
      }
      return { width: W, height: H, data: out };
    }
    const first8 = Array.from(new Uint8Array(buf.slice(0, 8)))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join(' ');
    throw new Error(`Not OpenEXR magic (gotLE=${magicLE} bytes:${first8})`);
  }

  let out: any;
  let lastErr: any;
  // Try float parse first, then half
  const attempts = [FLOAT_COMPONENT, HALF_COMPONENT, undefined];
  for (const t of attempts) {
    try {
      out = (parseExr as any)(buf, t);
      if (out) break;
    } catch (e) {
      lastErr = e;
      out = undefined;
    }
  }
  if (!out) throw new Error(`EXR parse failed: ${(lastErr as any)?.message || lastErr}`);
  if (!out.data || !out.width || !out.height) throw new Error('parse-exr returned invalid shape');
  // NOTE: parse-exr returns planar channel data (all R, then all G, then all B, etc.).
  // We must interleave into RGBA for GPU upload.
  const width = out.width as number;
  const height = out.height as number;
  const raw = out.data as Float32Array | Uint16Array;
  const channelNames: string[] = (out as any).channels || (out as any).channelNames || [];
  const channelCountGuess =
    channelNames.length ||
    (() => {
      const px = width * height;
      const c = raw.length % px === 0 ? raw.length / px : 0;
      if (c >= 1 && c <= 4) return c;
      return 3; // sane default
    })();
  // Convert half → float if needed (planar still)
  let planarF32: Float32Array;
  if (raw instanceof Float32Array) planarF32 = raw;
  else if (raw instanceof Uint16Array) {
    planarF32 = new Float32Array(raw.length);
    for (let i = 0; i < raw.length; i++) planarF32[i] = halfToFloat(raw[i]!);
  } else throw new Error('Unsupported EXR channel buffer type');

  const pixels = width * height;
  const planes = channelCountGuess;
  const expectedLen = pixels * planes;
  let interleaved = new Float32Array(pixels * 4); // always RGBA
  if (planarF32.length === expectedLen) {
    // Treat as planar
    const planeStride = pixels;
    // Map channel indices: try to find R,G,B,A by name else assume RGB(A)
    const nameToIndex: Record<string, number> = {};
    channelNames.forEach((n, i) => (nameToIndex[n.toLowerCase()] = i));
    const rI = nameToIndex['r'] ?? 0;
    const gI = nameToIndex['g'] ?? (planes > 1 ? 1 : 0);
    const bI = nameToIndex['b'] ?? (planes > 2 ? 2 : gI);
    const aI = nameToIndex['a'];
    for (let p = 0; p < pixels; p++) {
      const o = p * 4;
      interleaved[o] = planarF32[rI * planeStride + p]!;
      interleaved[o + 1] =
        planes > 1 ? planarF32[gI * planeStride + p]! : planarF32[rI * planeStride + p]!;
      interleaved[o + 2] = planes > 2 ? planarF32[bI * planeStride + p]! : interleaved[o + 1]!;
      interleaved[o + 3] = aI !== undefined && aI < planes ? planarF32[aI * planeStride + p]! : 1.0;
    }
  } else if (planarF32.length === pixels * 3) {
    // Ambiguous but treat as already interleaved RGB (fallback) + synth A
    interleaved = new Float32Array(pixels * 4);
    for (let p = 0, q = 0; p < planarF32.length; p += 3, q += 4) {
      interleaved[q] = planarF32[p]!;
      interleaved[q + 1] = planarF32[p + 1]!;
      interleaved[q + 2] = planarF32[p + 2]!;
      interleaved[q + 3] = 1.0;
    }
  } else if (planarF32.length === pixels) {
    for (let i = 0, q = 0; i < pixels; i++, q += 4) {
      const v = planarF32[i]!;
      interleaved[q] = interleaved[q + 1] = interleaved[q + 2] = v;
      interleaved[q + 3] = 1.0;
    }
  } else if (planarF32.length === pixels * 4) {
    // Already interleaved RGBA
    interleaved = planarF32.slice();
  } else {
    throw new Error(
      `Unexpected EXR data length=${planarF32.length} (w*h=${pixels}, planesGuess=${planes})`
    );
  }

  // Optional debug hook
  if ((globalThis as any).__TESSELARITY_DEBUG_EXR) {
    const dbg = {
      width,
      height,
      channelNames,
      planesGuess: planes,
      rawLength: planarF32.length,
      sampleR: interleaved[0],
      sampleG: interleaved[1],
      sampleB: interleaved[2],
    };
    console.log('[exr] debug', dbg);
    (globalThis as any).__tesselarity_lastEXRDebug = dbg;
  }
  return { width, height, data: interleaved };
}

export async function fetchAndDecodeEXR(url: string, signal?: AbortSignal): Promise<FloatRGBA> {
  const res = await fetch(url, { mode: 'cors', credentials: 'omit', signal });
  if (!res.ok) throw new Error(`EXR fetch failed: ${res.status} ${res.statusText}`);
  const buf = await res.arrayBuffer();
  return parseBufferToFloatRGBA(buf);
}

export function decodeEXRBuffer(buf: ArrayBuffer): FloatRGBA {
  return parseBufferToFloatRGBA(buf);
}

function halfToFloat(h: number): number {
  const s = (h & 0x8000) >> 15;
  const e = (h & 0x7c00) >> 10;
  const f = h & 0x03ff;
  if (e === 0) {
    if (f === 0) return s ? -0 : 0;
    return (s ? -1 : 1) * (f / 0x400) * Math.pow(2, -14);
  } else if (e === 0x1f) {
    return f ? NaN : s ? -Infinity : Infinity;
  }
  return (s ? -1 : 1) * (1 + f / 0x400) * Math.pow(2, e - 15);
}

// Convert float32 to float16 (for GPU upload if choosing rgba16float texture)
function floatToHalf(val: number): number {
  const f32 = new Float32Array(1);
  const u32 = new Uint32Array(f32.buffer);
  f32[0] = val;
  const x = u32[0]!;
  let sign = (x >> 16) & 0x8000;
  let mant = (x & 0x007fffff) | 0x00800000;
  let exp = ((x >> 23) & 0xff) - 127 + 15;
  if (exp <= 0) {
    if (exp < -10) return sign;
    mant = (mant | 0x00800000) >> (1 - exp);
    return sign | (mant >> 13);
  } else if (exp === 0xff - (127 - 15)) {
    if (mant === 0x00800000) return sign | 0x7c00;
    return sign | 0x7c00 | (mant >> 13);
  } else if (exp > 0x1f) {
    return sign | 0x7c00;
  }
  return sign | (exp << 10) | (mant >> 13);
}

export function createFloatTexture(
  device: GPUDevice,
  img: FloatRGBA,
  opts?: { force32f?: boolean }
) {
  const { width, height, data } = img;
  const force32f = opts?.force32f || (globalThis as any).__TESSELARITY_FORCE_RGBA32F;
  const format: GPUTextureFormat = force32f ? 'rgba32float' : 'rgba16float';
  // Prefer real constants; fallback to spec bit values
  const gtu: any = (globalThis as any).GPUTextureUsage || {};
  const TB = gtu.TEXTURE_BINDING ?? 0x04;
  const CD = gtu.COPY_DST ?? 0x02;
  const usage = TB | CD;
  const tex = device.createTexture({
    size: { width, height, depthOrArrayLayers: 1 },
    format,
    usage,
    label: force32f ? 'env-exr-texture-rgba32f' : 'env-exr-texture',
  });
  if (force32f) {
    device.queue.writeTexture(
      { texture: tex },
      data,
      { bytesPerRow: width * 4 * 4, rowsPerImage: height },
      { width, height, depthOrArrayLayers: 1 }
    );
  } else {
    const f16 = new Uint16Array(width * height * 4);
    for (let i = 0; i < data.length; i++) f16[i] = floatToHalf(data[i]!);
    device.queue.writeTexture(
      { texture: tex },
      f16,
      { bytesPerRow: width * 4 * 2, rowsPerImage: height },
      { width, height, depthOrArrayLayers: 1 }
    );
  }
  return { texture: tex, view: tex.createView(), width, height, format };
}
