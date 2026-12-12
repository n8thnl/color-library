// The gallery: thumbnails, groups, tags, the search filter and renaming.
import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { boot, $, $$, until, halves, png, fileOf, addFiles, toastText } from './harness.js';
import { S } from '../../src/app/state.js';
import { undo } from '../../src/app/history.js';
import { renderGallery } from '../../src/app/gallery.js';
import { select } from '../../src/app/images.js';

let sample, a, b;
beforeAll(async () => {
  await boot();
  sample = S.current;
  await addFiles([await fileOf('a.png', halves()), await fileOf('b.png', png(30, 30, g => g.fillRect(0, 0, 30, 30)))]);
  [, a, b] = S.images;
});
beforeEach(async () => {
  S.groups = []; S.tagFilter.clear(); S.textFilter = ''; $('#gfilter').value = '';
  for (const r of S.images) { r.group = null; r.tags = []; }
  await select(b.id);
});
const thumbs = () => $$('.thumb');
const active = () => $('.thumb.active');
const enter = (el, k = 'Enter') => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
const type = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };

describe('thumbnails', () => {
  it('shows every image, the selected one editable', () => {
    expect(thumbs()).toHaveLength(3);
    expect($('#imgCount').textContent).toBe('(3)');
    expect(active().querySelector('input.name').value).toBe('b.png');
    expect(thumbs()[0].querySelector('div.name').textContent).toBe('Sample sunset.png');
    expect(thumbs()[0].querySelector('.pals .none').textContent).toBe('No palettes');
  });
  it('shows each palette as a strip, an empty one as a line', () => {
    b.palettes = [{ id: 'p', alias: 'P<1>', colors: [] }, { id: 'q', alias: 'Q', colors: [{ id: 'c', r: 1, g: 2, b: 3 }] }];
    renderGallery();
    const minis = active().querySelectorAll('.pals .mini');
    expect(minis[0].title).toBe('P<1>');
    expect(minis[0].innerHTML).toContain('var(--line)');
    expect(minis[1].firstElementChild.style.background).toBe('rgb(1, 2, 3)');
    b.palettes = [];
  });
  it('clicking a thumbnail selects it; clicks on its fields do not', async () => {
    thumbs()[1].click();
    await until(() => S.current === a);
    active().querySelector('input.name').click();
    active().click();   // already selected
    expect(S.current).toBe(a);
  });
  it('× deletes the image, ⌘Z brings it back', async () => {
    thumbs()[0].querySelector('.del').click();
    await until(() => S.images.length === 2);
    expect(toastText()).toBe('Deleted “Sample sunset.png” · ⌘Z to undo');
    undo();
    await until(() => S.images.length === 3 && thumbs().length === 3);
    sample = S.images[0]; [, a, b] = S.images;
  });
  it('is marked while being dragged', () => {
    const t = thumbs()[0], dt = new DataTransfer();
    t.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
    expect(t.classList.contains('dragging')).toBe(true);
    expect(dt.getData('text/icp-img')).toBe(S.images[0].id);
    t.dispatchEvent(new DragEvent('dragend', { bubbles: true }));
    expect(t.classList.contains('dragging')).toBe(false);
  });
});

describe('renaming', () => {
  it('applies as you type; Enter keeps it', () => {
    const n = active().querySelector('input.name');
    n.focus(); type(n, 'Beach'); enter(n);
    expect(b.name).toBe('Beach');
    expect(document.activeElement).not.toBe(n);
  });
  it('Escape restores the name it had', () => {
    const n = active().querySelector('input.name');
    n.focus(); type(n, 'Oops'); enter(n, 'Escape');
    expect(b.name).toBe('Beach');
    expect(n.value).toBe('Beach');
  });
  it('an empty name goes back to the old one, or Untitled; spaces are trimmed', () => {
    const n = active().querySelector('input.name');
    n.focus(); type(n, '  '); n.blur();
    expect(b.name).toBe('Beach');
    n.focus(); type(n, '  Shore '); n.blur();
    expect(b.name).toBe('Shore');
    b.name = ' '; n.focus(); type(n, ''); n.blur();
    expect(b.name).toBe('Untitled');
    n.focus(); enter(n, 'a'); n.blur();
    b.name = 'b.png'; renderGallery();
  });
  it('the thumbnail can’t be dragged while its name is edited', () => {
    const n = active().querySelector('input.name');
    n.focus();
    expect(active().draggable).toBe(false);
    n.blur();
    expect(active().draggable).toBe(true);
  });
});

