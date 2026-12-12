// The stage: the selected image drawn at the current zoom and position, the loupe, and reading colors.
import { S } from './state.js';
import { $ } from './dom.js';
import { clamp, zoomView, fitView, visibleRect, pickLevel } from '../lib/geometry.js';
import { workingSize } from '../lib/sanitize.js';
import { sampleAt } from '../lib/pixels.js';
import { hex } from '../lib/color.js';
import { decode } from './images.js';
import { renderOverlay } from './overlay.js';

// cv holds the image at its working size and is never on screen: colors, the loupe and PNG export read
// from it. It lives in memory (willReadFrequently), which makes reading pixels fast but drawing it slow,
// so the screen is drawn from `mips` instead.
export const cv = document.createElement('canvas');
export const ctx = cv.getContext('2d', { willReadFrequently: true });
/** Zoom and position: an image pixel (x, y) is on the stage at (tx + x·s, ty + y·s). */
export const view = { s: 1, tx: 0, ty: 0 };

// Sources to draw the screen from: the image at its working size, then copies halved down to ~2048 px.
// Zoomed out, the smallest copy that is still sharp enough is drawn, so a frame costs about the same
// for a 40-megapixel photo as for a small one.
let mips = [], mipsFor = 0, ownBitmap = null;
async function buildMips(src) {
  const token = ++mipsFor, W = cv.width, H = cv.height;
  const sw = src.naturalWidth || src.width, sh = src.naturalHeight || src.height;
  // at its original size the decoded image is the full-size source; after a resize, take a copy of cv
  let base = src;
  if (sw !== W || sh !== H) {
    base = await createImageBitmap(cv);
    if (token !== mipsFor) { base.close(); return; }   // a newer image or size came in meanwhile
  }
  if (ownBitmap) ownBitmap.close();
  ownBitmap = base !== src ? base : null;
  const levels = [{ img: base, fx: 1, fy: 1 }];
  let prev = base, w = W, h = H;
  while (Math.max(w, h) > 2048) {
    w = Math.max(1, Math.round(w / 2)); h = Math.max(1, Math.round(h / 2));
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(prev, 0, 0, w, h);
    levels.push({ img: c, fx: w / W, fy: h / H }); prev = c;
  }
  mips = levels;
}

/** Draws the selected image into cv at its working size. keepCenter: keep the same spot in the middle of the stage. */
export async function redraw(keepCenter = true) {
  const rec = S.current; if (!rec) return;
  const src = await decode(rec);
  if (rec !== S.current) return;   // another image was selected meanwhile; its own redraw draws it
  // sizes from a file or a folder can be anything: hold them to what this picture can be drawn at
  [rec.w, rec.h] = workingSize(rec.w, rec.h, src.naturalWidth || src.width, src.naturalHeight || src.height);
  const cx = view.tx + cv.width * view.s / 2, cy = view.ty + cv.height * view.s / 2;
  cv.width = rec.w; cv.height = rec.h;
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, 0, 0, rec.w, rec.h);
  await buildMips(src);
  if (keepCenter) { view.tx = cx - rec.w * view.s / 2; view.ty = cy - rec.h * view.s / 2; }
  $('#w').value = rec.w; $('#h').value = rec.h;
  const pct = Math.round(rec.w / rec.origW * 100);
  $('#pct').value = clamp(pct, 5, 300); $('#pctVal').textContent = pct + '%';
  applyView();
}

// ---------- drawing ----------
let stageW = 0, stageH = 0, frameReq = 0, viewCv = null, vctx = null;

export function setupViewer() {
  const stage = $('#stage');
  viewCv = $('#view'); vctx = viewCv.getContext('2d');
  stageW = stage.clientWidth; stageH = stage.clientHeight;
  new ResizeObserver(() => { stageW = stage.clientWidth; stageH = stage.clientHeight; applyView(); }).observe(stage);
}
export const hideFrame = () => { $('#frame').style.display = 'none'; };

/** Zooming and panning only change `view`; the drawing happens once per frame, however many events came in. */
export function applyView() {
  const label = Math.round(view.s * 100) + '%', zl = $('#zoomLabel');
  if (zl.textContent !== label) zl.textContent = label;
  if (!frameReq) frameReq = requestAnimationFrame(render);
}

