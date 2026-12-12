// Sharing a library: Export (an .icpal file, or the same as one copyable string), Import, and Paste.
//
// .icpal = JSON { format: "icpal", version: 1, app, exported, contains: { images, palettes }, images: [
//   { id, name, origW, origH, w, h, created, tags, group (a name), palettes?, activePal?, type?, data? (base64) } ] }
// An entry with data is a new image; one with palettes only adds them to that image (matched by id) or to the selected one.
import { S } from './state.js';
import { $, toast, clipWrite, nativeBridge } from './dom.js';
import { uid, str, cleanPal, cleanTags, imageType, num } from '../lib/sanitize.js';
import { plural, fmtSize, stem, safeFileName } from '../lib/text.js';
import { blobToB64, b64ToBlob, encodeState, decodeState, isStateText } from '../lib/codec.js';
import { cv } from './viewer.js';
import { checkpoint } from './history.js';
import { persist } from './storage.js';
import { addImageBlob, addFiles, select } from './images.js';
import { renderGallery } from './gallery.js';
import { renderSide } from './side.js';

// ---------- export ----------
const dialog = () => $('#exportDlg');
const exportChoice = () => ({ what: dialog().querySelector('[name=what]:checked').value, scope: dialog().querySelector('[name=scope]:checked').value });
const recordsFor = scope => (scope === 'all' ? S.images : [S.current].filter(Boolean));

function updateExportNote() {
  const { what, scope } = exportChoice(), recs = recordsFor(scope);
  const pals = recs.reduce((n, r) => n + r.palettes.length, 0), parts = [];
  if (what !== 'palettes') parts.push(plural(recs.length, 'image'));
  if (what !== 'images') parts.push(plural(pals, 'palette'));
  $('#exportNote').textContent = 'Will export ' + parts.join(' + ') + '.';
  $('#exportGo').disabled = $('#copyGo').disabled = !recs.length || (what === 'palettes' && !pals);
}
export function openExport() {
  if (!S.images.length) { toast('Nothing to export yet'); return; }
  $('#exportName').value = safeFileName(S.current ? stem(S.current.name) : 'palettes');
  updateExportNote();
  dialog().showModal();
}

/** The .icpal object for the current image or all images; `what`: both, palettes or images. */
export async function buildExport(what, scope) {
  const out = { format: 'icpal', version: 1, app: 'image-color-picker', exported: new Date().toISOString(),
    contains: { images: what !== 'palettes', palettes: what !== 'images' }, images: [] };
  for (const r of recordsFor(scope)) {
    const e = { id: r.id, name: r.name, origW: r.origW, origH: r.origH, w: r.w, h: r.h, created: r.created,
      tags: r.tags, group: S.groups.find(g => g.id === r.group)?.name || null };
    if (what !== 'images') { e.palettes = structuredClone(r.palettes); e.activePal = r.activePal; }
    if (what !== 'palettes') { e.type = r.blob.type || 'image/png'; e.data = await blobToB64(r.blob); }
    out.images.push(e);
  }
  return out;
}

