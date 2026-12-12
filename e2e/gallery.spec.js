// The gallery: adding images (file menu, drop, paste), selecting, renaming, deleting, groups, tags and filters.
import { test, expect } from '@playwright/test';
import { openApp, openWithHalves, addImages, file, halves, png, toast, saved, RED, GREEN } from './helpers.js';

const red = () => file('red.png', png(20, 20, () => RED));
const green = () => file('green.png', png(30, 10, () => GREEN));
const names = page => page.locator('.thumb .name').evaluateAll(els => els.map(e => e.value ?? e.textContent));

/** Dispatches a drop of files (from Node buffers) on a selector, like dragging them in from Finder. */
async function dropFiles(page, selector, files) {
  const data = await page.evaluateHandle(fs => {
    const dt = new DataTransfer();
    for (const f of fs) dt.items.add(new File([new Uint8Array(f.bytes)], f.name, { type: f.mimeType }));
    return dt;
  }, files.map(f => ({ name: f.name, mimeType: f.mimeType, bytes: [...f.buffer] })));
  await page.dispatchEvent(selector, 'dragover', { dataTransfer: data });
  await page.dispatchEvent(selector, 'drop', { dataTransfer: data });
}

test('first run shows a sample image to try', async ({ page }) => {
  await openApp(page);
  expect(await names(page)).toEqual(['Sample sunset.png']);
  await expect(page.locator('#imgCount')).toHaveText('(1)');
  await expect(page.locator('#palList li.empty')).toBeVisible();
});

test('File ▸ Add images adds several at once and selects the last', async ({ page }) => {
  await openApp(page);
  await addImages(page, [red(), green()]);
  expect(await names(page)).toEqual(['Sample sunset.png', 'red.png', 'green.png']);
  await expect(toast(page)).toHaveText('Added 2 images');
  await expect(page.locator('#w')).toHaveValue('30');
  await expect(page.locator('#h')).toHaveValue('10');
});

test('files that are not images are skipped', async ({ page }) => {
  await openApp(page);
  await page.locator('#file').setInputFiles([file('notes.txt', Buffer.from('hi'), 'text/plain')]);
  await expect(page.locator('.thumb')).toHaveCount(1);
});

test('an unreadable image is reported and not added', async ({ page }) => {
  await openApp(page);
  await page.locator('#file').setInputFiles([file('broken.png', Buffer.from('not a png'))]);
  await expect(toast(page)).toHaveText('Could not read broken.png');
  await expect(page.locator('.thumb')).toHaveCount(1);
});

test('dropping image files on the image area or the gallery adds them', async ({ page }) => {
  await openApp(page);
  await dropFiles(page, '#stage', [red()]);
  await expect(page.locator('.thumb')).toHaveCount(2);
  await dropFiles(page, '#gallery', [green()]);
  await expect(page.locator('.thumb')).toHaveCount(3);
  await page.dispatchEvent('#stage', 'dragover', {});
  await expect(page.locator('#stage')).toHaveClass(/dragover/);
  await page.dispatchEvent('#stage', 'dragleave', {});
  await expect(page.locator('#stage')).not.toHaveClass(/dragover/);
});

test('pasting an image adds it; pasting into a text field does not', async ({ page }) => {
  await openApp(page);
  const paste = (selector, f) => page.evaluate(([sel, f]) => {
    const dt = new DataTransfer(); dt.items.add(new File([new Uint8Array(f.bytes)], f.name, { type: 'image/png' }));
    document.querySelector(sel).dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true }));
  }, [selector, { name: 'image.png', bytes: [...red().buffer] }]);
  await paste('#gfilter', red());
  await page.waitForTimeout(200);
  await expect(page.locator('.thumb')).toHaveCount(1);
  await paste('body', red());
  await expect(page.locator('.thumb')).toHaveCount(2);
});

test('clicking a thumbnail selects that image and its palettes', async ({ page }) => {
  await openWithHalves(page);
  await page.locator('.thumb', { hasText: 'Sample sunset.png' }).click();
  await expect(page.locator('.thumb.active input.name')).toHaveValue('Sample sunset.png');
  await expect(page.locator('#w')).toHaveValue('1200');
});

