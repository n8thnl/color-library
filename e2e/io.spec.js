// Sharing: Export (.icpal file or copied text), Import, and pasting a copied state.
import { test, expect } from '@playwright/test';
import { openApp, openWithHalves, addImages, file, halves, clickImage, hexes, menu, toast, clipboard, hexOf, RED, BLUE } from './helpers.js';

const noPicker = () => { delete window.showSaveFilePicker; };
async function openExport(page) {
  await menu(page, 'File');
  await page.locator('#exportBtn').click();
  await expect(page.locator('#exportDlg')).toBeVisible();
}
async function exportFile(page, { what = 'both', scope = 'current', name } = {}) {
  await openExport(page);
  await page.locator(`#exportDlg [name=what][value=${what}]`).check();
  await page.locator(`#exportDlg [name=scope][value=${scope}]`).check();
  if (name != null) await page.locator('#exportName').fill(name);
  const dl = page.waitForEvent('download');
  await page.locator('#exportGo').click();
  const d = await dl;
  const chunks = []; for await (const c of await d.createReadStream()) chunks.push(c);
  return { name: d.suggestedFilename(), data: JSON.parse(Buffer.concat(chunks).toString()) };
}
const icpal = (data, name = 'shared.icpal') => file(name, Buffer.from(typeof data === 'string' ? data : JSON.stringify(data)), 'application/json');
async function importFiles(page, files) {
  await page.locator('#importFile').setInputFiles(files);
}
async function setup(page) {
  await openWithHalves(page, { init: noPicker });
  await clickImage(page, 0.25, 0.5); await clickImage(page, 0.75, 0.5);
  await page.locator('.thumb.active .tagin').fill('warm'); await page.locator('.thumb.active .tagin').press('Enter');
  await page.locator('#newGroup').click();
  await page.locator('.thumb.active .gsel').selectOption({ index: 1 });
}

test('the export dialog counts what it will include', async ({ page }) => {
  await setup(page);
  await openExport(page);
  await expect(page.locator('#exportName')).toHaveValue('halves');
  await expect(page.locator('#exportNote')).toHaveText('Will export 1 image + 1 palette.');
  await page.locator('[name=scope][value=all]').check();
  await expect(page.locator('#exportNote')).toHaveText('Will export 2 images + 1 palette.');
  await page.locator('[name=what][value=images]').check();
  await expect(page.locator('#exportNote')).toHaveText('Will export 2 images.');
  await page.locator('[name=what][value=palettes]').check();
  await page.locator('[name=scope][value=current]').check();
  await expect(page.locator('#exportNote')).toHaveText('Will export 1 palette.');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.locator('#exportDlg')).toBeHidden();
});

test('export is disabled when there is nothing of that kind; with no images at all it says so', async ({ page }) => {
  await openApp(page);
  await openExport(page);
  await page.locator('[name=what][value=palettes]').check();
  await expect(page.locator('#exportGo')).toBeDisabled();
  await expect(page.locator('#copyGo')).toBeDisabled();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await page.locator('.thumb.active').hover(); await page.locator('.thumb.active .del').click();
  await menu(page, 'File'); await page.locator('#exportBtn').click();
  await expect(toast(page)).toHaveText('Nothing to export yet');
});

test('Save file writes an .icpal with images, palettes, tags and group names', async ({ page }) => {
  await setup(page);
  const { name, data } = await exportFile(page, { name: 'my/pals:1.icpal' });
  expect(name).toBe('my-pals-1.icpal');   // characters a file name can't hold are replaced
  expect(data).toMatchObject({ format: 'icpal', version: 1, app: 'image-color-picker', contains: { images: true, palettes: true } });
  const [img] = data.images;
  expect(img).toMatchObject({ name: 'halves.png', origW: 200, origH: 100, w: 200, h: 100, tags: ['warm'], group: 'Group 1', type: 'image/png' });
  expect(img.palettes[0].colors.map(c => [c.r, c.g, c.b])).toEqual([RED, BLUE]);
  expect(Buffer.from(img.data, 'base64').subarray(1, 4).toString()).toBe('PNG');
  await expect(toast(page)).toHaveText(`Exported ${name}`);
});

test('export name: the image name without its extension, unsafe characters replaced', async ({ page }) => {
  await openApp(page, { init: noPicker });
  await addImages(page, [file('a:b*c?.photo.png', halves())]);
  await openExport(page);
  await expect(page.locator('#exportName')).toHaveValue('a-b-c-.photo');
  await page.locator('#exportName').fill('  ');
  const dl = page.waitForEvent('download');
  await page.locator('#exportGo').click();
  expect((await dl).suggestedFilename()).toBe('palettes.icpal');
});

