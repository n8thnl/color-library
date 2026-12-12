// The page inside the Mac app: the menu-bar actions (window.__app), the state it reports to the menus,
// and native-fs.js over a fake of the app's file bridge (an in-memory folder), as WKWebView would provide them.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { openApp, openWithHalves, clickImage, hexes, toast, halves, hexOf, RED, BLUE } from './helpers.js';

const shim = readFileSync(new URL('../native/native-fs.js', import.meta.url), 'utf8');

// A stand-in for Bridge.swift and the "state" and "native" message handlers. Folder contents live in
// sessionStorage, so they survive reloads like a folder on disk.
function fakeApp() {
  const fs = JSON.parse(sessionStorage.getItem('fakefs') || '{}');
  const keep = () => sessionStorage.setItem('fakefs', JSON.stringify(fs));
  window.__states = []; window.__native = []; window.__clip = null;
  const fail = (name, msg) => Promise.reject(new Error(`${name}: ${msg}`));
  const ok = v => Promise.resolve(v);
  const isDir = p => Object.keys(fs).some(k => k.startsWith(p + '/')) || fs[p] === 'DIR';
  window.webkit = { messageHandlers: {
    state: { postMessage: s => window.__states.push(s) },
    native: { postMessage: m => {
      window.__native.push(m.op);
      const p = m.path && 'f/' + m.path;
      if (m.path && (m.path.includes('..') || m.path.startsWith('/'))) return fail('SecurityError', 'Path outside the folder');
      switch (m.op) {
        case 'pickFolder': return sessionStorage.getItem('cancelPick') ? fail('AbortError', 'The user aborted a request.') : ok({ id: 'f1', name: 'Paintings' });
        case 'restoreFolder': return sessionStorage.getItem('gone') ? fail('NotFoundError', 'The folder was moved or deleted') : ok({ id: m.id, name: 'Paintings' });
        case 'stat': return (m.expect === 'dir' ? isDir(p) : typeof fs[p] === 'string' && fs[p] !== 'DIR') ? ok({ ok: true }) : fail('NotFoundError', `${m.path} not found`);
        case 'read': return p in fs ? ok({ data: fs[p], mtime: 1000 }) : fail('NotFoundError', `${m.path} not found`);
        case 'write': fs[p] = m.data; keep(); return ok({ ok: true });
        case 'mkdir': fs[p] = 'DIR'; keep(); return ok({ ok: true });
        case 'remove': delete fs[p]; keep(); return ok({ ok: true });
        case 'pickSaveFile': return ok({ token: 't1', name: m.name });
        case 'writeSaveFile': window.__savedFile = atob(m.data); return ok({ ok: true });
        case 'copyText': window.__clip = m.text; return ok({ ok: true });
        default: return Promise.reject('weird');
      }
    } },
  } };
}
async function openNative(page, { first } = {}) {
  await page.addInitScript(fakeApp);
  await page.addInitScript(shim);
  if (first) await page.addInitScript(first);
  await openApp(page);
}
const run = (page, name, arg) => page.evaluate(([n, a]) => window.__app.run(n, a), [name, arg]);
const lastState = page => page.evaluate(() => window.__states.at(-1));
const pngFile = (name = 'n.png') => ({ name, type: 'image/png', data: halves().toString('base64') });

test('in the app the page hides its own menu bar', async ({ page }) => {
  await openNative(page);
  await expect(page.locator('html')).toHaveClass(/native/);
  await expect(page.locator('.menubar .menu-btn').first()).toBeHidden();
  await expect(page.locator('header h1')).toBeHidden();
});

test('the page reports its state for the menu bar', async ({ page }) => {
  await openNative(page);
  await expect.poll(() => lastState(page)).toMatchObject({ canUndo: false, canRedo: false, dirty: false, autosave: true, folder: '',
    guide: false, colorInfo: 'rgb', sample: 1, hasImage: true, hasColors: false, theme: 'system' });
  await run(page, 'addImages', [pngFile()]);
  await clickImage(page, 0.25, 0.5);
  await expect.poll(() => lastState(page)).toMatchObject({ canUndo: true, hasColors: true });
  await expect(page.locator('#storageInfo')).toHaveText('Saving inside the app');
  await expect(page.locator('#status')).toHaveText('Saved');
  await expect(page.locator('#status')).toHaveAttribute('title', 'Saved inside the app');
});

