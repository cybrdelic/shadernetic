import { expect, test } from '@playwright/test';

// Reproduces the runtime log case where a PolyHaven *.exr URL actually returns a Radiance HDR (#?RADIANCE) file.
// We intercept fetch for a specific EXR URL and return a tiny 1x1 Radiance buffer.
// Expect the EXR decoder to reject with the magic number error showing the '#?RA' bytes.

test('mislabeled Radiance HDR served as .exr yields EXR magic failure (decoder direct)', async ({
  page,
}) => {
  await page.addInitScript(() => {
    (window as any).__origFetch = window.fetch;
  });
  await page.addInitScript(() => {
    const target = 'https://dl.polyhaven.org/file/ph-assets/HDRIs/exr/1k/abandoned_church_1k.exr';
    function makeRadiance1x1(): ArrayBuffer {
      const header = '#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 1 +X 1\n';
      const hdrBytes = new Uint8Array(header.length + 4);
      for (let i = 0; i < header.length; i++) hdrBytes[i] = header.charCodeAt(i) & 0xff;
      // 1 pixel RGBe (white-ish) – not decoded by EXR path anyway.
      hdrBytes.set([0xff, 0xff, 0xff, 0xff], header.length);
      return hdrBytes.buffer;
    }
    window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === target) {
        const buf = makeRadiance1x1();
        return new Response(buf, { status: 200, headers: { 'Content-Type': 'image/x-exr' } });
      }
      return (window as any).__origFetch(input, init);
    };
  });

  await page.goto('/');
  const outcome = await page.evaluate(async () => {
    const { fetchAndDecodeEXR } = await import('../../src/integrations/polyhaven/ExrDecoder.ts');
    try {
      await fetchAndDecodeEXR(
        'https://dl.polyhaven.org/file/ph-assets/HDRIs/exr/1k/abandoned_church_1k.exr'
      );
      return { ok: true };
    } catch (e: any) {
      return { ok: false, msg: e?.message || String(e) };
    }
  });
  expect(outcome.ok).toBeFalsy();
  expect(outcome.msg).toMatch(/Not OpenEXR magic/i);
  // Ensure the reported first bytes include the Radiance header signature (#?RA ...)
  expect(outcome.msg).toMatch(/23 3f 52 41/i); // '#?RA'
});

test('mislabeled Radiance HDR via engine.loadEnvironmentURL falls back to HDR decode', async ({
  page,
}) => {
  await page.addInitScript(() => {
    (window as any).__origFetch = window.fetch;
  });
  await page.addInitScript(() => {
    const target = 'https://dl.polyhaven.org/file/ph-assets/HDRIs/exr/1k/abandoned_church_1k.exr';
    function makeRadiance1x1(): ArrayBuffer {
      const header = '#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 1 +X 1\n';
      const hdrBytes = new Uint8Array(header.length + 4);
      for (let i = 0; i < header.length; i++) hdrBytes[i] = header.charCodeAt(i) & 0xff;
      hdrBytes.set([0xff, 0xff, 0xff, 0xff], header.length);
      return hdrBytes.buffer;
    }
    window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === target)
        return new Response(makeRadiance1x1(), {
          status: 200,
          headers: { 'Content-Type': 'image/x-exr' },
        });
      return (window as any).__origFetch(input, init);
    };
  });
  await page.goto('/');
  const res = await page.evaluate(async () => {
    const { createEngine } = await import('../../src/core/engine.ts');
    const canvas =
      document.querySelector('canvas') ||
      (() => {
        const c = document.createElement('canvas');
        c.width = 4;
        c.height = 4;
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
    try {
      await eng.loadEnvironmentURL(
        'https://dl.polyhaven.org/file/ph-assets/HDRIs/exr/1k/abandoned_church_1k.exr'
      );
      return { ok: true };
    } catch (e: any) {
      return {
        ok: false,
        msg: e?.message || String(e),
        magic: (window as any).__tesselarity_lastEXRMagic,
        head: (window as any).__tesselarity_lastEXRHead,
      };
    }
  });
  if ((res as any).skip) test.skip((res as any).reason || 'skip');
  expect(res.ok).toBeTruthy();
});
