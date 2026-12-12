// The right panel: the selected image's palettes, and the selected palette's colors.
import { S, activePal } from './state.js';
import { $, toast, copy, postState } from './dom.js';
import { hex, hsl, rgbText, parseHex } from '../lib/color.js';
import { uid } from '../lib/sanitize.js';
import { esc, paletteText, COPY_FORMATS } from '../lib/text.js';
import { insertionIndex } from '../lib/geometry.js';
import { checkpoint } from './history.js';
import { persist } from './storage.js';
import { renderGallery } from './gallery.js';
import { renderMarkers, setHighlight, pulse } from './overlay.js';
import { closeMenus } from './settings.js';

// ---------- palettes and colors ----------
export function newPalette(alias) {
  const cur = S.current, p = { id: uid(), alias: alias || `Palette ${cur.palettes.length + 1}`, colors: [] };
  cur.palettes.push(p); cur.activePal = p.id; persist();
  return p;
}
/** Adds a color to the selected palette (making one if there's none). u, v: where it was picked; area: a lasso's outline. */
export function addColor(c, u = null, v = null, area = null) {
  if (!S.current) return;
  checkpoint();
  const pal = activePal() || newPalette();
  delete pal.hidden;   // picking into a hidden palette shows it again, so the new dot appears
  pal.colors.push({ id: uid(), r: c.r, g: c.g, b: c.b, u, v, ...(area ? { area } : {}) });
  persist(); renderSide(); renderGallery();
  $('#list').lastElementChild.scrollIntoView({ block: 'nearest' });
}
export function removeColor(id) {
  const pal = activePal(); if (!pal) return;
  checkpoint();
  pal.colors = pal.colors.filter(c => c.id !== id);
  if (S.highlighted === id) S.highlighted = null;
  persist(); renderSide(); renderGallery();
}
function changed() { persist(); renderSide(); renderGallery(); }
/** Flips the hidden flag on a palette or a color (one undo step). */
function toggleHidden(o) {
  checkpoint();
  if (o.hidden) delete o.hidden; else o.hidden = true;
  changed();
}
function moveIn(arr, from, to) {
  if (to < 0 || to >= arr.length || from === to || from < 0 || from >= arr.length) return;
  checkpoint();
  const [x] = arr.splice(from, 1); arr.splice(to, 0, x);
  changed();
}

// ---------- what the line under each hex shows: nothing, rgb() or hsl() (remembered) ----------
const INFO = ['none', 'rgb', 'hsl'];
export let colorInfo = (() => { try { const v = localStorage.getItem('icp-colorinfo'); return INFO.includes(v) ? v : 'rgb'; } catch { return 'rgb'; } })();
export function setColorInfo(v) {
  colorInfo = INFO.includes(v) ? v : 'rgb';
  try { localStorage.setItem('icp-colorinfo', colorInfo); } catch { /* private mode */ }
  document.querySelectorAll('[name=colorinfo]').forEach(r => { r.checked = r.value === colorInfo; });
  renderSide(); postState();
}
const subText = c => (colorInfo === 'hsl' ? hsl(c) : rgbText(c));

// ---------- rendering ----------
export const miniStrip = colors => colors.map(c => `<div style="background:${hex(c)}"></div>`).join('');
const EYE_SVG = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8z"/><circle cx="8" cy="8" r="2"/></svg>';
const EYE_OFF_SVG = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M6.2 4A6.6 6.6 0 0 1 8 3.5C12 3.5 14.5 8 14.5 8a11 11 0 0 1-1.6 2.1M9.9 11.9A5.9 5.9 0 0 1 8 12.5C4 12.5 1.5 8 1.5 8a11 11 0 0 1 2.3-2.8M2 2l12 12"/></svg>';
function eyeBtn(hidden, what) {
  const label = `${hidden ? 'Show' : 'Hide'} ${what} on the image`;
  return `<button class="eye" title="${label}" aria-label="${label}" aria-pressed="${hidden}">${hidden ? EYE_OFF_SVG : EYE_SVG}</button>`;
}

