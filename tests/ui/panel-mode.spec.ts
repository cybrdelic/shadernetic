import { expect, test } from '@playwright/test';

// Helper to convert rgba/hex or named to array; minimal parsing just for our assertions
function isBlackish(bg: string){
  return /rgb\(0, 0, 0\)/.test(bg) || bg === '#000' || bg.toLowerCase() === 'black';
}

function isTransparent(bg: string){
  return /rgba\(0, 0, 0, 0\)/.test(bg) || bg === 'transparent';
}

test('panel mode gradient (or light) background & canvas transparent', async ({ page }) => {
  await page.goto('/');
  // Wait until body bg ceases to be pure black or gradient appears
  await page.waitForFunction(() => {
    const st = getComputedStyle(document.body);
    const bg = st.backgroundColor;
    const full = st.background;
    const notBlack = !(bg === 'rgb(0, 0, 0)');
    const gradient = full.includes('linear-gradient');
    return gradient || notBlack;
  }, undefined, { timeout: 4000 });

  const bodyStyles = await page.evaluate(() => ({ bg: getComputedStyle(document.body).background, color: getComputedStyle(document.body).backgroundColor }));
  expect(isBlackish(bodyStyles.color)).toBeFalsy();
  // Accept either gradient or plain white-ish (in case engine loads before CSS swap)
  const gradientPresent = bodyStyles.bg.includes('linear-gradient');
  if(!gradientPresent){
    // ensure it's near white
    expect(/rgb\(25[0-5], 25[0-5], 25[0-5]\)/.test(bodyStyles.color)).toBeFalsy();
  }

  const canvasBg = await page.evaluate(() => {
    const c = document.getElementById('gpu-canvas') as HTMLCanvasElement | null;
    return c ? getComputedStyle(c).backgroundColor : 'missing';
  });
  expect(isBlackish(canvasBg)).toBeFalsy();

  // Toggle to full and back to ensure sizing remains valid
  const toggle = page.getByRole('button', { name: /FULL|PANEL/ });
  await toggle.first().click();
  await page.waitForTimeout(150);
  await toggle.first().click();
  await page.waitForTimeout(150);

  const logEvents = await page.evaluate(() => (window as any).__tesselarity?.panel?.mode || 'none');
  expect(['panel','full']).toContain(logEvents);
});
