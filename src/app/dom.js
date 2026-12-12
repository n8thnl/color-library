// Small DOM helpers: element lookup, the toast, and copying text.

export const $ = s => document.querySelector(s);

let toastTimer = 0;
export function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), Math.max(1300, msg.length * 60));
}

// ---------- the native Mac app ----------
// The app's WKWebView provides message handlers: "native" (files, clipboard; see Bridge.swift) and
// "state" (what the menu bar shows; see Menus.swift). In a browser there are none.
export const nativeBridge = () => window.webkit?.messageHandlers?.native;
/** Running inside the Mac app (native-fs.js is loaded). */
export const inApp = () => !!window.__nativeFS;

let menuState, stateTimer = 0;
/** Sets where postState() reads the state from. */
export const setMenuState = fn => { menuState = fn; };
/** Tells the Mac app's menu bar what to enable or check, once per task however often it's called. No-op in a browser. */
export function postState() {
  const h = window.webkit?.messageHandlers?.state;
  if (!h) return;
  clearTimeout(stateTimer);
  stateTimer = setTimeout(() => { try { h.postMessage(menuState()); } catch { /* app is closing */ } }, 0);
}

// ---------- clipboard ----------
// The Mac app writes natively (WebKit refuses without a fresh click, e.g. from a menu command);
// browsers use the Clipboard API, then the old execCommand route.
export async function clipWrite(text) {
  const bridge = nativeBridge();
  if (bridge) { await bridge.postMessage({ op: 'copyText', text }); return; }
  try { await navigator.clipboard.writeText(text); return; } catch { /* try the old way */ }
  const ta = document.createElement('textarea'); ta.value = text; document.body.append(ta); ta.select();
  const ok = document.execCommand('copy'); ta.remove();
  if (!ok) throw new Error('The browser blocked the clipboard');
}
export async function copy(text, label) {
  try { await clipWrite(text); toast('Copied ' + (label || text)); }
  catch (e) { toast('Couldn’t copy: ' + (e.message || e)); }
}