export function renderSide() {
  hideBigSwatch();   // the hovered swatch may be about to disappear
  const palList = $('#palList'), list = $('#list'), cur = S.current;
  palList.innerHTML = ''; list.innerHTML = '';
  const pals = cur ? cur.palettes : [];
  $('#palCount').textContent = pals.length ? `(${pals.length})` : '';
  $('#newPal').disabled = !cur;
  if (cur && !pals.length) palList.innerHTML = '<li class="empty" style="cursor:default">No palettes yet. Click the image to start one.</li>';
  pals.forEach((p, pi) => {
    const li = document.createElement('li');
    li.className = (p.id === cur.activePal ? 'active' : '') + (p.hidden ? ' is-hidden' : '');
    li.innerHTML = `<div class="mini">${miniStrip(p.colors)}</div>
      <input type="text" class="alias" value="${esc(p.alias)}" title="Rename palette">
      <span class="n">${p.colors.length}</span>
      ${eyeBtn(!!p.hidden, 'palette')}
      <button class="rm" title="Delete palette">×</button>`;
    li.querySelector('.eye').onclick = () => toggleHidden(p);
    li.onmouseenter = () => pulse(p.id);
    li.onmouseleave = () => pulse(null);
    li.onclick = e => {
      if (e.target.closest('.rm, .grip, .eye')) return;
      if (cur.activePal !== p.id) { cur.activePal = p.id; S.highlighted = null; persist(); renderSide(); }
    };
    const inp = li.querySelector('.alias');
    inp.onfocus = () => { if (cur.activePal !== p.id) { cur.activePal = p.id; persist(); renderSideKeepFocus(p.id); } };
    inp.oninput = () => {
      checkpoint('alias' + p.id);
      p.alias = inp.value; persist();
      $('#palTitle').textContent = p.alias || 'Untitled'; renderGallery();
    };
    inp.onblur = () => { if (!p.alias.trim()) { p.alias = 'Untitled'; inp.value = p.alias; changed(); } };
    inp.onkeydown = e => { if (e.key === 'Enter' || e.key === 'Escape') inp.blur(); };
    li.querySelector('.rm').onclick = () => {
      checkpoint();
      cur.palettes = cur.palettes.filter(q => q !== p);
      if (cur.activePal === p.id) cur.activePal = cur.palettes[0]?.id || null;
      changed();
    };
    addReorder(li, cur.palettes, pi);
    palList.append(li);
  });

  const pal = activePal(), colors = pal ? pal.colors : [];
  $('#palTitle').textContent = pal ? pal.alias : 'Colors';
  $('#clearBtn').disabled = !colors.length;
  $('#addColorBtn').style.opacity = cur ? 1 : 0.5;
  $('#manual').disabled = !cur;
  if (!colors.length) list.innerHTML = `<li class="empty">${cur ? 'Click anywhere on the image to add a color.' : ''}</li>`;
  colors.forEach((c, ci) => {
    const li = document.createElement('li'), h = hex(c);
    li.dataset.id = c.id;
    if (c.hidden) li.className = 'is-hidden';
    li.innerHTML = `<div class="sw" style="background:${h}" title="Copy ${h}"></div>
      <div class="meta"><div class="hex" title="Copy">${h}</div>
      ${colorInfo === 'none' ? '' : `<div class="sub">${esc(subText(c))}</div>`}</div>
      ${c.u == null ? '' : eyeBtn(!!c.hidden, 'color')}
      <button class="rm" title="Remove">×</button>`;
    if (c.u != null) li.querySelector('.eye').onclick = () => toggleHidden(c);
    li.querySelector('.sw').onclick = li.querySelector('.hex').onclick = () => copy(h);
    li.querySelector('.rm').onclick = () => removeColor(c.id);
    li.onmouseenter = () => { setHighlight(c.id); pulse(c.id); };
    li.onmouseleave = () => { setHighlight(null); pulse(null); };
    addReorder(li, pal.colors, ci);
    list.append(li);
  });
  $('#strip').innerHTML = miniStrip(colors);
  $('#strip').style.display = colors.length ? 'flex' : 'none';
  renderMarkers();
}
/** Updates one color's row in place while its dot is dragged. */
export function updateRow(c) {
  const li = [...$('#list').children].find(x => x.dataset.id === c.id); if (!li) return;
  const h = hex(c);
  li.querySelector('.sw').style.background = h;
  li.querySelector('.hex').textContent = h;
  const sub = li.querySelector('.sub'); if (sub) sub.textContent = subText(c);
}
function renderSideKeepFocus(palId) {
  renderSide();
  const idx = S.current.palettes.findIndex(p => p.id === palId);
  const inp = $('#palList').children[idx].querySelector('.alias');
  inp.focus(); inp.select();
}

// ---------- reordering palettes and colors by their grips ----------
// While reordering, the whole window is a drop target: the insertion point is picked from the
// pointer's height against the list rows, so gaps, edges and overshooting the list all still work.
const GRIP_SVG = '<svg width="10" height="16" viewBox="0 0 10 16" aria-hidden="true">' +
  [3, 8, 13].map(y => `<circle cx="2.5" cy="${y}" r="1.5"/><circle cx="7.5" cy="${y}" r="1.5"/>`).join('') + '</svg>';
