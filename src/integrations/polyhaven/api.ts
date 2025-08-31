/**
 * Poly Haven API lightweight client.
 * Only what we need for browsing HDRI assets and fetching thumbnail + EXR URLs.
 * Docs: https://api.polyhaven.com
 */

export type PolyHavenAssetKind = 'hdris' | 'textures' | 'models';

export interface PolyHavenAssetIndexEntry {
  name: string; // slug id
  category?: string[]; // categories/tags
  tags?: string[];
  type: PolyHavenAssetKind; // normalized textual kind
  // we may enrich with thumbnails later
}

export interface PolyHavenHDRIDetailFileVariant {
  size: number; // file size bytes
  width?: number; // for hdris
  height?: number;
  url: string; // direct download URL
  hash?: string; // md5/sha1 (depending on API)
}

export interface PolyHavenHDRIDetail {
  name: string;
  type: 'hdris';
  tags: string[];
  categories: string[];
  authors?: Record<string, { name: string }>;
  files: Record<string, PolyHavenHDRIDetailFileVariant>; // key = resolution (e.g. '1k','2k','4k','8k')
  /** Optional map of tonemapped (LDR) variants by resolution (jpg/png). */
  tonemapped?: Record<string, PolyHavenHDRIDetailFileVariant>;
  thumbnail?: string; // small/medium preview (best-effort)
  thumbLarge?: string; // larger preview if API provides (optional)
}

export interface PolyHavenClientOptions {
  userAgent: string; // Required per ToS
  baseUrl?: string; // override for testing
  fetchImpl?: typeof fetch; // DI for tests
  cacheTtlMs?: number; // default 10m
}

type CacheEntry<T> = { t: number; v: T };

export class PolyHavenClient {
  private ua: string;
  private base: string;
  private f: typeof fetch;
  private ttl: number;
  private idxCache: CacheEntry<Record<string, PolyHavenAssetIndexEntry>> | null = null;
  private detailCache = new Map<string, CacheEntry<PolyHavenHDRIDetail>>();

  constructor(opts: PolyHavenClientOptions) {
    this.ua = opts.userAgent;
    this.base = opts.baseUrl || 'https://api.polyhaven.com';
    this.f = opts.fetchImpl || fetch.bind(globalThis);
    this.ttl = opts.cacheTtlMs ?? 10 * 60 * 1000;
  }

  private expired<T>(c: CacheEntry<T> | null) {
    return !c || performance.now() - c.t > this.ttl;
  }

  private async getJson<T>(path: string): Promise<T> {
    const r = await this.f(this.base + path, { headers: { 'User-Agent': this.ua } });
    if (!r.ok) throw new Error(`PolyHaven API ${path} failed ${r.status}`);
    return (await r.json()) as T;
  }

  /** Fetch global asset index (all kinds). We filter to hdris client-side. */
  async listIndex(): Promise<Record<string, PolyHavenAssetIndexEntry>> {
    if (!this.expired(this.idxCache)) return this.idxCache!.v;
    // /assets returns ALL assets with a numeric type code.
    // We normalize numeric codes -> textual kinds using known ordering from /types
    // (current API order: ["hdris","textures","models"]). If order changes, we could
    // dynamically fetch /types; keeping static map for now (fast, low overhead).
    const typeMap = ['hdris', 'textures', 'models'] as PolyHavenAssetKind[];
    const data = await this.getJson<Record<string, any>>('/assets');
    const mapped: Record<string, PolyHavenAssetIndexEntry> = {};
    for (const [name, meta] of Object.entries(data)) {
      let kind: PolyHavenAssetKind = 'hdris';
      if (typeof meta.type === 'number' && typeMap[meta.type]) {
        kind = typeMap[meta.type]!;
      } else if (typeof meta.type === 'string') {
        // In case API already returns textual (future proof)
        const lower = meta.type.toLowerCase();
        if (lower.startsWith('hdr')) kind = 'hdris';
        else if (lower.startsWith('tex')) kind = 'textures';
        else if (lower.startsWith('mod')) kind = 'models';
      }
      mapped[name] = {
        name,
        type: kind,
        category: meta.categories,
        tags: meta.tags,
      } as PolyHavenAssetIndexEntry;
    }
    this.idxCache = { t: performance.now(), v: mapped };
    return mapped;
  }

