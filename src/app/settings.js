// The header's dropdown menus, and settings remembered across visits: theme and the controls guide.
import { $, postState } from './dom.js';

// ---------- theme (applied before first paint by the script in <head>) ----------
export function applyTheme(t) {
  if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t;
  else { delete document.documentElement.dataset.theme; t = 'system'; }
  try { localStorage.setItem('icp-theme', t); } catch { /* private mode */ }
  document.querySelectorAll('[name=theme]').forEach(r => { r.checked = r.value === t; });
  postState();
}
export const theme = () => document.documentElement.dataset.theme || 'system';

// ---------- controls guide: off unless turned on ----------
export let showGuide = (() => { try { return localStorage.getItem('icp-guide') === 'on'; } catch { return false; } })();
export function setGuide(on) {
  showGuide = on;
  $('#guide').classList.toggle('show', on); $('#guideCb').checked = on; $('#guideBtn').classList.toggle('on', on);
  try { localStorage.setItem('icp-guide', on ? 'on' : 'off'); } catch { /* private mode */ }
  postState();
}
export const toggleGuide = () => setGuide(!showGuide);

// ---------- dropdown menus (hidden in the Mac app, which has a real menu bar) ----------
const menus = () => [...document.querySelectorAll('.menu')];
export const closeMenus = keep => menus().forEach(m => { if (m !== keep) m.classList.remove('open'); });
export function openMenu(m) { closeMenus(m); m.classList.add('open'); }

export function setupSettings() {
  document.querySelectorAll('[name=theme]').forEach(r => { r.onchange = () => applyTheme(r.value); });
  applyTheme(theme());
  $('#guideCb').onchange = e => setGuide(e.target.checked);
  $('#guideBtn').onclick = toggleGuide;
  $('#guideClose').onclick = () => setGuide(false);
  setGuide(showGuide);
  for (const m of menus()) {
    const btn = m.querySelector('.menu-btn');
    btn.onclick = e => { e.stopPropagation(); const open = !m.classList.contains('open'); closeMenus(); m.classList.toggle('open', open); };
    // like a real menu bar: once one menu is open, hovering another switches to it
    btn.onmouseenter = () => { if (menus().some(x => x.classList.contains('open'))) openMenu(m); };
    // choosing an item closes the menu; the Image menu's size controls don't
    m.querySelector('.menu-pop').addEventListener('click', e => {
      if (e.target.closest('.mi') && !e.target.closest('.menu-panel .prow')) setTimeout(closeMenus, 0);
    });
  }
  document.addEventListener('pointerdown', e => { if (!e.target.closest('.menu')) closeMenus(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeMenus(); });
}
