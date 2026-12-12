// Image ▸ size (W, H, lock, percent, reset) and Save resized image as PNG.
import { test, expect } from '@playwright/test';
import { openWithHalves, menu, clickImage, hexes, toast, hexOf, RED } from './helpers.js';

test('width and height resize the working copy, keeping the aspect ratio when locked', async ({ page }) => {
  await openWithHalves(page);
  await menu(page, 'Image');
  await page.locator('#w').fill('100'); await page.locator('#w').press('Enter');
  await expect(page.locator('#h')).toHaveValue('50');
  await expect(page.locator('#pctVal')).toHaveText('50%');
  await page.locator('#h').fill('80'); await page.locator('#h').press('Enter');
  await expect(page.locator('#w')).toHaveValue('160');
  await page.locator('#lock').uncheck();
  await page.locator('#w').fill('300'); await page.locator('#w').press('Enter');
  await expect(page.locator('#h')).toHaveValue('80');
  await page.locator('#h').fill('120'); await page.locator('#h').press('Enter');
  await expect(page.locator('#w')).toHaveValue('300');
  // invalid input keeps the current size
  await page.locator('#w').fill(''); await page.locator('#w').press('Enter');
  await expect(page.locator('#w')).toHaveValue('300');
  await page.locator('#h').fill('0'); await page.locator('#h').press('Enter');
  await expect(page.locator('#h')).toHaveValue('120');
});

test('sizes are limited to 1–12000 px', async ({ page }) => {
  await openWithHalves(page);
  await menu(page, 'Image');
  await page.locator('#lock').uncheck();
  await page.locator('#w').fill('99999'); await page.locator('#w').press('Enter');
  await expect(page.locator('#w')).toHaveValue('12000');
  await page.locator('#h').fill('-5'); await page.locator('#h').press('Enter');
  await expect(page.locator('#h')).toHaveValue('1');
});

test('the percent slider scales from the original; Reset goes back', async ({ page }) => {
  await openWithHalves(page);
  await menu(page, 'Image');
  await page.locator('#pct').fill('150');
  await expect(page.locator('#w')).toHaveValue('300');
  await expect(page.locator('#h')).toHaveValue('150');
  await page.locator('#lock').uncheck();
  await page.locator('#h').fill('300'); await page.locator('#h').press('Enter');
  await page.locator('#pct').fill('50');   // unlocked: keeps the current shape
  await expect(page.locator('#w')).toHaveValue('100');
  await expect(page.locator('#h')).toHaveValue('100');
  await page.locator('#resetSize').click();
  await expect(page.locator('#w')).toHaveValue('200');
  await expect(page.locator('#h')).toHaveValue('100');
  await expect(page.locator('#pctVal')).toHaveText('100%');
});

test('colors are picked from the resized image; dots keep their place', async ({ page }) => {
  await openWithHalves(page);
  await clickImage(page, 0.25, 0.5);
  await menu(page, 'Image');
  await page.locator('#pct').fill('25');
  await expect(page.locator('#w')).toHaveValue('50');   // redrawn at the new size
  await page.keyboard.press('Escape');
  await clickImage(page, 0.25, 0.5);
  expect(await hexes(page)).toEqual([hexOf(RED), hexOf(RED)]);
  const [a, b] = await page.locator('.marker').evaluateAll(ms => ms.map(m => m.style.left));
  expect(Math.abs(parseFloat(a) - parseFloat(b))).toBeLessThan(6);
});

test('size changes are one undo step while dragging the slider', async ({ page }) => {
  await openWithHalves(page);
  await menu(page, 'Image');
  for (const v of ['90', '80', '70']) await page.locator('#pct').fill(v);
  await page.keyboard.press('Escape');
  await page.locator('#undoBtn').click();
  await menu(page, 'Image');
  await expect(page.locator('#w')).toHaveValue('200');
});

test('Save resized image as PNG downloads the working size', async ({ page }) => {
  await openWithHalves(page);
  await page.evaluate(() => { delete window.showSaveFilePicker; });
  await menu(page, 'Image');
  await page.locator('#w').fill('50'); await page.locator('#w').press('Enter');
  const dl = page.waitForEvent('download');
  await page.locator('#savePng').click();
  const d = await dl;
  expect(d.suggestedFilename()).toBe('halves-50x25.png');
  const buf = Buffer.from(await (await d.createReadStream()).toArray().then(c => Buffer.concat(c)));
  expect(buf.readUInt32BE(16)).toBe(50);
  expect(buf.readUInt32BE(20)).toBe(25);
  await expect(toast(page)).toHaveText('Saved halves-50x25.png');
});

test('Save as PNG uses the Save dialog where the browser has one', async ({ page }) => {
  await openWithHalves(page);
  await page.evaluate(() => {
    window.__saved = [];
    window.showSaveFilePicker = async opts => ({
      name: 'chosen.png',
      createWritable: async () => ({ write: async b => window.__saved.push([opts.suggestedName, b.type, b.size]), close: async () => {} }),
    });
  });
  await menu(page, 'Image');
  await page.locator('#savePng').click();
  await expect(toast(page)).toHaveText('Saved chosen.png');
  const [[name, type, size]] = await page.evaluate(() => window.__saved);
  expect(name).toBe('halves-200x100.png');
  expect(type).toBe('image/png');
  expect(size).toBeGreaterThan(50);
});

test('cancelling the Save dialog saves nothing; a blocked dialog falls back to a download', async ({ page }) => {
  await openWithHalves(page);
  await page.evaluate(() => { window.showSaveFilePicker = async () => { throw new DOMException('no', 'AbortError'); }; });
  await menu(page, 'Image');
  await page.locator('#savePng').click();
  await page.waitForTimeout(300);
  await expect(toast(page)).not.toHaveText(/Saved/);
  await page.evaluate(() => { window.showSaveFilePicker = async () => { throw new DOMException('no', 'SecurityError'); }; });
  const dl = page.waitForEvent('download');
  await menu(page, 'Image');
  await page.locator('#savePng').click();
  expect((await dl).suggestedFilename()).toBe('halves-200x100.png');
});
