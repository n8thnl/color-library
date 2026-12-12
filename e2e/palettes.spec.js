// Palettes and their colors: create, rename, select, delete, reorder, hide, copy, details, big swatch.
import { test, expect } from '@playwright/test';
import { openWithHalves, saved, clickImage, colorRows, hexes, paletteRows, toast, menu, clipboard, hexOf, RED, BLUE } from './helpers.js';

async function twoColors(page) {
  await openWithHalves(page);
  await clickImage(page, 0.25, 0.5); await clickImage(page, 0.75, 0.5);
}
/** Drags a row's grip onto another row (HTML5 drag and drop). */
async function dragRow(page, list, from, to, where = 'before') {
  const rows = page.locator(`${list} > li`);
  const grip = rows.nth(from).locator('.grip'), target = await rows.nth(to).boundingBox();
  await grip.hover(); await page.mouse.down();
  await page.mouse.move(target.x + 20, target.y + (where === 'before' ? 3 : target.height - 3), { steps: 6 });
  await page.mouse.up();
}

test('New palette adds an empty palette, selects it and focuses its name', async ({ page }) => {
  await twoColors(page);
  await page.locator('#newPal').click();
  await expect(paletteRows(page)).toHaveCount(2);
  await expect(page.locator('#palCount')).toHaveText('(2)');
  await expect(page.locator('#palList li.active .alias')).toBeFocused();
  await expect(page.locator('#palList li.active .alias')).toHaveValue('Palette 2');
  await expect(page.locator('#list li.empty')).toContainText('Click anywhere');
  await expect(page.locator('#clearBtn')).toBeDisabled();
  // the first palette's dots stay on the image, small and faded
  await expect(page.locator('.marker.ghost')).toHaveCount(2);
  await expect(page.locator('.marker.ghost').first()).toHaveAttribute('title', `Palette 1: ${hexOf(RED)}`);
});

test('renaming a palette applies as you type; an empty name becomes Untitled', async ({ page }) => {
  await twoColors(page);
  const alias = page.locator('#palList li .alias');
  await alias.fill('Sky');
  await expect(page.locator('#palTitle')).toHaveText('Sky');
  await expect(page.locator('.thumb.active .mini')).toHaveAttribute('title', 'Sky');
  await alias.press('Enter');
  await expect(alias).not.toBeFocused();
  await alias.fill('');
  await alias.press('Escape');
  await expect(alias).toHaveValue('Untitled');
});

test('clicking a palette selects it; focusing another palette name selects that one', async ({ page }) => {
  await twoColors(page);
  await page.locator('#newPal').click();
  await page.locator('#palList li').first().locator('.mini').click();
  await expect(page.locator('#palList li').first()).toHaveClass(/active/);
  expect(await hexes(page)).toEqual([hexOf(RED), hexOf(BLUE)]);
  await page.locator('#palList li').nth(1).locator('.alias').focus();
  await expect(page.locator('#palList li').nth(1)).toHaveClass(/active/);
  await expect(colorRows(page)).toHaveCount(0);
});

test('deleting a palette selects the next one; undo brings it back', async ({ page }) => {
  await twoColors(page);
  await page.locator('#newPal').click();
  await page.locator('#palList li.active .rm').click();
  await expect(paletteRows(page)).toHaveCount(1);
  await expect(page.locator('#palList li.active .alias')).toHaveValue('Palette 1');
  await page.locator('#palList li .rm').click();
  await expect(page.locator('#palList li.empty')).toBeVisible();
  await page.locator('#undoBtn').click();
  await expect(paletteRows(page)).toHaveCount(1);
});

test('palettes and colors reorder by dragging their grips', async ({ page }) => {
  await twoColors(page);
  await page.locator('#newPal').click();
  await page.locator('#palList li.active .alias').fill('Second');
  await dragRow(page, '#palList', 1, 0, 'before');
  await expect(page.locator('#palList li .alias').first()).toHaveValue('Second');
  await page.locator('#palList li').nth(1).locator('.mini').click();
  await dragRow(page, '#list', 0, 1, 'after');
  expect(await hexes(page)).toEqual([hexOf(BLUE), hexOf(RED)]);
});