test('palettes-only and images-only exports leave the other part out', async ({ page }) => {
  await setup(page);
  const pals = (await exportFile(page, { what: 'palettes' })).data;
  expect(pals.contains).toEqual({ images: false, palettes: true });
  expect(pals.images[0].data).toBeUndefined();
  expect(pals.images[0].palettes).toHaveLength(1);
  const imgs = (await exportFile(page, { what: 'images', scope: 'all' })).data;
  expect(imgs.images).toHaveLength(2);
  expect(imgs.images[0].palettes).toBeUndefined();
  expect(imgs.images[1].group).toBe('Group 1');
  expect(imgs.images[0].group).toBeNull();
});

test('an exported file imports back as new images with their palettes, tags and group', async ({ page, browser }) => {
  await setup(page);
  const { data } = await exportFile(page, { scope: 'all' });
  const other = await browser.newPage();
  await openApp(other);
  await importFiles(other, [icpal(data)]);
  await expect(toast(other)).toHaveText('Imported 2 images + 1 palette');
  await expect(other.locator('.thumb')).toHaveCount(3);
  await expect(other.locator('.thumb.active input.name')).toHaveValue('halves.png');
  expect(await hexes(other)).toEqual([hexOf(RED), hexOf(BLUE)]);
  await expect(other.locator('.grp[data-g] .gname')).toHaveValue('Group 1');
  await expect(other.locator('#tagBar .tag')).toHaveText(['#warm']);
  // importing again matches the group by name instead of making another
  await importFiles(other, [icpal(data)]);
  await expect(other.locator('.grp[data-g]')).toHaveCount(1);
  await other.keyboard.press('ControlOrMeta+z');
  await expect(other.locator('.thumb')).toHaveCount(3);
  await other.close();
});

test('palettes-only files join the same image, or the current one when its shape matches', async ({ page }) => {
  await setup(page);
  const { data } = await exportFile(page, { what: 'palettes' });
  await importFiles(page, [icpal(data)]);
  await expect(toast(page)).toHaveText('Imported 1 palette');
  await expect(page.locator('#palList > li')).toHaveCount(2);
  await expect(page.locator('.marker.ghost')).toHaveCount(2);   // dots kept: same image
  // a different image of the same shape keeps the dots; another shape drops them
  await addImages(page, [file('same-shape.png', halves(400, 200))]);
  await importFiles(page, [icpal({ ...data, images: [{ ...data.images[0], id: 'elsewhere' }] })]);
  await expect(page.locator('.marker')).toHaveCount(2);
  await addImages(page, [file('square.png', halves(100, 100))]);
  await importFiles(page, [icpal({ ...data, images: [{ ...data.images[0], id: 'elsewhere' }] })]);
  await expect(page.locator('#list li[data-id]')).toHaveCount(2);
  await expect(page.locator('.marker')).toHaveCount(0);
});

test('palettes-only files need an open image', async ({ page }) => {
  await openApp(page);
  await page.locator('.thumb.active').hover(); await page.locator('.thumb.active .del').click();
  await importFiles(page, [icpal({ format: 'icpal', version: 1, images: [{ id: 'x', palettes: [{ alias: 'P', colors: [] }] }] })]);
  await expect(toast(page)).toHaveText('Nothing to import in that file');
});

test('files that are not .icpal are refused; newer versions import what they can', async ({ page }) => {
  await openApp(page);
  await importFiles(page, [icpal('{ broken', 'broken.icpal')]);
  await expect(toast(page)).toHaveText('broken.icpal isn’t a valid .icpal file');
  await importFiles(page, [icpal({ format: 'other' }, 'other.icpal')]);
  await expect(toast(page)).toHaveText('other.icpal isn’t a .icpal file');
  await importFiles(page, [icpal({ format: 'icpal', version: 9, images: [] }, 'future.icpal')]);
  await expect(toast(page)).toHaveText('Nothing to import in that file');
});

test('.icpal files dropped or added with the images are imported', async ({ page }) => {
  await openApp(page);
  const data = { format: 'icpal', version: 1, images: [{ name: 'In.png', type: 'image/png', data: halves().toString('base64'), palettes: [{ alias: 'P', colors: [{ r: 1, g: 2, b: 3 }] }] }] };
  await page.locator('#file').setInputFiles([icpal(data)]);
  await expect(page.locator('.thumb.active input.name')).toHaveValue('In.png');
  expect(await hexes(page)).toEqual(['#010203']);
});

