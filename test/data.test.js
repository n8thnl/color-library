import { describe, it, expect } from 'vitest';
import {
  MAX_SIZE, uid, num, byte, unit, str, normTag, cleanTags, cleanArea, cleanColor, cleanPal, cleanGroups, cleanImage, imageType, workingSize,
} from '../src/lib/sanitize.js';
import { PREFIX, bytesToB64, b64ToBytes, b64ToBlob, blobToB64, isStateText, encodeState, decodeState } from '../src/lib/codec.js';
import { sampleAt, lassoAverage } from '../src/lib/pixels.js';

describe('sanitize', () => {
  it('makes unique ids', () => { expect(uid()).toMatch(/^[a-z0-9]{9,}$/); expect(uid()).not.toBe(uid()); });
  it('reads numbers, bytes and 0–1 values', () => {
    expect(num('3')).toBe(3); expect(num('x', 7)).toBe(7); expect(num(Infinity)).toBe(0);
    expect(byte(300)).toBe(255); expect(byte(-1)).toBe(0); expect(byte('12.6')).toBe(13); expect(byte({})).toBe(0);
    expect(unit(null)).toBeNull(); expect(unit(undefined)).toBeNull(); expect(unit('x')).toBeNull();
    expect(unit(2)).toBe(1); expect(unit(-1)).toBe(0); expect(unit('0.5')).toBe(0.5);
  });
  it('reads strings, with a default and a length limit', () => {
    expect(str(null, 'd')).toBe('d'); expect(str(12)).toBe('12'); expect(str('abcdef', '', 3)).toBe('abc');
    expect(str('x'.repeat(600))).toHaveLength(500);
  });
  it('normalizes tags', () => {
    expect(normTag('  ##Warm Light ')).toBe('warm-light');
    expect(normTag('x'.repeat(50))).toHaveLength(40);
    expect(cleanTags(['#A', 'a', 5, '', '  ', null, {}, NaN, ['b']])).toEqual(['a', '5']);
    expect(cleanTags('a,b')).toEqual([]);
  });
  it('keeps only well-formed lasso outlines, clamped', () => {
    expect(cleanArea([0, 0, 1, 0, 1, 1])).toEqual([0, 0, 1, 0, 1, 1]);
    expect(cleanArea([-5, 0, 9, 0, '1', 1])).toEqual([-1, 0, 2, 0, 1, 1]);
    expect(cleanArea([0, 0, 1, 0])).toBeNull();
    expect(cleanArea([0, 0, 1, 0, 1])).toBeNull();
    expect(cleanArea([0, 0, 1, 0, 1, 'x'])).toBeNull();
    expect(cleanArea(new Array(4002).fill(0))).toBeNull();
    expect(cleanArea('0,0,1,0,1,1')).toBeNull();
  });
  it('cleans colors', () => {
    expect(cleanColor({ id: 'c1', r: 999, g: '5', b: -2, u: 0.5, v: 3, hidden: 1, area: [0, 0, 1, 0, 1, 1], extra: '<b>' }))
      .toEqual({ id: 'c1', r: 255, g: 5, b: 0, u: 0.5, v: 1, hidden: true, area: [0, 0, 1, 0, 1, 1] });
    const c = cleanColor(null);
    expect(c).toMatchObject({ r: 0, g: 0, b: 0, u: null, v: null });
    expect(c.id).toBeTruthy(); expect(c).not.toHaveProperty('hidden'); expect(c).not.toHaveProperty('area');
    expect(cleanColor({ id: 'x'.repeat(100) }).id).toHaveLength(64);
  });
  it('cleans palettes and groups', () => {
    expect(cleanPal({ id: 'p', alias: 7, colors: [{ id: 'c', r: 1, g: 2, b: 3 }], hidden: true }))
      .toEqual({ id: 'p', alias: '7', colors: [{ id: 'c', r: 1, g: 2, b: 3, u: null, v: null }], hidden: true });
    expect(cleanPal(null)).toMatchObject({ alias: 'Palette', colors: [] });
    expect(cleanPal({ colors: 'x' }).colors).toEqual([]);
    expect(cleanGroups([{ id: 'g', name: 'G', collapsed: 1 }, null])).toEqual([
      { id: 'g', name: 'G', collapsed: true }, { id: expect.any(String), name: 'Group', collapsed: false }]);
    expect(cleanGroups('x')).toEqual([]);
  });
  it('cleans image records', () => {
    const m = { id: 'i', name: 'A', origW: 100, origH: '50', w: 60, h: 30, created: 5, tags: ['T'], group: 3,
      palettes: [{ id: 'p1' }, { id: 'p2' }], activePal: 'p2', blob: 'x', file: '../../etc' };
    expect(cleanImage(m)).toEqual({ id: 'i', name: 'A', origW: 100, origH: 50, w: 60, h: 30, created: 5, tags: ['t'], group: '3',
      palettes: [expect.objectContaining({ id: 'p1' }), expect.objectContaining({ id: 'p2' })], activePal: 'p2' });
    expect(cleanImage({ ...m, activePal: 'nope' }).activePal).toBe('p1');
    const bare = cleanImage({ origW: -4, w: 'x' });
    expect(bare).toMatchObject({ name: 'Image', origW: 1, origH: 1, w: 1, h: 1, tags: [], group: null, palettes: [], activePal: null });
    expect(bare.created).toBeGreaterThan(0);
  });
  it('accepts only image MIME types', () => {
    expect(imageType('image/svg+xml')).toBe('image/svg+xml');
    expect(imageType('text/html')).toBeNull();
    expect(imageType('image/png; x=<b>')).toBeNull();
    expect(imageType(5)).toBeNull();
  });
  it('limits the working size', () => {
    expect(workingSize(1e9, 0, 100, 50)).toEqual([MAX_SIZE, 1]);
    expect(workingSize(20000, 'x', 30000, 50)).toEqual([20000, 50]);   // a huge picture may be used at its own size
    expect(workingSize(10.4, 20.6, 100, 100)).toEqual([10, 21]);
  });
});

