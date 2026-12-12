// Pointer input on the stage: click to pick, drag to lasso, Space- or middle-drag to pan, pinch and
// scroll to zoom, drag a dot to move its color. One gesture at a time:
//   pick   pressed on the image; becomes a lasso once it moves more than a wobble
//   lasso  { poly: image-pixel points }
//   pan    { sx, sy, tx, ty: where it started, moved }
//   marker a dot being dragged (or clicked: then it picks under it, like a click on the image)
//   pinch  two pointers down
import { S, activePal } from './state.js';
import { $, toast } from './dom.js';
import { hex } from '../lib/color.js';
import { lassoAverage } from '../lib/pixels.js';
import { clamp, MIN_ZOOM, MAX_ZOOM, simplify, thin, toArea, fromArea, shiftArea } from '../lib/geometry.js';
import { cv, ctx, view, applyView, zoomAt, local, toImage, colorAt, showLoupe, hideLoupe } from './viewer.js';
import { renderMarkers, setLasso } from './overlay.js';
import { addColor, updateRow, renderSide } from './side.js';
import { renderGallery } from './gallery.js';
import { checkpoint } from './history.js';
import { persist } from './storage.js';

const WOBBLE = 4;                 // px a press may move and still be a click
const pts = new Map();            // pointer id → stage position, for pointers that are down
let gesture = null, spaceDown = false, safariGesturing = false, gestureScale0 = 1;

const at = c => ({ u: (c.ix + 0.5) / cv.width, v: (c.iy + 0.5) / cv.height });
function pickAt(p) {
  const ip = toImage(p), c = colorAt(ip.x, ip.y);
  if (!c) return;
  const { u, v } = at(c);
  addColor(c, u, v);
  toast(`Added ${hex(c)} to ${activePal().alias}`);
}
function finishLasso(g) {
  const c = lassoAverage(ctx, g.poly);   // (a lasso has at least its start, the move that made it one, and its end)
  if (!c) { pickAt(g.start); return; }   // too small to hold a pixel: same as a click where it started
  const poly = thin(simplify(g.poly, 1 / view.s), 2000);   // within a screen pixel of what was drawn
  const { u, v } = at(c);
  addColor(c, u, v, toArea(poly, cv.width, cv.height));
  toast(`Added ${hex(c)} to ${activePal().alias} · average of ${c.n.toLocaleString()} px`);
}
function pinchInfo() {
  const [a, b] = [...pts.values()];
  return { mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, dist: Math.hypot(a.x - b.x, a.y - b.y) || 1 };
}
const startPan = (p, moved) => { gesture = { type: 'pan', sx: p.x, sy: p.y, tx: view.tx, ty: view.ty, moved }; };
const showLasso = () => setLasso(gesture && gesture.type === 'lasso' ? gesture.poly : null);

