// The left panel: every image as a thumbnail, in groups, with tags and a search filter.
import { S, groupOf } from './state.js';
import { $, toast } from './dom.js';
import { uid, normTag } from '../lib/sanitize.js';
import { esc } from '../lib/text.js';
import { checkpoint } from './history.js';
import { persist } from './storage.js';
import { select, removeImage, thumbURL } from './images.js';
import { miniStrip } from './side.js';

// ---------- groups and tags ----------
export function addGroup() {
  checkpoint();
  const g = { id: uid(), name: `Group ${S.groups.length + 1}`, collapsed: false };
  S.groups.push(g); persist(null); renderGallery();
  const inp = document.querySelector(`.grp[data-g="${g.id}"] .gname`);
  inp.focus(); inp.select();
  return g;
}
function deleteGroup(g) {
  checkpoint();
  S.images.forEach(i => { if (i.group === g.id) { i.group = null; persist(i); } });
  S.groups = S.groups.filter(x => x !== g); persist(null); renderGallery();
  toast(`Deleted group “${g.name}” · images moved to Ungrouped`);
}
function moveToGroup(id, gid) {
  const rec = S.images.find(i => i.id === id); if (!rec || (rec.group || null) === gid) return;
  checkpoint(); rec.group = gid; persist(rec); renderGallery();
}
function addTags(rec, text) {
  const add = String(text).split(/[,\s]+/).map(normTag).filter(Boolean).filter(t => !rec.tags.includes(t));
  if (!add.length) return;
  checkpoint(); rec.tags = [...new Set([...rec.tags, ...add])]; persist(rec); renderGallery();
}
function removeTag(rec, t) {
  checkpoint(); rec.tags = rec.tags.filter(x => x !== t); persist(rec); renderGallery();
}
const refocusTagInput = () => $('.thumb.active .tagin').focus();

// ---------- rendering ----------
export function renderGallery() {
  const { images, groups, tagFilter, textFilter } = S;
  $('#imgCount').textContent = images.length ? `(${images.length})` : '';
  // tag filter bar
  const allTags = [...new Set(images.flatMap(i => i.tags))].sort();
  [...tagFilter].forEach(t => { if (!allTags.includes(t)) tagFilter.delete(t); });
  const tb = $('#tagBar');
  tb.innerHTML = allTags.map(t => `<button class="tag${tagFilter.has(t) ? ' on' : ''}" data-t="${esc(t)}">#${esc(t)}</button>`).join('');
  tb.style.display = allTags.length ? 'flex' : 'none';
  tb.querySelectorAll('.tag').forEach(b => {
    b.onclick = () => { const t = b.dataset.t; if (tagFilter.has(t)) tagFilter.delete(t); else tagFilter.add(t); renderGallery(); };
  });
  const matches = rec => [...tagFilter].every(t => rec.tags.includes(t)) &&
    (!textFilter || (rec.name + ' ' + rec.tags.join(' ')).toLowerCase().includes(textFilter));
  const filtering = tagFilter.size > 0 || !!textFilter;

  const box = $('#thumbs'); box.innerHTML = '';
  const sections = groups.map(g => ({ g, items: images.filter(i => i.group === g.id) }));
  sections.push({ g: null, items: images.filter(i => !groupOf(i)) });
  for (const { g, items } of sections) {
    if (!g && groups.length && !items.length) continue;   // hide an empty "Ungrouped"
    const shown = items.filter(matches);
    if (filtering && !shown.length) continue;
    box.append(groupEl(g, shown, filtering));
  }
  if (filtering && !box.children.length) box.innerHTML = '<div class="grp-empty">No images match</div>';
}

function groupEl(g, shown, filtering) {
  const sec = document.createElement('section');
  sec.className = 'grp' + (g && g.collapsed && !filtering ? ' collapsed' : '');
  if (g) sec.dataset.g = g.id;
  if (S.groups.length) {
    const head = document.createElement('div'); head.className = 'grp-head';
    head.innerHTML = g
      ? `<button class="chev" title="Collapse / expand">▸</button><input type="text" class="gname" value="${esc(g.name)}" title="Rename group">
         <span class="count">${shown.length}</span><button class="rm" title="Delete group (images move to Ungrouped)">×</button>`
      : `<button class="chev" disabled>▸</button><span class="glabel">Ungrouped</span><span class="count">${shown.length}</span>`;
    if (g) {
      head.querySelector('.chev').onclick = () => { g.collapsed = !g.collapsed; persist(null); renderGallery(); };
      const inp = head.querySelector('.gname');
      inp.oninput = () => {
        checkpoint('group' + g.id); g.name = inp.value; persist(null);
        document.querySelectorAll('.gsel option').forEach(o => { if (o.value === g.id) o.textContent = g.name; });
      };
      inp.onblur = () => { if (!g.name.trim()) { g.name = 'Untitled'; inp.value = g.name; persist(null); renderGallery(); } };
      inp.onkeydown = e => { if (e.key === 'Enter' || e.key === 'Escape') inp.blur(); };
      head.querySelector('.rm').onclick = () => deleteGroup(g);
    }
    sec.append(head);
  }
  const body = document.createElement('div'); body.className = 'grp-body';
  if (!shown.length) body.innerHTML = '<div class="grp-empty">Drag images here</div>';
  for (const rec of shown) body.append(thumbEl(rec));
  sec.append(body);
  // drop target for moving images between groups
  sec.addEventListener('dragover', e => {
    if (![...e.dataTransfer.types].includes('text/icp-img')) return;
    e.preventDefault(); e.stopPropagation(); sec.classList.add('drop');
  });
  sec.addEventListener('dragleave', e => { if (!sec.contains(e.relatedTarget)) sec.classList.remove('drop'); });
  sec.addEventListener('drop', e => {
    const id = e.dataTransfer.getData('text/icp-img'); if (!id) return;
    e.preventDefault(); e.stopPropagation(); sec.classList.remove('drop');
    moveToGroup(id, g ? g.id : null);
  });
  return sec;
}

