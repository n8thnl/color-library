// The palettes panel: palettes, colors, hiding, reordering, the big swatch and copying.
import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import { boot, $, $$, until, frame, halves, fileOf, addFiles, clickAt, listHexes, toastText, hexOf, RED, BLUE } from './harness.js';
import { S, activePal } from '../../src/app/state.js';
import { undo } from '../../src/app/history.js';
import { removeColor, addColor, setColorInfo, copyPaletteAs, updateRow } from '../../src/app/side.js';

beforeAll(async () => {
  await boot();
  await addFiles([await fileOf('halves.png', halves())]);
});
beforeEach(() => {
  S.current.palettes = []; S.current.activePal = null;
  $('#newPal').click();
  setColorInfo('rgb');
});
const palRows = () => $$('#palList > li:not(.empty)');
const rows = () => $$('#list li[data-id]');
const pick2 = () => { clickAt(0.25, 0.5); clickAt(0.75, 0.5); };

describe('palettes', () => {
  it('a new palette is selected and its name field focused', () => {
    expect(palRows()).toHaveLength(1);
    $('#newPal').click();
    expect(palRows()).toHaveLength(2);
    expect(document.activeElement).toBe(palRows()[1].querySelector('.alias'));
    expect($('#palTitle').textContent).toBe('Palette 2');
    expect($('#palCount').textContent).toBe('(2)');
  });
  it('shows a hint when the image has none', () => {
    S.current.palettes = []; S.current.activePal = null;
    clickAt(0.25, 0.5); undo();
    return until(() => $('#palList .empty')?.textContent.includes('No palettes yet'));
  });
  it('clicking a palette selects it; clicking the selected one or its buttons does nothing more', () => {
    clickAt(0.25, 0.5);
    $('#newPal').click();
    const [first] = palRows();
    first.click();
    expect(activePal().alias).toBe('Palette 1');
    expect(listHexes()).toEqual([hexOf(RED)]);
    palRows()[0].click();
    palRows()[1].querySelector('.grip').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(activePal().alias).toBe('Palette 1');
  });
  it('focusing another palette’s name selects that palette, keeping the focus', () => {
    $('#newPal').click();
    palRows()[0].querySelector('.alias').focus();
    expect(activePal().alias).toBe('Palette 1');
    expect(document.activeElement).toBe(palRows()[0].querySelector('.alias'));
    palRows()[0].querySelector('.alias').dispatchEvent(new FocusEvent('focus'));   // already selected
    expect(activePal().alias).toBe('Palette 1');
  });
  it('renaming applies as you type; an empty name becomes Untitled; Enter and Escape finish', () => {
    const inp = palRows()[0].querySelector('.alias');
    inp.focus(); inp.value = 'Warm'; inp.dispatchEvent(new Event('input'));
    expect(activePal().alias).toBe('Warm');
    expect($('#palTitle').textContent).toBe('Warm');
    inp.value = ''; inp.dispatchEvent(new Event('input'));
    expect($('#palTitle').textContent).toBe('Untitled');
    inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(activePal().alias).toBe('Untitled');
    const inp2 = palRows()[0].querySelector('.alias');
    inp2.focus(); inp2.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    inp2.focus(); inp2.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }));
    expect(document.activeElement).toBe(inp2);
    inp2.blur();   // a name that isn't empty stays
    expect(activePal().alias).toBe('Untitled');
  });
  it('deleting the selected palette selects the first; deleting another keeps the selection', () => {
    $('#newPal').click(); $('#newPal').click();
    palRows()[2].querySelector('.rm').click();
    expect(activePal().alias).toBe('Palette 1');
    palRows()[1].querySelector('.rm').click();
    expect(activePal().alias).toBe('Palette 1');
    palRows()[0].querySelector('.rm').click();
    expect(activePal()).toBeNull();
    expect($('#palTitle').textContent).toBe('Colors');
  });
  it('the eye hides a palette’s dots, and picking into it shows them again', async () => {
    clickAt(0.25, 0.5);
    palRows()[0].querySelector('.eye').click();
    expect(activePal().hidden).toBe(true);
    expect(palRows()[0].classList.contains('is-hidden')).toBe(true);
    expect(palRows()[0].querySelector('.eye').getAttribute('aria-pressed')).toBe('true');
    await frame();
    expect($$('#markers .marker')).toHaveLength(0);
    palRows()[0].querySelector('.eye').click();
    expect(activePal().hidden).toBeUndefined();
    palRows()[0].querySelector('.eye').click();
    clickAt(0.75, 0.5);
    expect(activePal().hidden).toBeUndefined();
  });
  it('hovering a palette pulses its picks', () => {
    clickAt(0.25, 0.5); $('#newPal').click(); clickAt(0.75, 0.5);
    palRows()[0].dispatchEvent(new MouseEvent('mouseenter'));
    expect(S.pulsing).toBe(S.current.palettes[0].id);
    expect($$('#markers .marker.pulse')).toHaveLength(1);
    palRows()[0].dispatchEvent(new MouseEvent('mouseleave'));
    expect(S.pulsing).toBeNull();
    palRows()[0].dispatchEvent(new MouseEvent('mouseenter'));
    $('#palList').dispatchEvent(new MouseEvent('mouseleave'));
    expect(S.pulsing).toBeNull();
  });
});