describe('tags', () => {
  const tagIn = () => active().querySelector('.tagin');
  it('Enter or a comma adds tags, normalized, without repeats', () => {
    tagIn().value = '#Warm Light, warm'; enter(tagIn());
    expect(b.tags).toEqual(['warm', 'light']);
    expect(document.activeElement).toBe(tagIn());
    tagIn().value = 'sea'; enter(tagIn(), ',');
    expect(b.tags).toEqual(['warm', 'light', 'sea']);
    tagIn().value = 'warm'; enter(tagIn());
    expect(b.tags).toEqual(['warm', 'light', 'sea']);
    enter(tagIn(), 'x');
  });
  it('leaving the field adds what was typed', () => {
    tagIn().focus(); tagIn().value = 'dusk'; tagIn().blur();
    expect(b.tags).toEqual(['dusk']);
    tagIn().focus(); tagIn().blur();
    expect(b.tags).toEqual(['dusk']);
  });
  it('Backspace in the empty field removes the last tag; × removes one', () => {
    b.tags = ['a', 'b', 'c']; renderGallery();
    enter(tagIn(), 'Backspace');
    expect(b.tags).toEqual(['a', 'b']);
    tagIn().value = 'x'; enter(tagIn(), 'Backspace');
    expect(b.tags).toEqual(['a', 'b']);
    tagIn().value = '';
    active().querySelector('.tag[data-t=a] .x').click();
    expect(b.tags).toEqual(['b']);
    b.tags = []; renderGallery();
    enter(tagIn(), 'Backspace');
    expect(b.tags).toEqual([]);
  });
  it('the tag bar filters by every chosen tag', () => {
    a.tags = ['warm', 'sea']; b.tags = ['warm']; renderGallery();
    const bar = () => $$('#tagBar .tag');
    expect(bar().map(t => t.textContent)).toEqual(['#sea', '#warm']);
    bar()[1].click();
    expect(thumbs()).toHaveLength(2);
    bar()[0].click();
    expect(thumbs()).toHaveLength(1);
    expect(bar()[0].classList.contains('on')).toBe(true);
    bar()[0].click(); bar()[1].click();
    expect(thumbs()).toHaveLength(3);
  });
  it('a chosen tag that no image has any more is dropped from the filter', () => {
    a.tags = ['gone']; renderGallery();
    $('#tagBar .tag').click();
    a.tags = []; renderGallery();
    expect(S.tagFilter.size).toBe(0);
    expect($('#tagBar').style.display).toBe('none');
  });
  it('the search matches names and tags', () => {
    a.tags = ['ocean']; renderGallery();
    type($('#gfilter'), 'OCE');
    expect(thumbs().map(t => t.querySelector('.name').value ?? t.querySelector('.name').textContent)).toEqual(['a.png']);
    type($('#gfilter'), 'sunset');
    expect(thumbs()).toHaveLength(1);
    type($('#gfilter'), 'nothing like it');
    expect($('#thumbs').textContent).toBe('No images match');
    type($('#gfilter'), '');
  });
});

