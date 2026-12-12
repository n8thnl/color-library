// Geometry of the view and of lasso outlines. A view is { s: scale, tx, ty: image origin on screen }.

export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

export const MIN_ZOOM = 0.02, MAX_ZOOM = 64;

/** Zooms by `factor` around the screen point (cx, cy), which stays put. */
export function zoomView(view, factor, cx, cy) {
  const ns = clamp(view.s * factor, MIN_ZOOM, MAX_ZOOM), f = ns / view.s;
  view.tx = cx - (cx - view.tx) * f; view.ty = cy - (cy - view.ty) * f; view.s = ns;
}

/** Fits an iw × ih image in a w × h stage, centred, with a margin. */
export function fitView(view, w, h, iw, ih) {
  view.s = Math.min(w / iw, h / ih) * 0.92 || 1;
  view.tx = (w - iw * view.s) / 2; view.ty = (h - ih * view.s) / 2;
}

/** The part of an iw × ih image on a w × h stage, in whole image pixels: { x0, y0, x1, y1 } (empty when x1 <= x0). */
export function visibleRect({ s, tx, ty }, w, h, iw, ih) {
  return {
    x0: clamp(Math.floor(-tx / s), 0, iw), y0: clamp(Math.floor(-ty / s), 0, ih),
    x1: clamp(Math.ceil((w - tx) / s), 0, iw), y1: clamp(Math.ceil((h - ty) / s), 0, ih),
  };
}

/** Of copies of the image at scale fx (1, ½, ¼ …, largest first), the smallest that isn't stretched up at this zoom. */
export function pickLevel(levels, s, dpr) {
  let lv = levels[0];
  for (const m of levels) if (m.fx >= s * dpr) lv = m;
  return lv;
}

/** Drops points that sit within `eps` of the line through their neighbours (Ramer–Douglas–Peucker). */
export function simplify(poly, eps) {
  if (poly.length < 4) return poly;
  const keep = new Uint8Array(poly.length); keep[0] = keep[poly.length - 1] = 1;
  const stack = [[0, poly.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop(), A = poly[a], B = poly[b], dx = B.x - A.x, dy = B.y - A.y, len = Math.hypot(dx, dy);
    let far = -1, dmax = eps;
    for (let i = a + 1; i < b; i++) {
      // distance to the line A–B, or to A itself when the ends meet (a closed outline)
      const d = len ? Math.abs(dy * (poly[i].x - A.x) - dx * (poly[i].y - A.y)) / len : Math.hypot(poly[i].x - A.x, poly[i].y - A.y);
      if (d > dmax) { dmax = d; far = i; }
    }
    if (far > 0) { keep[far] = 1; stack.push([a, far], [far, b]); }
  }
  return poly.filter((_, i) => keep[i]);
}

/** At most `max` points, evenly thinned. */
export const thin = (poly, max) => (poly.length > max ? poly.filter((_, i) => i % Math.ceil(poly.length / max) === 0) : poly);

/** Image-pixel points → a stored outline [u0, v0, u1, v1, …] (0–1 across a W × H image). */
export const toArea = (poly, W, H) => poly.flatMap(q => [+(q.x / W).toFixed(5), +(q.y / H).toFixed(5)]);

/** A stored outline, shifted by (du, dv), → image-pixel points. */
export function fromArea(a, W, H, du = 0, dv = 0) {
  const out = [];
  for (let i = 0; i < a.length; i += 2) out.push({ x: (a[i] + du) * W, y: (a[i + 1] + dv) * H });
  return out;
}

/** A stored outline shifted by (du, dv). */
export function shiftArea(a, du, dv) {
  const out = [];
  for (let i = 0; i < a.length; i += 2) out.push(+(a[i] + du).toFixed(5), +(a[i + 1] + dv).toFixed(5));
  return out;
}

/** An SVG path through stored outline points, drawn for the given view and image size. */
export function areaPath(a, { s, tx, ty }, W, H) {
  let d = '';
  for (let i = 0; i < a.length; i += 2) d += (i ? 'L' : 'M') + (tx + a[i] * W * s).toFixed(1) + ' ' + (ty + a[i + 1] * H * s).toFixed(1);
  return d + 'Z';
}

/** Where a dragged row goes: the index of the first row whose middle is below y (rows: their top and height). */
export function insertionIndex(rows, y) {
  for (let k = 0; k < rows.length; k++) if (y < rows[k].top + rows[k].height / 2) return k;
  return rows.length;
}
