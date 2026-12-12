// What's drawn over the image: a dot (or a diamond, for a lasso's average) where each color was picked,
// the saved outlines of lassos, and the lasso being drawn. Redrawn every frame while zooming or panning,
// so elements are kept and updated in place, found by color id.
import { S, activePal } from './state.js';
import { $ } from './dom.js';
import { hex } from '../lib/color.js';
import { areaPath } from '../lib/geometry.js';
import { cv, view } from './viewer.js';
import { removeColor } from './side.js';

const SVGNS = 'http://www.w3.org/2000/svg';
const markerEls = new Map(), areaEls = new Map();   // color id → .marker element / #areas <g>
let lassoPoly = null;                                // image-pixel points of the lasso being drawn

function markerEl(id) {
  let m = markerEls.get(id);
  if (!m) {
    m = document.createElement('div'); m.className = 'marker'; m.dataset.id = id;
    m.addEventListener('pointerenter', () => {
      setHighlight(id);
      // bring the matching row into view when the palette list is scrolled
      rowOf(id)?.scrollIntoView({ block: 'nearest' });
    });
    m.addEventListener('pointerleave', () => setHighlight(null));
    m.addEventListener('contextmenu', e => { e.preventDefault(); removeColor(id); });
    markerEls.set(id, m);
  }
  return m;
}
function areaEl(id) {
  let a = areaEls.get(id);
  if (!a) {
    a = document.createElementNS(SVGNS, 'g'); a.dataset.id = id;
    a.append(document.createElementNS(SVGNS, 'path'), document.createElementNS(SVGNS, 'path'));
    a.children[0].setAttribute('class', 'under'); a.children[1].setAttribute('class', 'over');
    areaEls.set(id, a);
  }
  return a;
}
const rowOf = id => [...$('#list').children].find(li => li.dataset.id === id);

/** The dots and outlines of every shown palette: the selected one in full, the others smaller and faded underneath. */
export function renderMarkers() {
  const markersEl = $('#markers'), areasEl = $('#areas'), seen = new Set(), seenAreas = new Set(), top = [], topAreas = [];
  let created = false;
  if (S.current) {
    const active = activePal(), W = cv.width, H = cv.height, { s, tx, ty } = view;
    const shown = S.current.palettes.filter(p => !p.hidden);
    // a palette's pulse only helps tell its picks from another palette's; with no other picks showing it's skipped
    const palPulse = shown.filter(p => p.colors.some(c => c.u != null && !c.hidden)).length > 1 ? S.pulsing : null;
    for (const pal of shown) {
      const ghost = pal !== active;
      for (const c of pal.colors) {
        if (c.u == null || c.hidden) continue;
        seen.add(c.id);
        const m = markerEl(c.id), h = hex(c), pulse = pal.id === palPulse || c.id === S.pulsing, hl = c.id === S.highlighted;
        if (!m.isConnected) { markersEl.append(m); created = true; }
        set(m, 'background', h);
        set(m, 'title', ghost ? `${pal.alias}: ${h}` : h);
        m.style.left = (tx + c.u * W * s) + 'px';
        m.style.top = (ty + c.v * H * s) + 'px';
        m.classList.toggle('ghost', ghost);
        m.classList.toggle('hl', hl);
        m.classList.toggle('area', !!c.area);
        m.classList.toggle('pulse', pulse);
        if (!ghost) top.push(m);
        if (c.area) {
          seenAreas.add(c.id);
          const a = areaEl(c.id), d = areaPath(c.area, view, W, H);
          if (!a.isConnected) { areasEl.append(a); created = true; }
          a.children[0].setAttribute('d', d); a.children[1].setAttribute('d', d);
          a.classList.toggle('ghost', ghost); a.classList.toggle('hl', hl); a.classList.toggle('pulse', pulse);
          if (!ghost) topAreas.push(a);
        }
      }
    }
  }
  for (const [id, m] of markerEls) if (!seen.has(id)) { m.remove(); markerEls.delete(id); }
  for (const [id, a] of areaEls) if (!seenAreas.has(id)) { a.remove(); areaEls.delete(id); }
  // the selected palette's dots go on top, in palette order; moved only when that order changes, not every frame
  const order = top.map(m => m.dataset.id).join() + '|' + topAreas.map(a => a.dataset.id).join();
  if (created || order !== topOrder) {
    for (const m of top) markersEl.append(m);
    for (const a of topAreas) areasEl.append(a);
    topOrder = order;
  }
}
let topOrder = '';
// sets a style or the title only when it changes (these are written for every dot every frame)
function set(el, k, v) {
  if (el['_' + k] === v) return;
  el['_' + k] = v;
  if (k === 'title') el.title = v; else el.style[k] = v;
}

/** Marks one color (or none) as hovered: its dot, outline and row. */
export function setHighlight(id) {
  S.highlighted = id;
  for (const [cid, m] of markerEls) m.classList.toggle('hl', cid === id);
  for (const [cid, a] of areaEls) a.classList.toggle('hl', cid === id);
  for (const li of $('#list').children) li.classList.toggle('hl', li.dataset.id === id);
}

/** Pulses the picks of a palette or a color (by id), or stops (null). */
export function pulse(id) { if (S.pulsing !== id) { S.pulsing = id; renderMarkers(); } }

/** Shows the lasso being drawn (points in image pixels), or hides it (null). */
export function setLasso(poly) { lassoPoly = poly; drawLasso(); }
function drawLasso() {
  const el = $('#lasso');
  if (!lassoPoly) { el.style.display = 'none'; return; }
  const d = 'M' + lassoPoly.map(q => `${(view.tx + q.x * view.s).toFixed(1)} ${(view.ty + q.y * view.s).toFixed(1)}`).join('L') + 'Z';
  for (const p of el.querySelectorAll('path')) p.setAttribute('d', d);
  el.style.display = 'block';
}

/** Everything over the image, for the current view (once per frame). */
export function renderOverlay() { renderMarkers(); drawLasso(); }
