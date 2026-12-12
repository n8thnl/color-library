// Images in the library: adding, decoding, selecting, resizing and removing them.
import { S } from './state.js';
import { $, toast, postState } from './dom.js';
import { uid, MAX_SIZE } from '../lib/sanitize.js';
import { clamp } from '../lib/geometry.js';
import { plural } from '../lib/text.js';
import { checkpoint } from './history.js';
import { persist } from './storage.js';
import { redraw, fit, applyView, hideFrame } from './viewer.js';
import { renderGallery } from './gallery.js';
import { renderSide, isReordering } from './side.js';
import { renderMarkers } from './overlay.js';
import { importFile } from './io.js';

const decoded = new Map();     // image id → ImageBitmap or HTMLImageElement
const thumbURLs = new Map();   // image id → object URL of its blob

export function clearImageCaches() {
  decoded.clear();
  thumbURLs.forEach(u => URL.revokeObjectURL(u)); thumbURLs.clear();
}
export function thumbURL(rec) {
  if (!thumbURLs.has(rec.id)) thumbURLs.set(rec.id, URL.createObjectURL(rec.blob));
  return thumbURLs.get(rec.id);
}
export async function decode(rec) {
  if (decoded.has(rec.id)) return decoded.get(rec.id);
  let src;
  try { src = await createImageBitmap(rec.blob); }
  catch {   // e.g. SVG, which createImageBitmap doesn't take from a Blob
    src = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = thumbURL(rec); });
  }
  decoded.set(rec.id, src); return src;
}

/** Adds an image to the library (not selected), or returns null when the blob isn't a readable image. */
export async function addImageBlob(blob, name, palettes) {
  const rec = { id: uid(), name: name || 'Pasted image', blob, created: Date.now(), palettes: palettes || [], activePal: null,
    group: S.current ? S.current.group || null : null, tags: [] };
  let src;
  try { src = await decode(rec); } catch { toast('Could not read ' + rec.name); return null; }
  rec.origW = rec.w = src.width; rec.origH = rec.h = src.height;
  rec.activePal = rec.palettes[0]?.id || null;
  S.images.push(rec); persist(rec);
  return rec;
}

/** Files dropped, pasted or chosen: .icpal files are imported, images added; the last image is selected. */
export async function addFiles(files) {
  for (const f of files) if (/\.icpal$/i.test(f.name)) await importFile(f);
  const list = [...files].filter(f => f.type.startsWith('image/'));
  if (!list.length) return;
  checkpoint();
  let last = null;
  for (const f of list) last = (await addImageBlob(f, f.name)) || last;
  if (last) { await select(last.id); toast(`Added ${plural(list.length, 'image')}`); }
  renderGallery();
}

/** Shows an image. keepView: stay at the same place and zoom (an undo on the same image). */
export async function select(id, keepView) {
  const rec = S.images.find(i => i.id === id); if (!rec) return;
  S.current = rec; if (!keepView) S.highlighted = null;
  $('#empty').style.display = 'none'; $('#frame').style.display = '';
  await redraw(!!keepView); if (!keepView) fit();
  renderGallery(); renderSide(); postState();
}

export async function removeImage(id) {
  const rec = S.images.find(i => i.id === id); if (!rec) return;
  checkpoint();
  S.images = S.images.filter(i => i !== rec); persist(null);
  if (S.current === rec) {
    if (S.images.length) await select(S.images[S.images.length - 1].id);
    else showEmpty();
  }
  renderGallery();
  toast(`Deleted “${rec.name}” · ⌘Z to undo`);
}

/** No image selected: shows `html` (trusted markup) or the getting-started line on the stage. */
export function showEmpty(html) {
  S.current = null; hideFrame(); applyView();
  $('#empty').innerHTML = html || 'Drop, paste, or add images to get started.';
  $('#empty').style.display = 'flex';
  renderSide(); renderMarkers(); renderGallery();
}

/** Changes the selected image's working size (one undo step while dragging the slider). */
export function resizeTo(w, h) {
  const rec = S.current; if (!rec) return;
  checkpoint('resize' + rec.id);
  rec.w = clamp(Math.round(w), 1, MAX_SIZE); rec.h = clamp(Math.round(h), 1, MAX_SIZE);
  persist(); redraw(true);
}

/** The first-run sample: a drawn sunset, 1200 × 800. */
export function demoBlob() {
  const c = document.createElement('canvas'); c.width = 1200; c.height = 800;
  const g = c.getContext('2d');
  const sky = g.createLinearGradient(0, 0, 0, 520);
  sky.addColorStop(0, '#1b2a5c'); sky.addColorStop(0.45, '#c4507a'); sky.addColorStop(0.8, '#f59e5b'); sky.addColorStop(1, '#ffd68a');
  g.fillStyle = sky; g.fillRect(0, 0, 1200, 800);
  const sun = g.createRadialGradient(760, 430, 10, 760, 430, 160);
  sun.addColorStop(0, '#fff6d8'); sun.addColorStop(0.35, '#ffd36b'); sun.addColorStop(1, 'rgba(255,190,90,0)');
  g.fillStyle = sun; g.beginPath(); g.arc(760, 430, 160, 0, 7); g.fill();
  [['#5b3a6b', 470, 60], ['#3d2c57', 540, 80], ['#26304a', 610, 50], ['#152233', 690, 40]].forEach(([col, base, amp], i) => {
    g.fillStyle = col; g.beginPath(); g.moveTo(0, 800);
    for (let x = 0; x <= 1200; x += 10) g.lineTo(x, base + Math.sin(x / (140 + i * 40) + i * 2) * amp + Math.sin(x / 47 + i) * amp * 0.2);
    g.lineTo(1200, 800); g.fill();
  });
  g.fillStyle = 'rgba(255,255,255,.85)';
  for (let i = 0; i < 70; i++) g.fillRect((i * 337) % 1200, (i * 151) % 230, 2, 2);
  return new Promise(res => c.toBlob(res, 'image/png'));
}

/** Image files dropped on the stage or the gallery are added. */
export function setupImageDrop() {
  const stage = $('#stage'), gallery = $('#gallery');
  stage.addEventListener('dragover', e => { e.preventDefault(); if (!isReordering()) stage.classList.add('dragover'); });
  stage.addEventListener('dragleave', () => stage.classList.remove('dragover'));
  stage.addEventListener('drop', e => { e.preventDefault(); stage.classList.remove('dragover'); addFiles(e.dataTransfer.files); });
  gallery.addEventListener('dragover', e => e.preventDefault());
  gallery.addEventListener('drop', e => { e.preventDefault(); addFiles(e.dataTransfer.files); });
}
