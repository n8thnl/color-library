// Moving around the image (zoom, pan, pinch, fit), the controls guide, theme and the header menus.
import { test, expect } from '@playwright/test';
import { openWithHalves, openApp, at, clickImage, hexes, menu, hexOf, RED } from './helpers.js';

const zoom = page => page.locator('#zoomLabel').textContent().then(t => parseInt(t, 10));
const frameBox = page => page.locator('#frame').boundingBox();

test('zoom buttons, the zoom label and Fit', async ({ page }) => {
  await openWithHalves(page);
  const fitted = await zoom(page);
  await page.locator('#zoomIn').click();
  expect(await zoom(page)).toBe(Math.round(fitted * 1.25));
  await page.locator('#zoomOut').click();
  await page.locator('#zoomOut').click();
  expect(await zoom(page)).toBeLessThan(fitted);
  await page.locator('#zoomLabel').click();
  expect(await zoom(page)).toBe(100);
  await page.locator('#fitBtn').click();
  expect(await zoom(page)).toBe(fitted);
});

test('keyboard: + − 1 0 zoom; keys typed in fields are left alone', async ({ page }) => {
  await openWithHalves(page);
  const fitted = await zoom(page);
  await page.keyboard.press('+'); expect(await zoom(page)).toBeGreaterThan(fitted);
  await page.keyboard.press('0'); expect(await zoom(page)).toBe(fitted);
  await page.keyboard.press('-'); expect(await zoom(page)).toBeLessThan(fitted);
  await page.keyboard.press('='); await page.keyboard.press('_');
  await page.keyboard.press('1'); expect(await zoom(page)).toBe(100);
  await page.locator('#gfilter').press('0');
  expect(await zoom(page)).toBe(100);
});

test('View menu zoom items', async ({ page }) => {
  await openWithHalves(page);
  const fitted = await zoom(page);
  await menu(page, 'View'); await page.locator('#zoomInM').click();
  expect(await zoom(page)).toBeGreaterThan(fitted);
  await menu(page, 'View'); await page.locator('#fitM').click();
  expect(await zoom(page)).toBe(fitted);
  await menu(page, 'View'); await page.locator('#zoomOutM').click();
  expect(await zoom(page)).toBeLessThan(fitted);
  await menu(page, 'View'); await page.locator('#zoom100M').click();
  expect(await zoom(page)).toBe(100);
});

test('scrolling pans; ⌘- or Ctrl-scroll zooms around the pointer', async ({ page }) => {
  await openWithHalves(page);
  const b0 = await frameBox(page);
  const p = await at(page, 0.5, 0.5);
  await page.mouse.move(p.x, p.y);
  await page.mouse.wheel(30, 40);
  await expect.poll(async () => (await frameBox(page)).x).toBeCloseTo(b0.x - 30, 0);
  expect((await frameBox(page)).y).toBeCloseTo(b0.y - 40, 0);
  const before = await zoom(page);
  await page.keyboard.down('Control'); await page.mouse.wheel(0, -100); await page.keyboard.up('Control');
  await expect.poll(() => zoom(page)).toBeGreaterThan(before);
  // the point under the pointer stays put
  const after = await at(page, 0.5, 0.5);
  expect(Math.hypot(after.x - p.x - 30, after.y - p.y - 40)).toBeLessThan(80);
});

test('wheel deltas in lines and pages scroll further', async ({ page }) => {
  await openWithHalves(page);
  const b0 = await frameBox(page);
  await page.locator('#stage').dispatchEvent('wheel', { deltaY: 1, deltaMode: 1 });
  await expect.poll(async () => (await frameBox(page)).y).toBeCloseTo(b0.y - 16, 0);
  await page.locator('#stage').dispatchEvent('wheel', { deltaY: 0.1, deltaMode: 2 });
  await expect.poll(async () => (await frameBox(page)).y).toBeCloseTo(b0.y - 56, 0);
});

