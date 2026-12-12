// Starts the real app in the test page: the markup and styles of src/index.html, fresh storage, then main.js.
// Each test file runs in its own page, so each gets one app instance.
import './clean.js';
import html from '../../src/index.html?raw';
import css from '../../src/styles.css?raw';
import { S } from '../../src/app/state.js';
import { view } from '../../src/app/viewer.js';

export const $ = s => document.querySelector(s);
export const $$ = s => [...document.querySelectorAll(s)];
export const tick = (ms = 0) => new Promise(r => setTimeout(r, ms));
export const frame = () => new Promise(r => requestAnimationFrame(() => r()));

/** Waits until fn() is truthy (polling), and returns its value. */
export async function until(fn, what = String(fn), ms = 4000) {
  const end = performance.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (performance.now() > end) throw new Error('timed out waiting for ' + what);
    await tick(10);
  }
}

export const deleteDb = () => new Promise(r => { const q = indexedDB.deleteDatabase('image-color-picker'); q.onsuccess = q.onerror = q.onblocked = () => r(); });

/** Mounts the page and starts the app. `before` runs first, e.g. to put a library in storage or stub an API. */
export async function boot({ before, wait = () => S.current } = {}) {
  await deleteDb();
  localStorage.clear();
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('script').forEach(s => s.remove());
  document.body.innerHTML = doc.body.innerHTML;
  const style = document.createElement('style'); style.textContent = css; document.head.append(style);
  document.body.style.margin = '0';
  if (before) await before();
  await import('../../src/main.js');
  await until(wait, 'the app to start');
  await frame();
}

// ---------- pictures ----------
export const RED = [192, 48, 48], BLUE = [48, 96, 192], GREEN = [40, 160, 80];
export const hexOf = c => '#' + c.map(x => x.toString(16).padStart(2, '0')).join('');
/** A w × h PNG drawn by paint(ctx). */
export function png(w, h, paint, type = 'image/png') {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  paint(c.getContext('2d'), w, h);
  return new Promise(r => c.toBlob(r, type));
}
/** Left half red, right half blue. */
export const halves = (w = 200, h = 100) => png(w, h, (g) => {
  g.fillStyle = `rgb(${RED})`; g.fillRect(0, 0, w / 2, h); g.fillStyle = `rgb(${BLUE})`; g.fillRect(w / 2, 0, w - w / 2, h);
});
export const fileOf = async (name, blobP) => { const b = await blobP; return new File([b], name, { type: b.type }); };

// ---------- input ----------
/** Client position of image pixel (x, y) at the current view. */
export function client(x, y) {
  const r = $('#stage').getBoundingClientRect();
  return { clientX: r.left + view.tx + x * view.s, clientY: r.top + view.ty + y * view.s };
}
/** Client position of (u, v) across the selected image (0–1). */
export const clientUV = (u, v) => client(u * S.current.w, v * S.current.h);

const defaults = { bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse', isPrimary: true, button: 0 };
export function pointer(type, at, opts = {}, target = $('#stage')) {
  const e = new PointerEvent(type, { ...defaults, ...at, ...opts });
  target.dispatchEvent(e);
  return e;
}
/** A click at (u, v) on the image. */
export function clickAt(u, v, opts) {
  const at = clientUV(u, v);
  pointer('pointerdown', at, opts); pointer('pointerup', at, opts);
}
/** A drag through image-relative points [[u, v], …]. */
export function drag(points, opts, target) {
  const at = points.map(([u, v]) => clientUV(u, v));
  pointer('pointerdown', at[0], opts, target);
  for (const p of at.slice(1)) pointer('pointermove', p, opts, target);
  pointer('pointerup', at[at.length - 1], opts, target);
}
export function key(k, opts = {}, target = window) {
  const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...opts });
  target.dispatchEvent(e);
  return e;
}
export const keyUp = (k, opts = {}) => window.dispatchEvent(new KeyboardEvent('keyup', { key: k, bubbles: true, ...opts }));

/** Hex values in the selected palette's list. */
export const listHexes = () => $$('#list .hex').map(e => e.textContent);
export const toastText = () => $('#toast').textContent;

/** Adds image files through the File ▸ Add images input. */
export async function addFiles(files) {
  const input = $('#file'), dt = new DataTransfer();
  for (const f of files) dt.items.add(f);
  input.files = dt.files;
  input.dispatchEvent(new Event('change'));
  await until(() => files.every(f => S.images.some(i => i.name === f.name)), 'the images to be added');
  await until(() => S.current && S.current.name === files[files.length - 1].name && $('#frame').style.display !== 'none');
  await frame();
}
