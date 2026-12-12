// Storage: autosave in the browser, saving by hand, and a working folder on disk.
// The folder picker is stubbed with a folder in the origin-private file system, a real FileSystemDirectoryHandle.
import { test, expect } from '@playwright/test';
import { openApp, openWithHalves, addImages, file, halves, clickImage, hexes, menu, toast, saved, storedImages, hexOf, RED } from './helpers.js';

const usePrivateFolder = name =>
  `window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle(${JSON.stringify(name)}, { create: true });`;
const readFolder = (page, name) => page.evaluate(async name => {
  const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle(name);
  const project = JSON.parse(await (await (await dir.getFileHandle('project.json')).getFile()).text());
  const files = []; for await (const [n] of (await dir.getDirectoryHandle('images')).entries()) files.push(n);
  return { project, files: files.sort() };
}, name);
const writeFolder = (page, name, project, images) => page.evaluate(async ([name, project, images]) => {
  const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle(name, { create: true });
  const put = async (d, n, data) => { const w = await (await d.getFileHandle(n, { create: true })).createWritable(); await w.write(data); await w.close(); };
  await put(dir, 'project.json', JSON.stringify(project));
  const img = await dir.getDirectoryHandle('images', { create: true });
  for (const [n, bytes] of Object.entries(images)) await put(img, n, new Uint8Array(bytes));
}, [name, project, images]);
async function chooseFolder(page) {
  await menu(page, 'File');
  await page.locator('#where').click();
}

test('changes autosave to the browser and come back after a reload', async ({ page }) => {
  await openWithHalves(page);
  await clickImage(page, 0.25, 0.5);
  await expect(page.locator('#status')).toHaveText('Saved (browser)');
  await expect(page.locator('#status')).toHaveAttribute('title', 'Saved in this browser’s storage');
  const recs = await storedImages(page);
  expect(recs.map(r => r.name)).toEqual(['Sample sunset.png', 'halves.png']);
  expect(recs[1].type).toBe('image/png');
  expect(recs[1].byteLength).toBeGreaterThan(0);   // pixels stored as bytes, not as a Blob
  expect(recs[1].palettes[0].colors[0]).toMatchObject({ r: 192, g: 48, b: 48 });
  await page.reload();
  await expect(page.locator('.thumb')).toHaveCount(2);
  expect(await hexes(page)).toEqual([hexOf(RED)]);
  await menu(page, 'File');
  await expect(page.locator('#storageInfo')).toHaveText('Saving in this browser');
});

test('deleted images are removed from storage', async ({ page }) => {
  await openWithHalves(page);
  await page.locator('.thumb.active').hover();
  await page.locator('.thumb.active .del').click();
  await saved(page);
  await expect.poll(async () => (await storedImages(page)).map(r => r.name)).toEqual(['Sample sunset.png']);
});

test('with autosave off: Unsaved until Save now; leaving asks first', async ({ page }) => {
  await openWithHalves(page);
  await saved(page);   // a save already queued would still write later changes
  await menu(page, 'File');
  await page.getByRole('menuitemcheckbox', { name: 'Autosave' }).click();
  await expect(page.locator('#autosave')).not.toBeChecked();
  await clickImage(page, 0.25, 0.5);
  await expect(page.locator('#status')).toHaveText('Unsaved');
  await expect(page.locator('#status')).toHaveClass('dirty');
  const asksToLeave = () => page.evaluate(() => { const e = new Event('beforeunload', { cancelable: true }); dispatchEvent(e); return e.defaultPrevented; });
  expect(await asksToLeave()).toBe(true);
  await menu(page, 'File');
  await expect(page.locator('#saveBtn')).toBeEnabled();
  await page.locator('#saveBtn').click();
  await expect(page.locator('#status')).toHaveText('Saved (browser)');
  await expect(page.locator('#saveBtn')).toBeDisabled();
  await page.reload();
  expect(await hexes(page)).toEqual([hexOf(RED)]);
  await expect(page.locator('#autosave')).not.toBeChecked();   // remembered
  expect(await asksToLeave()).toBe(false);   // nothing unsaved
  // turning autosave back on saves at once
  await clickImage(page, 0.25, 0.5);
  await menu(page, 'File');
  await page.getByRole('menuitemcheckbox', { name: 'Autosave' }).click();
  await expect(page.locator('#status')).toHaveText('Saved (browser)');
});

