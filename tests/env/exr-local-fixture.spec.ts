import { expect, test } from '@playwright/test';

// Uses a real PolyHaven EXR downloaded via `pnpm fetch:polyhaven`.
// If the file doesn't exist, the test is skipped (network-free determinism requires prior fetch).

async function readFileAsBase64(p: string): Promise<string> {
  const res = await fetch(p);
  if (!res.ok) throw new Error('Failed to fetch local fixture: ' + res.status + ' ' + p);
  const buf = await res.arrayBuffer();
  // convert to base64 in browser for reuse of existing decode helper flow
  let binary = '';
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]!);
  return btoa(binary);
}

test('Local PolyHaven EXR fixture decodes', async ({ page }) => {
  await page.goto('/');
  // We expose the file via dev server: add an entry in vite config if needed; for now assume tests/ is served.
  const exists = await page.evaluate(async () => {
    try {
      const r = await fetch('/tests/fixtures/polyhaven-small.exr', { method: 'HEAD' });
      return r.ok;
    } catch {
      return false;
    }
  });
  if (!exists) test.skip(true, 'polyhaven-small.exr not present; run pnpm fetch:polyhaven first');

  const stats = await page.evaluate(async () => {
    const { decodeEXRBuffer } = await import('../../src/integrations/polyhaven/ExrDecoder.ts');
    const res = await fetch('/tests/fixtures/polyhaven-small.exr');
    const buf = await res.arrayBuffer();
    const dec = decodeEXRBuffer(buf);
    // basic stats to assert plausibility
    const { width, height, data } = dec;
    let mean = 0;
    for (let i = 0; i < data.length; i++) mean += data[i]!;
    mean /= data.length;
    return { width, height, mean, pix: data.length };
  });
  expect(stats.width).toBeGreaterThan(0);
  expect(stats.height).toBeGreaterThan(0);
  expect(stats.pix).toBe(stats.width * stats.height * 4);
  expect(stats.mean).toBeGreaterThan(0); // real HDR has positive luminance
});