describe('colors', () => {
  it('rows show hex and RGB or HSL, or hex only', () => {
    clickAt(0.25, 0.5);
    expect($('#list .sub').textContent).toBe('rgb(192, 48, 48)');
    $('[name=colorinfo][value=hsl]').checked = true; $('[name=colorinfo][value=hsl]').dispatchEvent(new Event('change'));
    expect($('#list .sub').textContent).toBe('hsl(0 60% 47%)');
    expect(localStorage.getItem('icp-colorinfo')).toBe('hsl');
    setColorInfo('none');
    expect($('#list .sub')).toBeNull();
    setColorInfo('bogus');
    expect($('[name=colorinfo][value=rgb]').checked).toBe(true);
  });
  it('clicking a swatch or hex copies it', async () => {
    const w = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    clickAt(0.25, 0.5);
    rows()[0].querySelector('.hex').click();
    await until(() => toastText() === 'Copied ' + hexOf(RED));
    rows()[0].querySelector('.sw').click();
    expect(w.mock.calls).toEqual([[hexOf(RED)], [hexOf(RED)]]);
    w.mockRestore();
  });
  it('× removes a color; removing the hovered one clears the highlight', () => {
    pick2();
    S.highlighted = activePal().colors[0].id;
    rows()[0].querySelector('.rm').click();
    expect(listHexes()).toEqual([hexOf(BLUE)]);
    expect(S.highlighted).toBeNull();
    removeColor('missing');
    expect(listHexes()).toEqual([hexOf(BLUE)]);
  });
  it('removing with no palette does nothing', () => {
    S.current.palettes = []; S.current.activePal = null;
    removeColor('x');
    expect(S.current.palettes).toEqual([]);
  });
  it('hovering a row highlights and pulses its dot', () => {
    pick2();
    rows()[1].dispatchEvent(new MouseEvent('mouseenter'));
    expect(S.highlighted).toBe(activePal().colors[1].id);
    expect(rows()[1].classList.contains('hl')).toBe(true);
    rows()[1].dispatchEvent(new MouseEvent('mouseleave'));
    expect(S.highlighted).toBeNull();
    rows()[1].dispatchEvent(new MouseEvent('mouseenter'));
    $('#list').dispatchEvent(new MouseEvent('mouseleave'));
    expect(S.pulsing).toBeNull();
  });
  it('the eye hides one color’s dot; hand-added colors have no eye', () => {
    clickAt(0.25, 0.5);
    rows()[0].querySelector('.eye').click();
    expect(activePal().colors[0].hidden).toBe(true);
    expect(rows()[0].classList.contains('is-hidden')).toBe(true);
    rows()[0].querySelector('.eye').click();
    expect(activePal().colors[0].hidden).toBeUndefined();
    $('#manual').value = '#123456'; $('#manual').dispatchEvent(new Event('change'));
    expect(listHexes()).toEqual([hexOf(RED), '#123456']);
    expect(rows()[1].querySelector('.eye')).toBeNull();
  });
  it('adding a color with no palette makes one; with no image does nothing', () => {
    S.current.palettes = []; S.current.activePal = null;
    addColor({ r: 1, g: 2, b: 3 });
    expect(activePal().alias).toBe('Palette 1');
    const cur = S.current; S.current = null;
    addColor({ r: 1, g: 2, b: 3 });
    S.current = cur;
    expect(activePal().colors).toHaveLength(1);
  });
  it('Clear empties the palette (one undo step)', async () => {
    pick2();
    $('#clearBtn').click();
    expect(rows()).toHaveLength(0);
    expect($('#clearBtn').disabled).toBe(true);
    expect($('#list .empty').textContent).toMatch(/Click anywhere/);
    expect($('#strip').style.display).toBe('none');
    undo();
    await until(() => rows().length === 2);
    expect($('#strip').children).toHaveLength(2);
  });
  it('updateRow changes a row in place, and skips rows that aren’t shown', () => {
    clickAt(0.25, 0.5);
    const c = activePal().colors[0];
    updateRow({ ...c, r: 0, g: 0, b: 0 });
    expect(listHexes()).toEqual(['#000000']);
    setColorInfo('none');
    updateRow({ ...c, r: 1, g: 1, b: 1 });
    expect(listHexes()).toEqual(['#010101']);
    updateRow({ id: 'nope', r: 0, g: 0, b: 0 });
  });
});

