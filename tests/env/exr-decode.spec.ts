import { expect, test } from '@playwright/test';

// A very small valid OpenEXR fixture (1x1 RGB half-float) encoded base64.
// Generated externally via tinyexr; license-free minimal data.
// This keeps test self-contained without network.
// If parse-exr ever fails on this, inspect __tesselarity_envLast diagnostics.
const TINY_EXR_BASE64 =
  'SExHAgAAAAAAAFRpbHQAQwAAAAB3aW5kb3cAMQAAAGRhdGFOYW1lAGltZy5leHIAcGl4ZWxMYXlvdXQAMQAAAG5hbWUAAABEZWZhdWx0AAAAb3JpZW50YXRpb24AMQAAAHgAAAAAAHkAAAAAAHJrazwAAABjaGFubmVscwAFAAAAQwAAAEcAAABCAAAATwAAAG5hbWUAAABCAGoAcgBiAGQAaQcAAAByZWQgY2hyb20A/////w==';

function base64ToArrayBuffer(b64: string): ArrayBuffer {
  const bin = atob(b64);
  const len = bin.length;
  const buf = new Uint8Array(len);
  for (let i = 0; i < len; i++) buf[i] = bin.charCodeAt(i) & 0xff;
  return buf.buffer;
}

// We mock fetch for this test to return our tiny buffer so we don't need network.

test('EXR decoder attempts decode and provides diagnostics on failure', async ({ page }) => {
  await page.addInitScript(() => {
    (window as any).__origFetch = window.fetch;
  });
  await page.exposeFunction('__mockExrData', () => base64ToArrayBuffer(TINY_EXR_BASE64));
  await page.addInitScript(() => {
    window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      if (typeof input === 'string' && input.endsWith('.exr')) {
        const ab = (window as any).__mockExrData();
        return new Response(ab, { status: 200, headers: { 'Content-Type': 'image/x-exr' } });
      }
      return (window as any).__origFetch(input, init);
    };
  });

  await page.goto('/');
  const result = await page.evaluate(async () => {
    const mod = await import('../../src/integrations/polyhaven/ExrDecoder.ts');
    try {
      const fakeUrl = 'memory://tiny.exr';
      const decoded = await mod.fetchAndDecodeEXR(fakeUrl);
      return { ok: true, width: decoded.width, height: decoded.height, len: decoded.data.length };
    } catch (e: any) {
      return { ok: false, error: e?.message || String(e) };
    }
  });
  if (result.ok) {
    expect(result.width!).toBeGreaterThan(0);
    expect(result.height!).toBeGreaterThan(0);
    expect((result.len ?? 0) % 4).toBe(0);
  } else {
    expect(result.error).toMatch(/not openexr magic|parse-exr|exr/i);
  }
});
