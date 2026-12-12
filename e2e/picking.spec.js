// Picking colors on the image: click, sample size, loupe, lasso, dots (move, re-pick, remove), ⌥ peek.
import { test, expect } from '@playwright/test';
import { openWithHalves, openApp, menu, addImages, file, checker, at, clickImage, dragImage, colorRows, hexes, toast, hexOf, RED, BLUE, GREEN } from './helpers.js';

test('a click adds the pixel color to the selected palette, creating one if needed', async ({ page }) => {
  await openWithHalves(page);
  await expect(page.locator('#palList li.empty')).toContainText('No palettes yet');
  await clickImage(page, 0.25, 0.5);
  await expect(toast(page)).toHaveText(`Added ${hexOf(RED)} to Palette 1`);
  await clickImage(page, 0.75, 0.5);
  expect(await hexes(page)).toEqual([hexOf(RED), hexOf(BLUE)]);
  await expect(page.locator('#palTitle')).toHaveText('Palette 1');
  await expect(page.locator('#strip > div')).toHaveCount(2);
  await expect(page.locator('.marker:not(.ghost)')).toHaveCount(2);
  // the dot sits where it was picked
  const dot = await page.locator('.marker').first().boundingBox(), p = await at(page, 0.25, 0.5);
  expect(Math.abs(dot.x + dot.width / 2 - p.x)).toBeLessThan(4);
});

test('the color sample averages 1, 3×3, 5×5 or 9×9 pixels', async ({ page }) => {
  await openApp(page);
  await addImages(page, [file('checker.png', checker())]);
  await clickImage(page, 0.505, 0.505);
  const single = (await hexes(page))[0];
  expect([hexOf(RED), hexOf(GREEN)]).toContain(single);
  await menu(page, 'Image');
  await page.locator('#sample').selectOption('3');
  await page.keyboard.press('Escape');
  await clickImage(page, 0.505, 0.505);
  const avg = (await hexes(page))[1];
  expect([hexOf(RED), hexOf(GREEN)]).not.toContain(avg);   // a mix of the two
  await menu(page, 'Image');
  await page.locator('#sample').selectOption('9');
  await page.keyboard.press('Escape');
  await clickImage(page, 0.505, 0.505);
  expect((await hexes(page)).length).toBe(3);
});

test('the loupe follows the pointer over the image and shows the hex under it', async ({ page }) => {
  await openWithHalves(page);
  const p = await at(page, 0.75, 0.5);
  await page.mouse.move(p.x, p.y);
  await expect(page.locator('#loupe')).toBeVisible();
  await expect(page.locator('#lhex')).toHaveText(hexOf(BLUE));
  await page.mouse.move(5, 300);   // off the stage
  await expect(page.locator('#loupe')).toBeHidden();
});

test('dragging lassos an area: one averaged color, a diamond and its outline', async ({ page }) => {
  await openWithHalves(page);
  await dragImage(page, [[0.4, 0.2], [0.6, 0.2], [0.6, 0.8], [0.4, 0.8], [0.4, 0.5]]);
  await expect(toast(page)).toContainText('average of');
  expect(await colorRows(page).count()).toBe(1);
  const hex = (await hexes(page))[0];
  expect([hexOf(RED), hexOf(BLUE)]).not.toContain(hex);   // red and blue mixed
  await expect(page.locator('.marker.area')).toHaveCount(1);
  await expect(page.locator('#areas g path')).toHaveCount(2);
  await expect(page.locator('#lasso')).toBeHidden();
});

test('the lasso shows while drawing and Escape cancels it', async ({ page }) => {
  await openWithHalves(page);
  const a = await at(page, 0.3, 0.3), b = await at(page, 0.6, 0.6);
  await page.mouse.move(a.x, a.y); await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 5 });
  await expect(page.locator('#lasso')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#lasso')).toBeHidden();
  await page.mouse.up();
  await expect(colorRows(page)).toHaveCount(0);
});

test('a lasso too thin to hold a pixel counts as a click where it started', async ({ page }) => {
  await openWithHalves(page);
  await dragImage(page, [[0.2, 0.5], [0.3, 0.5]]);   // a straight line encloses nothing
  expect(await hexes(page)).toEqual([hexOf(RED)]);
  await expect(page.locator('.marker.area')).toHaveCount(0);
});

