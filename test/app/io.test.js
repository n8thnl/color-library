// Sharing: Export (file or copyable text), Import, Paste.
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import { boot, $, $$, until, halves, fileOf, addFiles, clickAt, toastText, hexOf, RED, BLUE } from './harness.js';
import { S, activePal } from '../../src/app/state.js';
import { select } from '../../src/app/images.js';
import { buildExport, importData, importText, openExport, saveBlob } from '../../src/app/io.js';
import { bytesToB64, encodeState, decodeState } from '../../src/lib/codec.js';

let img;
beforeAll(async () => {
  await boot();
  await addFiles([await fileOf('halves.png', halves())]);
  img = S.current;
  clickAt(0.25, 0.5); clickAt(0.75, 0.5);
  img.tags = ['warm'];
});
let downloads;
beforeEach(() => {
  downloads = [];
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function () { downloads.push(this.download); });
  delete window.showSaveFilePicker;
  $('#toast').textContent = '';
});
afterEach(() => { vi.restoreAllMocks(); delete window.webkit; if ($('#exportDlg').open) $('#exportDlg').close(); });

const halvesB64 = async () => bytesToB64(new Uint8Array(await (await halves()).arrayBuffer()));
const choose = (name, value) => { const r = $(`#exportDlg [name=${name}][value=${value}]`); r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); };
const closeWith = v => { $('#exportDlg').close(v); };

describe('the export dialog', () => {
  it('suggests a file name from the image and says what it will export', () => {
    $('#exportBtn').click();
    expect($('#exportDlg').open).toBe(true);
    expect($('#exportName').value).toBe('halves');
    expect($('#exportNote').textContent).toBe('Will export 1 image + 1 palette.');
    choose('what', 'palettes'); expect($('#exportNote').textContent).toBe('Will export 1 palette.');
    choose('what', 'images'); expect($('#exportNote').textContent).toBe('Will export 1 image.');
    choose('scope', 'all'); expect($('#exportNote').textContent).toBe('Will export 2 images.');
    choose('what', 'both'); choose('scope', 'current');
  });
  it('can’t export palettes from an image without any', async () => {
    await select(S.images[0].id);
    openExport(); choose('what', 'palettes');
    expect($('#exportGo').disabled).toBe(true); expect($('#copyGo').disabled).toBe(true);
    choose('what', 'both');
    await select(img.id);
  });
  it('without an image selected, names the file “palettes”', async () => {
    const cur = S.current; S.current = null;
    openExport();
    expect($('#exportName').value).toBe('palettes');
    expect($('#exportGo').disabled).toBe(true);
    S.current = cur;
  });
  it('says so when there’s nothing to export', () => {
    const imgs = S.images; S.images = [];
    openExport();
    expect(toastText()).toBe('Nothing to export yet');
    S.images = imgs;
  });
});

