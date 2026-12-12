// Browser storage: IndexedDB database "image-color-picker".
//   images: one record per image (keyPath id), its pixels as bytes + MIME type
//   meta:   "groups" (the gallery's groups), "dir" (the working folder's handle, when one is used)
const DB = 'image-color-picker', VERSION = 2;

let dbp = null;
function db() {
  if (!dbp) dbp = new Promise((res, rej) => {
    const r = indexedDB.open(DB, VERSION);
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains('images')) d.createObjectStore('images', { keyPath: 'id' });
      if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta');
    };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
  return dbp;
}
const req = q => new Promise((res, rej) => { q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
const store = async (name, mode) => (await db()).transaction(name, mode).objectStore(name);

// Pixels are stored as bytes, not as a Blob: Safari/WebKit can't store again a Blob it read back
// from IndexedDB ("Error preparing Blob/File data"), which broke saving after an undo in the Mac app.
const blobBytes = new WeakMap();

/** Every stored image record, with its pixels as a Blob again. */
export async function dbAll() {
  let recs; try { recs = await req((await store('images')).getAll()); } catch { return []; }
  return recs.map(({ bytes, type, ...r }) => {
    if (bytes) { r.blob = new Blob([bytes], { type }); blobBytes.set(r.blob, bytes); }
    return r;   // older records still carry a Blob; they're rewritten as bytes on the next save
  });
}
export async function dbPut({ blob, ...rec }) {
  let bytes = blobBytes.get(blob);
  if (!bytes) { bytes = await blob.arrayBuffer(); blobBytes.set(blob, bytes); }
  return req((await store('images', 'readwrite')).put({ ...rec, bytes, type: blob.type }));
}
export const dbDel = async id => req((await store('images', 'readwrite')).delete(id));
export async function metaGet(k) { try { return await req((await store('meta')).get(k)); } catch { return undefined; } }
export async function metaSet(k, v) { try { await req((await store('meta', 'readwrite')).put(v, k)); } catch { /* storage unavailable */ } }
export async function metaDel(k) { try { await req((await store('meta', 'readwrite')).delete(k)); } catch { /* storage unavailable */ } }