test('menu actions: images, palettes, groups, undo, view and settings', async ({ page }) => {
  await openNative(page);
  await run(page, 'addImages', [pngFile('menu.png')]);
  await expect(page.locator('.thumb.active input.name')).toHaveValue('menu.png');
  await run(page, 'newPalette');
  await expect(page.locator('#palList > li')).toHaveCount(1);
  await run(page, 'undo');
  await expect(page.locator('#palList > li.empty')).toHaveCount(1);
  await run(page, 'redo');
  await expect(page.locator('#palList > li:not(.empty)')).toHaveCount(1);
  await run(page, 'newGroup');
  await expect(page.locator('.grp[data-g]')).toHaveCount(1);
  await run(page, 'zoomIn'); await run(page, 'zoomOut'); await run(page, 'actualSize');
  await expect(page.locator('#zoomLabel')).toHaveText('100%');
  await run(page, 'fit');
  await expect(page.locator('#zoomLabel')).not.toHaveText('100%');
  await run(page, 'toggleGuide');
  await expect(page.locator('#guide')).toBeVisible();
  await run(page, 'colorInfo', 'hsl');
  await expect.poll(() => lastState(page).then(s => s.colorInfo)).toBe('hsl');
  await run(page, 'colorInfo', 'bogus');
  await expect.poll(() => lastState(page).then(s => s.colorInfo)).toBe('rgb');
  await run(page, 'theme', 'dark');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await run(page, 'sample', 5);
  await expect(page.locator('#sample')).toHaveValue('5');
  await run(page, 'toggleAutosave');
  await expect.poll(() => lastState(page).then(s => s.autosave)).toBe(false);
  await run(page, 'toggleAutosave');
  await run(page, 'resizePanel');
  await expect(page.locator('#w')).toBeFocused();
  await page.locator('#w').fill('100'); await page.locator('#w').press('Enter');
  await run(page, 'resetSize');
  await expect(page.locator('#w')).toHaveValue('200');
  await run(page, 'renameImage');
  await expect(page.locator('.thumb.active input.name')).toBeFocused();
  await page.keyboard.press('Escape');
  await run(page, 'deleteImage');
  await expect(page.locator('.thumb')).toHaveCount(1);
  await run(page, 'save');
  const err = page.waitForEvent('console', m => m.type() === 'error');
  await run(page, 'noSuchAction');
  expect((await err).text()).toBe('unknown action noSuchAction');
});

test('Edit ▸ Undo while typing in a field undoes the typing', async ({ page }) => {
  await openNative(page);
  await page.locator('#gfilter').click();
  await page.keyboard.insertText('abc');
  await run(page, 'undo');
  await expect(page.locator('#gfilter')).toHaveValue('');
  await run(page, 'redo');
  await expect(page.locator('#gfilter')).toHaveValue('abc');
});

test('copying goes through the app (WebKit needs a fresh click otherwise)', async ({ page }) => {
  await openNative(page);
  await run(page, 'addImages', [pngFile()]);
  await clickImage(page, 0.25, 0.5); await clickImage(page, 0.75, 0.5);
  await run(page, 'copyPaletteAs', 'hex');
  expect(await page.evaluate(() => window.__clip)).toBe(`${hexOf(RED)}\n${hexOf(BLUE)}`);
  await run(page, 'export');
  await page.locator('#copyGo').click();
  await expect(toast(page)).toHaveText(/Copied state/);
  const state = await page.evaluate(() => window.__clip);
  expect(state.startsWith('ICPAL1:')).toBe(true);
  // File ▸ Paste Copied State hands the clipboard text over
  await run(page, 'pasteText', state);
  await expect(toast(page)).toHaveText('Imported 1 image + 1 palette');
  await run(page, 'pasteText', 'nothing useful');
  await expect(toast(page)).toHaveText('The clipboard doesn’t contain a copied state');
  await run(page, 'pasteText', null);
  await expect(toast(page)).toHaveText('The clipboard doesn’t contain a copied state');
});

test('File ▸ Import hands files to the page', async ({ page }) => {
  await openNative(page);
  const data = Buffer.from(JSON.stringify({ format: 'icpal', version: 1, images: [{ ...pngFile('imp.png'), palettes: [] }] })).toString('base64');
  await run(page, 'importFiles', [{ name: 'x.icpal', type: 'application/json', data }]);
  await expect(page.locator('.thumb.active input.name')).toHaveValue('imp.png');
});

test('Export ▸ Save file and Save as PNG go through the app’s save panel', async ({ page }) => {
  await openNative(page);
  await run(page, 'addImages', [pngFile('p.png')]);
  await run(page, 'export');
  await page.locator('#exportGo').click();
  await expect(toast(page)).toHaveText('Exported p.icpal');
  expect(JSON.parse(await page.evaluate(() => window.__savedFile)).format).toBe('icpal');
  await run(page, 'savePng');
  await expect(toast(page)).toHaveText('Saved p-200x100.png');
  expect(await page.evaluate(() => window.__savedFile.slice(1, 4))).toBe('PNG');
});

