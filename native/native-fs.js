// Injected by the native Mac app only. Provides the small part of Chrome's File System Access API
// that the page uses (showDirectoryPicker, showSaveFilePicker, file/folder handles),
// backed by NativeBridge in Bridge.swift. The page itself stays the same in Chrome and in the app.
(() => {
  const bridge = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.native;
  if (!bridge) return;
  // the page hides its own menus; the Mac menu bar has them (at document start there may be no <html> yet)
  const markNative = () => document.documentElement.classList.add('native');
  if (document.documentElement) markNative(); else document.addEventListener('readystatechange', markNative, { once: true });

  const call = msg => bridge.postMessage(msg).catch(e => {
    const m = String((e && e.message) || e), i = m.indexOf(':');
    const name = i > 0 && /^[A-Za-z]+Error$/.test(m.slice(0, i)) ? m.slice(0, i) : 'Error';
    throw new DOMException(i > 0 ? m.slice(i + 1).trim() : m, name);
  });
  const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif',
    svg: 'image/svg+xml', avif: 'image/avif', bmp: 'image/bmp', heic: 'image/heic', json: 'application/json',
    icpal: 'application/json', txt: 'text/plain' };
  async function toB64(data) {
    const u8 = new Uint8Array(await (data instanceof Blob ? data : new Blob([data])).arrayBuffer());
    let s = '';
    for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
    return btoa(s);
  }
  function fromB64(b64) {
    const bin = atob(b64), u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return u8;
  }
  // An entry name, as Chrome checks it: no path separators, not "." or ".." (Bridge.swift checks paths too)
  const entry = n => {
    n = String(n);
    if (!n || n === '.' || n === '..' || /[/\\\0]/.test(n)) throw new TypeError(`Name is not allowed: ${n}`);
    return n;
  };
  const join = (a, b) => (a ? a + '/' + entry(b) : entry(b));
  // Collects write() calls and sends the whole file on close(), like a real FileSystemWritableFileStream.
  function writable(send) {
    const parts = [];
    return { write: async d => { parts.push(d && d.type === 'write' ? d.data : d); }, close: async () => { await send(await toB64(new Blob(parts))); } };
  }
  function fileHandle(folder, path, name) {
    return {
      kind: 'file', name,
      getFile: async () => {
        const r = await call({ op: 'read', id: folder.id, path });
        const ext = name.split('.').pop().toLowerCase();
        return new File([fromB64(r.data)], name, { type: MIME[ext] || '', lastModified: r.mtime || Date.now() });
      },
      createWritable: async () => writable(b64 => call({ op: 'write', id: folder.id, path, data: b64 })),
    };
  }
  function dirHandle(folder, path) {
    return {
      kind: 'directory', name: path ? path.split('/').pop() : folder.name,
      // what the page stores to reopen this folder next launch (handles themselves can't be stored)
      __native: path ? undefined : { kind: 'nativeDir', id: folder.id, name: folder.name },
      getFileHandle: async (n, o = {}) => {
        const p = join(path, n);
        if (!o.create) await call({ op: 'stat', id: folder.id, path: p, expect: 'file' });
        return fileHandle(folder, p, n);
      },
      getDirectoryHandle: async (n, o = {}) => {
        const p = join(path, n);
        await call({ op: o.create ? 'mkdir' : 'stat', id: folder.id, path: p, expect: 'dir' });
        return dirHandle(folder, p);
      },
      removeEntry: async n => { await call({ op: 'remove', id: folder.id, path: join(path, n) }); },
      queryPermission: async () => 'granted',
      requestPermission: async () => 'granted',
    };
  }

  window.showDirectoryPicker = async () => dirHandle(await call({ op: 'pickFolder' }), '');
  window.showSaveFilePicker = async (opts = {}) => {
    const r = await call({ op: 'pickSaveFile', name: opts.suggestedName || 'Untitled' });
    return { kind: 'file', name: r.name, createWritable: async () => writable(b64 => call({ op: 'writeSaveFile', token: r.token, data: b64 })) };
  };
  window.__nativeFS = {
    restoreDir: async saved => dirHandle(await call({ op: 'restoreFolder', id: saved.id }), ''),
    debugFolder: async () => dirHandle(await call({ op: 'debugFolder' }), ''),   // self-test only
  };
})();
