// Decoder wrapper: sniff + route to EXR/HDR decode, then ensure interleaved RGBA.
import { decodeEXRBuffer } from '../integrations/polyhaven/ExrDecoder.ts';

export type PixelData = { width: number; height: number; data: Float32Array };

export function sniffFormat(buf: ArrayBuffer): 'exr' | 'hdr' | 'unknown' {
  if (buf.byteLength >= 4) {
    const dv = new DataView(buf);
    if (dv.getUint32(0, true) === 20000630) return 'exr';
  }
  const head = new Uint8Array(buf.slice(0, 10));
  let ascii = '';
  for (let b of head) ascii += b >= 32 && b < 127 ? String.fromCharCode(b) : '';
  if (/^#?RADIANCE|^#\?RADIANCE/i.test(ascii)) return 'hdr';
  return 'unknown';
}

export function decodeToRGBA(buf: ArrayBuffer): PixelData {
  const kind = sniffFormat(buf);
  if (kind === 'exr') return decodeEXRBuffer(buf);
  if (kind === 'hdr') throw new Error('HDR decode not yet in Decoder wrapper (handled elsewhere)');
  throw new Error('Unknown environment format');
}
