// Undo and redo for the whole library (images, palettes, groups), and their buttons.
import { History } from '../lib/history.js';
import { S } from './state.js';
import { $, toast, postState } from './dom.js';
import { markAll } from './storage.js';
import { select, showEmpty } from './images.js';
import { renderGallery } from './gallery.js';

// Image records are copied shallowly: their blob, name and sizes are replaced, never changed in place.
const snapshot = () => ({ images: S.images.map(i => ({ ...i, palettes: structuredClone(i.palettes) })), groups: structuredClone(S.groups), cur: S.current ? S.current.id : null });
export const history = new History(snapshot);

/** Call BEFORE a change; changes with the same key in quick succession are one undo step. */
export function checkpoint(key) { if (history.checkpoint(key)) updateHistoryUI(); }

async function restore(s) {
  S.images = s.images.map(i => ({ ...i, palettes: structuredClone(i.palettes) }));
  S.groups = structuredClone(s.groups);
  markAll();
  const target = S.images.find(i => i.id === s.cur) || S.images[S.images.length - 1];
  if (target) await select(target.id, S.current && S.current.id === target.id); else showEmpty();
  renderGallery(); updateHistoryUI();
}
export function undo() { const s = history.undo(); if (!s) return; restore(s); toast('Undo'); }
export function redo() { const s = history.redo(); if (!s) return; restore(s); toast('Redo'); }

export function updateHistoryUI() {
  const u = history.undoCount, r = history.redoCount;
  $('#undoBtn').disabled = $('#undoMenu').disabled = !u;
  $('#redoBtn').disabled = $('#redoMenu').disabled = !r;
  $('#undoBtn').title = `Undo (⌘Z) · ${u} step${u === 1 ? '' : 's'}`;
  $('#redoBtn').title = `Redo (⇧⌘Z) · ${r} step${r === 1 ? '' : 's'}`;
  postState();
}
