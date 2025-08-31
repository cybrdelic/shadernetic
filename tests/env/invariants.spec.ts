import { expect, test } from '@playwright/test';

test('sniffFormat identifies EXR magic', async ({ page }) => {
  await page.goto('/');
  const res = await page.evaluate(() => {
    return import('../../src/env/Decoder.ts').then((m) => {
      const magic = new Uint8Array([0x76, 0x2f, 0x31, 0x01]); // 20000630 LE
      const buf = magic.buffer.slice(0);
      return m.sniffFormat(buf);
    });
  });
  expect(res).toBe('exr');
});

test('canvas backing store matches CSS * DPR after engine start', async ({ page }) => {
  await page.goto('/');
  const dims = await page.evaluate(() => {
    const c = document.querySelector('canvas');
    if (!c) return null;
    return {
      cssW: c.clientWidth,
      cssH: c.clientHeight,
      w: c.width,
      h: c.height,
      dpr: window.devicePixelRatio,
    };
  });
  if (!dims) {
    expect(dims, 'canvas element should exist').not.toBeNull();
    return;
  }
  expect(dims!.w).toBe(Math.floor(dims!.cssW * dims!.dpr));
  expect(dims!.h).toBe(Math.floor(dims!.cssH * dims!.dpr));
});

test('TextureFactory env textures carry COPY_DST usage', async ({ page }) => {
  await page.goto('/');
  const ok = await page.evaluate(async () => {
    const { createEngine } = await import('../../src/core/engine.ts');
    const canvas = document.querySelector('canvas') as HTMLCanvasElement;
    const eng = await createEngine(canvas);
    // intercept creation by loading a tiny data URI PNG
    // Use 1x1 white PNG
    const url =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR4nGNgYAAAAAMAASsJTYQAAAAASUVORK5CYII=';
    await eng.loadEnvironmentURL(url);
    const meta: any = (window as any).__tesselarity_lastEnvTex;
    if (!meta) return false;
    const COPY_DST = 0x02; // spec value
    return (meta.usage & COPY_DST) !== 0;
  });
  expect(ok).toBeTruthy();
});