// #view is a stage-sized canvas that shows only the visible part of the image;
// #frame sits under it, sized to the image on screen, and carries the drop shadow
function render() {
  frameReq = 0;
  const dpr = devicePixelRatio, W = Math.round(stageW * dpr), H = Math.round(stageH * dpr);
  if (viewCv.width !== W || viewCv.height !== H) { viewCv.width = W; viewCv.height = H; }
  vctx.clearRect(0, 0, W, H);
  renderOverlay();
  if (!S.current || !mips.length) return;
  const { s, tx, ty } = view, iw = cv.width, ih = cv.height, frame = $('#frame');
  // the shadow frame: the image's rectangle on screen, cut down to a little past the stage edges
  const fl = Math.max(tx, -40), ft = Math.max(ty, -40);
  const fr = Math.min(tx + iw * s, stageW + 40), fb = Math.min(ty + ih * s, stageH + 40);
  frame.style.transform = `translate(${fl}px, ${ft}px)`;
  frame.style.width = Math.max(0, fr - fl) + 'px'; frame.style.height = Math.max(0, fb - ft) + 'px';
  const { x0, y0, x1, y1 } = visibleRect(view, stageW, stageH, iw, ih);
  if (x1 <= x0 || y1 <= y0) return;
  const lv = pickLevel(mips, s, dpr);
  vctx.imageSmoothingEnabled = s < 3;   // from 300% on, show the pixels as squares
  vctx.drawImage(lv.img, x0 * lv.fx, y0 * lv.fy, (x1 - x0) * lv.fx, (y1 - y0) * lv.fy,
    (tx + x0 * s) * dpr, (ty + y0 * s) * dpr, (x1 - x0) * s * dpr, (y1 - y0) * s * dpr);
}

// ---------- zoom ----------
export function zoomAt(factor, cx, cy) { zoomView(view, factor, cx, cy); applyView(); }
export function zoomCenter(factor) { const r = $('#stage').getBoundingClientRect(); zoomAt(factor, r.width / 2, r.height / 2); }
export const zoomIn = () => zoomCenter(1.25), zoomOut = () => zoomCenter(0.8), actualSize = () => zoomCenter(1 / view.s);
export function fit() {
  const r = $('#stage').getBoundingClientRect();
  fitView(view, r.width, r.height, cv.width, cv.height);
  applyView();
}

// ---------- coordinates and colors ----------
/** A pointer event's position on the stage. */
export function local(e) { const r = $('#stage').getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
/** A stage position in image pixels. */
export const toImage = p => ({ x: (p.x - view.tx) / view.s, y: (p.y - view.ty) / view.s });
/** The color at image pixel (x, y) of the selected image, averaged over the chosen sample size; null off the image. */
export const colorAt = (x, y) => sampleAt(ctx, x, y, S.sampleSize);

// ---------- loupe ----------
export function showLoupe(p) {
  const loupe = $('#loupe'), lc = $('#lc'), lctx = lc.getContext('2d');
  const ip = toImage(p), c = colorAt(ip.x, ip.y);
  if (!c) { loupe.style.display = 'none'; return; }
  const N = 11, Z = lc.width / N;
  lctx.clearRect(0, 0, lc.width, lc.height);
  lctx.imageSmoothingEnabled = false;
  lctx.drawImage(cv, c.ix - 5, c.iy - 5, N, N, 0, 0, lc.width, lc.height);
  const box = Math.floor(S.sampleSize / 2);
  lctx.lineWidth = 2; lctx.strokeStyle = '#fff';
  lctx.strokeRect((5 - box) * Z, (5 - box) * Z, (box * 2 + 1) * Z, (box * 2 + 1) * Z);
  lctx.lineWidth = 1; lctx.strokeStyle = '#000';
  lctx.strokeRect((5 - box) * Z - 1.5, (5 - box) * Z - 1.5, (box * 2 + 1) * Z + 3, (box * 2 + 1) * Z + 3);
  $('#lchip').style.background = hex(c); $('#lhex').textContent = hex(c);
  loupe.style.display = 'block';
  const r = $('#stage').getBoundingClientRect(), lw = loupe.offsetWidth, lh = loupe.offsetHeight;
  let lx = p.x + 22, ly = p.y + 22;
  if (lx + lw > r.width - 6) lx = p.x - lw - 22;
  if (ly + lh > r.height - 6) ly = p.y - lh - 22;
  loupe.style.left = lx + 'px'; loupe.style.top = ly + 'px';
}
export const hideLoupe = () => { $('#loupe').style.display = 'none'; };