describe('export', () => {
  it('builds the .icpal object', async () => {
    const all = await buildExport('both', 'all');
    expect(all).toMatchObject({ format: 'icpal', version: 1, app: 'image-color-picker', contains: { images: true, palettes: true } });
    expect(all.images).toHaveLength(2);
    expect(all.images[1]).toMatchObject({ name: 'halves.png', origW: 200, w: 200, tags: ['warm'], group: null, type: 'image/png', activePal: img.activePal });
    expect(all.images[1].data).toBe(await halvesB64());
    const pals = await buildExport('palettes', 'current');
    expect(pals.images[0].data).toBeUndefined();
    expect(pals.images[0].palettes[0].colors).toHaveLength(2);
    const imgs = await buildExport('images', 'current');
    expect(imgs.images[0].palettes).toBeUndefined();
  });
  it('names the group and types a blob without one as PNG', async () => {
    S.groups = [{ id: 'g', name: 'Studies', collapsed: false }]; img.group = 'g';
    const blob = img.blob; img.blob = new Blob([await blob.arrayBuffer()]);
    const out = await buildExport('both', 'current');
    expect(out.images[0]).toMatchObject({ group: 'Studies', type: 'image/png' });
    img.blob = blob; img.group = null; S.groups = [];
  });
  it('downloads the file, with a safe name', async () => {
    openExport(); $('#exportName').value = 'my/pals:1.icpal'; closeWith('ok');
    await until(() => downloads.length);
    expect(downloads).toEqual(['my-pals-1.icpal']);
    expect(toastText()).toBe('Exported my-pals-1.icpal');
    openExport(); $('#exportName').value = '  '; closeWith('ok');
    await until(() => downloads.length === 2);
    expect(downloads[1]).toBe('palettes.icpal');
    openExport(); closeWith('cancel');
  });
  it('uses a Save dialog where there is one', async () => {
    const written = [];
    window.showSaveFilePicker = vi.fn(async () => ({ name: 'picked.icpal', createWritable: async () => ({ write: async b => written.push(b), close: async () => {} }) }));
    openExport(); closeWith('ok');
    await until(() => written.length);
    expect(JSON.parse(await written[0].text()).format).toBe('icpal');
    expect(toastText()).toBe('Exported picked.icpal');
    expect(window.showSaveFilePicker.mock.calls[0][0]).toMatchObject({ suggestedName: 'halves.icpal' });
  });
  it('cancelling the Save dialog does nothing; a blocked one falls back to a download', async () => {
    window.showSaveFilePicker = async () => { throw new DOMException('no', 'AbortError'); };
    await saveBlob(new Blob(['x']), 'a.txt', [], 'Saved');
    expect(downloads).toEqual([]);
    window.showSaveFilePicker = async () => { throw new DOMException('no', 'SecurityError'); };
    await saveBlob(new Blob(['x']), 'a.txt', [], 'Saved');
    expect(downloads).toEqual(['a.txt']);
  });
  it('frees the download’s link, and hides the toast, after a while', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const revoke = vi.spyOn(URL, 'revokeObjectURL');
    await saveBlob(new Blob(['x']), 'later.txt', [], 'Saved');
    expect($('#toast').classList.contains('show')).toBe(true);
    vi.advanceTimersByTime(1300);
    expect($('#toast').classList.contains('show')).toBe(false);
    expect(revoke).not.toHaveBeenCalled();
    vi.advanceTimersByTime(3700);
    expect(revoke).toHaveBeenCalledWith(expect.stringMatching(/^blob:/));
    vi.useRealTimers();
  });
  it('saves the resized image as PNG', async () => {
    $('#savePng').click();
    await until(() => downloads.length);
    expect(downloads).toEqual(['halves-200x100.png']);
    const cur = S.current; S.current = null;
    $('#savePng').click();
    S.current = cur;
    expect(downloads).toHaveLength(1);
  });
});

describe('copy as text', () => {
  it('copies the state through a clipboard item', async () => {
    let item;
    vi.spyOn(navigator.clipboard, 'write').mockImplementation(async ([i]) => { item = i; });
    openExport(); closeWith('copy');
    await until(() => toastText().startsWith('Copied state'));
    const text = await (await item.getType('text/plain')).text();
    expect((await decodeState(text)).images[0].name).toBe('halves.png');
    expect(toastText()).toMatch(/^Copied state \(\d+ KB\)\. Paste with ⌘V/);
  });
  it('falls back to plain text, and reports a refusal', async () => {
    vi.spyOn(navigator.clipboard, 'write').mockRejectedValue(new Error('no'));
    const w = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    openExport(); closeWith('copy');
    await until(() => toastText().startsWith('Copied state'));
    expect(w.mock.calls[0][0]).toMatch(/^ICPAL1:/);
    w.mockRejectedValue(new DOMException('denied', 'NotAllowedError'));
    openExport(); closeWith('copy');
    await until(() => toastText() === 'Clipboard refused the copy: denied');
    w.mockRejectedValue({ name: 'Odd' });
    openExport(); closeWith('copy');
    await until(() => toastText() === 'Clipboard refused the copy: Odd');
  });
  it('copies through the Mac app when it runs there', async () => {
    const posted = [];
    window.webkit = { messageHandlers: { native: { postMessage: async m => { posted.push(m); } } } };
    openExport(); closeWith('copy');
    await until(() => toastText().startsWith('Copied state'));
    expect(posted[0]).toMatchObject({ op: 'copyText', text: expect.stringMatching(/^ICPAL1:/) });
    window.webkit.messageHandlers.native.postMessage = async () => { throw new Error('closed'); };
    openExport(); closeWith('copy');
    await until(() => toastText() === 'Couldn’t copy: closed');
    window.webkit.messageHandlers.native.postMessage = async () => { throw 'gone'; };
    openExport(); closeWith('copy');
    await until(() => toastText() === 'Couldn’t copy: gone');
  });
});