  /** Fetch HDRI detail (files map includes resolutions). */
  async getHDRIDetail(name: string): Promise<PolyHavenHDRIDetail> {
    const key = `hdri:${name}`;
    const cached = this.detailCache.get(key);
    if (cached && !this.expired(cached)) return cached.v;
    // PolyHaven slugs are lowercase. Use /info for metadata and /files for variants.
    const slug = name.toLowerCase();
    const data = await this.getJson<any>(`/files/${slug}`);
    const meta = await this.getJson<any>(`/info/${slug}`);
    // Build HDRI detail shape focusing on files variants that are exr/hdr
    const files: Record<string, PolyHavenHDRIDetailFileVariant> = {};
    // Real structure example for HDRI in /files/{id}:
    // { "hdri": { "1k": { "exr": {url,size,md5}, "hdr": {...} }, "2k": {...} }, "tonemapped": {...}, ... }
    const hdriNode = (data as any).hdri || (data as any).hdris; // defensive alias
    if (hdriNode && typeof hdriNode === 'object') {
      for (const [res, formats] of Object.entries<any>(hdriNode)) {
        if (!formats || typeof formats !== 'object') continue;
        // Prefer EXR over HDR if both exist
        const exr = formats.exr || formats.EXR;
        const hdr = formats.hdr || formats.HDR;
        const chosen = exr || hdr;
        if (chosen?.url && (chosen.url.endsWith('.exr') || chosen.url.endsWith('.hdr'))) {
          files[res] = {
            size: chosen.size,
            width: chosen.width,
            height: chosen.height,
            url: chosen.url,
            hash: chosen.md5 || chosen.hash,
          };
        }
      }
    }
    // Tonemapped (LDR) variants if present (jpg/png). API structure: data.tonemapped[res].jpg
    let tonemapped: Record<string, PolyHavenHDRIDetailFileVariant> | undefined;
    const toneNode = (data as any).tonemapped;
    if (toneNode && typeof toneNode === 'object') {
      tonemapped = {};
      for (const [res, fmts] of Object.entries<any>(toneNode)) {
        if (!fmts || typeof fmts !== 'object') continue;
        // Pick first image-like entry (jpg/png/webp) preferring jpg → png → webp
        const order = ['jpg', 'jpeg', 'png', 'webp'];
        let chosen: any = null;
        for (const key of order) {
          const cand = fmts[key] || fmts[key.toUpperCase()];
          if (cand?.url && /\.(jpe?g|png|webp)$/i.test(cand.url)) {
            chosen = cand;
            break;
          }
        }
        // Some API snapshots may inline url at root (fmts.url)
        if (!chosen && fmts.url && /\.(jpe?g|png|webp)$/i.test(fmts.url)) chosen = fmts;
        if (chosen?.url) {
          tonemapped[res] = {
            size: chosen.size || 0,
            width: chosen.width,
            height: chosen.height,
            url: chosen.url,
            hash: chosen.md5 || chosen.hash,
          };
        }
      }
      if (Object.keys(tonemapped).length === 0) tonemapped = undefined;
    }
    // Thumbnail key variability: PolyHaven has historically exposed several *possible* keys.
    // We defensively scan meta for anything resembling a thumbnail to avoid silent UI blanks.
    const thumbKeyCandidates = [
      'thumbnail_url', // primary in current API
      'thumb_hd',
      'thumb_large',
      'thumb',
      'thumb_small',
      'thumbnail',
      'preview_hd',
      'preview',
      'preview_small',
      'small_thumb',
      'small_thumbnail',
    ];
    const allMetaKeys = Object.keys(meta || {});
    let thumbnail: string | undefined;
    for (const k of thumbKeyCandidates) {
      const v = meta?.[k];
      if (typeof v === 'string' && v.startsWith('http')) {
        thumbnail = v;
        break;
      }
    }
    // If still no thumbnail, attempt heuristic: look for first key containing 'thumb' with a URL string value.
    if (!thumbnail) {
      for (const k of allMetaKeys) {
        if (k.includes('thumb') || k.includes('preview')) {
          const v = meta[k];
          if (typeof v === 'string' && v.startsWith('http')) {
            thumbnail = v;
            break;
          }
        }
      }
    }
    // Prefer a higher-res large thumbnail when available: choose best among hd/large/base.
    let thumbLarge: string | undefined = undefined;
    const largePrefs = ['thumb_hd', 'thumb_large', 'preview_hd', 'thumbnail_url'];
    for (const k of largePrefs) {
      const v = meta?.[k];
      if (typeof v === 'string' && v.startsWith('http')) {
        thumbLarge = v;
        break;
      }
    }
    if (!thumbLarge) thumbLarge = thumbnail; // fallback
    if (!thumbnail && thumbLarge) thumbnail = thumbLarge;

    if (!thumbnail) {
      // Surface a debug log *once per asset* so dev tools show why preview absent.
      // (Avoid remote logging spam; use console.debug locally.)
      // eslint-disable-next-line no-console
      console.debug('[polyhaven] No thumbnail keys matched for', name, 'meta keys:', allMetaKeys);
    }
    const detail: PolyHavenHDRIDetail = {
      name,
      type: 'hdris',
      tags: meta?.tags || [],
      categories: meta?.categories || [],
      authors: meta?.authors,
      files,
      tonemapped,
      thumbnail,
      thumbLarge,
    };
    this.detailCache.set(key, { t: performance.now(), v: detail });
    return detail;
  }

  /** Convenience list of HDRI slugs sorted alphabetically. */
  async listHDRINames(): Promise<string[]> {
    const idx = await this.listIndex();
    const names = Object.values(idx)
      .filter((e) => e.type === 'hdris')
      .map((e) => e.name)
      .sort();
    // eslint-disable-next-line no-console
    console.debug('[polyhaven] HDRI name count:', names.length);
    return names;
  }
}

// Singleton helper (optional lazy) for quick integration usage.
let _client: PolyHavenClient | null = null;
export function polyHavenClient() {
  if (!_client) _client = new PolyHavenClient({ userAgent: 'tesselarity-dev/0.1' });
  return _client;
}