/** Saves a blob through a Save dialog where there is one (Chrome, the Mac app), else as a download. */
export async function saveBlob(blob, name, types, doneMsg) {
  if (window.showSaveFilePicker) {
    try {
      const h = await window.showSaveFilePicker({ suggestedName: name, id: 'icp-export', types });
      const w = await h.createWritable(); await w.write(blob); await w.close();
      toast(doneMsg + ' ' + h.name); return;
    } catch (e) { if (e.name === 'AbortError') return; /* blocked: fall back to a download */ }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  toast(doneMsg + ' ' + name);
}
async function doExport() {
  const { what, scope } = exportChoice();
  const blob = new Blob([JSON.stringify(await buildExport(what, scope))], { type: 'application/json' });
  const name = safeFileName($('#exportName').value.trim().replace(/\.icpal$/i, '') || 'palettes') + '.icpal';
  await saveBlob(blob, name, [{ description: 'Color Library file', accept: { 'application/json': ['.icpal'] } }], 'Exported');
}
export function savePng() {
  const rec = S.current; if (!rec) return;
  cv.toBlob(b => saveBlob(b, `${stem(rec.name)}-${cv.width}x${cv.height}.png`,
    [{ description: 'PNG image', accept: { 'image/png': ['.png'] } }], 'Saved'));
}

// ---------- the state as a copyable string ----------
async function copyState() {
  const { what, scope } = exportChoice();
  let size = 0;
  const textP = buildExport(what, scope).then(encodeState).then(t => { size = t.length; return t; });
  if (nativeBridge()) {
    try { await clipWrite(await textP); } catch (e) { toast('Couldn’t copy: ' + (e.message || e)); return; }
  } else {
    try {
      // pass a promise so the copy still counts as part of the click, even if encoding takes a while
      await navigator.clipboard.write([new ClipboardItem({ 'text/plain': textP.then(t => new Blob([t], { type: 'text/plain' })) })]);
    } catch {
      try { await navigator.clipboard.writeText(await textP); }
      catch (e) { toast('Clipboard refused the copy: ' + (e.message || e.name)); return; }
    }
  }
  toast(`Copied state (${fmtSize(size)}). Paste with ⌘V in the other browser.`);
}
/** Imports a pasted state or .icpal JSON. Returns false when the text is neither. */
export async function importText(text, label = 'Pasted state') {
  let data;
  try { data = await decodeState(text); } catch { return false; }
  await importData(data, label);
  return true;
}
async function pasteState() {
  let text;
  try { text = await navigator.clipboard.readText(); }
  catch { toast('Clipboard access blocked: press ⌘V / Ctrl+V on the page instead'); return; }
  if (!(await importText(text))) toast('The clipboard doesn’t contain a copied state');
}

// ---------- import ----------
export async function importFile(file) {
  let data;
  try { data = JSON.parse(await file.text()); } catch { toast(`${file.name} isn’t a valid .icpal file`); return; }
  return importData(data, file.name);
}

// Palettes from a file get new ids, so importing the same file twice gives two copies
const freshPals = pals => (Array.isArray(pals) ? pals : []).map(p => {
  const c = cleanPal(p);
  return { ...c, id: uid(), alias: str(p && p.alias, 'Imported', 200) || 'Imported', colors: c.colors.map(x => ({ ...x, id: uid() })) };
});
/** A group by name (case-insensitive), made if it doesn't exist; null for no name. */
function groupNamed(name) {
  if (!name) return null;
  name = str(name, '', 200);
  let g = S.groups.find(x => x.name.toLowerCase() === name.toLowerCase());
  if (!g) { g = { id: uid(), name, collapsed: false }; S.groups.push(g); }
  return g.id;
}

export async function importData(data, label) {
  if (!data || data.format !== 'icpal' || !Array.isArray(data.images)) { toast(`${label} isn’t a .icpal file`); return; }
  if (data.version > 1) toast('This file is from a newer version; importing what I can');
  checkpoint();
  let addedImgs = 0, addedPals = 0, last = null;
  for (const e of data.images) {
    if (!e || typeof e !== 'object') continue;
    const pals = freshPals(e.palettes);
    if (e.data) {
      const name = str(e.name, '', 300) || 'Imported image', type = e.type ? imageType(e.type) : 'image/png';
      const rec = type && typeof e.data === 'string' ? await addImageBlob(b64Blob(e.data, type), name, pals) : (toast('Could not read ' + name), null);
      if (!rec) continue;
      if (num(e.w) > 0 && num(e.h) > 0) { rec.w = num(e.w); rec.h = num(e.h); }   // held to the picture's limits when drawn
      rec.tags = cleanTags(e.tags);
      rec.group = groupNamed(e.group);
      persist(rec);
      addedImgs++; addedPals += pals.length; last = rec;
    } else if (pals.length) {
      const target = S.images.find(i => i.id === e.id) || S.current;
      if (!target) { toast('Open an image first to receive the imported palettes'); continue; }
      const sameShape = target.id === e.id || (e.origW && e.origH && Math.abs(target.origW / target.origH - e.origW / e.origH) < 0.01);
      if (!sameShape) pals.forEach(p => p.colors.forEach(c => { c.u = c.v = null; delete c.area; }));   // dot positions wouldn't line up
      target.palettes.push(...pals); target.activePal = pals[0].id;
      persist(target); addedPals += pals.length; last = target;
    }
  }
  if (last) await select(last.id);
  renderGallery(); renderSide();
  const parts = [];
  if (addedImgs) parts.push(plural(addedImgs, 'image'));
  if (addedPals) parts.push(plural(addedPals, 'palette'));
  toast(parts.length ? `Imported ${parts.join(' + ')}` : 'Nothing to import in that file');
}
// base64 that won't decode makes an empty blob, which is reported as unreadable
function b64Blob(data, type) { try { return b64ToBlob(data, type); } catch { return new Blob([], { type }); } }

export function setupIo() {
  $('#exportBtn').onclick = openExport;
  dialog().addEventListener('change', updateExportNote);
  dialog().addEventListener('close', () => {
    const v = dialog().returnValue;
    if (v === 'ok') doExport(); else if (v === 'copy') copyState();
  });
  $('#pasteBtn').onclick = pasteState;
  $('#importFile').onchange = async e => { for (const f of e.target.files) await importFile(f); e.target.value = ''; };
  $('#file').onchange = e => { addFiles(e.target.files); e.target.value = ''; };
  $('#savePng').onclick = savePng;
  window.addEventListener('paste', e => {
    const text = e.clipboardData?.getData('text/plain') || '';
    if (isStateText(text)) { e.preventDefault(); importText(text); return; }
    if (e.target instanceof Element && e.target.matches('input, textarea')) return;
    const files = [...(e.clipboardData?.items || [])].filter(i => i.type.startsWith('image/')).map(i => i.getAsFile());
    if (files.length) addFiles(files);
  });
}