test('an older library that kept one palette in localStorage is moved into the sample image', async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('icp-palette', JSON.stringify([{ r: 1, g: 2, b: 3 }])); }
  });
  await openApp(page);
  expect(await hexes(page)).toEqual(['#010203']);
  expect(await page.evaluate(() => localStorage.getItem('icp-palette'))).toBeNull();
});

test('a working folder: an empty folder takes the current library', async ({ page }) => {
  await openWithHalves(page, { init: usePrivateFolder('lib') });
  await clickImage(page, 0.25, 0.5);
  await chooseFolder(page);
  await expect(toast(page)).toHaveText('Now saving to “lib”');
  await expect(page.locator('#status')).toHaveText('Saved');
  await expect(page.locator('#status')).toHaveAttribute('title', 'Saved to the working folder');
  const { project, files } = await readFolder(page, 'lib');
  expect(project).toMatchObject({ app: 'image-color-picker', version: 1, groups: [] });
  expect(project.images.map(i => i.name)).toEqual(['Sample sunset.png', 'halves.png']);
  expect(project.images[1].file).toMatch(/^images\/.+\.png$/);
  expect(project.current).toBe(project.images[1].id);
  expect(files).toEqual(project.images.map(i => i.file.slice(7)).sort());
  await menu(page, 'File');
  await expect(page.locator('#storageInfo')).toHaveText('Saving to folder “lib”');
  await expect(page.locator('#where')).toContainText('Change working folder…');
  await expect(page.locator('#useBrowser')).toBeVisible();
});

test('a working folder is reopened on the next visit and kept up to date', async ({ page }) => {
  await openWithHalves(page, { init: usePrivateFolder('lib2') });
  await chooseFolder(page);
  await expect(toast(page)).toHaveText('Now saving to “lib2”');
  await page.reload();
  await expect(toast(page)).toHaveText('Opened “lib2”');
  await expect(page.locator('.thumb')).toHaveCount(2);
  await clickImage(page, 0.25, 0.5);
  await saved(page);
  await page.locator('.thumb.active').hover();
  await page.locator('.thumb.active .del').click();
  await saved(page);
  await expect.poll(async () => (await readFolder(page, 'lib2')).files.length).toBe(1);
});

test('choosing a folder that already holds a library opens it', async ({ page }) => {
  await openApp(page, { init: usePrivateFolder('existing') });
  const bytes = [...halves()];
  await writeFolder(page, 'existing', {
    app: 'image-color-picker', version: 1, current: 'b', groups: [{ id: 'g1', name: 'Shared', collapsed: false }],
    images: [
      { id: 'a', name: 'A.png', origW: 200, origH: 100, w: 200, h: 100, created: 1, file: 'images/a.png', group: 'g1', tags: ['x'], palettes: [] },
      { id: 'b', name: 'B.png', origW: 200, origH: 100, w: 200, h: 100, created: 2, file: 'images/b.png', palettes: [{ id: 'p', alias: 'Kept', colors: [{ id: 'c', r: 1, g: 2, b: 3, u: 0.5, v: 0.5 }] }], activePal: 'p' },
      { id: 'c', name: 'Missing.png', origW: 1, origH: 1, file: 'images/missing.png' },
    ],
  }, { 'a.png': bytes, 'b.png': bytes });
  await chooseFolder(page);
  await expect(page.locator('.thumb')).toHaveCount(2);
  await expect(page.locator('.thumb.active input.name')).toHaveValue('B.png');
  expect(await hexes(page)).toEqual(['#010203']);
  await expect(page.locator('.grp-head .gname')).toHaveValue('Shared');
  // undo history starts fresh with the opened library
  await expect(page.locator('#undoBtn')).toBeDisabled();
});

test('a folder’s project.json is read as plain data, whatever it holds', async ({ page }) => {
  await openApp(page, { init: usePrivateFolder('hostile') });
  await writeFolder(page, 'hostile', {
    current: 42, groups: 'nope',
    images: [{ id: { x: 1 }, name: '<img src=x onerror="window.__xss=1">', origW: -5, origH: 'big', w: 1e9, file: 'images/a.png',
      tags: ['  #Hello World  ', 7, null], palettes: [{ alias: '<b>x</b>', colors: [{ r: 999, g: -4, b: '12', u: 7, v: 'x', area: [0, 0, 1] }, null] }, 'junk'] }],
  }, { 'a.png': [...halves()] });
  await chooseFolder(page);
  await expect(page.locator('.thumb')).toHaveCount(1);
  await expect(page.locator('.thumb.active input.name')).toHaveValue('<img src=x onerror="window.__xss=1">');
  expect(await page.evaluate(() => window.__xss)).toBeUndefined();
  await expect(page.locator('.thumb.active .tags .tag').first()).toHaveText('#hello-world×');
  await expect(page.locator('#palList li .alias').first()).toHaveValue('<b>x</b>');
  expect((await hexes(page))[0]).toBe('#ff000c');
  await expect(page.locator('#w')).toHaveValue('12000');   // clamped to the largest working size
});