describe('reordering by the grips', () => {
  const dragRow = (li, toY, { drop = true } = {}) => {
    const dt = new DataTransfer();
    li.querySelector('.grip').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    expect(li.draggable).toBe(true);
    li.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
    const over = new DragEvent('dragover', { bubbles: true, cancelable: true, clientY: toY, dataTransfer: dt });
    document.dispatchEvent(over);
    expect(over.defaultPrevented).toBe(true);
    if (drop) document.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, clientY: toY, dataTransfer: dt }));
    li.dispatchEvent(new DragEvent('dragend', { bubbles: true }));
  };
  it('moves a color down and up', () => {
    pick2(); $('#manual').value = '#00ff00'; $('#manual').dispatchEvent(new Event('change'));
    const r = rows().map(li => li.getBoundingClientRect());
    dragRow(rows()[0], r[2].bottom + 50);   // past the end
    expect(listHexes()).toEqual([hexOf(BLUE), '#00ff00', hexOf(RED)]);
    dragRow(rows()[2], r[0].top + 1);
    expect(listHexes()).toEqual([hexOf(RED), hexOf(BLUE), '#00ff00']);
    dragRow(rows()[1], r[1].top + 2);   // onto itself: no change, no undo step
    expect(listHexes()).toEqual([hexOf(RED), hexOf(BLUE), '#00ff00']);
  });
  it('moves palettes, and marks where the row will go', () => {
    $('#newPal').click();
    const r = palRows().map(li => li.getBoundingClientRect());
    const li = palRows()[0], dt = new DataTransfer();
    li.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
    document.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, clientY: r[1].top + 1, dataTransfer: dt }));
    expect(palRows()[1].classList.contains('drop-before')).toBe(true);
    document.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, clientY: r[1].bottom + 40, dataTransfer: dt }));
    expect(palRows()[1].classList.contains('drop-after')).toBe(true);
    document.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, clientY: r[1].bottom + 40, dataTransfer: dt }));
    expect(S.current.palettes.map(p => p.alias)).toEqual(['Palette 2', 'Palette 1']);
    li.dispatchEvent(new DragEvent('dragend', { bubbles: true }));
  });
  it('scrolls the list near its edges', () => {
    for (let i = 0; i < 40; i++) addColor({ r: i, g: 0, b: 0 });
    const list = $('#list'), lr = list.getBoundingClientRect(), dt = new DataTransfer();
    list.scrollTop = 100;
    rows()[5].dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
    document.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, clientY: lr.top + 2, dataTransfer: dt }));
    expect(list.scrollTop).toBe(88);
    document.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, clientY: lr.bottom - 2, dataTransfer: dt }));
    expect(list.scrollTop).toBe(100);
    rows()[5].dispatchEvent(new DragEvent('dragend', { bubbles: true }));
  });
  it('ignores drags that aren’t reordering, and a grip released without dragging', () => {
    const over = new DragEvent('dragover', { bubbles: true, cancelable: true, clientY: 10 });
    document.dispatchEvent(over);
    document.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true }));
    expect(over.defaultPrevented).toBe(false);
    const grip = palRows()[0].querySelector('.grip');
    grip.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    grip.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
    expect(palRows()[0].draggable).toBe(false);
  });
  it('the dragged row is marked after the drag starts', async () => {
    const li = palRows()[0];
    li.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: new DataTransfer() }));
    await until(() => li.classList.contains('dragging'));
    li.dispatchEvent(new DragEvent('dragend', { bubbles: true }));
    expect(li.classList.contains('dragging')).toBe(false);
  });
});