test('imported data is cleaned: numbers clamped, text kept as text, unknown image types refused', async ({ page }) => {
  await openApp(page);
  await importFiles(page, [icpal({ format: 'icpal', version: 1, images: [
    { name: '<img src=x onerror="window.__xss=1">', type: 'image/png', data: halves().toString('base64'), w: 1e9, h: 50,
      tags: ['A b', 5], group: '<b>g</b>', palettes: [{ alias: '<i>p</i>', colors: [{ r: 999, g: -1, b: 12.6, u: 'x', v: 7, area: [0, 0] }] }] },
    { name: 'page.html', type: 'text/html', data: Buffer.from('<script>window.__xss=2</script>').toString('base64') },
  ] })]);
  await expect(page.locator('.thumb.active input.name')).toHaveValue('<img src=x onerror="window.__xss=1">');
  expect(await hexes(page)).toEqual(['#ff000d']);
  await expect(page.locator('#w')).toHaveValue('12000');
  await expect(page.locator('.grp-head .gname')).toHaveValue('<b>g</b>');
  await expect(page.locator('.thumb.active .tags .tag')).toHaveText(['#a-b×', '#5×']);
  await expect(page.locator('.thumb')).toHaveCount(2);   // the HTML "image" is not added
  expect(await page.evaluate(() => window.__xss)).toBeUndefined();
});

test('Copy as text and paste it into another window', async ({ page, browser }) => {
  await setup(page);
  await openExport(page);
  await page.locator('[name=scope][value=all]').check();
  await page.locator('#copyGo').click();
  await expect(toast(page)).toHaveText(/^Copied state \(\d+ KB\)\. Paste with ⌘V in the other browser\.$/);
  const text = await clipboard(page);
  expect(text.startsWith('ICPAL1:')).toBe(true);
  const other = await browser.newPage({ permissions: ['clipboard-read', 'clipboard-write'] });
  await openApp(other);
  await other.evaluate(t => {
    const dt = new DataTransfer(); dt.setData('text/plain', t);
    document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true }));
  }, text);
  await expect(toast(other)).toHaveText('Imported 2 images + 1 palette');
  // pasting into a text field imports too (the text would be useless there)
  await other.locator('#gfilter').focus();
  await other.evaluate(t => {
    const dt = new DataTransfer(); dt.setData('text/plain', t);
    document.querySelector('#gfilter').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, text);
  await expect(other.locator('.thumb')).toHaveCount(5);
  await expect(other.locator('#gfilter')).toHaveValue('');
  await other.close();
});

test('File ▸ Paste copied state reads the clipboard', async ({ page }) => {
  await setup(page);
  await openExport(page);
  await page.locator('#copyGo').click();
  await expect(toast(page)).toHaveText(/Copied state/);
  await menu(page, 'File'); await page.locator('#pasteBtn').click();
  await expect(toast(page)).toHaveText('Imported 1 image + 1 palette');
  await page.evaluate(() => navigator.clipboard.writeText('hello'));
  await menu(page, 'File'); await page.locator('#pasteBtn').click();
  await expect(toast(page)).toHaveText('The clipboard doesn’t contain a copied state');
  // plain .icpal JSON works too
  await page.evaluate(() => navigator.clipboard.writeText(JSON.stringify({ format: 'icpal', version: 1, images: [{ id: 'z', palettes: [{ alias: 'J', colors: [{ r: 9, g: 9, b: 9 }] }] }] })));
  await menu(page, 'File'); await page.locator('#pasteBtn').click();
  await expect(toast(page)).toHaveText('Imported 1 palette');
});

test('File ▸ Paste copied state explains a blocked clipboard', async ({ page, context }) => {
  await openApp(page);
  await context.clearPermissions();
  await page.evaluate(() => { navigator.clipboard.readText = async () => { throw new DOMException('no', 'NotAllowedError'); }; });
  await menu(page, 'File'); await page.locator('#pasteBtn').click();
  await expect(toast(page)).toHaveText('Clipboard access blocked: press ⌘V / Ctrl+V on the page instead');
});

test('a corrupt copied state is ignored', async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    const dt = new DataTransfer(); dt.setData('text/plain', 'ICPAL1:not-base64!!');
    document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true }));
  });
  await page.waitForTimeout(300);
  await expect(page.locator('.thumb')).toHaveCount(1);
});

test('copying falls back when the browser refuses the clipboard', async ({ page }) => {
  await setup(page);
  await page.evaluate(() => {
    navigator.clipboard.write = async () => { throw new Error('nope'); };
    navigator.clipboard.writeText = async () => { throw new Error('denied'); };
  });
  await openExport(page);
  await page.locator('#copyGo').click();
  await expect(toast(page)).toHaveText('Clipboard refused the copy: denied');
  // a swatch click falls back to the old copy command
  await page.locator('#list li').first().locator('.sw').click();
  await expect(toast(page)).toHaveText(/^Copied #|^Couldn’t copy: /);
});
