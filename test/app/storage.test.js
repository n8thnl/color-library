// Keeping the library: autosave to browser storage, save status, working folders, switching back.
import { describe, it, expect, beforeAll, afterEach, vi } from 'vitest';
import { boot, $, $$, until, tick, halves, png, toastText } from './harness.js';
import { S } from '../../src/app/state.js';
import { dbPut, dbAll, metaGet } from '../../src/storage/idb.js';
import { persist, save, setAutosave, chooseFolder, switchToBrowser, markAll, storageState } from '../../src/app/storage.js';
import { removeImage } from '../../src/app/images.js';

const opfsDir = async (name, { fresh = true } = {}) => {
  const root = await navigator.storage.getDirectory();
  if (fresh) await root.removeEntry(name, { recursive: true }).catch(() => {});
  return root.getDirectoryHandle(name, { create: true });
};
const status = () => $('#status').textContent;
const savedNow = () => until(() => status().startsWith('Saved'), 'saved');

beforeAll(async () => {
  await boot({
    before: async () => {
      const blob = await halves();
      await dbPut({ id: 'second', name: 'second.png', blob, created: 2, origW: 200, origH: 100, w: 200, h: 100, palettes: [], activePal: null, group: 'g', tags: ['t'] });
      await dbPut({ id: 'first', name: 'first.png', blob, created: 1, origW: 200, origH: 100, w: 200, h: 100, palettes: [], activePal: null, group: null });
      const { metaSet } = await import('../../src/storage/idb.js');
      await metaSet('groups', [{ id: 'g', name: 'G', collapsed: false }]);
    },
  });
});
afterEach(() => { vi.restoreAllMocks(); delete window.showDirectoryPicker; delete window.__nativeFS; });

describe('browser storage', () => {
  it('opens what was saved, oldest first, the newest selected', () => {
    expect(S.images.map(i => i.id)).toEqual(['first', 'second']);
    expect(S.images[0].tags).toEqual([]);   // saved by a version without tags
    expect(S.current.id).toBe('second');
    expect(S.groups[0].name).toBe('G');
    expect(status()).toBe('Saved (browser)');
    expect($('#storageInfo').textContent).toBe('Saving in this browser');
    expect($('#useBrowser').hidden).toBe(true);
  });
  it('autosaves changes shortly after they’re made', async () => {
    S.current.name = 'renamed.png'; persist();
    expect(status()).toBe('Unsaved');
    expect($('#status').className).toBe('dirty');
    expect($('#saveBtn').disabled).toBe(false);
    await savedNow();
    expect((await dbAll()).find(r => r.id === 'second').name).toBe('renamed.png');
    expect($('#saveBtn').disabled).toBe(true);
  });
  it('a change during a save is saved after it', async () => {
    S.current.name = 'one'; persist(); const p = save();
    expect(status()).toBe('Saving…');
    S.current.name = 'two'; persist(); save();
    await p; await savedNow(); await tick(50); await savedNow();
    expect((await dbAll()).find(r => r.id === 'second').name).toBe('two');
    await save();   // nothing to save
  });
  it('a deleted image is removed from storage', async () => {
    const blob = await png(10, 10, g => g.fillRect(0, 0, 10, 10));
    S.images.push({ id: 'tmp', name: 'tmp', blob, created: 3, origW: 10, origH: 10, w: 10, h: 10, palettes: [], activePal: null, group: null, tags: [] });
    markAll(); await savedNow(); await tick(350); await savedNow();
    expect((await dbAll()).map(r => r.id)).toContain('tmp');
    await removeImage('tmp'); await tick(350); await savedNow();
    expect((await dbAll()).map(r => r.id)).not.toContain('tmp');
  });
  it('a failed save says so and is tried again with the next change', async () => {
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(() => { throw new DOMException('disk full', 'QuotaExceededError'); });
    S.current.name = 'failing'; persist();
    await until(() => toastText() === 'Save failed: disk full');
    expect(status()).toBe('Unsaved');
    vi.restoreAllMocks();
    persist(null); await savedNow();
    expect((await dbAll()).find(r => r.id === 'second').name).toBe('failing');
  });
  it('a failure without a message is shown as is', async () => {
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(() => { throw 'odd'; });
    persist();
    await until(() => toastText() === 'Save failed: odd');
    vi.restoreAllMocks(); persist(); await savedNow();
  });
  it('with autosave off, changes wait for Save; leaving asks first', async () => {
    $('#autosave').checked = false; $('#autosave').dispatchEvent(new Event('change'));
    expect(localStorage.getItem('icp-autosave')).toBe('off');
    S.current.name = 'manual'; persist();
    await tick(400);
    expect(status()).toBe('Unsaved');
    const leave = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(leave);
    expect(leave.defaultPrevented).toBe(true);
    $('#saveBtn').click(); await savedNow();
    expect((await dbAll()).find(r => r.id === 'second').name).toBe('manual');
    const again = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(again);   // nothing unsaved
    expect(again.defaultPrevented).toBe(false);
    S.current.name = 'on'; persist();
    setAutosave(true);   // turning it on saves
    await savedNow();
    expect((await dbAll()).find(r => r.id === 'second').name).toBe('on');
  });
  it('leaving with autosave on saves what’s pending', async () => {
    S.current.name = 'leaving'; persist();
    const leave = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(leave);
    expect(leave.defaultPrevented).toBe(false);
    await savedNow();
    expect((await dbAll()).find(r => r.id === 'second').name).toBe('leaving');
  });
});

