// Keeping the library: autosave to browser storage (IndexedDB) or to a working folder on disk,
// the save status in the toolbar, and opening the library at startup.
import { S } from './state.js';
import { $, toast, inApp, postState } from './dom.js';
import { esc } from '../lib/text.js';
import { uid } from '../lib/sanitize.js';
import { dbAll, dbPut, dbDel, metaGet, metaSet, metaDel } from '../storage/idb.js';
import { saveFolder, loadFolder, fileOf } from '../storage/folder.js';
import { history, updateHistoryUI } from './history.js';
import { addImageBlob, demoBlob, select, showEmpty, clearImageCaches } from './images.js';
import { renderGallery } from './gallery.js';

let backend = 'idb', dirHandle = null;
let stored = new Map();              // image id → saved (its pixels are already written)
let dirtyIds = new Set(), dirtyAll = false, dirty = false, saving = false, again = false, saveTimer = 0;
export let autosave = (() => { try { return localStorage.getItem('icp-autosave') !== 'off'; } catch { return true; } })();

/** What the Mac app's menu bar needs to know about storage. */
export const storageState = () => ({ dirty, autosave, folder: backend === 'dir' ? dirHandle.name : '' });

/** Marks an image (or, with null, only the library's layout) as changed; autosave writes it shortly. */
export function persist(img = S.current) {
  if (img) dirtyIds.add(img.id);
  dirty = true; setStatus();
  if (autosave) { clearTimeout(saveTimer); saveTimer = setTimeout(save, 300); }
}
/** Marks everything as changed (after an undo, or a move to another folder). */
export function markAll() { dirtyAll = true; persist(null); }

export async function save() {
  if (saving) { again = true; return; }
  if (!dirty) return;
  saving = true;
  const ids = dirtyIds, all = dirtyAll;
  dirtyIds = new Set(); dirtyAll = false; dirty = false; setStatus();
  try {
    if (backend === 'dir') stored = await saveFolder(dirHandle, S, stored);
    else await saveIdb(ids, all);
  } catch (e) {
    ids.forEach(i => dirtyIds.add(i)); dirtyAll = dirtyAll || all; dirty = true;
    toast('Save failed: ' + (e.message || e));
  }
  saving = false; setStatus();
  if (again) { again = false; save(); }
}
async function saveIdb(ids, all) {
  const live = new Map(S.images.map(i => [i.id, 1]));
  for (const rec of S.images) if (all || ids.has(rec.id) || !stored.has(rec.id)) await dbPut(rec);
  for (const id of stored.keys()) if (!live.has(id)) await dbDel(id);
  await metaSet('groups', S.groups);
  stored = live;
}

/** Replaces the library in memory with another one (an opened folder, or browser storage again). */
async function resetWorkspace(recs, storedMap, curId, groups) {
  clearImageCaches();
  S.images = recs; S.groups = groups; S.tagFilter.clear(); S.current = null; stored = storedMap;
  history.clear();
  dirtyIds = new Set(); dirtyAll = false; dirty = false;
  updateHistoryUI(); setStatus();
  const id = (S.images.find(i => i.id === curId) || S.images[S.images.length - 1])?.id;
  if (id) await select(id); else showEmpty();
  renderGallery();
}
async function openDir(h) {
  const res = await loadFolder(h, file => toast('Missing ' + file));
  // in the Mac app a folder handle can't be stored, so store what it needs to reopen it
  backend = 'dir'; dirHandle = h; await metaSet('dir', h.__native || h);
  if (res) {
    await resetWorkspace(res.recs, new Map(res.recs.map(r => [r.id, fileOf(r)])), res.current, res.groups);
    toast(`Opened “${h.name}”`);
  } else {
    // empty folder: current work moves into it
    stored = new Map(); markAll(); await save();
    toast(`Now saving to “${h.name}”`);
  }
  setStatus();
}
export async function chooseFolder() {
  if (!window.showDirectoryPicker) { toast('This browser can’t use folders — try Chrome or Edge'); return; }
  let h;
  try { h = await window.showDirectoryPicker({ id: 'icp', mode: 'readwrite' }); }
  catch (e) {
    if (e.name !== 'AbortError') toast('This browser blocked folder access (' + e.name + '). Open the page in Chrome or Edge.');
    return;
  }
  if (dirty) await save();   // flush pending work to the old location first
  try { await openDir(h); } catch (e) { toast('Could not open folder: ' + e.message); }
}
export async function switchToBrowser() {
  if (dirty) await save();
  backend = 'idb'; dirHandle = null; await metaDel('dir');
  const recs = await storedImages();
  await resetWorkspace(recs, new Map(recs.map(r => [r.id, 1])), null, (await metaGet('groups')) || []);
  toast('Using browser storage');
}
// records saved by earlier versions may lack tags
const storedImages = async () => (await dbAll()).sort((a, b) => a.created - b.created).map(r => ({ ...r, tags: Array.isArray(r.tags) ? r.tags : [] }));

