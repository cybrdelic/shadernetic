#!/usr/bin/env node
// Deterministic, integrity-verifying PolyHaven EXR fetcher.
// Replaces ad‑hoc static URL guessing with: policy -> selection -> download -> verify -> cache -> fixture.
import crypto from 'node:crypto';
import fsp from 'node:fs/promises';
import https from 'node:https';
import path from 'node:path';

const DIRECT_URL = env('POLYHAVEN_HDRI_URL');
const EXPLICIT_SLUG = env('POLYHAVEN_HDRI_SLUG')?.toLowerCase();
const PREF_RES = (env('POLYHAVEN_PREF_RES') || '1k,2k,4k')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const ALLOW_LDR = env('POLYHAVEN_ALLOW_LDR') === '1';
const TIMEOUT = parseInt(env('POLYHAVEN_TIMEOUT_MS') || '12000', 10);
const CI_INDEX = seededIndex();
const API = 'https://api.polyhaven.com';
const UA = 'tessellarity-fetch/1.0 (+https://github.com)';
const FIXTURE_DIR = path.resolve('tests/fixtures');
const FIXTURE_PATH = path.join(FIXTURE_DIR, 'polyhaven-small.exr');
const CACHE_DIR = path.resolve('.cache/polyhaven');
const BUNDLED = path.resolve('vendor/exr/GrayRamps.exr'); // optional to add

await ensureDirs([FIXTURE_DIR, CACHE_DIR]);
logPolicy();

try {
  const ok = await orchestrate();
  if (!ok) await fallbackNote('No suitable EXR/HDR asset.');
} catch (e) {
  console.warn('[fetch] fatal', e.message || e);
  if (!(await tryBundledOrCache())) await fallbackNote('All attempts (network+cache) failed.');
}

async function orchestrate() {
  if (DIRECT_URL) return await fetchAndMaterialize({ url: DIRECT_URL, expect: true });
  const slug = EXPLICIT_SLUG || (await pickSlug());
  if (!slug) return false;
  console.log('[fetch] slug:', slug);
  const files = await jget(`${API}/files/${slug}`);
  const hdri = files.hdri || files.hdris;
  if (!hdri) return false;
  const choice = choose(hdri);
  if (!choice) return false;
  console.log(
    '[fetch] choice',
    choice.res,
    choice.format,
    'url=',
    choice.url,
    'md5=',
    choice.md5 || 'n/a'
  );
  return await fetchAndMaterialize({
    url: choice.url,
    md5: choice.md5,
    expect: /\.(exr|hdr)$/i.test(choice.url),
  });
}

function choose(h) {
  for (const r of PREF_RES) {
    const node = h[r];
    if (!node) continue;
    const exr = node.exr || node.EXR;
    if (exr?.url) return { res: r, format: 'exr', ...exr };
    const hdr = node.hdr || node.HDR;
    if (hdr?.url) return { res: r, format: 'hdr', ...hdr };
  }
  if (ALLOW_LDR) {
    for (const r of PREF_RES) {
      const node = h[r];
      if (!node) continue;
      const jpg = node.jpg || node.jpeg || node.JPG || node.JPEG;
      if (jpg?.url) return { res: r, format: 'jpg', ...jpg };
    }
  }
  return null;
}

async function pickSlug() {
  const assets = await jget(`${API}/assets?type=hdris`);
  const slugs = Object.keys(assets).sort();
  if (!slugs.length) return null;
  return slugs[CI_INDEX % slugs.length];
}

async function fetchAndMaterialize({ url, md5, expect }) {
  if (md5) {
    const cached = path.join(CACHE_DIR, `${md5}.exr`);
    if (await exists(cached)) {
      console.log('[cache] hit', md5);
      await copyToFixture(cached);
      return true;
    }
  }
  const buf = await download(url);
  if (buf.length < 256) throw new Error('download too small');
  if (md5) {
    const got = hash(buf);
    if (got !== md5) throw new Error(`md5 mismatch expected ${md5} got ${got}`);
  } else if (expect && !looksLikeExrHdr(buf)) {
    console.warn('[warn] file magic does not look like EXR/HDR');
  }
  if (md5) {
    const cacheFile = path.join(CACHE_DIR, `${md5}.exr`);
    await fsp.writeFile(cacheFile, buf);
    await copyToFixture(cacheFile);
  } else {
    await fsp.writeFile(FIXTURE_PATH, buf);
  }
  console.log('[fetch] fixture saved', FIXTURE_PATH, buf.length, 'bytes');
  return true;
}