describe('working folders', () => {
  it('needs a browser that can use folders', async () => {
    await chooseFolder();
    expect(toastText()).toBe('This browser can’t use folders — try Chrome or Edge');
  });
  it('cancelling the folder picker does nothing; a blocked one says so', async () => {
    window.showDirectoryPicker = async () => { throw new DOMException('x', 'AbortError'); };
    $('#where').click(); await tick();
    expect(toastText()).not.toMatch(/blocked/);
    window.showDirectoryPicker = async () => { throw new DOMException('x', 'SecurityError'); };
    await chooseFolder();
    expect(toastText()).toBe('This browser blocked folder access (SecurityError). Open the page in Chrome or Edge.');
  });
  it('an empty folder takes the current library', async () => {
    const dir = await opfsDir('lib-a');
    window.showDirectoryPicker = async () => dir;
    S.current.name = 'pending'; persist();   // saved to browser storage first
    await chooseFolder();
    expect(toastText()).toBe('Now saving to “lib-a”');
    expect((await dbAll()).find(r => r.id === 'second').name).toBe('pending');
    const project = JSON.parse(await (await (await dir.getFileHandle('project.json')).getFile()).text());
    expect(project.images.map(i => i.file)).toEqual(['images/first.png', 'images/second.png']);
    expect(status()).toBe('Saved');
    expect($('#storageInfo').textContent).toBe('Saving to folder “lib-a”');
    expect($('#where').lastChild.textContent).toBe('Change working folder…');
    expect($('#useBrowser').hidden).toBe(false);
    expect((await metaGet('dir')).name).toBe('lib-a');
    expect(storageState()).toEqual({ dirty: false, autosave: true, folder: 'lib-a' });
    S.current.name = 'in folder'; persist(); await savedNow();
    const p2 = JSON.parse(await (await (await dir.getFileHandle('project.json')).getFile()).text());
    expect(p2.images[1].name).toBe('in folder');
  });
  it('a folder with a library opens it in place of the current one', async () => {
    const dir = await opfsDir('lib-a', { fresh: false });
    const other = await opfsDir('lib-b');
    window.showDirectoryPicker = async () => other;
    await chooseFolder();   // lib-b gets the library…
    S.images[0].name = 'only in b'; persist(); await savedNow();
    window.showDirectoryPicker = async () => dir;
    await chooseFolder();   // …and lib-a still has its own
    expect(toastText()).toBe('Opened “lib-a”');
    expect(S.images[0].name).toBe('first.png');
    expect(S.current.id).toBe('second');
  });
  it('a folder whose library can’t be read is reported, and the current library kept', async () => {
    const bad = await opfsDir('lib-bad');
    const w = await (await bad.getFileHandle('project.json', { create: true })).createWritable(); await w.write('{nope'); await w.close();
    window.showDirectoryPicker = async () => bad;
    await chooseFolder();
    expect(toastText()).toMatch(/^Could not open folder: /);
    expect(S.images).toHaveLength(2);
  });
  it('opens a library whose selected image is gone at its newest image', async () => {
    const dir = await opfsDir('lib-c');
    window.showDirectoryPicker = async () => dir;
    await chooseFolder();
    const h = await dir.getFileHandle('project.json');
    const project = JSON.parse(await (await h.getFile()).text());
    project.current = 'nope';
    const w = await h.createWritable(); await w.write(JSON.stringify(project)); await w.close();
    await chooseFolder();
    expect(S.current.id).toBe('second');
    project.images = []; const w2 = await h.createWritable(); await w2.write(JSON.stringify(project)); await w2.close();
    await chooseFolder();
    expect(S.current).toBeNull();
    expect($('#empty').style.display).toBe('flex');
  });
  it('switching back to browser storage opens what’s saved there', async () => {
    $('#useBrowser').click();
    await until(() => toastText() === 'Using browser storage');
    expect(S.images.map(i => i.id)).toEqual(['first', 'second']);
    expect(await metaGet('dir')).toBeUndefined();
    expect(status()).toBe('Saved (browser)');
    S.current.name = 'x'; persist();
    await switchToBrowser();   // saves what's pending first
    expect(S.current.name).toBe('x');
  });
  it('switching to a folder saves pending changes first', async () => {
    const dir = await opfsDir('lib-d');
    window.showDirectoryPicker = async () => dir;
    S.current.name = 'before folder'; persist();
    await chooseFolder();
    expect((await dbAll()).find(r => r.id === 'second').name).toBe('before folder');
    await switchToBrowser();
  });
});

describe('in the Mac app', () => {
  it('says the library is kept inside the app', () => {
    window.__nativeFS = {};
    persist(null);
    expect($('#storageInfo').textContent).toBe('Saving inside the app');
    expect($('#useBrowser').lastChild.textContent).toBe('Stop using the folder');
    expect($('#status').title).toBe('Saved inside the app');
    return savedNow().then(() => expect(status()).toBe('Saved'));
  });
  it('stores what the app needs to reopen a folder', async () => {
    const dir = await opfsDir('lib-native');
    dir.__native = { kind: 'nativeDir', name: 'lib-native', token: 't' };
    window.showDirectoryPicker = async () => dir;
    await chooseFolder();
    expect(await metaGet('dir')).toEqual({ kind: 'nativeDir', name: 'lib-native', token: 't' });
    await switchToBrowser();
  });
});

it('shows every saved image', () => expect($$('.thumb')).toHaveLength(2));
