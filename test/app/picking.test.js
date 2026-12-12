// Picking on the stage: clicks, lassos, dragging dots, panning and zooming, the loupe.
import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import {
  boot, $, $$, until, frame, tick, halves, fileOf, addFiles, clickAt, drag, pointer, clientUV, client, key, keyUp,
  listHexes, toastText, hexOf, RED, BLUE,
} from './harness.js';
import { S, activePal } from '../../src/app/state.js';
import { view, cv, fit } from '../../src/app/viewer.js';
import { undo } from '../../src/app/history.js';
import { pulse } from '../../src/app/overlay.js';

beforeAll(async () => {
  await boot();
  await addFiles([await fileOf('halves.png', halves())]);
});
beforeEach(async () => {
  // start each test with an empty palette, the image fitted and no gesture
  const pal = activePal();
  if (pal) pal.colors = [];
  S.sampleSize = 1;
  window.dispatchEvent(new Event('blur'));
  fit();
  await frame();
});
const colors = () => activePal().colors;

describe('clicking', () => {
  it('adds the color under the pointer, with its place', async () => {
    clickAt(0.2525, 0.505);   // the middle of pixel (50, 50)
    expect(listHexes()).toEqual([hexOf(RED)]);
    expect(colors()[0]).toMatchObject({ u: 0.2525, v: 0.505 });
    expect(toastText()).toMatch(/^Added #c03030 to Palette 1/);
    clickAt(0.75, 0.5);
    expect(listHexes()).toEqual([hexOf(RED), hexOf(BLUE)]);
    await frame();
    expect($$('#markers .marker')).toHaveLength(2);
  });
  it('averages the chosen sample size', () => {
    S.sampleSize = 3;
    clickAt(0.5, 0.5);   // on the edge between red and blue
    const c = colors()[0];
    expect(c.r).toBeGreaterThan(BLUE[0]); expect(c.r).toBeLessThan(RED[0]);
  });
  it('ignores clicks off the image, right clicks and clicks on the controls', () => {
    clickAt(1.5, 0.5);
    clickAt(0.25, 0.5, { button: 2 });
    const at = clientUV(0.25, 0.5);
    pointer('pointerdown', at, {}, $('#zoomIn')); pointer('pointerup', at, {}, $('#zoomIn'));
    expect(colors()).toHaveLength(0);
  });
  it('a cancelled press adds nothing', () => {
    const at = clientUV(0.25, 0.5);
    pointer('pointerdown', at); pointer('pointercancel', at);
    pointer('pointerup', at);   // already ended
    expect(colors()).toHaveLength(0);
  });
});

describe('lasso', () => {
  it('adds the average of the area, with its outline', async () => {
    drag([[0.05, 0.1], [0.45, 0.1], [0.45, 0.9], [0.05, 0.9]]);
    expect(listHexes()).toEqual([hexOf(RED)]);
    expect(colors()[0].area.length).toBeGreaterThanOrEqual(8);
    expect(toastText()).toMatch(/average of [\d,]+ px/);
    await frame();
    expect($$('#areas g')).toHaveLength(1);
    const m = $('#markers .marker');
    expect(m.classList.contains('area')).toBe(true);
    m.dispatchEvent(new PointerEvent('pointerenter'));
    expect($('#areas g').classList.contains('hl')).toBe(true);
    pulse(colors()[0].id); pulse(colors()[0].id);   // the same again: nothing to redraw
    expect($('#areas g').classList.contains('pulse')).toBe(true);
    pulse(null);
  });
  it('draws the outline while dragging and hides it after', () => {
    const at = [[0.1, 0.1], [0.4, 0.1], [0.4, 0.4]].map(([u, v]) => clientUV(u, v));
    pointer('pointerdown', at[0]); pointer('pointermove', at[1]); pointer('pointermove', at[2]);
    pointer('pointermove', at[2]);   // too close to the last point to add one
    expect($('#lasso').style.display).toBe('block');
    expect($('#lasso path').getAttribute('d')).toMatch(/^M.*L.*Z$/);
    pointer('pointerup', at[2]);
    expect($('#lasso').style.display).toBe('none');
  });
  it('a lasso too thin to hold a pixel picks where it started', () => {
    const a = client(20.5, 50.5), b = client(20.5, 52), c = client(20.6, 54);
    pointer('pointerdown', a); pointer('pointermove', { ...b, clientY: b.clientY + 6 }); pointer('pointerup', c);
    expect(colors()).toHaveLength(1);
    expect(colors()[0].area).toBeUndefined();
  });
  it('Escape cancels it', () => {
    const at = [[0.1, 0.1], [0.4, 0.1], [0.4, 0.4]].map(([u, v]) => clientUV(u, v));
    pointer('pointerdown', at[0]); pointer('pointermove', at[1]); pointer('pointermove', at[2]);
    key('Escape');
    expect($('#lasso').style.display).toBe('none');
    pointer('pointerup', at[2]);
    expect(colors()).toHaveLength(0);
  });
  it('a cancelled lasso adds nothing', () => {
    const at = [[0.1, 0.1], [0.4, 0.1], [0.4, 0.4]].map(([u, v]) => clientUV(u, v));
    pointer('pointerdown', at[0]); pointer('pointermove', at[1]); pointer('pointercancel', at[2]);
    expect(colors()).toHaveLength(0);
  });
});

describe('dots', () => {
  it('dragging a dot moves its color, as one undo step', async () => {
    clickAt(0.25, 0.5); await frame();
    const m = $('#markers .marker'), id = colors()[0].id;
    drag([[0.25, 0.5], [0.3, 0.5], [0.75, 0.5]], {}, m);
    expect(listHexes()).toEqual([hexOf(BLUE)]);
    expect(colors()[0].id).toBe(id);
    expect(m.classList.contains('dragging')).toBe(false);
    undo(); await until(() => listHexes()[0] === hexOf(RED));
  });
  it('dragging a dot past the edge keeps it on the image', () => {
    clickAt(0.25, 0.5);
    drag([[0.25, 0.5], [0.3, 0.5], [-1, 2]], {}, $('#markers .marker'));
    expect(colors()[0]).toMatchObject({ u: expect.closeTo(0.0025, 3), v: expect.closeTo(0.995, 3) });
  });
  it('dragging a lasso dot moves its outline and re-averages', async () => {
    drag([[0.05, 0.1], [0.3, 0.1], [0.3, 0.9], [0.05, 0.9]]); await frame();
    const before = colors()[0].area.slice();
    drag([[0.17, 0.5], [0.3, 0.5], [0.8, 0.5]], {}, $('#markers .marker'));
    expect(listHexes()).toEqual([hexOf(BLUE)]);
    expect(colors()[0].area[0]).toBeCloseTo(before[0] + 0.63, 1);
  });
  it('a lasso dot dragged off the image keeps its last color', async () => {
    drag([[0.05, 0.1], [0.3, 0.1], [0.3, 0.9], [0.05, 0.9]]); await frame();
    const area = colors()[0].area.slice();
    drag([[0.17, 0.5], [0.3, 0.5], [5, 5]], {}, $('#markers .marker'));
    expect(listHexes()).toEqual([hexOf(RED)]);
    expect(colors()[0].area[0]).toBeCloseTo(area[0] + 0.13, 1);
  });
  it('clicking a dot picks the pixel under it; a cancelled click does nothing', async () => {
    clickAt(0.25, 0.5); await frame();
    const m = $('#markers .marker'), at = clientUV(0.25, 0.5);
    pointer('pointerdown', at, {}, m); pointer('pointerup', at, {}, m);
    expect(colors()).toHaveLength(2);
    pointer('pointerdown', at, {}, m); pointer('pointercancel', at, {}, m);
    expect(colors()).toHaveLength(2);
  });
  it('a dot removed while dragged stops moving', async () => {
    clickAt(0.25, 0.5); await frame();
    const m = $('#markers .marker'), at = [clientUV(0.25, 0.5), clientUV(0.3, 0.5), clientUV(0.75, 0.5)];
    pointer('pointerdown', at[0], {}, m);
    activePal().colors = [];
    pointer('pointermove', at[1], {}, m); pointer('pointermove', at[2], {}, m);
    pointer('pointerup', at[2], {}, m);
    expect(colors()).toHaveLength(0);
  });
  it('hovering a dot highlights its row; right-click removes it', async () => {
    clickAt(0.25, 0.5); clickAt(0.75, 0.5); await frame();
    const m = $$('#markers .marker')[0];
    m.dispatchEvent(new PointerEvent('pointerenter'));
    expect($('#list li.hl').dataset.id).toBe(colors()[0].id);
    expect(m.classList.contains('hl')).toBe(true);
    m.dispatchEvent(new PointerEvent('pointerleave'));
    expect($('#list li.hl')).toBeNull();
    m.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    expect(listHexes()).toEqual([hexOf(BLUE)]);
  });
  it('hovering a dot whose row is gone is harmless', async () => {
    clickAt(0.25, 0.5); await frame();
    const m = $('#markers .marker');
    $('#list').innerHTML = '';
    m.dispatchEvent(new PointerEvent('pointerenter'));
    expect(S.highlighted).toBe(colors()[0].id);
  });
  it('other palettes show faded underneath; hidden ones and hidden colors are left off', async () => {
    clickAt(0.25, 0.5);
    $('#newPal').click();
    clickAt(0.75, 0.5);
    await frame();
    const [ghost, top] = $$('#markers .marker');
    expect(ghost.classList.contains('ghost')).toBe(true);
    expect(ghost.title).toBe('Palette 1: ' + hexOf(RED));
    expect(top.title).toBe(hexOf(BLUE));
    S.current.palettes[0].hidden = true; activePal().colors[0].hidden = true;
    $('#newPal').click(); S.current.palettes.pop(); S.current.activePal = S.current.palettes[1].id;   // re-render
    await frame();
    expect($$('#markers .marker')).toHaveLength(0);
    delete S.current.palettes[0].hidden;
    S.current.palettes.splice(1);
    S.current.activePal = S.current.palettes[0].id;
  });
});

describe('moving around', () => {
  it('scrolling pans; ⌘-scroll and pinch zoom around the pointer', () => {
    const at = clientUV(0.5, 0.5), tx = view.tx, s = view.s;
    $('#stage').dispatchEvent(new WheelEvent('wheel', { ...at, deltaX: 10, deltaY: 20, bubbles: true, cancelable: true }));
    expect(view.tx).toBe(tx - 10);
    $('#stage').dispatchEvent(new WheelEvent('wheel', { ...at, deltaY: 1, deltaMode: 1, bubbles: true, cancelable: true }));
    $('#stage').dispatchEvent(new WheelEvent('wheel', { ...at, deltaY: 1, deltaMode: 2, bubbles: true, cancelable: true }));
    $('#stage').dispatchEvent(new WheelEvent('wheel', { ...at, deltaY: -50, ctrlKey: true, bubbles: true, cancelable: true }));
    expect(view.s).toBeCloseTo(s * Math.exp(0.5));
    $('#stage').dispatchEvent(new WheelEvent('wheel', { ...at, deltaY: 50, metaKey: true, bubbles: true, cancelable: true }));
    expect(view.s).toBeCloseTo(s);
  });
  it('Safari pinch gestures zoom, and scrolling waits while one is going on', () => {
    const s = view.s, at = clientUV(0.5, 0.5), stage = $('#stage');
    const ge = (type, scale) => { const e = new UIEvent(type, { bubbles: true, cancelable: true }); Object.assign(e, at); e.scale = scale; Object.defineProperty(e, 'clientX', { value: at.clientX }); Object.defineProperty(e, 'clientY', { value: at.clientY }); stage.dispatchEvent(e); return e; };
    expect(ge('gesturestart').defaultPrevented).toBe(true);
    ge('gesturechange', 2);
    expect(view.s).toBeCloseTo(s * 2);
    const tx = view.tx;
    stage.dispatchEvent(new WheelEvent('wheel', { ...at, deltaX: 10, bubbles: true, cancelable: true }));
    expect(view.tx).toBe(tx);
    ge('gestureend');
  });
  it('Space-drag and middle-drag pan', () => {
    const tx = view.tx;
    key(' ', { code: 'Space' }); key(' ', { code: 'Space' });
    expect($('#stage').classList.contains('space')).toBe(true);
    drag([[0.5, 0.5], [0.5, 0.5], [0.6, 0.5]]);
    expect(view.tx).toBeCloseTo(tx + 0.1 * S.current.w * view.s);
    keyUp(' ', { code: 'Space' });
    expect($('#stage').classList.contains('space')).toBe(false);
    drag([[0.5, 0.5], [0.4, 0.5]], { button: 1 });
    expect(view.tx).toBeCloseTo(tx);
    expect(colors()).toHaveLength(0);
  });
  it('a pan that does not move shows the loupe for a mouse', () => {
    const at = clientUV(0.25, 0.5);
    pointer('pointerdown', at, { button: 1 }); pointer('pointermove', at, { button: 1 });
    expect($('#loupe').style.display).toBe('block');
    pointer('pointerup', at, { button: 1 });
    $('#loupe').style.display = 'none';
    pointer('pointerdown', at, { button: 1, pointerType: 'touch' }); pointer('pointermove', at, { button: 1, pointerType: 'touch' });
    expect($('#loupe').style.display).toBe('none');
    pointer('pointerup', at, { button: 1, pointerType: 'touch' });
  });
  it('Space in a text field types a space', () => {
    const e = key(' ', { code: 'Space' }, $('#gfilter'));
    expect(e.defaultPrevented).toBe(false);
  });
  it('two fingers pinch-zoom; lifting one keeps panning with the other', () => {
    const s = view.s, a = clientUV(0.4, 0.5), b = clientUV(0.6, 0.5);
    pointer('pointerdown', a, { pointerId: 1, pointerType: 'touch' });
    pointer('pointerdown', b, { pointerId: 2, pointerType: 'touch' });
    pointer('pointerdown', b, { pointerId: 3, pointerType: 'touch' });   // a third finger changes nothing
    pointer('pointermove', a, { pointerId: 2, pointerType: 'touch' });   // fingers together: no division by zero
    expect(Number.isFinite(view.s)).toBe(true);
    pointer('pointermove', b, { pointerId: 2, pointerType: 'touch' });
    pointer('pointerup', b, { pointerId: 3, pointerType: 'touch' });
    pointer('pointermove', { clientX: b.clientX + (b.clientX - a.clientX), clientY: b.clientY }, { pointerId: 2, pointerType: 'touch' });
    expect(view.s).toBeCloseTo(s * 2);
    pointer('pointerup', b, { pointerId: 2, pointerType: 'touch' });
    const tx = view.tx;
    pointer('pointermove', { clientX: a.clientX + 30, clientY: a.clientY }, { pointerId: 1, pointerType: 'touch' });
    expect(view.tx).toBe(tx + 30);
    pointer('pointerup', a, { pointerId: 1, pointerType: 'touch' });
    expect(colors()).toHaveLength(0);
  });
  it('a second finger during a dot drag becomes a pinch', async () => {
    clickAt(0.25, 0.5); await frame();
    const m = $('#markers .marker'), a = clientUV(0.25, 0.5), b = clientUV(0.6, 0.5);
    pointer('pointerdown', a, { pointerId: 1, pointerType: 'touch' }, m);
    expect(m.classList.contains('dragging')).toBe(true);
    pointer('pointerdown', b, { pointerId: 2, pointerType: 'touch' });
    expect(m.classList.contains('dragging')).toBe(false);
    pointer('pointerup', b, { pointerId: 2, pointerType: 'touch' });
    pointer('pointerup', a, { pointerId: 1, pointerType: 'touch' });
    expect(colors()).toHaveLength(1);
  });
  it('a touch that stays put picks without a loupe', () => {
    const at = clientUV(0.25, 0.5);
    pointer('pointerdown', at, { pointerType: 'touch' }); pointer('pointermove', at, { pointerType: 'touch' });
    expect($('#loupe').style.display).not.toBe('block');
    pointer('pointerup', at, { pointerType: 'touch' });
    expect(colors()).toHaveLength(1);
  });
  it('a tiny drag of a dot is still a click', async () => {
    clickAt(0.25, 0.5); await frame();
    const m = $('#markers .marker'), at = clientUV(0.25, 0.5);
    pointer('pointerdown', at, {}, m); pointer('pointermove', { clientX: at.clientX + 1, clientY: at.clientY }, {}, m); pointer('pointerup', at, {}, m);
    expect(colors()).toHaveLength(2);
  });
});

describe('the loupe', () => {
  it('follows a hovering mouse, flips at the edges and hides off the image or on leaving', async () => {
    pointer('pointermove', clientUV(0.25, 0.5));
    expect($('#loupe').style.display).toBe('block');
    expect($('#lhex').textContent).toBe(hexOf(RED));
    const r = $('#stage').getBoundingClientRect();
    pointer('pointermove', { clientX: r.right - 5, clientY: r.bottom - 5 });   // off the image: hidden
    expect($('#loupe').style.display).toBe('none');
    view.s = 20; view.tx = -100 * 20 + r.width - 5; view.ty = -50 * 20 + r.height - 5;   // pixel (100, 50) near the corner
    pointer('pointermove', { clientX: r.right - 5, clientY: r.bottom - 5 });
    expect(parseFloat($('#loupe').style.left)).toBeLessThan(r.width - 5);
    expect(parseFloat($('#loupe').style.top)).toBeLessThan(r.height - 5);
    $('#stage').dispatchEvent(new PointerEvent('pointerleave', { pointerType: 'mouse' }));
    expect($('#loupe').style.display).toBe('none');
    pointer('pointermove', clientUV(0.25, 0.5), { pointerType: 'touch' });   // touch: no loupe
    expect($('#loupe').style.display).toBe('none');
    $('#stage').dispatchEvent(new PointerEvent('pointerleave', { pointerType: 'touch' }));
  });
  it('is hidden by a pressed pointer leaving only when nothing is down', () => {
    const at = clientUV(0.25, 0.5);
    pointer('pointerdown', at); pointer('pointermove', at);
    $('#stage').dispatchEvent(new PointerEvent('pointerleave', { pointerType: 'mouse' }));
    expect($('#loupe').style.display).toBe('block');
    pointer('pointercancel', at);
  });
});

describe('peeking under the dots', () => {
  it('holding ⌥ fades the dots', () => {
    key('Alt'); expect($('#stage').classList.contains('peek')).toBe(true);
    keyUp('Alt'); expect($('#stage').classList.contains('peek')).toBe(false);
    pointer('pointermove', clientUV(0.25, 0.5), { altKey: true });
    expect($('#stage').classList.contains('peek')).toBe(true);
    window.dispatchEvent(new Event('blur'));
    expect($('#stage').classList.contains('peek')).toBe(false);
  });
  it('the context menu is suppressed on the stage', () => {
    const e = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    $('#stage').dispatchEvent(e);
    expect(e.defaultPrevented).toBe(true);
  });
});

describe('the view', () => {
  it('draws the visible part, pixelated when zoomed far in', async () => {
    view.s = 4; view.tx = 0; view.ty = 0;
    $('#zoomIn').click(); await frame();
    expect($('#view').getContext('2d').imageSmoothingEnabled).toBe(false);
    view.tx = -1e6; $('#zoomOut').click(); await frame();   // image off screen: nothing to draw
    $('#fitBtn').click(); await frame();
    expect($('#zoomLabel').textContent).toBe(Math.round(view.s * 100) + '%');
    $('#zoomLabel').click(); await frame();
    expect(view.s).toBe(1);
    expect(cv.width).toBe(200);
  });
  it('keeps the stage size in step with the window', async () => {
    $('#stage').style.flex = 'none'; $('#stage').style.width = '300px';
    await until(() => $('#view').width === Math.round(300 * devicePixelRatio));
    $('#stage').style.flex = ''; $('#stage').style.width = '';
    await tick(50);
  });
});