test('Space-drag and middle-drag pan instead of picking', async ({ page }) => {
  await openWithHalves(page);
  const b0 = await frameBox(page), p = await at(page, 0.5, 0.5);
  await page.keyboard.down(' ');
  await expect(page.locator('#stage')).toHaveClass(/space/);
  await page.mouse.move(p.x, p.y); await page.mouse.down();
  await page.mouse.move(p.x + 50, p.y + 20, { steps: 5 });
  await expect(page.locator('#stage')).toHaveClass(/panning/);
  await page.mouse.up(); await page.keyboard.up(' ');
  await expect(page.locator('#stage')).not.toHaveClass(/space/);
  const b1 = await frameBox(page);
  expect(b1.x - b0.x).toBeCloseTo(50, 0);
  await page.mouse.move(p.x, p.y); await page.mouse.down({ button: 'middle' });
  await page.mouse.move(p.x - 50, p.y - 20, { steps: 5 }); await page.mouse.up({ button: 'middle' });
  expect((await frameBox(page)).x).toBeCloseTo(b0.x, 0);
  await expect(page.locator('#list li[data-id]')).toHaveCount(0);
  // a Space-click without moving picks nothing either
  await page.keyboard.down(' '); await page.mouse.click(p.x, p.y); await page.keyboard.up(' ');
  await expect(page.locator('#list li[data-id]')).toHaveCount(0);
});

test('Space in a text field types a space', async ({ page }) => {
  await openWithHalves(page);
  await page.locator('#gfilter').press(' ');
  await expect(page.locator('#stage')).not.toHaveClass(/space/);
});

test('two-finger pinch zooms, and lifting one finger keeps panning', async ({ page }) => {
  await openWithHalves(page);
  const before = await zoom(page), c = await at(page, 0.5, 0.5);
  await page.evaluate(({ x, y }) => {
    const st = document.querySelector('#stage');
    const fire = (type, id, px) => st.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', clientX: px, clientY: y, bubbles: true, isPrimary: id === 1 }));
    fire('pointerdown', 1, x - 20); fire('pointerdown', 2, x + 20);
    fire('pointermove', 1, x - 60); fire('pointermove', 2, x + 60);
    fire('pointerup', 2, x + 60);
    fire('pointermove', 1, x - 30);
    fire('pointerup', 1, x - 30);
  }, c);
  await expect.poll(() => zoom(page)).toBe(Math.round(before * 3));
  await expect(page.locator('#list li[data-id]')).toHaveCount(0);
});

test('a cancelled pointer (e.g. the system takes over) adds nothing', async ({ page }) => {
  await openWithHalves(page);
  const c = await at(page, 0.25, 0.5);
  await page.evaluate(({ x, y }) => {
    const st = document.querySelector('#stage');
    st.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 3, pointerType: 'touch', clientX: x, clientY: y, bubbles: true }));
    st.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 3, pointerType: 'touch', clientX: x, clientY: y, bubbles: true }));
  }, c);
  await expect(page.locator('#list li[data-id]')).toHaveCount(0);
});

test('Safari trackpad gestures zoom', async ({ page }) => {
  await openWithHalves(page);
  const before = await zoom(page), c = await at(page, 0.5, 0.5);
  await page.evaluate(({ x, y }) => {
    const st = document.querySelector('#stage');
    const g = (type, scale) => { const e = new UIEvent(type, { bubbles: true, cancelable: true }); Object.assign(e, { scale, clientX: x, clientY: y }); st.dispatchEvent(e); };
    g('gesturestart', 1); g('gesturechange', 2);
    st.dispatchEvent(new WheelEvent('wheel', { deltaY: 500, ctrlKey: true, bubbles: true, cancelable: true }));   // ignored mid-gesture
    g('gestureend', 2);
  }, c);
  await expect.poll(() => zoom(page)).toBe(before * 2);
});