let reorderDrag = null;   // { arr, from, to, list }
export const isReordering = () => !!reorderDrag;
const clearDrop = () => document.querySelectorAll('.drop-before, .drop-after').forEach(el => el.classList.remove('drop-before', 'drop-after'));
function addReorder(li, arr, i) {
  const grip = document.createElement('span'); grip.className = 'grip'; grip.title = 'Drag to reorder';
  grip.innerHTML = GRIP_SVG;
  li.prepend(grip);
  // only the grip starts a drag, so text in the name field can still be selected
  grip.addEventListener('pointerdown', () => { li.draggable = true; });
  grip.addEventListener('pointerup', () => { li.draggable = false; });
  li.addEventListener('dragstart', e => {
    e.dataTransfer.setData('text/icp-row', String(i)); e.dataTransfer.effectAllowed = 'move';
    reorderDrag = { arr, from: i, list: li.parentElement, to: i };
    setTimeout(() => li.classList.add('dragging'), 0);
  });
  li.addEventListener('dragend', () => { li.draggable = false; li.classList.remove('dragging'); clearDrop(); reorderDrag = null; });
}
function onReorderOver(e) {
  if (!reorderDrag) return;
  e.preventDefault(); e.dataTransfer.dropEffect = 'move';
  const list = reorderDrag.list;
  const rows = [...list.children].filter(el => !el.classList.contains('empty'));
  const idx = insertionIndex(rows.map(r => r.getBoundingClientRect()), e.clientY);
  reorderDrag.to = idx;
  clearDrop();
  if (idx < rows.length) rows[idx].classList.add('drop-before');
  else rows[rows.length - 1].classList.add('drop-after');
  // auto-scroll the list when dragging near its top or bottom edge
  const lr = list.getBoundingClientRect();
  if (e.clientY < lr.top + 24) list.scrollTop -= 12;
  else if (e.clientY > lr.bottom - 24) list.scrollTop += 12;
}
function onReorderDrop(e) {
  if (!reorderDrag) return;
  e.preventDefault();
  const { arr, from } = reorderDrag; let to = reorderDrag.to;
  clearDrop(); reorderDrag = null;
  if (from < to) to--;
  moveIn(arr, from, to);
}

// ---------- hovering a swatch shows it large beside the panel, for comparing against the screen ----------
function showBigSwatch(sw) {
  const c = activePal().colors.find(x => x.id === sw.closest('li').dataset.id);
  const box = $('#bigSw'), h = hex(c);
  box.querySelector('.fill').style.background = h;
  box.querySelector('b').textContent = h;
  box.querySelector('span').textContent = rgbText(c);
  box.classList.add('show');
  const r = sw.getBoundingClientRect(), W = 240, H = box.offsetHeight, gap = 14;
  let x = r.left - W - gap;   // left of the swatch (the panel is on the right)
  if (x < 8) x = Math.min(r.right + gap, innerWidth - W - 8);
  const y = Math.max(8, Math.min(r.top + r.height / 2 - H / 2, innerHeight - H - 8));
  box.style.left = x + 'px'; box.style.top = y + 'px';
}
const hideBigSwatch = () => $('#bigSw').classList.remove('show');

// ---------- Edit ▸ Copy palette as ----------
export function copyPaletteAs(f) {
  const p = activePal();
  if (!p || !p.colors.length) { toast('The selected palette has no colors yet'); return; }
  copy(paletteText(f, p), `${p.alias} as ${COPY_FORMATS[f] || 'HEX'}`);
}

export function setupSide() {
  $('#newPal').onclick = () => { checkpoint(); const p = newPalette(); renderSideKeepFocus(p.id); renderGallery(); };
  $('#manual').onchange = e => addColor(parseHex(e.target.value));
  $('#clearBtn').onclick = () => { checkpoint(); activePal().colors = []; changed(); };
  document.querySelectorAll('[data-copyfmt]').forEach(b => { b.onclick = () => { closeMenus(); copyPaletteAs(b.dataset.copyfmt); }; });
  document.querySelectorAll('[name=colorinfo]').forEach(r => { r.onchange = () => setColorInfo(r.value); r.checked = r.value === colorInfo; });
  // in case a row was rebuilt under the pointer
  $('#palList').addEventListener('mouseleave', () => pulse(null));
  $('#list').addEventListener('mouseleave', () => pulse(null));
  $('#list').addEventListener('mouseover', e => { const sw = e.target.closest('.sw'); if (sw) showBigSwatch(sw); });
  $('#list').addEventListener('mouseout', e => { if (e.target.closest('.sw') && !e.relatedTarget?.closest?.('.sw')) hideBigSwatch(); });
  ['dragstart', 'scroll', 'pointerdown'].forEach(t => document.addEventListener(t, hideBigSwatch, true));
  document.addEventListener('dragover', onReorderOver);
  document.addEventListener('drop', onReorderDrop);
}
