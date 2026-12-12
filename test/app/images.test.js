// Images: adding (files, drops, SVG, unreadable ones), selecting, removing, resizing, and drawing large ones.
import { describe, it, expect, beforeAll, vi } from 'vitest';
import { boot, $, $$, until, tick, frame, halves, png, fileOf, addFiles, toastText } from './harness.js';
import { S } from '../../src/app/state.js';
import { select, removeImage, resizeTo, showEmpty, addFiles as add } from '../../src/app/images.js';
import { redraw, cv, view } from '../../src/app/viewer.js';
import { undo } from '../../src/app/history.js';

const svg = (body = '<rect width="40" height="20" fill="#0a0"/>') =>
  new File([`<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20">${body}</svg>`], 'pic.svg', { type: 'image/svg+xml' });
const drop = (target, files) => {
  const dt = new DataTransfer(); files.forEach(f => dt.items.add(f));
  target.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
};

beforeAll(async () => {
  await boot();
  await addFiles([await fileOf('halves.png', halves())]);
});

describe('adding', () => {
  it('adds several images, selects the last and says how many', async () => {
    await addFiles([await fileOf('one.png', halves(20, 10)), await fileOf('two.png', halves(30, 10))]);
    expect(toastText()).toBe('Added 2 images');
    expect(S.current).toMatchObject({ name: 'two.png', origW: 30, origH: 10, w: 30, h: 10, tags: [], palettes: [] });
  });
  it('new images join the selected image’s group', async () => {
    S.groups = [{ id: 'g', name: 'G', collapsed: false }]; S.current.group = 'g';
    await addFiles([await fileOf('grouped.png', halves(10, 10))]);
    expect(S.current.group).toBe('g');
    S.groups = []; S.images.forEach(i => { i.group = null; });
  });
  it('reads SVG pictures', async () => {
    await addFiles([svg()]);
    expect(S.current).toMatchObject({ name: 'pic.svg', origW: 40, origH: 20 });
    await frame();
    expect(cv.width).toBe(40);
  });
  it('skips files it can’t read, and other kinds of file', async () => {
    const n = S.images.length, cur = S.current;
    await add([new File(['junk'], 'bad.png', { type: 'image/png' }), new File(['hello'], 'notes.txt', { type: 'text/plain' })]);
    expect(toastText()).toBe('Could not read bad.png');
    expect(S.images).toHaveLength(n);
    expect(S.current).toBe(cur);
    await add([new File(['hello'], 'notes.txt', { type: 'text/plain' })]);
    expect(S.images).toHaveLength(n);
  });
  it('a pasted image without a name gets one', async () => {
    const { addImageBlob } = await import('../../src/app/images.js');
    const rec = await addImageBlob(await halves(4, 4));
    expect(rec.name).toBe('Pasted image');
    await removeImage(rec.id);
  });
  it('takes images and .icpal files dropped on the stage or the gallery', async () => {
    drop($('#stage'), [await fileOf('dropped.png', halves(12, 6))]);
    await until(() => S.current.name === 'dropped.png');
    const icpal = new File([JSON.stringify({ format: 'icpal', images: [{ id: S.current.id, palettes: [{ alias: 'Dropped' }] }] })], 'd.icpal');
    drop($('#gallery'), [icpal]);
    await until(() => S.current.palettes.some(p => p.alias === 'Dropped'));
  });
  it('marks the stage while files are dragged over it, but not while reordering rows', () => {
    const stage = $('#stage');
    stage.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true }));
    expect(stage.classList.contains('dragover')).toBe(true);
    stage.dispatchEvent(new DragEvent('dragleave', { bubbles: true }));
    expect(stage.classList.contains('dragover')).toBe(false);
    const li = $('#palList li'), dt = new DataTransfer();
    li.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
    stage.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
    expect(stage.classList.contains('dragover')).toBe(false);
    li.dispatchEvent(new DragEvent('dragend', { bubbles: true }));
    const g = new DragEvent('dragover', { bubbles: true, cancelable: true });
    $('#gallery').dispatchEvent(g);
    expect(g.defaultPrevented).toBe(true);
  });
});

