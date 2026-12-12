// Bytes ↔ base64, and the copyable state string: "ICPAL1:" + base64(gzip(.icpal JSON)).

export const PREFIX = 'ICPAL1:';

export function bytesToB64(u8) {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
}
export function b64ToBytes(b64) {
  const bin = atob(b64), u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return u8;
}
export const b64ToBlob = (b64, type) => new Blob([b64ToBytes(b64)], { type: type || 'image/png' });
export const blobToB64 = b => new Promise((res, rej) => {
  const r = new FileReader();
  r.onload = () => res(String(r.result).split(',')[1]);
  r.onerror = () => rej(r.error);
  r.readAsDataURL(b);
});

/** Whether pasted text is a copied state or .icpal JSON (so a paste imports it instead of typing it). */
export const isStateText = text => text.trimStart().startsWith(PREFIX) || /^\s*\{\s*"format"\s*:\s*"icpal"/.test(text);

export async function encodeState(obj) {
  const gz = new Blob([JSON.stringify(obj)]).stream().pipeThrough(new CompressionStream('gzip'));
  return PREFIX + bytesToB64(new Uint8Array(await new Response(gz).arrayBuffer()));
}
/** The object in a state string, or in plain .icpal JSON. Throws on anything else. */
export async function decodeState(text) {
  text = text.trim();
  if (text.startsWith('{')) return JSON.parse(text);
  if (!text.startsWith(PREFIX)) throw new Error('not a state string');
  const u8 = b64ToBytes(text.slice(PREFIX.length).replace(/\s+/g, ''));
  const json = new Blob([u8]).stream().pipeThrough(new DecompressionStream('gzip'));
  return JSON.parse(await new Response(json).text());
}