describe('import', () => {
  const imported = () => S.images.filter(i => i.name.startsWith('in-'));
  afterEach(async () => {
    S.images = S.images.filter(i => !i.name.startsWith('in-'));
    img.palettes.splice(1); img.activePal = img.palettes[0].id;
    S.groups = [];
    await select(img.id);
  });
  it('adds images with their palettes, tags and group', async () => {
    S.groups = [{ id: 'g1', name: 'Studies', collapsed: false }];
    await importData({ format: 'icpal', version: 1, images: [
      { name: 'in-a', type: 'image/png', data: await halvesB64(), w: 100, h: 50, tags: ['#X Y', 7, null], group: 'studies',
        palettes: [{ id: 'same', alias: 'Mine', colors: [{ id: 'c', r: 300, g: 1, b: 2, u: 0.5, v: 0.5 }] }] },
      { name: 'in-b', data: await halvesB64(), group: 'New one', palettes: [{ alias: '' }] },
    ] }, 'test');
    expect(toastText()).toBe('Imported 2 images + 2 palettes');
    const [a, b] = imported();
    expect(a).toMatchObject({ w: 100, h: 50, tags: ['x-y', '7'], group: 'g1' });
    expect(a.palettes[0]).toMatchObject({ alias: 'Mine', colors: [{ r: 255, g: 1, b: 2, u: 0.5 }] });
    expect(a.palettes[0].id).not.toBe('same');
    expect(b.group).toBe(S.groups[1].id);
    expect(S.groups[1].name).toBe('New one');
    expect(b.palettes[0].alias).toBe('Imported');
    expect(S.current).toBe(b);
  });
  it('holds sizes to what the picture can be drawn at, and keeps names as text', async () => {
    await importData({ format: 'icpal', images: [{ name: '<img src=x onerror="window.__xss=1">', data: await halvesB64(), w: 1e9, h: 50 }] }, 't');
    await until(() => $('#w').value === '12000');
    expect(window.__xss).toBeUndefined();
    expect($('.thumb.active input.name').value).toBe('<img src=x onerror="window.__xss=1">');
    S.images = S.images.filter(i => i !== S.current);
  });
  it('refuses data that isn’t an image', async () => {
    await importData({ format: 'icpal', images: [
      { name: 'in-html', type: 'text/html', data: btoa('<script>alert(1)</script>') },
      { name: 'in-num', data: 12345 },
      { name: 'in-bad', type: 'image/png', data: btoa('not a png') },
      { name: 'in-broken', type: 'image/png', data: '%%%' },
      null, 'x',
    ] }, 't');
    expect(imported()).toEqual([]);
    expect(toastText()).toBe('Nothing to import in that file');
  });
  it('names an image without one, and adds only valid sizes', async () => {
    await importData({ format: 'icpal', images: [{ data: await halvesB64(), w: 'x', h: 3 }] }, 't');
    expect(S.current).toMatchObject({ name: 'Imported image', w: 200, h: 100, group: null });
    S.images = S.images.filter(i => i !== S.current);
  });
  it('adds palettes to the image they came from, or to the selected one', async () => {
    await importData({ format: 'icpal', images: [{ id: img.id, palettes: [{ alias: 'Back', colors: [{ r: 1, u: 0.1, v: 0.1, area: [0, 0, 1, 0, 1, 1] }] }] }] }, 't');
    expect(img.palettes.map(p => p.alias)).toEqual(['Palette 1', 'Back']);
    expect(activePal().alias).toBe('Back');
    expect(activePal().colors[0]).toMatchObject({ u: 0.1, area: [0, 0, 1, 0, 1, 1] });
    // from an image of the same shape: dots kept
    await importData({ format: 'icpal', images: [{ id: 'other', origW: 400, origH: 200, palettes: [{ alias: 'Same', colors: [{ u: 0.2, v: 0.2 }] }] }] }, 't');
    expect(activePal().colors[0].u).toBe(0.2);
    // from another shape (or unknown): dots dropped, the colors kept
    await importData({ format: 'icpal', images: [
      { id: 'other', origW: 100, origH: 100, palettes: [{ alias: 'Square', colors: [{ r: 9, u: 0.2, v: 0.2, area: [0, 0, 1, 0, 1, 1] }] }] },
      { id: 'other', palettes: [{ alias: 'Unknown', colors: [{ u: 0.3, v: 0.3 }] }] },
    ] }, 't');
    expect(img.palettes.map(p => p.alias).slice(-2)).toEqual(['Square', 'Unknown']);
    expect(img.palettes.at(-2).colors[0]).toEqual({ id: expect.any(String), r: 9, g: 0, b: 0, u: null, v: null });
    expect(toastText()).toBe('Imported 2 palettes');
  });
  it('needs a selected image to receive palettes alone', async () => {
    const cur = S.current; S.current = null;
    await importData({ format: 'icpal', images: [{ id: 'x', palettes: [{ alias: 'P' }] }, { id: 'x', palettes: [] }] }, 't');
    expect(toastText()).toBe('Nothing to import in that file');
    S.current = cur;
  });
  it('rejects what isn’t a .icpal, and warns about newer versions', async () => {
    await importData({ format: 'other', images: [] }, 'f.json');
    expect(toastText()).toBe('f.json isn’t a .icpal file');
    await importData(null, 'n');
    expect(toastText()).toBe('n isn’t a .icpal file');
    await importData({ format: 'icpal', images: {} }, 'o');
    expect(toastText()).toBe('o isn’t a .icpal file');
    const seen = [];
    const obs = new MutationObserver(recs => recs.forEach(r => r.addedNodes.forEach(n => seen.push(n.textContent))));
    obs.observe($('#toast'), { childList: true, characterData: true, subtree: true });
    await importData({ format: 'icpal', version: 2, images: [] }, 'v2');
    await until(() => seen.length >= 2);
    obs.disconnect();
    expect(seen[0]).toBe('This file is from a newer version; importing what I can');
  });
  it('imports .icpal files chosen in the menu, or dropped among images', async () => {
    const text = JSON.stringify({ format: 'icpal', images: [{ name: 'in-file', data: await halvesB64() }] });
    const dt = new DataTransfer(); dt.items.add(new File([text], 'x.icpal', { type: 'application/json' }));
    $('#importFile').files = dt.files; $('#importFile').dispatchEvent(new Event('change'));
    await until(() => imported().length === 1);
    expect($('#importFile').value).toBe('');
    const bad = new DataTransfer(); bad.items.add(new File(['{nope'], 'bad.icpal'));
    $('#importFile').files = bad.files; $('#importFile').dispatchEvent(new Event('change'));
    await until(() => toastText() === 'bad.icpal isn’t a valid .icpal file');
  });
});