test('a small wobble while clicking is still a click', async ({ page }) => {
  await openWithHalves(page);
  const p = await at(page, 0.25, 0.5);
  await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.mouse.move(p.x + 2, p.y + 2); await page.mouse.up();
  expect(await hexes(page)).toEqual([hexOf(RED)]);
});

test('dragging a dot moves it and re-picks the color under it', async ({ page }) => {
  await openWithHalves(page);
  await clickImage(page, 0.25, 0.5);
  const from = await at(page, 0.25, 0.5), to = await at(page, 0.75, 0.5);
  await page.mouse.move(from.x, from.y); await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 8 }); await page.mouse.up();
  expect(await hexes(page)).toEqual([hexOf(BLUE)]);
  await expect(colorRows(page)).toHaveCount(1);
  // one undo step puts it back
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => hexes(page)).toEqual([hexOf(RED)]);
});

test('dragging a lasso diamond moves its outline and re-averages', async ({ page }) => {
  await openWithHalves(page);
  await dragImage(page, [[0.1, 0.3], [0.2, 0.3], [0.2, 0.7], [0.1, 0.7]]);
  expect(await hexes(page)).toEqual([hexOf(RED)]);
  const d = await page.locator('.marker.area').boundingBox(), to = await at(page, 0.85, 0.5);
  await page.mouse.move(d.x + d.width / 2, d.y + d.height / 2); await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 8 }); await page.mouse.up();
  expect(await hexes(page)).toEqual([hexOf(BLUE)]);
});

test('clicking a dot picks the pixel under it as a new color', async ({ page }) => {
  await openWithHalves(page);
  await clickImage(page, 0.25, 0.5);
  await clickImage(page, 0.25, 0.5);   // lands on the dot
  expect(await hexes(page)).toEqual([hexOf(RED), hexOf(RED)]);
});

test('right-clicking a dot removes its color', async ({ page }) => {
  await openWithHalves(page);
  await clickImage(page, 0.25, 0.5); await clickImage(page, 0.75, 0.5);
  await page.locator('.marker').first().click({ button: 'right' });
  expect(await hexes(page)).toEqual([hexOf(BLUE)]);
});

test('right-clicking the image does nothing', async ({ page }) => {
  await openWithHalves(page);
  await clickImage(page, 0.25, 0.5, { button: 'right' });
  await expect(colorRows(page)).toHaveCount(0);
});

test('hovering a dot highlights its row; Delete removes the highlighted color', async ({ page }) => {
  await openWithHalves(page);
  await clickImage(page, 0.25, 0.5); await clickImage(page, 0.75, 0.5);
  await page.locator('.marker').nth(1).hover();
  await expect(page.locator('#list li.hl .hex')).toHaveText(hexOf(BLUE));
  await expect(page.locator('.marker.hl')).toHaveCount(1);
  await page.keyboard.press('Delete');
  expect(await hexes(page)).toEqual([hexOf(RED)]);
  await page.locator('#list li[data-id]').hover();
  await page.keyboard.press('Backspace');
  await expect(colorRows(page)).toHaveCount(0);
});

test('holding ⌥ fades the dots so clicks reach the image under them', async ({ page }) => {
  await openWithHalves(page);
  await clickImage(page, 0.25, 0.5);
  await page.keyboard.down('Alt');
  await expect(page.locator('#stage')).toHaveClass(/peek/);
  await expect(page.locator('.marker').first()).toHaveCSS('pointer-events', 'none');
  await page.keyboard.up('Alt');
  await expect(page.locator('#stage')).not.toHaveClass(/peek/);
});

test('picking into a hidden palette shows it again', async ({ page }) => {
  await openWithHalves(page);
  await clickImage(page, 0.25, 0.5);
  await page.locator('#palList li .eye').click();
  await expect(page.locator('.marker')).toHaveCount(0);
  await clickImage(page, 0.75, 0.5);
  await expect(page.locator('.marker')).toHaveCount(2);
  await expect(page.locator('#palList li.is-hidden')).toHaveCount(0);
});