describe('codec', () => {
  it('round-trips bytes through base64, in chunks', () => {
    const big = new Uint8Array(0x8000 * 2 + 3).map((_, i) => i % 256);
    expect(b64ToBytes(bytesToB64(big))).toEqual(big);
    expect(bytesToB64(new Uint8Array([104, 105]))).toBe('aGk=');
  });
  it('turns base64 into blobs and back', async () => {
    const b = b64ToBlob('aGk=', 'image/gif');
    expect(b.type).toBe('image/gif'); expect(await b.text()).toBe('hi');
    expect(b64ToBlob('aGk=').type).toBe('image/png');
    expect(await blobToB64(b)).toBe('aGk=');
  });
  it('reports a blob that cannot be read', async () => {
    const orig = FileReader.prototype.readAsDataURL;
    FileReader.prototype.readAsDataURL = function () { setTimeout(() => this.onerror()); };
    try { await expect(blobToB64(new Blob(['x']))).rejects.toBe(null); } finally { FileReader.prototype.readAsDataURL = orig; }
  });
  it('recognizes pasted states', () => {
    expect(isStateText('  ICPAL1:abc')).toBe(true);
    expect(isStateText('{ "format" : "icpal", "images": [] }')).toBe(true);
    expect(isStateText('hello')).toBe(false);
  });
  it('encodes and decodes states', async () => {
    const obj = { format: 'icpal', images: [{ name: 'ü' }] };
    const text = await encodeState(obj);
    expect(text.startsWith(PREFIX)).toBe(true);
    expect(await decodeState(` ${text.slice(0, 20)}\n${text.slice(20)} `)).toEqual(obj);
    expect(await decodeState(' {"a":1}')).toEqual({ a: 1 });
    await expect(decodeState('nope')).rejects.toThrow('not a state string');
    await expect(decodeState(PREFIX + 'aGk=')).rejects.toThrow();
  });
});

describe('pixels', () => {
  // a 4 × 4 canvas: left half red, right half blue, with one white pixel at (3, 3)
  const canvas = () => {
    const c = document.createElement('canvas'); c.width = 4; c.height = 4;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#f00'; g.fillRect(0, 0, 2, 4); g.fillStyle = '#00f'; g.fillRect(2, 0, 2, 4);
    g.fillStyle = '#fff'; g.fillRect(3, 3, 1, 1);
    return g;
  };
  it('samples a pixel or a square around it, cut at the edges', () => {
    const g = canvas();
    expect(sampleAt(g, 0.5, 0.5, 1)).toEqual({ r: 255, g: 0, b: 0, ix: 0, iy: 0 });
    expect(sampleAt(g, 3, 3, 3)).toEqual({ r: 64, g: 64, b: 255, ix: 3, iy: 3 });   // 3 blue + 1 white
    expect(sampleAt(g, 1, 0, 3)).toEqual({ r: 170, g: 0, b: 85, ix: 1, iy: 0 });   // 3 × 2 at the top edge: 4 red, 2 blue
    expect(sampleAt(g, -1, 0, 1)).toBeNull(); expect(sampleAt(g, 0, 4, 1)).toBeNull();
    expect(sampleAt(g, 4, 0, 1)).toBeNull(); expect(sampleAt(g, 0, -0.5, 1)).toBeNull();
  });
  it('averages the pixels inside a lasso', () => {
    const g = canvas();
    const red = lassoAverage(g, [{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 2, y: 4 }, { x: 0, y: 4 }]);
    expect(red).toEqual({ r: 255, g: 0, b: 0, ix: 0, iy: 1, n: 8 });
    const all = lassoAverage(g, [{ x: -5, y: -5 }, { x: 9, y: -5 }, { x: 9, y: 9 }, { x: -5, y: 9 }]);
    expect(all.n).toBe(16); expect(all.r).toBe(Math.round((8 * 255 + 255) / 16));
  });
  it('finds nothing in a lasso that is empty or outside', () => {
    const g = canvas();
    expect(lassoAverage(g, [{ x: 1, y: 1 }, { x: 1, y: 3 }, { x: 1.2, y: 2 }])).toBeNull();   // too thin to cover a pixel centre
    expect(lassoAverage(g, [{ x: 10, y: 10 }, { x: 12, y: 10 }, { x: 12, y: 12 }])).toBeNull();
  });
  it('reads large lassos on a grid', () => {
    const c = document.createElement('canvas'); c.width = 2100; c.height = 2000;
    const g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#204060'; g.fillRect(0, 0, 2100, 2000);
    const avg = lassoAverage(g, [{ x: 0, y: 0 }, { x: 2100, y: 0 }, { x: 2100, y: 2000 }, { x: 0, y: 2000 }]);
    expect(avg).toMatchObject({ r: 0x20, g: 0x40, b: 0x60 });
    expect(avg.n).toBeGreaterThan(4e6 * 0.9);
  });
});
