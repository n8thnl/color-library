import { describe, it, expect, vi } from 'vitest';
import { hex, rgbText, parseHex, hsl } from '../src/lib/color.js';
import { esc, slug, plural, fmtSize, stem, safeFileName, paletteText } from '../src/lib/text.js';
import {
  clamp, zoomView, fitView, visibleRect, pickLevel, simplify, thin, toArea, fromArea, shiftArea, areaPath, insertionIndex,
  MIN_ZOOM, MAX_ZOOM,
} from '../src/lib/geometry.js';
import { History } from '../src/lib/history.js';

describe('color', () => {
  it('formats and clamps hex', () => {
    expect(hex({ r: 255, g: 0, b: 16 })).toBe('#ff0010');
    expect(hex({ r: 300, g: -5, b: 7.9 })).toBe('#ff0007');
  });
  it('formats rgb() and parses hex', () => {
    expect(rgbText({ r: 1.7, g: 2, b: 3 })).toBe('rgb(1, 2, 3)');
    expect(parseHex('#0a10ff')).toEqual({ r: 10, g: 16, b: 255 });
  });
  it.each([
    [{ r: 128, g: 128, b: 128 }, 'hsl(0 0% 50%)'],
    [{ r: 255, g: 0, b: 0 }, 'hsl(0 100% 50%)'],
    [{ r: 255, g: 0, b: 128 }, 'hsl(330 100% 50%)'],   // red max, g < b
    [{ r: 0, g: 255, b: 0 }, 'hsl(120 100% 50%)'],
    [{ r: 0, g: 0, b: 255 }, 'hsl(240 100% 50%)'],
    [{ r: 230, g: 240, b: 250 }, 'hsl(210 67% 94%)'],   // light: l > 0.5
  ])('hsl of %o', (c, want) => expect(hsl(c)).toBe(want));
});

describe('text', () => {
  it('escapes markup', () => expect(esc(`<a href="x">'&'</a>`)).toBe('&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;'));
  it('slugs, with a fallback', () => {
    expect(slug('  Sunset Warm! ')).toBe('sunset-warm');
    expect(slug('***')).toBe('palette');
  });
  it('pluralizes', () => { expect(plural(1, 'image')).toBe('1 image'); expect(plural(0, 'image')).toBe('0 images'); });
  it('formats sizes', () => {
    expect(fmtSize(2_500_000)).toBe('2.5 MB');
    expect(fmtSize(4_400)).toBe('4 KB');
    expect(fmtSize(10)).toBe('1 KB');
  });
  it('strips extensions and unsafe file name characters', () => {
    expect(stem('a.b.png')).toBe('a.b');
    expect(stem('noext')).toBe('noext');
    expect(safeFileName('a/b\\c:d*e?f"g<h>i|j')).toBe('a-b-c-d-e-f-g-h-i-j');
  });
  const pal = { alias: 'Warm */ tones', colors: [{ r: 255, g: 0, b: 0 }, { r: 0, g: 16, b: 32 }] };
  it('writes each copy format', () => {
    expect(paletteText('hex', pal)).toBe('#ff0000\n#001020');
    expect(paletteText('anything', pal)).toBe('#ff0000\n#001020');
    expect(paletteText('rgb', pal)).toBe('rgb(255, 0, 0)\nrgb(0, 16, 32)');
    expect(paletteText('css', pal)).toBe(':root {\n  /* Warm  tones */\n  --warm-tones-1: #ff0000;\n  --warm-tones-2: #001020;\n}');
    expect(JSON.parse(paletteText('json', pal))).toEqual({ 'Warm */ tones': [{ hex: '#ff0000', rgb: [255, 0, 0] }, { hex: '#001020', rgb: [0, 16, 32] }] });
  });
});

