// Browser storage (IndexedDB) and working folders (File System Access API, here on the origin-private file system).
import { describe, it, expect, beforeAll, vi } from 'vitest';
import { dbAll, dbPut, dbDel, metaGet, metaSet, metaDel } from '../src/storage/idb.js';
import { saveFolder, loadFolder, fileOf } from '../src/storage/folder.js';

const deleteDb = () => new Promise(r => { const q = indexedDB.deleteDatabase('image-color-picker'); q.onsuccess = q.onerror = q.onblocked = () => r(); });
const rec = (id, blob = new Blob(['px'], { type: 'image/png' })) => ({ id, name: id, blob, palettes: [], tags: [] });

describe('IndexedDB', () => {
  beforeAll(async () => {
    // a database from an older version, its images stored as Blobs
    await deleteDb();
    await new Promise((res, rej) => {
      const r = indexedDB.open('image-color-picker', 1);
      r.onupgradeneeded = () => {
        r.result.createObjectStore('meta');
        r.result.createObjectStore('images', { keyPath: 'id' }).put({ id: 'old', name: 'old', blob: new Blob(['o'], { type: 'image/gif' }) });
      };
      r.onsuccess = () => { r.result.close(); res(); }; r.onerror = () => rej(r.error);
    });
  });
  it('upgrades an older database and reads its records', async () => {
    const [old] = await dbAll();
    expect(old.name).toBe('old');
    expect(await old.blob.text()).toBe('o');
    expect(await metaGet('groups')).toBeUndefined();
  });
  it('stores pixels as bytes and reads them back as a Blob', async () => {
    await dbPut(rec('a'));
    const a = (await dbAll()).find(r => r.id === 'a');
    expect(a.blob.type).toBe('image/png');
    expect(await a.blob.text()).toBe('px');
    expect(a).not.toHaveProperty('bytes');
    await dbPut({ ...a, name: 'renamed' });   // a blob read back is stored again from its bytes
    expect((await dbAll()).find(r => r.id === 'a').name).toBe('renamed');
    await dbDel('a');
    expect((await dbAll()).map(r => r.id)).toEqual(['old']);
  });
  it('keeps meta values', async () => {
    await metaSet('groups', [{ id: 'g' }]);
    expect(await metaGet('groups')).toEqual([{ id: 'g' }]);
    await metaDel('groups');
    expect(await metaGet('groups')).toBeUndefined();
  });
  it('treats storage errors as nothing stored', async () => {
    const spies = ['getAll', 'get', 'put', 'delete'].map(m => vi.spyOn(IDBObjectStore.prototype, m).mockImplementation(() => { throw new DOMException('x', 'InvalidStateError'); }));
    expect(await dbAll()).toEqual([]);
    expect(await metaGet('k')).toBeUndefined();
    await metaSet('k', 1); await metaDel('k');
    spies.forEach(s => s.mockRestore());
  });
  it('reports a failed request', async () => {
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(() => {
      const q = {}; setTimeout(() => { q.error = new DOMException('full', 'QuotaExceededError'); q.onerror(); }); return q;
    });
    await expect(dbPut(rec('b'))).rejects.toThrow('full');
    vi.restoreAllMocks();
  });
});

describe('working folder', () => {
  let dir;
  const root = async name => {
    const opfs = await navigator.storage.getDirectory();
    await opfs.removeEntry(name, { recursive: true }).catch(() => {});
    return opfs.getDirectoryHandle(name, { create: true });
  };
  const read = async (d, path) => {
    let h = d; const parts = path.split('/');
    for (const p of parts.slice(0, -1)) h = await h.getDirectoryHandle(p);
    return (await (await h.getFileHandle(parts.at(-1))).getFile()).text();
  };
  const names = async d => { const out = []; for await (const k of d.keys()) out.push(k); return out.sort(); };
  beforeAll(async () => { dir = await root('folder-test'); });

  it('names image files by id and type', () => {
    expect(fileOf(rec('x'))).toBe('x.png');
    expect(fileOf(rec('y', new Blob([], { type: 'image/x-odd' })))).toBe('y.img');
  });
  it('writes new images once and project.json every time; removes files of deleted images', async () => {
    const a = rec('a'), b = rec('b', new Blob(['jj'], { type: 'image/jpeg' }));
    let stored = await saveFolder(dir, { images: [a, b], current: b, groups: [{ id: 'g' }] }, new Map());
    expect([...stored]).toEqual([['a', 'a.png'], ['b', 'b.jpg']]);
    expect(await names(await dir.getDirectoryHandle('images'))).toEqual(['a.png', 'b.jpg']);
    const meta = JSON.parse(await read(dir, 'project.json'));
    expect(meta).toMatchObject({ app: 'image-color-picker', version: 1, current: 'b', groups: [{ id: 'g' }] });
    expect(meta.images[1]).toEqual({ id: 'b', name: 'b', palettes: [], tags: [], file: 'images/b.jpg' });
    a.blob = new Blob(['changed'], { type: 'image/png' });   // already written: not written again
    stored = await saveFolder(dir, { images: [a], current: null, groups: [] }, new Map([...stored, ['gone', 'gone.png']]));
    expect(await read(dir, 'images/a.png')).toBe('px');
    expect(await names(await dir.getDirectoryHandle('images'))).toEqual(['a.png']);
    expect(JSON.parse(await read(dir, 'project.json')).current).toBeNull();
  });
  it('reads a library back, cleaned, skipping missing files', async () => {
    const d = await root('folder-read');
    const imgs = await d.getDirectoryHandle('images', { create: true });
    const w = await (await imgs.getFileHandle('a.png', { create: true })).createWritable(); await w.write('px'); await w.close();
    const project = { current: 7, groups: [{ id: 'g', name: 'G' }], images: [
      { id: 'a', name: 'A', origW: 10, origH: 10, file: 'images/a.png', tags: ['#Hello World'], palettes: [{ id: 'p', colors: [{ r: 999 }] }] },
      { id: 'b', file: 'images/missing.png' }, { id: 'c', file: '../escape.png' }, { id: 'd', file: 'other/a.png' },
      { id: 'e', file: 'images/a.png/x' }, { id: 'f', file: 'images/' }, null,
    ] };
    const pw = await (await d.getFileHandle('project.json', { create: true })).createWritable(); await pw.write(JSON.stringify(project)); await pw.close();
    const missing = [];
    const res = await loadFolder(d, f => missing.push(f));
    expect(res.current).toBe('7');
    expect(res.groups).toEqual([{ id: 'g', name: 'G', collapsed: false }]);
    expect(res.recs).toHaveLength(1);
    expect(res.recs[0]).toMatchObject({ id: 'a', tags: ['hello-world'], palettes: [{ colors: [{ r: 255 }] }] });
    expect(await res.recs[0].blob.text()).toBe('px');
    expect(missing).toEqual(['images/missing.png', '../escape.png', 'other/a.png', 'images/a.png/x', 'images/', 'null']);
  });
  it('an empty folder has no library; a broken project.json is an error', async () => {
    const d = await root('folder-empty');
    expect(await loadFolder(d, () => {})).toBeNull();
    const write = async text => { const w = await (await d.getFileHandle('project.json', { create: true })).createWritable(); await w.write(text); await w.close(); };
    await write('{nope');
    await expect(loadFolder(d, () => {})).rejects.toThrow(SyntaxError);
    await write('null');
    await expect(loadFolder(d, () => {})).rejects.toThrow('project.json doesn’t hold a library');
    await write('{"images": "x"}');
    expect(await loadFolder(d, () => {})).toEqual({ recs: [], current: null, groups: [] });
  });
});