function looksLikeExrHdr(buf) {
  if (buf.length < 10) return false;
  const magic = buf.readUInt32LE(0);
  if (magic === 20000630) return true;
  const s = buf.slice(0, 9).toString('ascii');
  return s.startsWith('#?RADIANCE');
}

async function copyToFixture(src) {
  await fsp.copyFile(src, FIXTURE_PATH);
}

async function tryBundledOrCache() {
  if (await exists(FIXTURE_PATH)) {
    console.log('[fallback] existing fixture');
    return true;
  }
  if (await exists(BUNDLED)) {
    await copyToFixture(BUNDLED);
    console.log('[fallback] bundled');
    return true;
  }
  const list = await safeReaddir(CACHE_DIR);
  const exr = list.filter((f) => f.endsWith('.exr'));
  if (exr.length) {
    exr.sort();
    await copyToFixture(path.join(CACHE_DIR, exr[0]));
    console.log('[fallback] cache pick', exr[0]);
    return true;
  }
  return false;
}

async function fallbackNote(reason) {
  console.warn('[fetch] NOTE', reason);
  await fsp.writeFile(
    path.join(FIXTURE_DIR, 'README-exr-fixture.txt'),
    `No EXR fixture. Reason: ${reason}\nPlace a small EXR at tests/fixtures/polyhaven-small.exr to enable env tests.`
  );
  process.exit(0);
}

function download(u) {
  return new Promise((resolve, reject) => {
    const attempt = (tries, delay) => {
      let aborted = false;
      const req = https.get(u, { headers: { 'User-Agent': UA } }, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          u = res.headers.location;
          req.destroy();
          return attempt(tries, delay);
        }
        if (res.statusCode && res.statusCode >= 400) {
          if (res.statusCode >= 500 && tries > 0) {
            collect(res, () => setTimeout(() => attempt(tries - 1, delay * 2), delay));
            return;
          }
          return reject(new Error('HTTP ' + res.statusCode));
        }
        collect(res, (buf) => resolve(buf));
      });
      req.setTimeout(TIMEOUT, () => {
        aborted = true;
        req.destroy(new Error('timeout'));
      });
      req.on('error', (err) => {
        if (tries > 0 && !aborted) setTimeout(() => attempt(tries - 1, delay * 2), delay);
        else reject(err);
      });
    };
    attempt(2, 500);
  });
}
function collect(stream, cb) {
  const chunks = [];
  stream.on('data', (c) => chunks.push(c));
  stream.on('end', () => cb(Buffer.concat(chunks)));
}
function hash(b) {
  return crypto.createHash('md5').update(b).digest('hex');
}
async function jget(u) {
  const raw = await download(u);
  return JSON.parse(raw.toString('utf8'));
}
async function ensureDirs(ds) {
  await Promise.all(ds.map((d) => fsp.mkdir(d, { recursive: true })));
}
function env(k) {
  return process.env[k];
}
async function exists(p) {
  try {
    await fsp.access(p);
    return true;
  } catch {
    return false;
  }
}
async function safeReaddir(d) {
  try {
    return await fsp.readdir(d);
  } catch {
    return [];
  }
}
function seededIndex() {
  const s = env('CI_RUN_NUMBER') || env('GITHUB_RUN_NUMBER') || '0';
  const n = parseInt(s, 10);
  return Number.isFinite(n) ? Math.max(0, n) : 0;
}
function logPolicy() {
  console.log('[policy]', {
    direct: !!DIRECT_URL,
    slug: EXPLICIT_SLUG || null,
    pref: PREF_RES,
    allowLdr: ALLOW_LDR,
    ciIndex: CI_INDEX,
  });
}