describe('geometry', () => {
  it('clamps', () => { expect(clamp(5, 0, 3)).toBe(3); expect(clamp(-1, 0, 3)).toBe(0); expect(clamp(2, 0, 3)).toBe(2); });
  it('zooms around a fixed point, within limits', () => {
    const v = { s: 1, tx: 0, ty: 0 };
    zoomView(v, 2, 100, 50);
    expect(v).toEqual({ s: 2, tx: -100, ty: -50 });
    zoomView(v, 1e9, 0, 0); expect(v.s).toBe(MAX_ZOOM);
    zoomView(v, 1e-12, 0, 0); expect(v.s).toBe(MIN_ZOOM);
  });
  it('fits and centres, with a margin', () => {
    const v = {};
    fitView(v, 1000, 500, 200, 100);
    expect(v.s).toBeCloseTo(4.6); expect(v.tx).toBeCloseTo(40); expect(v.ty).toBeCloseTo(20);
    fitView(v, 0, 0, 200, 100);   // no stage yet
    expect(v.s).toBe(1);
  });
  it('finds the visible part of the image', () => {
    expect(visibleRect({ s: 2, tx: -50, ty: 10 }, 100, 100, 400, 400)).toEqual({ x0: 25, y0: 0, x1: 75, y1: 45 });
    expect(visibleRect({ s: 1, tx: 500, ty: 0 }, 100, 100, 50, 50).x1).toBe(0);
  });
  it('picks the smallest copy that still covers the zoom', () => {
    const levels = [{ fx: 1 }, { fx: 0.5 }, { fx: 0.25 }];
    expect(pickLevel(levels, 0.3, 1)).toBe(levels[1]);
    expect(pickLevel(levels, 0.1, 2)).toBe(levels[2]);
    expect(pickLevel(levels, 4, 1)).toBe(levels[0]);
  });
  it('simplifies a lasso outline', () => {
    const line = [{ x: 0, y: 0 }, { x: 1, y: 0.01 }, { x: 2, y: 0 }, { x: 3, y: 5 }, { x: 4, y: 0 }];
    expect(simplify(line, 0.5)).toEqual([{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 3, y: 5 }, { x: 4, y: 0 }]);
    const short = [{ x: 0, y: 0 }, { x: 1, y: 1 }];
    expect(simplify(short, 1)).toBe(short);
    const dup = [{ x: 0, y: 0 }, { x: 0, y: 3 }, { x: 1, y: 1 }, { x: 0, y: 0 }];   // closed: ends at the start
    expect(simplify(dup, 0.5)).toHaveLength(4);
  });
  it('thins long outlines', () => {
    const pts = Array.from({ length: 10 }, (_, i) => ({ x: i, y: 0 }));
    expect(thin(pts, 20)).toBe(pts);
    expect(thin(pts, 5).map(p => p.x)).toEqual([0, 2, 4, 6, 8]);
  });
  it('converts outlines to and from stored form', () => {
    const a = toArea([{ x: 50, y: 25 }, { x: 100, y: 100 }], 200, 100);
    expect(a).toEqual([0.25, 0.25, 0.5, 1]);
    expect(fromArea(a, 200, 100)).toEqual([{ x: 50, y: 25 }, { x: 100, y: 100 }]);
    expect(fromArea(a, 200, 100, 0.1, -0.25)).toEqual([{ x: 70, y: 0 }, { x: 120, y: 75 }]);
    expect(shiftArea(a, 0.1, 0.2)).toEqual([0.35, 0.45, 0.6, 1.2]);
    expect(areaPath(a, { s: 2, tx: 10, ty: 0 }, 200, 100)).toBe('M110.0 50.0L210.0 200.0Z');
  });
  it('finds where a dragged row goes', () => {
    const rows = [{ top: 0, height: 20 }, { top: 20, height: 20 }];
    expect(insertionIndex(rows, 5)).toBe(0);
    expect(insertionIndex(rows, 15)).toBe(1);
    expect(insertionIndex(rows, 35)).toBe(2);
  });
});

describe('History', () => {
  const make = () => {
    let state = 0, t = 0;
    const h = new History(() => state, { now: () => t, coalesceMs: 100 });
    return { h, set: v => { state = v; }, tick: d => { t += d; } };
  };
  it('undoes and redoes snapshots', () => {
    const { h, set } = make();
    expect(h.undo()).toBeNull(); expect(h.redo()).toBeNull();
    expect(h.checkpoint()).toBe(true); set(1);
    expect(h.checkpoint()).toBe(true); set(2);
    expect([h.undoCount, h.redoCount]).toEqual([2, 0]);
    expect(h.undo()).toBe(1); set(1);
    expect(h.undo()).toBe(0); set(0);
    expect(h.redo()).toBe(1);
    expect([h.undoCount, h.redoCount]).toEqual([1, 1]);
    h.checkpoint();   // a new change drops the redo steps
    expect(h.redoCount).toBe(0);
  });
  it('joins changes with the same key made close together', () => {
    const { h, tick } = make();
    expect(h.checkpoint('name')).toBe(true);
    tick(50); expect(h.checkpoint('name')).toBe(false);
    tick(90); expect(h.checkpoint('name')).toBe(false);   // each change extends the window
    tick(150); expect(h.checkpoint('name')).toBe(true);
    expect(h.checkpoint('other')).toBe(true);
    h.undo(); expect(h.checkpoint('other')).toBe(true);   // undo ends the run
    h.clear();
    expect([h.undoCount, h.redoCount]).toEqual([0, 0]);
  });
  it('uses the clock and a 1.5 s window by default', () => {
    vi.useFakeTimers({ now: 0 });
    const h = new History(() => 0);
    h.checkpoint('k'); vi.setSystemTime(1400); expect(h.checkpoint('k')).toBe(false);
    vi.setSystemTime(3000); expect(h.checkpoint('k')).toBe(true);
    vi.useRealTimers();
  });
});