describe('the big swatch', () => {
  it('shows the hovered swatch large beside the panel', () => {
    clickAt(0.25, 0.5);
    const sw = rows()[0].querySelector('.sw');
    sw.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    const box = $('#bigSw');
    expect(box.classList.contains('show')).toBe(true);
    expect(box.querySelector('b').textContent).toBe(hexOf(RED));
    expect(box.querySelector('span').textContent).toBe('rgb(192, 48, 48)');
    expect(parseFloat(box.style.left)).toBeLessThan(sw.getBoundingClientRect().left);
    sw.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: sw }));   // still on a swatch
    expect(box.classList.contains('show')).toBe(true);
    sw.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body }));
    expect(box.classList.contains('show')).toBe(false);
    sw.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    document.dispatchEvent(new Event('scroll'));
    expect(box.classList.contains('show')).toBe(false);
  });
  it('goes right of the swatch when there’s no room on the left, and ignores other hovers', () => {
    clickAt(0.25, 0.5);
    const side = $('#side'); side.style.position = 'fixed'; side.style.left = '0'; side.style.top = '0';
    const sw = rows()[0].querySelector('.sw');
    sw.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    expect(parseFloat($('#bigSw').style.left)).toBeGreaterThan(sw.getBoundingClientRect().right);
    side.style.position = side.style.left = side.style.top = '';
    rows()[0].querySelector('.hex').dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    rows()[0].querySelector('.hex').dispatchEvent(new MouseEvent('mouseout', { bubbles: true }));
    expect($('#bigSw').classList.contains('show')).toBe(true);
    sw.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: null }));
    expect($('#bigSw').classList.contains('show')).toBe(false);
  });
});

describe('copy palette as', () => {
  it('copies in each format from the Edit menu', async () => {
    const w = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    pick2();
    $('[data-copyfmt=css]').click();
    await until(() => toastText() === 'Copied Palette 1 as CSS variables');
    expect(w.mock.calls[0][0]).toBe(`:root {\n  /* Palette 1 */\n  --palette-1-1: ${hexOf(RED)};\n  --palette-1-2: ${hexOf(BLUE)};\n}`);
    copyPaletteAs('other');
    await until(() => toastText() === 'Copied Palette 1 as HEX');
    w.mockRestore();
  });
  it('says so when there’s nothing to copy', () => {
    copyPaletteAs('hex');
    expect(toastText()).toBe('The selected palette has no colors yet');
    S.current.palettes = []; S.current.activePal = null;
    copyPaletteAs('hex');
    expect(toastText()).toBe('The selected palette has no colors yet');
  });
  it('reports a clipboard that refuses', async () => {
    clickAt(0.25, 0.5);
    const w = vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('no'));
    const ex = vi.spyOn(document, 'execCommand').mockReturnValue(false);
    copyPaletteAs('hex');
    await until(() => toastText() === 'Couldn’t copy: The browser blocked the clipboard');
    ex.mockReturnValue(true);
    copyPaletteAs('hex');
    await until(() => toastText() === 'Copied Palette 1 as HEX');
    ex.mockImplementation(() => { throw 'odd'; });
    copyPaletteAs('hex');
    await until(() => toastText() === 'Couldn’t copy: odd');
    w.mockRestore(); ex.mockRestore();
  });
});
