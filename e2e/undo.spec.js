// Unlimited undo and redo: buttons, Edit menu, shortcuts, typing coalescing, and text fields' own undo.
import { test, expect } from '@playwright/test';
import { openWithHalves, clickImage, hexes, menu, toast, saved, hexOf, RED, BLUE } from './helpers.js';

test('undo and redo through the buttons, the Edit menu and the shortcuts', async ({ page }) => {
  await openWithHalves(page);
  await expect(page.locator('#redoBtn')).toBeDisabled();
  await clickImage(page, 0.25, 0.5); await clickImage(page, 0.75, 0.5);
  await expect(page.locator('#undoBtn')).toHaveAttribute('title', /\d+ steps/);
  await page.locator('#undoBtn').click();
  await expect(toast(page)).toHaveText('Undo');
  expect(await hexes(page)).toEqual([hexOf(RED)]);
  await expect(page.locator('#redoBtn')).toHaveAttribute('title', 'Redo (⇧⌘Z) · 1 step');
  await page.locator('#redoBtn').click();
  expect(await hexes(page)).toEqual([hexOf(RED), hexOf(BLUE)]);
  await menu(page, 'Edit'); await page.locator('#undoMenu').click();
  expect(await hexes(page)).toEqual([hexOf(RED)]);
  await menu(page, 'Edit'); await page.locator('#redoMenu').click();
  expect(await hexes(page)).toEqual([hexOf(RED), hexOf(BLUE)]);
  await page.keyboard.press('ControlOrMeta+z');
  await page.keyboard.press('ControlOrMeta+Shift+z');
  expect(await hexes(page)).toEqual([hexOf(RED), hexOf(BLUE)]);
  await page.keyboard.press('ControlOrMeta+z');
  await page.keyboard.press('ControlOrMeta+y');
  expect(await hexes(page)).toEqual([hexOf(RED), hexOf(BLUE)]);
  // a new change clears the redo history
  await page.keyboard.press('ControlOrMeta+z');
  await clickImage(page, 0.1, 0.1);
  await expect(page.locator('#redoBtn')).toBeDisabled();
});

test('undo goes back across images and selects the image it changes', async ({ page }) => {
  await openWithHalves(page);
  await clickImage(page, 0.25, 0.5);
  await page.locator('.thumb', { hasText: 'Sample' }).click();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.locator('.thumb.active input.name')).toHaveValue('halves.png');
  await expect(page.locator('#list li[data-id]')).toHaveCount(0);
});

test('typing a name is one undo step', async ({ page }) => {
  await openWithHalves(page);
  await clickImage(page, 0.25, 0.5);
  const alias = page.locator('#palList li .alias');
  await alias.click();
  await alias.pressSequentially('abc');
  await alias.blur();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(alias).toHaveValue('Palette 1');
});

test('⌘Z in a field that was typed in undoes the typing, not the app', async ({ page }) => {
  await openWithHalves(page);
  await clickImage(page, 0.25, 0.5);
  const filter = page.locator('#gfilter');
  await filter.click();
  await page.keyboard.press('ControlOrMeta+z');   // nothing typed yet: the app's undo
  await expect(page.locator('#list li[data-id]')).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await filter.pressSequentially('xy');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.locator('#list li[data-id]')).toHaveCount(1);
});

test('⌘S saves now', async ({ page }) => {
  await openWithHalves(page);
  await saved(page);
  await menu(page, 'File');
  await page.locator('#autosave').evaluate(c => { c.checked = false; c.dispatchEvent(new Event('change')); });
  await page.keyboard.press('Escape');
  await clickImage(page, 0.25, 0.5);
  await expect(page.locator('#status')).toHaveText('Unsaved');
  await page.keyboard.press('ControlOrMeta+s');
  await expect(page.locator('#status')).toHaveText('Saved (browser)');
});
