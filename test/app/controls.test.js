// Commands: shortcuts, the Image menu's size controls, undo/redo, menus, settings, and the Mac app's menu bar.
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import { boot, $, $$, until, tick, frame, halves, fileOf, addFiles, clickAt, key, listHexes, toastText, hexOf, RED, BLUE } from './harness.js';
import { S, activePal } from '../../src/app/state.js';
import { view } from '../../src/app/viewer.js';
import { history, undo, redo } from '../../src/app/history.js';
import { bytesToB64, encodeState } from '../../src/lib/codec.js';

let img;
beforeAll(async () => {
  await boot();
  await addFiles([await fileOf('halves.png', halves())]);
  img = S.current;
});
beforeEach(() => { delete window.webkit; });
afterEach(() => vi.restoreAllMocks());
const settle = () => until(() => S.current && $('#frame').style.display !== 'none').then(frame);

describe('undo and redo', () => {
  it('⌘Z undoes, ⇧⌘Z and ⌘Y redo; the buttons follow', async () => {
    clickAt(0.25, 0.5);
    expect($('#undoBtn').disabled).toBe(false);
    expect($('#undoBtn').title).toMatch(/^Undo \(⌘Z\) · \d+ steps?$/);
    key('z', { metaKey: true }); await settle();
    expect(listHexes()).toEqual([]);
    expect(toastText()).toBe('Undo');
    expect($('#redoBtn').disabled).toBe(false);
    key('z', { metaKey: true, shiftKey: true }); await settle();
    expect(listHexes()).toEqual([hexOf(RED)]);
    expect(toastText()).toBe('Redo');
    key('z', { ctrlKey: true }); await settle();
    key('y', { ctrlKey: true }); await settle();
    expect(listHexes()).toEqual([hexOf(RED)]);
    $('#undoMenu').click(); await settle(); $('#redoMenu').click(); await settle();
    $('#undoBtn').click(); await settle(); $('#redoBtn').click(); await settle();
    expect(listHexes()).toEqual([hexOf(RED)]);
    expect($('#redoBtn').title).toBe('Redo (⇧⌘Z) · 0 steps');
  });
  it('nothing to undo or redo is quiet', () => {
    history.clear();
    $('#toast').textContent = '';
    undo(); redo();
    expect(toastText()).toBe('');
  });
  it('⌘Z in a field undoes its typing once something was typed there', () => {
    const f = $('#gfilter');
    f.focus();
    const e1 = key('z', { metaKey: true }, f);
    expect(e1.defaultPrevented).toBe(true);   // nothing typed: the app's undo
    f.dispatchEvent(new Event('input', { bubbles: true }));
    const e2 = key('z', { metaKey: true }, f);
    expect(e2.defaultPrevented).toBe(false);  // the field's own undo
    f.blur();
  });
  it('undoing the first image of an empty library shows the empty stage', async () => {
    const imgs = S.images; S.images = []; S.current = null;
    history.clear();
    await addFiles([await fileOf('only.png', halves())]);
    key('z', { metaKey: true });
    await until(() => $('#empty').style.display === 'flex');
    expect(S.current).toBeNull();
    S.images = imgs; key('z', { metaKey: true, shiftKey: true });
    await until(() => S.current?.name === 'only.png');
    S.images = imgs.filter(i => i.name !== 'only.png');
    const { select } = await import('../../src/app/images.js');
    await select(img.id);
    img = S.current;
  });
});

describe('shortcuts', () => {
  it('⌘S saves', async () => {
    img.name = 'x'; const { persist } = await import('../../src/app/storage.js'); persist();
    const e = key('s', { metaKey: true });
    expect(e.defaultPrevented).toBe(true);
    await until(() => $('#status').textContent.startsWith('Saved'));
    img.name = 'halves.png';
  });
  it('zoom keys and fit', async () => {
    key('0'); const fit = view.s;
    key('+'); expect(view.s).toBeCloseTo(fit * 1.25);
    key('='); key('-'); key('_'); expect(view.s).toBeCloseTo(fit * 1.25 * 1.25 * 0.8 * 0.8);
    key('1'); expect(view.s).toBe(1);
    key('0'); expect(view.s).toBeCloseTo(fit);
    $('#zoomInM').click(); $('#zoomOutM').click(); $('#zoom100M').click(); $('#fitM').click();
    expect(view.s).toBeCloseTo(fit);
  });
  it('? shows the guide; keys typed into fields are left alone', () => {
    key('?'); expect($('#guide').classList.contains('show')).toBe(true);
    key('?', {}, $('#gfilter')); expect($('#guide').classList.contains('show')).toBe(true);
    key('?'); expect($('#guide').classList.contains('show')).toBe(false);
  });
  it('Delete removes the hovered color; other keys do nothing', async () => {
    clickAt(0.75, 0.5); await frame();
    key('Delete');   // nothing hovered
    expect(listHexes()).toContain(hexOf(BLUE));
    $$('#list li[data-id]').at(-1).dispatchEvent(new MouseEvent('mouseenter'));
    key('Backspace');
    expect(listHexes()).not.toContain(hexOf(BLUE));
    key('q');
    key('Backspace', {}, document.body);
  });
});