describe('paste', () => {
  const paste = (data, target = document.body) => {
    const dt = new DataTransfer();
    for (const [k, v] of Object.entries(data)) if (typeof v === 'string') dt.setData(k, v); else dt.items.add(v);
    const e = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
    target.dispatchEvent(e);
    return e;
  };
  afterEach(async () => { S.images = S.images.filter(i => i.name !== 'pasted.png' && i.name !== 'in-paste'); await select(img.id); });
  it('a pasted state is imported, even into a text field', async () => {
    const text = await encodeState({ format: 'icpal', images: [{ name: 'in-paste', data: await halvesB64() }] });
    expect(paste({ 'text/plain': text }, $('#gfilter')).defaultPrevented).toBe(true);
    await until(() => S.current.name === 'in-paste');
  });
  it('a pasted image is added, but not into a text field', async () => {
    const f = await fileOf('pasted.png', halves());
    paste({ f }, $('#gfilter'));
    paste({ 'text/plain': 'hello' });
    expect(S.images.some(i => i.name === 'pasted.png')).toBe(false);
    paste({ f });
    await until(() => S.current.name === 'pasted.png');
  });
  it('a paste with no clipboard data is ignored', () => {
    window.dispatchEvent(new ClipboardEvent('paste'));
    expect(S.current).toBe(img);
  });
  it('File ▸ Paste copied state reads the clipboard', async () => {
    const text = await encodeState({ format: 'icpal', images: [{ name: 'in-paste', data: await halvesB64() }] });
    const r = vi.spyOn(navigator.clipboard, 'readText').mockResolvedValue(text);
    $('#pasteBtn').click();
    await until(() => S.current.name === 'in-paste');
    r.mockResolvedValue('just text');
    $('#pasteBtn').click();
    await until(() => toastText() === 'The clipboard doesn’t contain a copied state');
    r.mockRejectedValue(new Error('denied'));
    $('#pasteBtn').click();
    await until(() => toastText().startsWith('Clipboard access blocked'));
    expect(await importText('ICPAL1:@@')).toBe(false);
  });
});

it('the colors exported match what was picked', async () => {
  const out = await buildExport('palettes', 'current');
  expect(out.images[0].palettes[0].colors.map(c => hexOf([c.r, c.g, c.b]))).toEqual([hexOf(RED), hexOf(BLUE)]);
  expect($$('.thumb')).toHaveLength(2);
});
