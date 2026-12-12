// Text the app shows or writes: escaping, file names, sizes and the "Copy palette as" formats.
import { hex, rgbText } from './color.js';

export const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const slug = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'palette';
/** "1 image", "2 images". */
export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
export const fmtSize = n => (n > 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1e3)) + ' KB');
/** A name without its extension. */
export const stem = name => String(name).replace(/\.[^.]+$/, '');
/** Characters that aren't allowed in file names on Windows or macOS, replaced. */
export const safeFileName = s => String(s).replace(/[\\/:*?"<>|]/g, '-');

export const COPY_FORMATS = { hex: 'HEX', css: 'CSS variables', json: 'JSON', rgb: 'rgb()' };

/** A palette ({ alias, colors }) as text in one of COPY_FORMATS (anything else: HEX). */
export function paletteText(f, p) {
  if (f === 'rgb') return p.colors.map(rgbText).join('\n');
  if (f === 'css') {
    return `:root {\n  /* ${p.alias.replace(/\*\//g, '')} */\n` +
      p.colors.map((c, i) => `  --${slug(p.alias)}-${i + 1}: ${hex(c)};`).join('\n') + '\n}';
  }
  if (f === 'json') return JSON.stringify({ [p.alias]: p.colors.map(c => ({ hex: hex(c), rgb: [c.r, c.g, c.b] })) }, null, 2);
  return p.colors.map(hex).join('\n');
}