function thumbEl(rec) {
  const d = document.createElement('div'), active = rec === S.current;
  d.className = 'thumb' + (active ? ' active' : '');
  d.draggable = true;
  const pals = rec.palettes.length
    ? rec.palettes.map(p => `<div class="mini" title="${esc(p.alias)}">${miniStrip(p.colors) || '<div style="background:var(--line)"></div>'}</div>`).join('')
    : '<span class="none">No palettes</span>';
  const tags = rec.tags.map(t => `<span class="tag" data-t="${esc(t)}">#${esc(t)}${active ? '<button class="x" title="Remove tag">×</button>' : ''}</span>`).join('');
  const gsel = active && S.groups.length
    ? `<select class="gsel" title="Move to group"><option value="">Ungrouped</option>${S.groups.map(g => `<option value="${esc(g.id)}"${groupOf(rec) === g.id ? ' selected' : ''}>${esc(g.name)}</option>`).join('')}</select>`
    : '';
  d.innerHTML = `<img src="${thumbURL(rec)}" alt="" draggable="false">${active
      ? `<input type="text" class="name" value="${esc(rec.name)}" title="Rename image" aria-label="Image name" spellcheck="false">`
      : `<div class="name" title="${esc(rec.name)}">${esc(rec.name)}</div>`}
    ${tags || active ? `<div class="tags">${tags}${active ? '<input type="text" class="tagin" placeholder="+ tag" title="Type a tag and press Enter">' : ''}</div>` : ''}
    ${gsel}<div class="pals">${pals}</div><button class="del" title="Delete image">×</button>`;
  d.onclick = e => { if (!e.target.closest('input, select, button') && !active) select(rec.id); };
  d.querySelector('.del').onclick = e => { e.stopPropagation(); removeImage(rec.id); };
  d.addEventListener('dragstart', e => { e.dataTransfer.setData('text/icp-img', rec.id); e.dataTransfer.effectAllowed = 'move'; d.classList.add('dragging'); });
  d.addEventListener('dragend', () => d.classList.remove('dragging'));
  if (active) editable(d, rec);
  return d;
}

/** The selected image's thumbnail: rename, tags and group. */
function editable(d, rec) {
  d.querySelectorAll('.tag .x').forEach(x => { x.onclick = e => { e.stopPropagation(); removeTag(rec, x.parentElement.dataset.t); }; });
  const tin = d.querySelector('.tagin');
  tin.onkeydown = e => {
    if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); const v = tin.value; tin.value = ''; addTags(rec, v); refocusTagInput(); }
    else if (e.key === 'Backspace' && !tin.value && rec.tags.length) { removeTag(rec, rec.tags[rec.tags.length - 1]); refocusTagInput(); }
  };
  tin.onblur = () => { if (tin.value.trim()) { const v = tin.value; tin.value = ''; addTags(rec, v); } };
  const sel = d.querySelector('.gsel');
  if (sel) sel.onchange = () => moveToGroup(rec.id, sel.value || null);
  // rename: edits apply as you type (one undo step); Enter keeps, Escape restores the old name
  const nin = d.querySelector('input.name'); let before = rec.name;
  nin.onfocus = () => { before = rec.name; d.draggable = false; };   // so dragging selects text, not the image
  nin.oninput = () => { checkpoint('name' + rec.id); rec.name = nin.value; persist(rec); };
  nin.onkeydown = e => {
    if (e.key === 'Escape') { nin.value = before; nin.dispatchEvent(new Event('input')); nin.blur(); }
    else if (e.key === 'Enter') nin.blur();
  };
  nin.onblur = () => {
    d.draggable = true;
    const v = nin.value.trim() || before.trim() || 'Untitled';
    if (v !== rec.name) { rec.name = v; persist(rec); }
    nin.value = v;
  };
}

export function setupGallery() {
  $('#newGroup').onclick = addGroup;
  $('#gfilter').oninput = e => { S.textFilter = e.target.value.trim().toLowerCase(); renderGallery(); };
}
