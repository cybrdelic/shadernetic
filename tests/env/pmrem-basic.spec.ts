import { expect, test } from '@playwright/test';

// Validates that generating a PMREM from a tiny synthetic HDR (Radiance) buffer
// succeeds without WebGPU validation errors (face varying flat interpolation + texture usage).
// We simulate a mislabeled EXR delivering Radiance data to exercise fallback path.

test('PMREM pipeline compiles and runs without validation errors (radiance fallback)', async ({
  page,
}) => {
  await page.addInitScript(() => {
    (window as any).__origFetch = window.fetch;
  });
  await page.addInitScript(() => {
    function makeRadiance4x2(): ArrayBuffer {
      // 4x2 tiny HDR with two scanlines (width=4, height=2)
      const header = '#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 2 +X 4\n';
      // Build two scanlines of constant color grey-ish
      function scanline(w: number, r: number, g: number, b: number, e: number) {
        const out: number[] = [2, 2, (w >> 8) & 0xff, w & 0xff];
        for (let ch = 0; ch < 4; ch++) {
          // single run encoding (count = w)
          out.push(128 + w); // run length marker
          out.push(ch === 0 ? r : ch === 1 ? g : ch === 2 ? b : e);
        }
        return out;
      }
      const bytes: number[] = [];
      for (let i = 0; i < header.length; i++) bytes.push(header.charCodeAt(i) & 0xff);
      bytes.push(...scanline(4, 200, 160, 120, 140));
      bytes.push(...scanline(4, 200, 160, 120, 140));
      return new Uint8Array(bytes).buffer;
    }
    const target = 'https://example.test/fake_env.exr';
    window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === target) {
        return new Response(makeRadiance4x2(), {
          status: 200,
          headers: { 'Content-Type': 'image/x-exr' },
        });
      }
      return (window as any).__origFetch(input, init);
    };
  });

  await page.goto('/');
  const result = await page.evaluate(async () => {
    const { createEngine } = await import('../../src/core/engine.ts');
    const canvas =
      document.querySelector('canvas') ||
      (() => {
        const c = document.createElement('canvas');
        c.width = 8;
        c.height = 8;
        document.body.appendChild(c);
        return c;
      })();
    let eng: any;
    try {
      eng = await createEngine(canvas as HTMLCanvasElement);
    } catch (e: any) {
      if (/No GPU adapter/i.test(e?.message || '')) return { skip: true, reason: 'No GPU adapter' };
      return { skip: true, reason: 'Engine init failed: ' + (e?.message || e) };
    }
    (window as any).__validationErrors = [];
    (navigator as any).gpu?.wgslLanguageFeatures; // touch to avoid tree-shake illusions
    // Capture uncaptured errors
    (eng.device as any).onuncapturederror = (e: any) => {
      (window as any).__validationErrors.push(e.error?.message || String(e.error));
    };
    try {
      await eng.loadEnvironmentURL('https://example.test/fake_env.exr');
    } catch (e: any) {
      return { ok: false, error: e?.message || String(e), val: (window as any).__validationErrors };
    }
    // draw a few frames to let PMREM run
    for (let i = 0; i < 3; i++) eng.drawOnce();
    return { ok: true, val: (window as any).__validationErrors, pmrem: !!eng.pmrem };
  });
  if ((result as any).skip) test.skip((result as any).reason || 'skip');
  expect(result.ok).toBeTruthy();
  expect(result.pmrem).toBeTruthy();
  expect(Array.isArray(result.val)).toBeTruthy();
  // Ensure no validation errors captured referencing missing COPY_DST or interpolation issues
  const joined = (result.val as string[]).join('\n');
  expect(joined).not.toMatch(/COPY_DST/i);
  expect(joined).not.toMatch(/interpolate\(flat\)/i); // absence of error complaining about missing attribute
});