export function setStatus() {
  const app = inApp(), inDir = backend === 'dir';
  $('#where').lastChild.textContent = inDir ? 'Change working folder…' : 'Save to a folder on disk…';
  $('#storageInfo').textContent = inDir ? `Saving to folder “${dirHandle.name}”` : app ? 'Saving inside the app' : 'Saving in this browser';
  $('#useBrowser').lastChild.textContent = app ? 'Stop using the folder' : 'Use browser storage instead';
  $('#useBrowser').hidden = !inDir;
  const st = $('#status');
  st.textContent = saving ? 'Saving…' : dirty ? 'Unsaved' : inDir || app ? 'Saved' : 'Saved (browser)';
  st.title = inDir ? 'Saved to the working folder' : app ? 'Saved inside the app' : 'Saved in this browser’s storage';
  st.className = dirty ? 'dirty' : '';
  $('#saveBtn').disabled = !dirty;
  postState();
}
export function setAutosave(on) {
  autosave = on; $('#autosave').checked = on;
  try { localStorage.setItem('icp-autosave', on ? 'on' : 'off'); } catch { /* private mode */ }
  setStatus(); if (on) save();
}

/** Opens the library: the remembered working folder, else browser storage (with a sample image the first time). */
export async function openLibrary() {
  setStatus(); updateHistoryUI();
  try { navigator.storage?.persist?.(); } catch { /* not offered */ }
  let h = await metaGet('dir');
  if (h && h.kind === 'nativeDir') {   // Mac app: reopen the remembered folder
    const saved = h;
    try { h = await window.__nativeFS.restoreDir(saved); }
    catch {
      h = { name: saved.name, queryPermission: async () => 'prompt',
        requestPermission: async () => { await chooseFolder(); return 'handled'; } };
    }
  }
  if (h) {
    dirHandle = h; backend = 'dir'; setStatus();
    let perm = 'prompt';
    try { perm = await h.queryPermission({ mode: 'readwrite' }); } catch { /* ask again */ }
    if (perm === 'granted') { try { return await openDir(h); } catch (e) { toast('Could not open folder: ' + e.message); } }
    showEmpty(`<div>Working folder <b>${esc(h.name)}</b> needs permission again.
      <div style="margin-top:10px;display:flex;gap:8px;justify-content:center">
      <button class="primary" id="reconnect">Reconnect</button><button id="useBrowser2">Use browser storage</button></div></div>`);
    $('#reconnect').onclick = async () => {
      try { if (await h.requestPermission({ mode: 'readwrite' }) === 'granted') await openDir(h); }
      catch (e) { toast(e.message); }
    };
    $('#useBrowser2').onclick = switchToBrowser;
    return;
  }
  for (const rec of await storedImages()) { S.images.push(rec); stored.set(rec.id, 1); }
  S.groups = (await metaGet('groups')) || [];
  if (!S.images.length) {
    // the very first version kept a single palette in localStorage: it becomes the sample's palette
    let pals = [];
    try {
      const old = JSON.parse(localStorage.getItem('icp-palette') || '[]');
      if (old.length) pals = [{ id: uid(), alias: 'Palette 1', colors: old.map(c => ({ id: uid(), r: c.r, g: c.g, b: c.b, u: null, v: null })) }];
      localStorage.removeItem('icp-palette');
    } catch { /* unreadable: start fresh */ }
    await addImageBlob(await demoBlob(), 'Sample sunset.png', pals);
  }
  renderGallery();
  await select(S.images[S.images.length - 1].id);
}

export function setupStorage() {
  $('#where').onclick = chooseFolder;
  $('#useBrowser').onclick = switchToBrowser;
  $('#saveBtn').onclick = save;
  $('#autosave').checked = autosave;
  $('#autosave').onchange = e => setAutosave(e.target.checked);
  window.addEventListener('beforeunload', e => {
    if (!dirty) return;
    if (autosave) save(); else { e.preventDefault(); e.returnValue = ''; }
  });
}