test('a working folder through the app: choose, save, reopen on launch, stop using it', async ({ page }) => {
  await openNative(page);
  await run(page, 'addImages', [pngFile('f.png')]);
  await run(page, 'chooseFolder');
  await expect(toast(page)).toHaveText('Now saving to “Paintings”');
  await expect.poll(() => lastState(page).then(s => s.folder)).toBe('Paintings');
  await clickImage(page, 0.25, 0.5);
  await expect(page.locator('#status')).toHaveText('Saved');
  const files = await page.evaluate(() => Object.keys(JSON.parse(sessionStorage.getItem('fakefs'))).sort());
  expect(files.filter(f => f.endsWith('.json'))).toEqual(['f/project.json']);
  expect(files.filter(f => f.startsWith('f/images/') && f !== 'f/images')).toHaveLength(2);
  await page.reload();
  await expect(toast(page)).toHaveText('Opened “Paintings”');
  expect(await hexes(page)).toEqual([hexOf(RED)]);
  // deleting an image deletes its file
  await run(page, 'deleteImage');
  await expect(page.locator('#status')).toHaveText('Saved');
  await expect.poll(() => page.evaluate(() => window.__native.includes('remove'))).toBe(true);
  await run(page, 'stopFolder');
  await expect(toast(page)).toHaveText('Using browser storage');
  await expect(page.locator('#storageInfo')).toHaveText('Saving inside the app');
});

test('a folder that can’t be reopened asks to choose it again', async ({ page }) => {
  await openNative(page);
  await run(page, 'chooseFolder');
  await expect(toast(page)).toHaveText('Now saving to “Paintings”');
  await page.evaluate(() => sessionStorage.setItem('gone', '1'));
  await page.reload();
  await expect(page.locator('#empty')).toContainText('Working folder Paintings needs permission again.');
  await page.evaluate(() => sessionStorage.removeItem('gone'));
  await page.locator('#reconnect').click();
  await expect(toast(page)).toHaveText('Opened “Paintings”');
});

test('the folder picker can be cancelled', async ({ page }) => {
  await openNative(page, { first: () => sessionStorage.setItem('cancelPick', '1') });
  await run(page, 'chooseFolder');
  await page.waitForTimeout(200);
  await expect(page.locator('#storageInfo')).toHaveText('Saving inside the app');
});

test('native-fs.js turns bridge errors into DOMExceptions and blocks paths out of the folder', async ({ page }) => {
  await openNative(page);
  const r = await page.evaluate(async () => {
    const out = {};
    const dir = await window.showDirectoryPicker();
    try { await dir.getFileHandle('missing.txt'); } catch (e) { out.missing = [e instanceof DOMException, e.name, e.message]; }
    out.escape = [];
    for (const n of ['..', '.', 'a/b', 'a\\b', '']) { try { await dir.getFileHandle(n, { create: true }); } catch (e) { out.escape.push(e.name); } }
    try { await dir.getDirectoryHandle('..'); } catch (e) { out.escape.push(e.name); }
    try { await dir.removeEntry('..'); } catch (e) { out.escape.push(e.name); }
    try { await window.webkit.messageHandlers.native.postMessage({ op: 'stat', id: dir.__native.id, path: '../x', expect: 'file' }); } catch (e) { out.bridgeEscape = String(e); }
    try { await window.webkit.messageHandlers.native.postMessage({ op: 'nope' }); } catch (e) { out.raw = String(e); }
    const sub = await dir.getDirectoryHandle('sub', { create: true });
    const fh = await sub.getFileHandle('a.json', { create: true });
    const w = await fh.createWritable(); await w.write('{"a":'); await w.write({ type: 'write', data: new Blob(['1}']) }); await w.close();
    const f = await (await (await dir.getDirectoryHandle('sub')).getFileHandle('a.json')).getFile();
    out.file = [f.name, f.type, await f.text(), f.lastModified];
    const other = await sub.getFileHandle('b.unknownext', { create: true });
    const w2 = await other.createWritable(); await w2.write(new Uint8Array([1, 2])); await w2.close();
    out.unknownType = (await other.getFile()).type;
    await sub.removeEntry('a.json');
    try { await sub.getFileHandle('a.json'); } catch (e) { out.removed = e.name; }
    out.perm = [await dir.queryPermission(), await dir.requestPermission()];
    out.handle = [dir.kind, dir.name, sub.name, JSON.stringify(dir.__native), sub.__native];
    const save = await window.showSaveFilePicker();
    out.saveName = save.name;
    return out;
  });
  expect(r.missing).toEqual([true, 'NotFoundError', 'missing.txt not found']);
  expect(r.escape).toEqual(Array(7).fill('TypeError'));   // refused by the shim, as Chrome refuses such names
  expect(r.bridgeEscape).toMatch(/SecurityError/);         // and by the bridge, if a path got there anyway
  expect(r.file).toEqual(['a.json', 'application/json', '{"a":1}', 1000]);
  expect(r.unknownType).toBe('');
  expect(r.removed).toBe('NotFoundError');
  expect(r.perm).toEqual(['granted', 'granted']);
  expect(r.handle).toEqual(['directory', 'Paintings', 'sub', '{"kind":"nativeDir","id":"f1","name":"Paintings"}', undefined]);
  expect(r.saveName).toBe('Untitled');
});

test('native-fs.js does nothing outside the app', async ({ page }) => {
  await page.addInitScript(shim);
  await openApp(page);
  await expect(page.locator('html')).not.toHaveClass(/native/);
  expect(await page.evaluate(() => typeof window.__nativeFS)).toBe('undefined');
});