describe('the Image menu', () => {
  it('W and H resize, keeping the aspect ratio when locked', async () => {
    $('#w').value = '100'; $('#w').dispatchEvent(new Event('change'));
    await until(() => $('#h').value === '50');
    expect(img).toMatchObject({ w: 100, h: 50 });
    expect($('#pctVal').textContent).toBe('50%');
    $('#h').value = '20'; $('#h').dispatchEvent(new Event('change'));
    await until(() => img.w === 40);
    $('#lock').checked = false;
    $('#w').value = '60'; $('#w').dispatchEvent(new Event('change'));
    await until(() => img.w === 60); expect(img.h).toBe(20);
    $('#h').value = '30'; $('#h').dispatchEvent(new Event('change'));
    await until(() => img.h === 30); expect(img.w).toBe(60);
    $('#w').value = ''; $('#w').dispatchEvent(new Event('change'));   // empty: unchanged
    $('#h').value = ''; $('#h').dispatchEvent(new Event('change'));
    await tick(20);
    expect(img).toMatchObject({ w: 60, h: 30 });
    $('#lock').checked = true;
  });
  it('the percentage slider scales from the original size', async () => {
    $('#pct').value = '25'; $('#pct').dispatchEvent(new Event('input'));
    await until(() => img.w === 50); expect(img.h).toBe(25);
    $('#lock').checked = false;
    $('#pct').value = '50'; $('#pct').dispatchEvent(new Event('input'));
    await until(() => img.w === 100); expect(img.h).toBe(50);
    $('#lock').checked = true;
    $('#resetSize').click();
    await until(() => img.w === 200 && img.h === 100);
    expect($('#pctVal').textContent).toBe('100%');
  });
  it('size controls do nothing without an image', () => {
    const cur = S.current; S.current = null;
    for (const id of ['w', 'h']) $('#' + id).dispatchEvent(new Event('change'));
    $('#pct').dispatchEvent(new Event('input')); $('#resetSize').click();
    S.current = cur;
    expect(img).toMatchObject({ w: 200, h: 100 });
  });
  it('the sample size applies to the next pick', () => {
    $('#sample').value = '5'; $('#sample').dispatchEvent(new Event('change'));
    expect(S.sampleSize).toBe(5);
    $('#sample').value = '1'; $('#sample').dispatchEvent(new Event('change'));
  });
});

describe('menus', () => {
  const menu = i => $$('.menu')[i];
  it('a click opens a menu, another click closes it', () => {
    menu(0).querySelector('.menu-btn').click();
    expect(menu(0).classList.contains('open')).toBe(true);
    menu(0).querySelector('.menu-btn').click();
    expect(menu(0).classList.contains('open')).toBe(false);
  });
  it('hovering another menu while one is open switches to it', () => {
    menu(1).querySelector('.menu-btn').dispatchEvent(new MouseEvent('mouseenter'));
    expect(menu(1).classList.contains('open')).toBe(false);
    menu(0).querySelector('.menu-btn').click();
    menu(1).querySelector('.menu-btn').dispatchEvent(new MouseEvent('mouseenter'));
    expect(menu(0).classList.contains('open')).toBe(false);
    expect(menu(1).classList.contains('open')).toBe(true);
  });
  it('choosing an item closes the menu, except the Image menu’s size controls', async () => {
    menu(3).querySelector('.menu-btn').click();
    $('#fitM').click(); await tick();
    expect(menu(3).classList.contains('open')).toBe(false);
    menu(2).querySelector('.menu-btn').click();
    $('#resetSize').closest('.prow').querySelector('.val').click();
    menu(2).querySelector('.mlabel').click();
    await tick();
    expect(menu(2).classList.contains('open')).toBe(true);
  });
  it('pressing outside or Escape closes menus', () => {
    menu(0).querySelector('.menu-btn').click();
    menu(0).querySelector('.menu-pop').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    expect(menu(0).classList.contains('open')).toBe(true);
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    expect(menu(0).classList.contains('open')).toBe(false);
    menu(0).querySelector('.menu-btn').click();
    key('Escape', {}, document);
    expect(menu(0).classList.contains('open')).toBe(false);
  });
});

describe('settings', () => {
  it('the theme radios set and remember the theme', () => {
    for (const t of ['dark', 'light', 'system']) {
      const r = $(`[name=theme][value=${t}]`); r.checked = true; r.dispatchEvent(new Event('change'));
      expect(localStorage.getItem('icp-theme')).toBe(t);
    }
    expect(document.documentElement.dataset.theme).toBeUndefined();
  });
  it('the guide: menu checkbox, ? button and its ×', () => {
    $('#guideCb').checked = true; $('#guideCb').dispatchEvent(new Event('change'));
    expect($('#guide').classList.contains('show')).toBe(true);
    expect(localStorage.getItem('icp-guide')).toBe('on');
    $('#guideClose').click();
    expect($('#guide').classList.contains('show')).toBe(false);
    $('#guideBtn').click();
    expect($('#guideBtn').classList.contains('on')).toBe(true);
    $('#guideBtn').click();
  });
});

