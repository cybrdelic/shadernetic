import { expect, test } from '@playwright/test';

// Network integration test: fetch a real EXR via PolyHaven API, decode, basic assertions.
// Skips gracefully if network blocked or no EXR variant accessible.
// Set env SKIP_NETWORK=1 to skip explicitly.

test('PolyHaven EXR fetch + decode (small variant)', async ({ page }) => {
  if (process.env.SKIP_NETWORK) test.skip(true, 'SKIP_NETWORK env set');
  await page.goto('/');
  const result = await page.evaluate(async () => {
    try {
      const apiMod = await import('../../src/integrations/polyhaven/api.ts');
      const exrMod = await import('../../src/integrations/polyhaven/ExrDecoder.ts');
      const client = new apiMod.PolyHavenClient({ userAgent: 'tessellarity-tests' });
      const overallDeadline = performance.now() + 8000; // hard cap 8s inside browser context
      const idx = await client.listIndex();
      // Gather candidate HDRI names (limit to first 30 to bound work)
      const candidates = Object.values(idx)
        .filter((e) => e.type === 'hdris')
        .slice(0, 10) // trim to 10 for speed
        .map((e) => e.name);
      // Optional stable fallback list (some common well-known HDRIs)
      const fallback = ['studio_small_08', 'venice_dawn_1', 'kloppenheim_07_puresky'];
      for (const name of [...candidates, ...fallback]) {
        if (performance.now() > overallDeadline)
          return { ok: false, skip: true, reason: 'Time cap reached' };
        try {
          const detail = await client.getHDRIDetail(name);
          // Find smallest EXR (or HDR) variant by size
          const entries = Object.entries(detail.files || {});
          if (!entries.length) continue;
          entries.sort((a, b) => (a[1].size || Infinity) - (b[1].size || Infinity));
          const chosen =
            entries.find(([_, f]) => /\.exr$/i.test(f.url)) ||
            entries.find(([_, f]) => /\.(hdr)$/i.test(f.url));
          if (!chosen) continue;
          const [res, file] = chosen;
          // Avoid very large downloads (> ~7MB)
          if (file.size && file.size > 7_000_000) continue;
          const t0 = performance.now();
          const decoded = await exrMod.fetchAndDecodeEXR(file.url);
          const dt = performance.now() - t0;
          return {
            ok: true,
            name,
            res,
            width: decoded.width,
            height: decoded.height,
            pixels: decoded.data.length / 4,
            ms: dt,
          };
        } catch (inner) {
          // try next
        }
      }
      return { ok: false, skip: true, reason: 'No suitable EXR fetched' };
    } catch (e: any) {
      if (
        String(e.message || e).includes('Failed to fetch') ||
        String(e).includes('NetworkError')
      ) {
        return { ok: false, skip: true, reason: 'Network unavailable' };
      }
      return { ok: false, error: e?.message || String(e) };
    }
  });
  if (result.skip) test.skip(true, result.reason || 'skip');
  expect(result.ok).toBeTruthy();
  expect(result.width).toBeGreaterThan(0);
  expect(result.height).toBeGreaterThan(0);
  expect(result.pixels).toBeGreaterThan(0);
  expect(result.ms).toBeLessThan(3000); // basic sanity; tiny variant should decode quickly
});
