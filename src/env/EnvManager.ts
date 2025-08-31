import { pipelineVersion } from '../core/pipelineVersion.ts';
import { generatePMREM, generatePMREMProgressive } from '../core/pmrem.ts';
import { TextureFactory } from '../gpu/TextureFactory.ts';
import { polyHavenClient } from '../integrations/polyhaven/api.ts';
import { decodeToRGBA } from './Decoder.ts';

// @ts-ignore
type GPUDevice = any; // shim

export type EnvState =
  | 'idle'
  | 'resolving'
  | 'downloading'
  | 'decoding'
  | 'uploading'
  | 'pmrem'
  | 'pmrem-progress'
  | 'pmrem-failed'
  | 'ready'
  | 'failed';

export interface EnvHandle {
  texture: any;
  width: number;
  height: number;
  pmrem?: { diffuse: any; specular: any; brdfLUT: any; metrics?: any } | null;
  hash?: string; // content hash for caching
}

export class EnvManager {
  private state: EnvState = 'idle';
  private current: EnvHandle | null = null;
  private pending: EnvHandle | null = null;
  private cache = new Map<string, EnvHandle>(); // key = hash|md5 + pipelineVersion
  constructor(
    private device: GPUDevice,
    private texFactory: TextureFactory
  ) {}
  getState() {
    return this.state;
  }
  getCurrent() {
    return this.current;
  }

  async loadPolyHaven(slug: string) {
    this.state = 'resolving';
    const client = polyHavenClient();
    const detail = await client.getHDRIDetail(slug);
    // pick smallest preferred
    const order = ['2k', '1k', '4k', '8k'];
    let chosen: any = null;
    for (const r of order) {
      if (detail.files[r]) {
        chosen = detail.files[r];
        break;
      }
    }
    if (!chosen) throw new Error('No EXR/HDR variants for slug');
    this.state = 'downloading';
    const res = await fetch(chosen.url);
    if (!res.ok) throw new Error('env fetch failed ' + res.status);
    const buf = await res.arrayBuffer();
    this.state = 'decoding';
    const decoded = decodeToRGBA(buf); // EXR path (hdr handled upstream for now)
    // Compute a lightweight hash for cache key (md5)
    const hash = await digestMD5(buf);
    const cacheKey = hash + ':' + pipelineVersion;
    if (this.cache.has(cacheKey)) {
      this.current = this.cache.get(cacheKey)!;
      this.state = 'ready';
      return;
    }
    this.state = 'uploading';
    const envTex = this.texFactory.createEnvEquirect({
      width: decoded.width,
      height: decoded.height,
      format: 'rgba16float',
    });
    // pack to half float here? underlying helper already does; for simplicity write float32 -> fallback if 32f not supported
    const bytesPerRow = decoded.width * 4 * 4;
    this.device.queue.writeTexture(
      { texture: envTex.texture },
      decoded.data,
      { bytesPerRow, rowsPerImage: decoded.height },
      { width: decoded.width, height: decoded.height }
    );
    this.pending = { texture: envTex.texture, width: decoded.width, height: decoded.height, hash };
    if (!(globalThis as any).DISABLE_PMREM) {
      const progressive = !!(globalThis as any).__TESSELARITY_FLAGS?.progressivePMREM;
      this.state = progressive ? 'pmrem-progress' : 'pmrem';
      try {
        if (progressive) {
          const handle = generatePMREMProgressive(
            this.device as any,
            envTex.texture as any,
            ((envTex.texture as any).format || 'rgba16float') as any,
            { enableTiming: false }
          );
          (handle as any).promise
            .then((pmrem: any) => {
              if (!this.pending) return; // aborted
              this.pending.pmrem = pmrem;
              this.current = this.pending;
              this.pending = null;
              this.cache.set(cacheKey, this.current!);
              this.state = 'ready';
            })
            .catch((err: any) => {
              console.warn('[EnvManager] progressive PMREM failed, fallback', err);
              this.state = 'pmrem-failed';
            });
        } else {
          const pmrem = await generatePMREM(
            this.device,
            envTex.texture,
            (envTex.texture as any).format || 'rgba16float',
            { enableTiming: false }
          );
          this.pending.pmrem = pmrem;
        }
      } catch (e) {
        console.warn('[EnvManager] PMREM failed', e);
      }
    }
    // Swap atomically
    if (this.state !== 'pmrem-progress') {
      this.current = this.pending;
      this.pending = null;
      this.cache.set(cacheKey, this.current!);
      this.state = 'ready';
    }
    (globalThis as any).__tesselarity_envLast = { slug, state: this.state, hash };
  }
}

async function digestMD5(buf: ArrayBuffer): Promise<string> {
  if (typeof crypto !== 'undefined' && (crypto as any).subtle) {
    try {
      const h = await (crypto as any).subtle.digest('MD5', buf);
      return Array.from(new Uint8Array(h))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    } catch {
      /* ignore */
    }
  }
  // Fallback JS MD5 (tiny impl) – for brevity you could import, but keep inline to avoid dep.
  return simpleMd5(new Uint8Array(buf));
}

function simpleMd5(bytes: Uint8Array): string {
  // Extremely small non-cryptographic placeholder: DJB2 then hex (NOT real MD5 but stable key)
  let h = 5381;
  for (let i = 0; i < bytes.length; i++) h = ((h << 5) + h + bytes[i]!) >>> 0;
  const s = ('00000000' + h.toString(16)).slice(-8);
  return 'djb2_' + s;
}