describe('the Mac app’s menu bar', () => {
  let posted;
  const app = () => {
    posted = [];
    window.webkit = { messageHandlers: { state: { postMessage: m => posted.push(m) } } };
  };
  it('is told what to enable and check, once per task', async () => {
    app();
    $('#guideBtn').click(); $('#guideBtn').click();
    await tick(10);
    expect(posted).toHaveLength(1);
    expect(posted[0]).toEqual({
      canUndo: expect.any(Boolean), canRedo: expect.any(Boolean), dirty: expect.any(Boolean), autosave: true, folder: '',
      guide: false, colorInfo: 'rgb', sample: 1, hasImage: true, hasColors: true, theme: 'system',
    });
    window.webkit.messageHandlers.state.postMessage = () => { throw new Error('closing'); };
    $('#guideBtn').click(); $('#guideBtn').click();
    await tick(10);
  });
  it('runs menu actions by name', async () => {
    const run = window.__app.run, halvesB64 = bytesToB64(new Uint8Array(await (await halves()).arrayBuffer()));
    const n = S.images.length;
    await run('addImages', [{ name: 'menu.png', type: 'image/png', data: halvesB64 }]);
    await until(() => S.current?.name === 'menu.png');
    expect(S.images).toHaveLength(n + 1);
    await run('importFiles', [{ name: 'm.icpal', type: 'application/json', data: btoa(JSON.stringify({ format: 'icpal', images: [{ id: S.current.id, palettes: [{ alias: 'From menu' }] }] })) }]);
    expect(activePal().alias).toBe('From menu');
    await run('pasteText', await encodeState({ format: 'icpal', images: [{ id: S.current.id, palettes: [{ alias: 'Pasted' }] }] }));
    expect(activePal().alias).toBe('Pasted');
    await run('pasteText', 'nope');
    expect(toastText()).toBe('The clipboard doesn’t contain a copied state');
    await run('pasteText');
    await run('addImages'); await run('importFiles');
    run('newPalette'); expect(activePal().alias).toBe('Palette 3');
    run('newGroup'); expect(S.groups).toHaveLength(1);
    run('sample', '9'); expect(S.sampleSize).toBe(9); run('sample', 1);
    run('colorInfo', 'none'); expect($('#list .sub')).toBeNull(); run('colorInfo', 'rgb');
    run('theme', 'dark'); expect(document.documentElement.dataset.theme).toBe('dark'); run('theme', 'system');
    run('toggleGuide'); expect($('#guide').classList.contains('show')).toBe(true); run('toggleGuide');
    run('zoomIn'); run('zoomOut'); run('actualSize'); expect(view.s).toBe(1); run('fit');
    run('toggleAutosave'); expect($('#autosave').checked).toBe(false); run('toggleAutosave');
    run('resizePanel'); expect(document.activeElement).toBe($('#w')); expect($('.menu-panel').closest('.menu').classList.contains('open')).toBe(true);
    run('resetSize');
    run('renameImage'); expect(document.activeElement).toBe($('.thumb.active input.name'));
    run('copyPaletteAs', 'hex');
    expect(toastText()).toBe('The selected palette has no colors yet');
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    run('nope'); expect(err).toHaveBeenCalledWith('unknown action nope');
    await run('save');
    const id = S.current.id;
    await run('deleteImage');
    await until(() => !S.images.some(i => i.id === id));
  });
  it('undo and redo go to a text field that was typed in', () => {
    const run = window.__app.run, f = $('#gfilter');
    const ex = vi.spyOn(document, 'execCommand').mockReturnValue(true);
    f.focus(); f.dispatchEvent(new Event('input', { bubbles: true }));
    run('undo'); run('redo');
    expect(ex.mock.calls).toEqual([['undo'], ['redo']]);
    f.blur();
    const steps = history.undoCount;
    run('undo');
    expect(history.undoCount).toBe(steps - 1);
    run('redo');
  });
  it('commands that need an image do nothing without one', async () => {
    const cur = S.current; S.current = null;
    const n = S.images.length;
    $('.thumb.active')?.classList.remove('active');
    await window.__app.run('deleteImage'); window.__app.run('renameImage');
    expect(S.images).toHaveLength(n);
    S.current = cur;
  });
  it('opens the export dialog, saves a PNG and handles folders by name', async () => {
    const run = window.__app.run;
    run('export'); expect($('#exportDlg').open).toBe(true); $('#exportDlg').close();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    run('savePng');
    window.showDirectoryPicker = async () => { throw new DOMException('x', 'AbortError'); };
    await run('chooseFolder');
    await run('stopFolder');
    delete window.showDirectoryPicker;
    expect(toastText()).toBe('Using browser storage');
  });
});