describe('selecting and removing', () => {
  it('selecting an image that isn’t there does nothing', async () => {
    const cur = S.current;
    await select('missing'); await removeImage('missing');
    expect(S.current).toBe(cur);
  });
  it('removing another image keeps the selection; removing the selected one selects the newest', async () => {
    const [first] = S.images, cur = S.current;
    await removeImage(first.id);
    expect(S.current).toBe(cur);
    await removeImage(cur.id);
    expect(S.current).toBe(S.images.at(-1));
    undo(); undo();
    await until(() => S.images.length >= 2 && S.images[0].id === first.id);
  });
  it('removing the last image shows the empty stage', async () => {
    const saved = S.images.slice();
    S.images = [S.current];
    await removeImage(S.current.id);
    expect($('#empty').style.display).toBe('flex');
    expect($('#empty').textContent).toBe('Drop, paste, or add images to get started.');
    expect($('#frame').style.display).toBe('none');
    expect($$('#markers .marker')).toHaveLength(0);
    S.images = saved; await select(saved.at(-1).id);
    showEmpty('<b>custom</b>');
    expect($('#empty b').textContent).toBe('custom');
    await select(saved.at(-1).id);
  });
  it('a quick second selection wins', async () => {
    const [a, b] = S.images;
    const p1 = select(a.id), p2 = select(b.id);
    await Promise.all([p1, p2]);
    expect(S.current).toBe(b);
    expect(cv.width).toBe(b.w);
  });
  it('redraw with nothing selected does nothing', async () => {
    const cur = S.current; S.current = null;
    await redraw();
    S.current = cur;
  });
});

describe('working size', () => {
  it('resizing draws the image at the new size, keeping the view centred', async () => {
    await addFiles([await fileOf('resize.png', halves(400, 200))]);
    const cx = view.tx + cv.width * view.s / 2;
    resizeTo(100.4, 49.6);
    await until(() => cv.width === 100 && cv.height === 50);
    expect(view.tx + cv.width * view.s / 2).toBeCloseTo(cx);
    resizeTo(0, 1e9);
    await until(() => cv.width === 1);
    expect(S.current.h).toBe(12000);
    resizeTo(400, 200);
    await until(() => cv.width === 400);
  });
  it('a later size wins over one still being drawn', async () => {
    resizeTo(50, 25); resizeTo(60, 30); resizeTo(70, 35);
    await until(() => cv.width === 70);
    await tick(50);
    expect(cv.width).toBe(70);
  });
  it('resizing with nothing selected does nothing', () => {
    const cur = S.current; S.current = null;
    resizeTo(10, 10);
    S.current = cur;
    expect(cur.w).toBe(70);
  });
  it('draws large images from smaller copies when zoomed out', async () => {
    await addFiles([await fileOf('wide.png', png(5000, 40, g => { g.fillStyle = '#123456'; g.fillRect(0, 0, 5000, 40); }))]);
    await frame(); await frame();
    const v = $('#view'), px = v.getContext('2d').getImageData(Math.round(v.width / 2), Math.round(v.height / 2), 1, 1).data;
    expect([...px.slice(0, 3)]).toEqual([0x12, 0x34, 0x56]);
  });
});

it('the loupe stays hidden over an empty stage', async () => {
  const saved = S.images.slice(), cur = S.current;
  showEmpty();
  $('#stage').dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 300, clientY: 300, pointerType: 'mouse' }));
  $('#stage').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 300, clientY: 300, pointerType: 'mouse', button: 0 }));
  $('#stage').dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 5 }));
  expect($('#loupe').style.display).not.toBe('block');
  S.images = saved; await select(cur.id);
  vi.restoreAllMocks();
});
