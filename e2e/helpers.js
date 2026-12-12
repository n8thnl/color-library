// Shared helpers for the end-to-end tests: fixture images, opening the app, and pointing at image pixels.
import { deflateSync } from 'node:zlib';
import { expect } from '@playwright/test';

// ---------- fixture images ----------
const CRC = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc32 = buf => { let c = -1; for (const b of buf) c = CRC[(c ^ b) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0); out.write(type, 4, 'latin1'); data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}
/** A PNG of w×h whose pixel (x, y) is pixel(x, y) → [r, g, b]. */
export function png(w, h, pixel) {
  const raw = Buffer.alloc(h * (w * 3 + 1));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set(pixel(x, y), y * (w * 3 + 1) + 1 + x * 3);
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
export const RED = [192, 48, 48], BLUE = [48, 96, 192], GREEN = [40, 160, 80], WHITE = [255, 255, 255];
export const hexOf = ([r, g, b]) => '#' + [r, g, b].map(x => x.toString(16).padStart(2, '0')).join('');
/** 200×100: left half red, right half blue. */
export const halves = (w = 200, h = 100) => png(w, h, x => (x < w / 2 ? RED : BLUE));
/** 100×100 checkerboard of 1-px red/green, so averaging is visible. */
export const checker = () => png(100, 100, (x, y) => ((x + y) % 2 ? RED : GREEN));
export const file = (name, buffer, mimeType = 'image/png') => ({ name, mimeType, buffer });

// ---------- app ----------
/** Opens the app on fresh storage and waits for the first-run sample image. */
export async function openApp(page, { init } = {}) {
  if (init) await page.addInitScript(init);
  await page.goto('/');
  await expect(page.locator('.thumb')).toHaveCount(1);
  await expect(page.locator('#status')).toHaveText(/Saved/);
}
/** Adds images through File ▸ Add images… and waits until the last one is selected. */
export async function addImages(page, files) {
  await page.locator('#file').setInputFiles(files);
  await expect(page.locator('.thumb.active input.name')).toHaveValue(files[files.length - 1].name);
}
/** Opens the app and adds the red/blue halves image. */
export async function openWithHalves(page, opts) {
  await openApp(page, opts);
  await addImages(page, [file('halves.png', halves())]);
}
/** Screen point of (u, v) on the current image, 0–1 across it. */
export async function at(page, u, v) {
  const b = await page.locator('#frame').boundingBox();
  return { x: b.x + u * b.width, y: b.y + v * b.height };
}
export async function clickImage(page, u, v, opts) {
  const p = await at(page, u, v);
  await page.mouse.click(p.x, p.y, opts);
  return p;
}
/** Drags along points given as [u, v] on the image. */
export async function dragImage(page, points, { steps = 6 } = {}) {
  const ps = []; for (const [u, v] of points) ps.push(await at(page, u, v));
  await page.mouse.move(ps[0].x, ps[0].y); await page.mouse.down();
  for (const p of ps.slice(1)) await page.mouse.move(p.x, p.y, { steps });
  await page.mouse.up();
}
export const colorRows = page => page.locator('#list li[data-id]');
export const hexes = page => page.locator('#list li[data-id] .hex').allTextContents();
export const paletteRows = page => page.locator('#palList > li:not(.empty)');
export const toast = page => page.locator('#toast');
/** Opens a header menu by its button text. */
export async function menu(page, name) {
  await page.locator('.menu-btn', { hasText: name }).click();
  await expect(page.locator('.menu.open')).toHaveCount(1);
}
/** Reads the app's IndexedDB records (images store) as plain objects without pixel bytes. */
export const storedImages = page => page.evaluate(() => new Promise((res, rej) => {
  const q = indexedDB.open('image-color-picker');
  q.onsuccess = () => {
    const g = q.result.transaction('images').objectStore('images').getAll();
    g.onsuccess = () => { res(g.result.map(({ bytes, ...r }) => ({ ...r, byteLength: bytes ? bytes.byteLength : 0 }))); q.result.close(); };
    g.onerror = () => rej(g.error);
  };
  q.onerror = () => rej(q.error);
}));
/** Waits until autosave has written everything (the status shows Saved, not Unsaved or Saving…). */
export const saved = page => expect(page.locator('#status')).toHaveText(/^Saved/);
export const clipboard = page => page.evaluate(() => navigator.clipboard.readText());
