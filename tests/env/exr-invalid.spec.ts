import { expect, test } from '@playwright/test';

// Intentionally invalid (wrong magic) tiny buffer (not OpenEXR)
const INVALID_EXR_BASE64 = 'AAAAAAABAAECAwQFBgcICQoLDA0ODw==';

function b64ToArrayBuffer(b64: string): ArrayBuffer {
  const bin = atob(b64);
  const u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i) & 0xff;
  return u8.buffer;
}

test('EXR decoder rejects invalid magic with diagnostics', async ({ page }) => {
  await page.goto('/');
  const result = await page.evaluate(async (b64) => {
    const { decodeEXRBuffer } = await import('../../src/integrations/polyhaven/ExrDecoder.ts');
    try {
      const buf = (function (b: string) {
        const bin = atob(b);
        const u = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i) & 0xff;
        return u.buffer;
      })(b64);
      decodeEXRBuffer(buf);
      return { ok: true };
    } catch (e: any) {
      return { ok: false, msg: e?.message || String(e) };
    }
  }, INVALID_EXR_BASE64);
  expect(result.ok).toBeFalsy();
  expect(result.msg).toMatch(/not openexr magic/i);
});