function onDown(e) {
  if (e.button === 2 || !S.current) return;
  if (e.target.closest('#zoomctl, #guide')) return;   // controls over the image
  try { $('#stage').setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
  const p = local(e); pts.set(e.pointerId, p);
  if (pts.size === 1) {
    const mk = e.target.closest('.marker:not(.ghost)');
    if (spaceDown || e.button === 1) { if (e.button === 1) e.preventDefault(); startPan(p, false); }
    else if (mk) { gesture = { type: 'marker', id: mk.dataset.id, el: mk, moved: false, sx: p.x, sy: p.y }; mk.classList.add('dragging'); }
    else gesture = { type: 'pick', sx: p.x, sy: p.y, start: p, poly: [toImage(p)] };
  } else if (pts.size === 2) {
    if (gesture && gesture.el) gesture.el.classList.remove('dragging');
    const { mid, dist } = pinchInfo();
    gesture = { type: 'pinch', mid0: mid, d0: dist, s0: view.s, tx0: view.tx, ty0: view.ty };
    hideLoupe();
  }
}

function onMove(e) {
  if (!S.current) return;
  const p = local(e), mouse = e.pointerType === 'mouse';
  if (!pts.has(e.pointerId)) { if (mouse) showLoupe(p); return; }
  pts.set(e.pointerId, p);
  const far = Math.hypot(p.x - gesture.sx, p.y - gesture.sy) > WOBBLE;
  switch (gesture.type) {
    case 'pinch': {
      const { mid, dist } = pinchInfo(), g = gesture;
      const ns = clamp(g.s0 * dist / g.d0, MIN_ZOOM, MAX_ZOOM);
      const ix = (g.mid0.x - g.tx0) / g.s0, iy = (g.mid0.y - g.ty0) / g.s0;
      view.s = ns; view.tx = mid.x - ix * ns; view.ty = mid.y - iy * ns;
      applyView();
      return;
    }
    case 'pick':
      if (!far) { if (mouse) showLoupe(p); return; }
      gesture.type = 'lasso'; hideLoupe();
      // falls through: the move that made it a lasso is its second point
    case 'lasso': {
      const ip = toImage(p), last = gesture.poly[gesture.poly.length - 1];
      if (Math.hypot(ip.x - last.x, ip.y - last.y) * view.s >= 2) gesture.poly.push(ip);
      showLasso();
      return;
    }
    case 'pan':
      if (!gesture.moved && far) { gesture.moved = true; $('#stage').classList.add('panning'); hideLoupe(); }
      if (gesture.moved) { view.tx = gesture.tx + p.x - gesture.sx; view.ty = gesture.ty + p.y - gesture.sy; applyView(); }
      else if (mouse) showLoupe(p);
      return;
    case 'marker':
      if (gesture.moved || far) dragMarker(p);
  }
}

function dragMarker(p) {
  const g = gesture, pc = activePal()?.colors.find(q => q.id === g.id);
  if (!pc) { g.moved = true; return; }   // removed while being dragged: the drag ends with nothing added
  if (!g.moved) {
    checkpoint();
    if (pc.area) { g.area0 = pc.area.slice(); g.ip0 = toImage({ x: g.sx, y: g.sy }); }
    g.moved = true;
  }
  const ip = toImage(p);
  if (g.area0) {
    // move the lasso with the pointer and average what's under it now
    const du = (ip.x - g.ip0.x) / cv.width, dv = (ip.y - g.ip0.y) / cv.height;
    const c = lassoAverage(ctx, fromArea(g.area0, cv.width, cv.height, du, dv));
    if (c) {
      Object.assign(pc, { r: c.r, g: c.g, b: c.b, ...at(c), area: shiftArea(g.area0, du, dv) });
      renderMarkers(); updateRow(pc);
    }
    hideLoupe();
  } else {
    const x = clamp(ip.x, 0, cv.width - 0.01), y = clamp(ip.y, 0, cv.height - 0.01);
    const c = colorAt(x, y);
    Object.assign(pc, { r: c.r, g: c.g, b: c.b, ...at(c) });
    renderMarkers(); updateRow(pc);
    showLoupe(p);
  }
}

function onEnd(e, cancelled) {
  if (!pts.has(e.pointerId)) return;
  const p = pts.get(e.pointerId);
  pts.delete(e.pointerId);
  if (gesture.type === 'pinch') {
    if (pts.size === 1) startPan([...pts.values()][0], true);   // one finger left: keep moving with it
    return;
  }
  if (!cancelled && gesture.type === 'pick') pickAt(p);
  if (!cancelled && gesture.type === 'lasso') { gesture.poly.push(toImage(p)); finishLasso(gesture); }
  if (gesture.type === 'marker') {
    gesture.el.classList.remove('dragging');
    if (gesture.moved) { persist(); renderSide(); renderGallery(); }
    else if (!cancelled) pickAt(p);   // a click on a dot picks the pixel under it, like clicking the image there
  }
  $('#stage').classList.remove('panning');
  gesture = null; showLasso();
}

function onWheel(e) {
  e.preventDefault();
  if (safariGesturing || !S.current) return;
  const k = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;   // lines, pages
  const p = local(e);
  if (e.ctrlKey || e.metaKey) zoomAt(Math.exp(-e.deltaY * k * 0.01), p.x, p.y);   // pinch on a trackpad, or ⌘-scroll
  else { view.tx -= e.deltaX * k; view.ty -= e.deltaY * k; applyView(); }
  hideLoupe();
}

const isField = t => t.closest?.('input, textarea, select, button, [contenteditable]');
const peek = on => $('#stage').classList.toggle('peek', on);   // ⌥ fades the dots to see and pick under them
const spaceUp = () => { spaceDown = false; $('#stage').classList.remove('space'); };

export function setupPointer() {
  const stage = $('#stage');
  stage.addEventListener('pointerdown', onDown);
  stage.addEventListener('pointermove', onMove);
  stage.addEventListener('pointermove', e => peek(e.altKey));   // catches ⌥ pressed while another window had focus
  stage.addEventListener('pointerup', e => onEnd(e, false));
  stage.addEventListener('pointercancel', e => onEnd(e, true));
  stage.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse' && !pts.size) hideLoupe(); });
  stage.addEventListener('contextmenu', e => e.preventDefault());
  stage.addEventListener('wheel', onWheel, { passive: false });
  // Safari's trackpad pinch
  stage.addEventListener('gesturestart', e => { e.preventDefault(); safariGesturing = true; gestureScale0 = view.s; });
  stage.addEventListener('gesturechange', e => {
    e.preventDefault();
    const p = local(e);
    zoomAt(clamp(gestureScale0 * e.scale, MIN_ZOOM, MAX_ZOOM) / view.s, p.x, p.y);
  });
  stage.addEventListener('gestureend', e => { e.preventDefault(); safariGesturing = false; });

  addEventListener('keydown', e => {
    if (e.key === 'Alt') peek(true);
    if (e.key === 'Escape' && gesture && gesture.type === 'lasso') { gesture.type = 'none'; showLasso(); return; }
    if (e.code !== 'Space' || isField(e.target)) return;
    e.preventDefault();
    if (!spaceDown) { spaceDown = true; stage.classList.add('space'); }
  });
  addEventListener('keyup', e => { if (e.code === 'Space') spaceUp(); if (e.key === 'Alt') peek(false); });
  addEventListener('blur', () => { spaceUp(); peek(false); });
}