test('a folder without project.json that is not readable reports it', async ({ page }) => {
  await openApp(page, { init: usePrivateFolder('bad') });
  await page.evaluate(async () => {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('bad', { create: true });
    const w = await (await dir.getFileHandle('project.json', { create: true })).createWritable(); await w.write('{ not json'); await w.close();
  });
  await chooseFolder(page);
  await expect(toast(page)).toHaveText(/^Could not open folder: /);
});

test('a working folder that needs permission again offers Reconnect or browser storage', async ({ page }) => {
  await openWithHalves(page, { init: usePrivateFolder('perm') });
  await chooseFolder(page);
  await expect(toast(page)).toHaveText('Now saving to “perm”');
  await page.addInitScript(() => {
    FileSystemHandle.prototype.queryPermission = async () => 'prompt';
    FileSystemHandle.prototype.requestPermission = async () => 'granted';
  });
  await page.reload();
  await expect(page.locator('#empty')).toContainText('Working folder perm needs permission again.');
  await page.locator('#reconnect').click();
  await expect(page.locator('.thumb')).toHaveCount(2);
  await page.reload();
  await page.locator('#useBrowser2').click();
  await expect(toast(page)).toHaveText('Using browser storage');
  await expect(page.locator('.thumb')).toHaveCount(2);   // the browser copy from before the folder
});

test('Use browser storage instead leaves the folder', async ({ page }) => {
  await openWithHalves(page, { init: usePrivateFolder('leave') });
  await chooseFolder(page);
  await menu(page, 'File');
  await page.locator('#useBrowser').click();
  await expect(toast(page)).toHaveText('Using browser storage');
  await menu(page, 'File');
  await expect(page.locator('#useBrowser')).toBeHidden();
  await page.reload();
  await expect(page.locator('#status')).toHaveText('Saved (browser)');
});

test('browsers without folder access say so; a refused picker is reported', async ({ page }) => {
  await openApp(page, { init: () => { delete window.showDirectoryPicker; } });
  await chooseFolder(page);
  await expect(toast(page)).toHaveText('This browser can’t use folders — try Chrome or Edge');
  await page.evaluate(() => { window.showDirectoryPicker = async () => { throw new DOMException('no', 'SecurityError'); }; });
  await chooseFolder(page);
  await expect(toast(page)).toHaveText(/blocked folder access \(SecurityError\)/);
  await page.evaluate(() => { window.showDirectoryPicker = async () => { throw new DOMException('no', 'AbortError'); }; });
  await chooseFolder(page);
  await page.waitForTimeout(200);
  await expect(page.locator('#status')).toHaveText('Saved (browser)');
});

test('a failed save is reported and retried later', async ({ page }) => {
  await openWithHalves(page, { init: usePrivateFolder('fail') });
  await chooseFolder(page);
  await expect(toast(page)).toHaveText('Now saving to “fail”');
  await page.evaluate(() => {
    const orig = FileSystemFileHandle.prototype.createWritable;
    window.__restore = () => { FileSystemFileHandle.prototype.createWritable = orig; };
    FileSystemFileHandle.prototype.createWritable = async () => { throw new Error('disk full'); };
  });
  await clickImage(page, 0.25, 0.5);
  await expect(toast(page)).toHaveText('Save failed: disk full');
  await expect(page.locator('#status')).toHaveText('Unsaved');
  await page.evaluate(() => window.__restore());
  await page.keyboard.press('ControlOrMeta+s');
  await expect(page.locator('#status')).toHaveText('Saved');
  const { project } = await readFolder(page, 'fail');
  expect(project.images[1].palettes[0].colors).toHaveLength(1);
});

test('adding many images quickly saves all of them', async ({ page }) => {
  await openApp(page);
  await addImages(page, [file('1.png', halves()), file('2.png', halves()), file('3.png', halves())]);
  await clickImage(page, 0.25, 0.5);
  await saved(page);
  await expect.poll(async () => (await storedImages(page)).length).toBe(4);
});
