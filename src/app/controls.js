// Commands: toolbar and menu items, keyboard shortcuts, and the actions the Mac app's menu bar runs (window.__app).
import { S, activePal } from './state.js';
import { $, toast, setMenuState, postState } from './dom.js';
import { b64ToBlob } from '../lib/codec.js';
import { undo, redo, history } from './history.js';
import { save, chooseFolder, switchToBrowser, storageState, setAutosave, autosave } from './storage.js';
import { addFiles, removeImage, resizeTo } from './images.js';
import { fit, zoomIn, zoomOut, actualSize } from './viewer.js';
import { addGroup } from './gallery.js';
import { removeColor, copyPaletteAs, setColorInfo, colorInfo } from './side.js';
import { importFile, importText, openExport, savePng } from './io.js';
import { applyTheme, theme, toggleGuide, showGuide, openMenu } from './settings.js';

// ⌘Z in a text field undoes its typing once something was typed there, otherwise the app's history
// (so ⌘Z right after New Palette, whose name field has focus, still removes the palette)
const isTextField = el => el?.matches?.('input[type=text], input[type=number], textarea');
const typedIn = el => isTextField(el) && el.__typed;

const setSample = n => { $('#sample').value = String(n); S.sampleSize = +n; postState(); };
const toFiles = list => (list || []).map(f => new File([b64ToBlob(f.data, f.type)], f.name, { type: f.type }));

/** Menu bar actions, by name (see native/Menus.swift). */
const ACTIONS = {
  addImages: list => addFiles(toFiles(list)),
  importFiles: async list => { for (const f of toFiles(list)) await importFile(f); },
  pasteText: async text => { if (!(await importText(text || ''))) toast('The clipboard doesn’t contain a copied state'); },
  export: () => openExport(),
  savePng: () => savePng(),
  save: () => save(),
  toggleAutosave: () => setAutosave(!autosave),
  chooseFolder: () => chooseFolder(),
  stopFolder: () => switchToBrowser(),
  undo: () => (typedIn(document.activeElement) ? document.execCommand('undo') : undo()),
  redo: () => (typedIn(document.activeElement) ? document.execCommand('redo') : redo()),
  resizePanel: () => { openMenu($('.menu-panel').closest('.menu')); const w = $('#w'); w.focus(); w.select(); },
  resetSize: () => $('#resetSize').click(),
  sample: n => setSample(n),
  newPalette: () => $('#newPal').click(),
  newGroup: () => addGroup(),
  deleteImage: () => S.current && removeImage(S.current.id),
  zoomIn, zoomOut, actualSize, fit,
  toggleGuide,
  colorInfo: v => setColorInfo(v),
  copyPaletteAs: f => copyPaletteAs(f),
  renameImage: () => { const n = $('.thumb.active input.name'); if (!n) return; n.scrollIntoView({ block: 'nearest' }); n.focus(); n.select(); },
  theme: t => applyTheme(t),
};

/** What the menu bar enables and checks. */
const menuState = () => ({
  canUndo: history.undoCount > 0, canRedo: history.redoCount > 0, ...storageState(),
  guide: showGuide, colorInfo, sample: S.sampleSize, hasImage: !!S.current, hasColors: !!activePal()?.colors.length,
  theme: theme(),
});

function onKey(e) {
  const mod = e.metaKey || e.ctrlKey, k = e.key.toLowerCase();
  const t = e.target instanceof Element ? e.target : document.body;
  if (mod && k === 's') { e.preventDefault(); save(); return; }
  if (mod && (k === 'z' || k === 'y') && !typedIn(t)) { e.preventDefault(); if (k === 'y' || e.shiftKey) redo(); else undo(); return; }
  if (t.matches('input, select, textarea')) return;
  if (e.key === '?') toggleGuide();
  else if (e.key === '+' || e.key === '=') zoomIn();
  else if (e.key === '-' || e.key === '_') zoomOut();
  else if (e.key === '0') fit();
  else if (e.key === '1') actualSize();
  else if ((e.key === 'Backspace' || e.key === 'Delete') && S.highlighted != null) removeColor(S.highlighted);
}

export function setupControls() {
  // zoom
  $('#zoomIn').onclick = $('#zoomInM').onclick = zoomIn;
  $('#zoomOut').onclick = $('#zoomOutM').onclick = zoomOut;
  $('#zoomLabel').onclick = $('#zoom100M').onclick = actualSize;
  $('#fitBtn').onclick = $('#fitM').onclick = fit;
  // Image ▸ size and color sample
  const lock = () => $('#lock').checked;
  $('#w').onchange = () => {
    const cur = S.current; if (!cur) return;
    const w = +$('#w').value || cur.w;
    resizeTo(w, lock() ? w * cur.origH / cur.origW : cur.h);
  };
  $('#h').onchange = () => {
    const cur = S.current; if (!cur) return;
    const h = +$('#h').value || cur.h;
    resizeTo(lock() ? h * cur.origW / cur.origH : cur.w, h);
  };
  $('#pct').oninput = () => {
    const cur = S.current; if (!cur) return;
    const k = +$('#pct').value / 100, w = cur.origW * k;
    resizeTo(w, lock() ? cur.origH * k : cur.h * w / cur.w);
  };
  $('#resetSize').onclick = () => S.current && resizeTo(S.current.origW, S.current.origH);
  $('#sample').onchange = e => setSample(e.target.value);
  // history
  $('#undoBtn').onclick = $('#undoMenu').onclick = undo;
  $('#redoBtn').onclick = $('#redoMenu').onclick = redo;
  // keyboard
  document.addEventListener('focusin', e => { e.target.__typed = false; });
  document.addEventListener('input', e => { e.target.__typed = true; });
  window.addEventListener('keydown', onKey);
  // the Mac app
  setMenuState(menuState);
  window.__app = { run: (name, arg) => (ACTIONS[name] ? ACTIONS[name](arg) : console.error('unknown action ' + name)), postState };
}