test('renaming the selected image: Enter keeps, Escape restores, blank keeps the old name', async ({ page }) => {
  await openWithHalves(page);
  const name = page.locator('.thumb.active input.name');
  await name.fill('Renamed  ');
  await name.press('Enter');
  await expect(name).toHaveValue('Renamed');
  await name.fill('Oops');
  await name.press('Escape');
  await expect(name).toHaveValue('Renamed');
  await name.fill('   ');
  await name.blur();
  await expect(name).toHaveValue('Renamed');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(name).toHaveValue('halves.png');
});

test('deleting an image selects another; undo restores it', async ({ page }) => {
  await openWithHalves(page);
  await page.locator('.thumb.active').hover();
  await page.locator('.thumb.active .del').click();
  await expect(toast(page)).toHaveText('Deleted “halves.png” · ⌘Z to undo');
  expect(await names(page)).toEqual(['Sample sunset.png']);
  await page.locator('#undoBtn').click();
  expect(await names(page)).toEqual(['Sample sunset.png', 'halves.png']);
});

test('deleting the last image shows the empty state', async ({ page }) => {
  await openApp(page);
  await page.locator('.thumb.active').hover();
  await page.locator('.thumb.active .del').click();
  await expect(page.locator('#empty')).toBeVisible();
  await expect(page.locator('#empty')).toHaveText('Drop, paste, or add images to get started.');
  await expect(page.locator('#newPal')).toBeDisabled();
  await expect(page.locator('#manual')).toBeDisabled();
  // nothing to do on an empty stage
  await page.mouse.click(700, 450);
  await page.locator('#stage').dispatchEvent('wheel', { deltaY: 10 });
  await expect(page.locator('.thumb')).toHaveCount(0);
});

test('groups: create, rename, collapse, move images in by menu or by dragging, delete', async ({ page }) => {
  await openWithHalves(page);
  await page.locator('#newGroup').click();
  const gname = page.locator('.grp .gname');
  await expect(gname).toBeFocused();
  await expect(gname).toHaveValue('Group 1');
  await gname.fill('Studies');
  await gname.press('Enter');
  // the selected image went into... nowhere yet: both are Ungrouped
  await expect(page.locator('.grp-head .glabel')).toHaveText('Ungrouped');
  await expect(page.locator('.thumb.active .gsel option').nth(1)).toHaveText('Studies');   // renamed in place
  await page.locator('.thumb.active .gsel').selectOption({ index: 1 });
  await expect(page.locator('.grp[data-g] .thumb')).toHaveCount(1);
  // drag the sample into the group too
  await page.locator('.thumb', { hasText: 'Sample sunset.png' }).dragTo(page.locator('.grp[data-g]'));
  await expect(page.locator('.grp[data-g] .thumb')).toHaveCount(2);
  await expect(page.locator('.glabel')).toHaveCount(0);   // empty Ungrouped is hidden
  // new images join the selected image's group
  await addImages(page, [red()]);
  await expect(page.locator('.grp[data-g] .thumb')).toHaveCount(3);
  await page.locator('.grp[data-g] .chev').click();
  await expect(page.locator('.grp[data-g]')).toHaveClass(/collapsed/);
  await page.locator('.grp[data-g] .chev').click();
  // a blank group name becomes Untitled
  await gname.fill('');
  await gname.blur();
  await expect(gname).toHaveValue('Untitled');
  await page.locator('.grp[data-g] .grp-head .rm').click();
  await expect(toast(page)).toHaveText('Deleted group “Untitled” · images moved to Ungrouped');
  await expect(page.locator('.grp-head')).toHaveCount(0);
  await expect(page.locator('.thumb')).toHaveCount(3);
});

test('an empty group says to drag images there', async ({ page }) => {
  await openApp(page);
  await page.locator('#newGroup').click();
  await expect(page.locator('.grp[data-g] .grp-empty')).toHaveText('Drag images here');
});

