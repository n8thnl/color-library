// Color values as the app stores them: { r, g, b } with 0–255 channels.

const byteHex = x => Math.max(0, Math.min(255, x | 0)).toString(16).padStart(2, '0');

/** "#rrggbb", channels clamped to 0–255. */
export const hex = c => '#' + byteHex(c.r) + byteHex(c.g) + byteHex(c.b);

/** "rgb(r, g, b)" with whole numbers. */
export const rgbText = c => `rgb(${c.r | 0}, ${c.g | 0}, ${c.b | 0})`;

/** { r, g, b } from "#rrggbb" (what <input type=color> gives). */
export const parseHex = v => ({ r: parseInt(v.slice(1, 3), 16), g: parseInt(v.slice(3, 5), 16), b: parseInt(v.slice(5, 7), 16) });

/** "hsl(h s% l%)", rounded. */
export function hsl({ r, g, b }) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
  let h = 0, s = 0;
  if (mx !== mn) {
    const d = mx - mn;
    s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h *= 60;
  }
  return `hsl(${Math.round(h)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%)`;
}
