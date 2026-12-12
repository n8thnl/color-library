// Normalizers for data that comes from outside the running page: a working folder's project.json
// (which may come from anyone, e.g. a shared folder), imported .icpal files and pasted states.
// Each keeps only known fields, as plain values of the expected type and range.

/** Largest working size for an image, per side, unless the picture itself is larger. */
export const MAX_SIZE = 12000;

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

export const num = (x, d = 0) => (Number.isFinite(+x) ? +x : d);
export const byte = x => Math.max(0, Math.min(255, Math.round(num(x))));
export const unit = x => (x == null || !Number.isFinite(+x) ? null : Math.max(0, Math.min(1, +x)));
export const str = (x, d = '', max = 500) => (x == null ? d : String(x).slice(0, max));
const sid = x => str(x, '', 64) || uid();

/** A tag as stored: no leading #, no spaces, lower case, at most 40 characters. */
export const normTag = t => String(t).trim().replace(/^#+/, '').replace(/\s+/g, '-').toLowerCase().slice(0, 40);
/** Tags from a list of strings (and numbers): normalized, without blanks or repeats. */
export const cleanTags = a => [...new Set((Array.isArray(a) ? a : [])
  .filter(t => typeof t === 'string' || Number.isFinite(t)).map(normTag).filter(Boolean))];

/** A lasso outline: an even list of numbers, at least 3 points, at most 2000; anything else is dropped. */
export const cleanArea = a => (Array.isArray(a) && a.length >= 6 && a.length <= 4000 && a.length % 2 === 0 && a.every(x => Number.isFinite(+x))
  ? a.map(x => Math.max(-1, Math.min(2, +x))) : null);
const withArea = a => { const c = cleanArea(a); return c ? { area: c } : {}; };
const flag = (o, k) => (o && o[k] ? { [k]: true } : {});

export const cleanColor = c => ({ id: sid(c && c.id), r: byte(c && c.r), g: byte(c && c.g), b: byte(c && c.b),
  u: unit(c && c.u), v: unit(c && c.v), ...flag(c, 'hidden'), ...withArea(c && c.area) });
export const cleanPal = p => ({ id: sid(p && p.id), alias: str(p && p.alias, 'Palette', 200),
  colors: (Array.isArray(p && p.colors) ? p.colors : []).map(cleanColor), ...flag(p, 'hidden') });
export const cleanGroups = gs => (Array.isArray(gs) ? gs : [])
  .map(g => ({ id: sid(g && g.id), name: str(g && g.name, 'Group', 200), collapsed: !!(g && g.collapsed) }));

/** An image record's fields from project.json (the pixels are read separately). */
export function cleanImage(m) {
  const origW = Math.max(1, num(m.origW, 1)), origH = Math.max(1, num(m.origH, 1));
  const palettes = (Array.isArray(m.palettes) ? m.palettes : []).map(cleanPal);
  return {
    id: sid(m.id), name: str(m.name, 'Image', 300), origW, origH,
    w: Math.max(1, num(m.w, origW)), h: Math.max(1, num(m.h, origH)),
    created: num(m.created, Date.now()), tags: cleanTags(m.tags),
    group: m.group == null ? null : str(m.group, '', 64), palettes,
    activePal: palettes.some(p => p.id === m.activePal) ? m.activePal : (palettes[0] ? palettes[0].id : null),
  };
}

/** The MIME type of an image file, or null for anything that isn't one (e.g. text/html). */
export const imageType = t => (typeof t === 'string' && /^image\/[\w.+-]{1,60}$/.test(t) ? t : null);

/** Working size for a picture of srcW × srcH: whole pixels, at least 1, at most MAX_SIZE or the picture's own size. */
export const workingSize = (w, h, srcW, srcH) => [
  Math.min(Math.max(MAX_SIZE, srcW), Math.max(1, Math.round(num(w, srcW)))),
  Math.min(Math.max(MAX_SIZE, srcH), Math.max(1, Math.round(num(h, srcH)))),
];