describe('groups', () => {
  const sections = () => $$('#thumbs .grp');
  it('a new group is named and focused; Ungrouped shows the rest', () => {
    $('#newGroup').click();
    expect(S.groups.map(g => g.name)).toEqual(['Group 1']);
    expect(document.activeElement.classList.contains('gname')).toBe(true);
    expect(sections()).toHaveLength(2);
    expect(sections()[0].querySelector('.grp-empty').textContent).toBe('Drag images here');
    expect(sections()[1].querySelector('.glabel').textContent).toBe('Ungrouped');
    expect(sections()[1].querySelector('.count').textContent).toBe('3');
  });
  it('the selected image’s menu moves it between groups', () => {
    $('#newGroup').click();
    const sel = active().querySelector('.gsel');
    sel.value = S.groups[0].id; sel.dispatchEvent(new Event('change'));
    expect(b.group).toBe(S.groups[0].id);
    expect(sections()[0].querySelectorAll('.thumb')).toHaveLength(1);
    expect(active().querySelector('.gsel').value).toBe(S.groups[0].id);
    const sel2 = active().querySelector('.gsel');
    sel2.dispatchEvent(new Event('change'));   // same group: nothing to do
    sel2.value = ''; sel2.dispatchEvent(new Event('change'));
    expect(b.group).toBeNull();
  });
  it('an image whose group is gone counts as ungrouped', () => {
    $('#newGroup').click();
    b.group = 'deleted'; renderGallery();
    expect(sections()[1].querySelectorAll('.thumb')).toHaveLength(3);
  });
  it('dropping a thumbnail on a group moves it', () => {
    $('#newGroup').click();
    const [g, ungrouped] = sections(), dt = new DataTransfer();
    dt.setData('text/icp-img', a.id);
    const over = new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt });
    g.dispatchEvent(over);
    expect(over.defaultPrevented).toBe(true);
    expect(g.classList.contains('drop')).toBe(true);
    g.dispatchEvent(new DragEvent('dragleave', { bubbles: true, relatedTarget: g.querySelector('.grp-body') }));
    expect(g.classList.contains('drop')).toBe(true);
    g.dispatchEvent(new DragEvent('dragleave', { bubbles: true, relatedTarget: document.body }));
    expect(g.classList.contains('drop')).toBe(false);
    g.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
    expect(a.group).toBe(S.groups[0].id);
    sections()[1].dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
    expect(a.group).toBeNull();
    expect(ungrouped).toBeTruthy();
  });
  it('ignores dragged files and drops without an image', () => {
    $('#newGroup').click();
    const g = sections()[0], dt = new DataTransfer();
    dt.items.add(new File(['x'], 'x.txt'));
    g.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
    expect(g.classList.contains('drop')).toBe(false);
    const drop = new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt });
    g.dispatchEvent(drop);
    expect(drop.defaultPrevented).toBe(true);   // the gallery takes dropped files instead
  });
  it('moving an image that no longer exists does nothing', () => {
    $('#newGroup').click();
    const dt = new DataTransfer(); dt.setData('text/icp-img', 'missing');
    sections()[0].dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
    expect(S.images.every(i => i.group === null)).toBe(true);
  });
  it('renaming updates the group menus as you type; empty becomes Untitled', () => {
    $('#newGroup').click();
    const inp = sections()[0].querySelector('.gname');
    type(inp, 'Studies');
    expect(S.groups[0].name).toBe('Studies');
    expect(active().querySelector(`.gsel option[value="${S.groups[0].id}"]`).textContent).toBe('Studies');
    enter(inp); enter(inp, 'Escape'); enter(inp, 'x');
    inp.focus(); type(inp, ''); inp.blur();
    expect(S.groups[0].name).toBe('Untitled');
    const inp2 = sections()[0].querySelector('.gname');
    inp2.focus(); inp2.blur();
    expect(S.groups[0].name).toBe('Untitled');
  });
  it('collapses and expands; filtering shows collapsed groups open', () => {
    $('#newGroup').click();
    b.group = S.groups[0].id; b.tags = ['t']; renderGallery();
    sections()[0].querySelector('.chev').click();
    expect(S.groups[0].collapsed).toBe(true);
    expect(sections()[0].classList.contains('collapsed')).toBe(true);
    $('#tagBar .tag').click();
    expect(sections()[0].classList.contains('collapsed')).toBe(false);
    expect(sections()).toHaveLength(1);   // the others have no match
    $('#tagBar .tag').click();
    sections()[0].querySelector('.chev').click();
    expect(S.groups[0].collapsed).toBe(false);
  });
  it('an empty Ungrouped is hidden while there are groups', () => {
    $('#newGroup').click();
    for (const r of S.images) r.group = S.groups[0].id;
    renderGallery();
    expect(sections()).toHaveLength(1);
  });
  it('deleting a group moves its images to Ungrouped', () => {
    $('#newGroup').click();
    a.group = S.groups[0].id; renderGallery();
    sections()[0].querySelector('.rm').click();
    expect(S.groups).toEqual([]);
    expect(a.group).toBeNull();
    expect(toastText()).toBe('Deleted group “Group 1” · images moved to Ungrouped');
  });
});
