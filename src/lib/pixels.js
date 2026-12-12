// Colors read from a canvas holding the image at its working size.
import { clamp } from './geometry.js';

/** Average of the size × size square around pixel (x, y), cut at the edges; null outside the image. */
export function sampleAt(ctx, x, y, size) {
  const W = ctx.canvas.width, H = ctx.canvas.height, ix = Math.floor(x), iy = Math.floor(y);
  if (ix < 0 || iy < 0 || ix >= W || iy >= H) return null;
  const half = Math.floor(size / 2);
  const x0 = clamp(ix - half, 0, W - 1), y0 = clamp(iy - half, 0, H - 1);
  const x1 = clamp(ix + half, 0, W - 1), y1 = clamp(iy + half, 0, H - 1);
  const d = ctx.getImageData(x0, y0, x1 - x0 + 1, y1 - y0 + 1).data;
  let r = 0, g = 0, b = 0;
  for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
  const n = d.length / 4;
  return { r: Math.round(r / n), g: Math.round(g / n), b: Math.round(b / n), ix, iy };
}

// Pixels read at most from a lasso: larger areas are read on a grid, so averaging stays quick.
const MAX_PIXELS = 4e6;

/** Average color of the pixels inside a lasso (points in image pixels), with its centre and pixel count; null when none is inside. */
export function lassoAverage(ctx, poly) {
  const W = ctx.canvas.width, H = ctx.canvas.height;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const q of poly) { minX = Math.min(minX, q.x); maxX = Math.max(maxX, q.x); minY = Math.min(minY, q.y); maxY = Math.max(maxY, q.y); }
  const x0 = clamp(Math.floor(minX), 0, W), x1 = clamp(Math.ceil(maxX), 0, W);
  const y0 = clamp(Math.floor(minY), 0, H), y1 = clamp(Math.ceil(maxY), 0, H);
  const w = x1 - x0, h = y1 - y0;
  if (w < 1 || h < 1) return null;
  const step = Math.max(1, Math.ceil(Math.sqrt(w * h / MAX_PIXELS)));
  const mw = Math.ceil(w / step), mh = Math.ceil(h / step);
  // the lasso filled into a mask, one mask pixel per sampled image pixel
  const m = document.createElement('canvas'); m.width = mw; m.height = mh;
  const mc = m.getContext('2d', { willReadFrequently: true });
  mc.beginPath();
  poly.forEach((q, i) => { const X = (q.x - x0) / step, Y = (q.y - y0) / step; if (i) mc.lineTo(X, Y); else mc.moveTo(X, Y); });
  mc.closePath(); mc.fill();
  const mask = mc.getImageData(0, 0, mw, mh).data;
  let r = 0, g = 0, b = 0, n = 0, sx = 0, sy = 0;
  // one read of the whole box when every pixel is sampled, else one row per sampled row
  const whole = step === 1 ? ctx.getImageData(x0, y0, w, h).data : null, kStep = step * 4;
  for (let j = 0; j < mh; j++) {
    const y = y0 + j * step, d = whole || ctx.getImageData(x0, y, w, 1).data;
    let rowN = 0, rowI = 0;
    for (let i = 0, m = j * mw * 4 + 3, k = whole ? j * w * 4 : 0; i < mw; i++, m += 4, k += kStep) {
      if (mask[m] < 128) continue;
      r += d[k]; g += d[k + 1]; b += d[k + 2]; rowN++; rowI += i;
    }
    n += rowN; sx += rowN * x0 + rowI * step; sy += rowN * y;
  }
  if (!n) return null;
  return { r: Math.round(r / n), g: Math.round(g / n), b: Math.round(b / n), ix: Math.floor(sx / n), iy: Math.floor(sy / n), n: n * step * step };
}