test('tags: add with Enter, comma or leaving the field; remove with × or Backspace', async ({ page }) => {
  await openWithHalves(page);
  const tagin = page.locator('.thumb.active .tagin');
  await tagin.fill('#Warm Tones');
  await tagin.press('Enter');
  await expect(page.locator('.thumb.active .tags .tag')).toHaveText(['#warm×', '#tones×']);
  await page.locator('.thumb.active .tagin').fill('sky');
  await page.locator('.thumb.active .tagin').press(',');
  await page.locator('.thumb.active .tagin').fill('sea');
  await page.locator('.thumb.active .tagin').blur();
  await expect(page.locator('.thumb.active .tags .tag')).toHaveCount(4);
  await page.locator('.thumb.active .tagin').fill('warm');   // already there
  await page.locator('.thumb.active .tagin').press('Enter');
  await expect(page.locator('.thumb.active .tags .tag')).toHaveCount(4);
  await page.locator('.thumb.active .tag', { hasText: '#sky' }).locator('.x').click();
  await expect(page.locator('.thumb.active .tags .tag')).toHaveCount(3);
  await page.locator('.thumb.active .tagin').press('Backspace');
  await expect(page.locator('.thumb.active .tags .tag')).toHaveText(['#warm×', '#tones×']);
  await expect(page.locator('.thumb.active .tagin')).toBeFocused();
});

test('filter by tags and by text; nothing matching says so', async ({ page }) => {
  await openWithHalves(page);
  await page.locator('.thumb.active .tagin').fill('warm');
  await page.locator('.thumb.active .tagin').press('Enter');
  const bar = page.locator('#tagBar');
  await expect(bar.locator('.tag')).toHaveText(['#warm']);
  await bar.locator('.tag').click();
  await expect(bar.locator('.tag.on')).toHaveCount(1);
  expect(await names(page)).toEqual(['halves.png']);
  await bar.locator('.tag').click();
  expect(await names(page)).toHaveLength(2);
  await page.locator('#gfilter').fill('SUNSET');
  expect(await names(page)).toEqual(['Sample sunset.png']);
  await page.locator('#gfilter').fill('warm');   // tags count as text too
  expect(await names(page)).toEqual(['halves.png']);
  await page.locator('#gfilter').fill('zebra');
  await expect(page.locator('#thumbs .grp-empty')).toHaveText('No images match');
  await page.locator('#gfilter').fill('');
  // removing the last image with a tag drops it from the bar
  await page.locator('.thumb.active .tag .x').click();
  await expect(bar).toBeHidden();
});

test('groups stay filtered and expanded while searching', async ({ page }) => {
  await openWithHalves(page);
  await page.locator('#newGroup').click();
  await page.locator('.thumb.active .gsel').selectOption({ label: 'Group 1' });
  await page.locator('.grp[data-g] .chev').click();
  await page.locator('#gfilter').fill('halves');
  await expect(page.locator('.grp[data-g]')).not.toHaveClass(/collapsed/);
  await expect(page.locator('.grp')).toHaveCount(1);
});

test('the gallery and its groups are saved', async ({ page }) => {
  await openWithHalves(page);
  await page.locator('#newGroup').click();
  await page.locator('.thumb.active .gsel').selectOption({ label: 'Group 1' });
  await page.locator('.thumb.active .tagin').fill('kept');
  await page.locator('.thumb.active .tagin').press('Enter');
  await saved(page);
  await page.reload();
  await expect(page.locator('.grp[data-g] .thumb')).toHaveCount(1);
  await expect(page.locator('#tagBar .tag')).toHaveText(['#kept']);
  await expect(page.locator('.thumb.active input.name')).toHaveValue('halves.png');
});

test('image names and tags are shown as text, never as markup', async ({ page }) => {
  await openApp(page);
  await addImages(page, [file('<img src=x onerror="window.__xss=1">.png', halves())]);
  await page.locator('.thumb', { hasText: 'Sample' }).click();
  await expect(page.locator('.thumb div.name').last()).toHaveText('<img src=x onerror="window.__xss=1">.png');
  expect(await page.evaluate(() => window.__xss)).toBeUndefined();
});
