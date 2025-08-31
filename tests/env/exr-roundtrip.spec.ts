import { expect, test } from '@playwright/test';

// Deterministic decode & performance using locally downloaded PolyHaven EXR fixture.
// Run `pnpm fetch:polyhaven` beforehand. Skips cleanly if file missing.

test('EXR decode deterministic and under time budget (local polyhaven-small.exr)', async ({
  page,
}) => {
  await page.goto('/');
  const present = await page.evaluate(async () => {
    try {
      const r = await fetch('/tests/fixtures/polyhaven-small.exr', { method: 'HEAD' });
      return r.ok;
    } catch {
      return false;
    }
  });
  if (!present) test.skip(true, 'polyhaven-small.exr not present; run pnpm fetch:polyhaven');

  const stats = await page.evaluate(async () => {
    const { decodeEXRBuffer } = await import('../../src/integrations/polyhaven/ExrDecoder.ts');
    const res = await fetch('/tests/fixtures/polyhaven-small.exr');
    const buf = await res.arrayBuffer();
    let firstHash = '';
    const runs = 3; // fewer runs for larger image
    const t0 = performance.now();
    for (let i = 0; i < runs; i++) {
      const dec = decodeEXRBuffer(buf);
      const { width, height, data } = dec;
      let sum = 0;
      for (let k = 0; k < data.length; k++) sum += data[k]!;
      const h = width + 'x' + height + ':' + data.length + ':' + sum.toFixed(3);
      if (i === 0) firstHash = h;
      else if (h !== firstHash) return { ok: false, reason: 'nondeterministic', firstHash, h };
    }
    const dt = performance.now() - t0;
    return { ok: true, hash: firstHash, ms: dt };
  });
  expect(stats.ok).toBeTruthy();
  // Performance budget: allow up to 500ms for multiple decodes of a moderate EXR.
  expect(stats.ms).toBeLessThan(500);
  // Hash should include WxH; we just assert pattern contains 'x' and ':' for structure.
  expect(stats.hash).toMatch(/x[0-9]+:/);
});