test('the eye hides a palette or a single color on the image, not in the list', async ({ page }) => {
  await twoColors(page);
  const colorEye = page.locator('#list li').first().locator('.eye');
  await colorEye.click();
  await expect(page.locator('#list li').first()).toHaveClass(/is-hidden/);
  await expect(page.locator('.marker')).toHaveCount(1);
  await expect(page.locator('#list li').first().locator('.eye')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#list li').first().locator('.eye').click();
  await expect(page.locator('.marker')).toHaveCount(2);
  await page.locator('#palList li .eye').click();
  await expect(page.locator('#palList li')).toHaveClass(/is-hidden/);
  await expect(page.locator('.marker')).toHaveCount(0);
  await expect(colorRows(page)).toHaveCount(2);
});

test('colors without a spot on the image (added by hand) have no eye', async ({ page }) => {
  await openWithHalves(page);
  await page.locator('#manual').evaluate(m => { m.value = '#123abc'; m.dispatchEvent(new Event('change')); });
  expect(await hexes(page)).toEqual(['#123abc']);
  await expect(page.locator('#list li .eye')).toHaveCount(0);
  await expect(page.locator('.marker')).toHaveCount(0);
});

test('hovering a palette row pulses its picks when other palettes show too', async ({ page }) => {
  await twoColors(page);
  await page.locator('#newPal').click();
  await clickImage(page, 0.1, 0.1);
  await page.locator('#palList li').first().hover();
  await expect(page.locator('.marker.pulse')).toHaveCount(2);
  await page.locator('#list li').first().hover();
  await expect(page.locator('.marker.pulse')).toHaveCount(1);
  await page.mouse.move(700, 450);
  await expect(page.locator('.marker.pulse')).toHaveCount(0);
});

test('lasso outlines pulse and highlight with their color', async ({ page }) => {
  await openWithHalves(page);
  const { dragImage } = await import('./helpers.js');
  await dragImage(page, [[0.1, 0.3], [0.2, 0.3], [0.2, 0.7], [0.1, 0.7]]);
  await page.locator('#list li').first().hover();
  await expect(page.locator('#areas g.hl')).toHaveCount(1);
  await expect(page.locator('#areas g.pulse')).toHaveCount(1);
});

test('remove, clear and undo colors', async ({ page }) => {
  await twoColors(page);
  await page.locator('#list li').first().locator('.rm').click();
  expect(await hexes(page)).toEqual([hexOf(BLUE)]);
  await page.locator('#clearBtn').click();
  await expect(colorRows(page)).toHaveCount(0);
  await expect(page.locator('#strip')).toBeHidden();
  await page.keyboard.press('ControlOrMeta+z');
  expect(await hexes(page)).toEqual([hexOf(BLUE)]);
});

test('clicking a swatch or its hex copies it', async ({ page }) => {
  await twoColors(page);
  await page.locator('#list li').first().locator('.sw').click();
  await expect(toast(page)).toHaveText(`Copied ${hexOf(RED)}`);
  expect(await clipboard(page)).toBe(hexOf(RED));
  await page.locator('#list li').nth(1).locator('.hex').click();
  expect(await clipboard(page)).toBe(hexOf(BLUE));
});

test('Edit ▸ Copy palette as HEX, CSS, JSON and rgb()', async ({ page }) => {
  await twoColors(page);
  await page.locator('#palList li .alias').fill('My Sky */');
  const copyAs = async fmt => { await menu(page, 'Edit'); await page.locator(`[data-copyfmt="${fmt}"]`).click(); return clipboard(page); };
  expect(await copyAs('hex')).toBe(`${hexOf(RED)}\n${hexOf(BLUE)}`);
  await expect(toast(page)).toHaveText('Copied My Sky */ as HEX');
  expect(await copyAs('css')).toBe(`:root {\n  /* My Sky  */\n  --my-sky-1: ${hexOf(RED)};\n  --my-sky-2: ${hexOf(BLUE)};\n}`);
  expect(JSON.parse(await copyAs('json'))).toEqual({ 'My Sky */': [{ hex: hexOf(RED), rgb: RED }, { hex: hexOf(BLUE), rgb: BLUE }] });
  expect(await copyAs('rgb')).toBe(`rgb(${RED.join(', ')})\nrgb(${BLUE.join(', ')})`);
});

test('Copy palette as says so when the palette is empty', async ({ page }) => {
  await openWithHalves(page);
  await menu(page, 'Edit'); await page.locator('[data-copyfmt="hex"]').click();
  await expect(toast(page)).toHaveText('The selected palette has no colors yet');
});

test('View ▸ Color details shows hex only, rgb() or hsl(), and is remembered', async ({ page }) => {
  await twoColors(page);
  const sub = page.locator('#list li').first().locator('.sub');
  await expect(sub).toHaveText(`rgb(${RED.join(', ')})`);
  await menu(page, 'View'); await page.getByRole('menuitemradio', { name: 'Hex + HSL' }).click();
  await expect(sub).toHaveText('hsl(0 60% 47%)');
  await menu(page, 'View'); await page.getByRole('menuitemradio', { name: 'Hex only' }).click();
  await expect(sub).toHaveCount(0);
  await saved(page);
  await page.reload();
  await expect(page.locator('#list li[data-id]').first()).toBeVisible();
  await expect(page.locator('#list .sub')).toHaveCount(0);
});

test('hovering a swatch shows it large beside the panel', async ({ page }) => {
  await twoColors(page);
  await page.locator('#list li').nth(1).locator('.sw').hover();
  const big = page.locator('#bigSw');
  await expect(big).toBeVisible();
  await expect(big.locator('b')).toHaveText(hexOf(BLUE));
  await expect(big.locator('span')).toHaveText(`rgb(${BLUE.join(', ')})`);
  await expect(big.locator('.fill')).toHaveCSS('background-color', `rgb(${BLUE.join(', ')})`);
  const b = await big.boundingBox(), s = await page.locator('#list li').nth(1).locator('.sw').boundingBox();
  expect(b.x + b.width).toBeLessThanOrEqual(s.x);
  await page.mouse.move(700, 450);
  await expect(big).toBeHidden();
});