test('zooming in far shows pixels as squares and still picks the right color', async ({ page }) => {
  await openWithHalves(page);
  for (let i = 0; i < 12; i++) await page.locator('#zoomIn').click();
  expect(await zoom(page)).toBeGreaterThan(300);
  await page.locator('#stage').click({ position: { x: 100, y: 450 } });   // the image's left (red) part is off to the left; this is still on it
  await page.keyboard.press('0');
  await clickImage(page, 0.1, 0.5);
  expect((await hexes(page)).at(-1)).toBe(hexOf(RED));
});

test('the controls guide: ? key, button, View menu and ×, remembered', async ({ page }) => {
  await openWithHalves(page);
  const guide = page.locator('#guide');
  await expect(guide).toBeHidden();
  await page.keyboard.press('?');
  await expect(guide).toBeVisible();
  await expect(page.locator('#guideBtn')).toHaveClass(/on/);
  await page.locator('#guideClose').click();
  await expect(guide).toBeHidden();
  await expect(page.locator('#list li[data-id]')).toHaveCount(0);   // the click doesn't reach the image under the guide
  await page.locator('#guideBtn').click();
  await expect(guide).toBeVisible();
  await page.reload();
  await expect(page.locator('#guide')).toBeVisible();
  await menu(page, 'View');
  await page.getByRole('menuitemcheckbox', { name: 'Show controls guide' }).click();
  await expect(page.locator('#guide')).toBeHidden();
});

test('theme: light, dark or system, applied before first paint and remembered', async ({ page }) => {
  await openApp(page);
  await menu(page, 'View'); await page.getByRole('menuitemradio', { name: 'Dark' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(20, 20, 22)');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await menu(page, 'View'); await page.getByRole('menuitemradio', { name: 'Light' }).click();
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(245, 245, 243)');
  await menu(page, 'View'); await page.getByRole('menuitemradio', { name: 'Match system' }).click();
  await expect(page.locator('html')).not.toHaveAttribute('data-theme', /./);
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(20, 20, 22)');
});

test('menus: click opens, hover switches while open, outside click and Escape close', async ({ page }) => {
  await openApp(page);
  await page.locator('.menu-btn', { hasText: 'File' }).click();
  await expect(page.locator('.menu.open .menu-btn')).toHaveText('File');
  await page.locator('.menu-btn', { hasText: 'Edit' }).hover();
  await expect(page.locator('.menu.open .menu-btn')).toHaveText('Edit');
  await page.locator('.menu-btn', { hasText: 'Edit' }).click();
  await expect(page.locator('.menu.open')).toHaveCount(0);
  await page.locator('.menu-btn', { hasText: 'View' }).hover();
  await expect(page.locator('.menu.open')).toHaveCount(0);   // hover alone doesn't open
  await menu(page, 'View');
  await page.keyboard.press('Escape');
  await expect(page.locator('.menu.open')).toHaveCount(0);
  await menu(page, 'View');
  await page.mouse.click(700, 450);
  await expect(page.locator('.menu.open')).toHaveCount(0);
  // the Image menu's size controls don't close it
  await menu(page, 'Image');
  await page.locator('#lock').click();
  await expect(page.locator('.menu.open')).toHaveCount(1);
});

test('the window resizing keeps the image drawn', async ({ page }) => {
  await openWithHalves(page);
  await page.setViewportSize({ width: 1000, height: 700 });
  await page.keyboard.press('0');
  const b = await frameBox(page);
  expect(b.width).toBeGreaterThan(100);
  await clickImage(page, 0.25, 0.5);
  expect(await hexes(page)).toEqual([hexOf(RED)]);
});

test('narrow windows stack the panels', async ({ page }) => {
  await page.setViewportSize({ width: 700, height: 900 });
  await openApp(page);
  const g = await page.locator('#gallery').boundingBox(), s = await page.locator('#stage').boundingBox();
  expect(g.y + g.height).toBeLessThanOrEqual(s.y + 1);
});
