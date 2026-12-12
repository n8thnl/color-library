// A working folder on disk, through the File System Access API (or native-fs.js in the Mac app):
//   project.json   the library: { app, version: 1, current, groups, images: [{ …record, file: "images/<id>.<ext>" }] }
//   images/        each image's original file, written once
import { cleanGroups, cleanImage } from '../lib/sanitize.js';

const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/svg+xml': 'svg', 'image/avif': 'avif', 'image/bmp': 'bmp' };
export const fileOf = rec => `${rec.id}.${EXT[rec.blob.type] || 'img'}`;

async function writeFile(dir, name, data) {
  const w = await (await dir.getFileHandle(name, { create: true })).createWritable();
  await w.write(data); await w.close();
}

/**
 * Writes the library to the folder. `stored` maps image id → file already written; images not in it are
 * written, files of images no longer in the library are removed. Returns the new map.
 */
export async function saveFolder(dir, { images, current, groups }, stored) {
  const imgDir = await dir.getDirectoryHandle('images', { create: true });
  const live = new Map(images.map(i => [i.id, fileOf(i)]));
  for (const rec of images) if (!stored.has(rec.id)) await writeFile(imgDir, live.get(rec.id), rec.blob);
  const meta = {
    app: 'image-color-picker', version: 1, current: current ? current.id : null, groups,
    images: images.map(({ blob, ...m }) => ({ ...m, file: 'images/' + live.get(m.id) })),
  };
  await writeFile(dir, 'project.json', JSON.stringify(meta, null, 2));
  for (const [id, name] of stored) if (!live.has(id)) { try { await imgDir.removeEntry(name); } catch { /* already gone */ } }
  return live;
}

/**
 * Reads the library in a folder: { recs, current, groups }, or null when it has no project.json.
 * Images whose file is missing are left out and reported through onMissing(file).
 */
export async function loadFolder(dir, onMissing) {
  let meta;
  try { meta = JSON.parse(await (await (await dir.getFileHandle('project.json')).getFile()).text()); }
  catch (e) { if (e.name === 'NotFoundError') return null; throw e; }
  if (!meta || typeof meta !== 'object') throw new Error('project.json doesn’t hold a library');
  // project.json may come from anyone (a shared folder), so keep only known fields, as plain values
  const recs = [];
  for (const m of Array.isArray(meta.images) ? meta.images : []) {
    try {
      const [d, f, more] = String(m.file).split('/');
      if (d !== 'images' || !f || more !== undefined) throw new Error('not an image file of this folder');
      const file = await (await (await dir.getDirectoryHandle(d)).getFileHandle(f)).getFile();
      recs.push({ ...cleanImage(m), blob: file });
    } catch { onMissing(String(m && m.file)); }
  }
  return { recs, current: meta.current == null ? null : String(meta.current), groups: cleanGroups(meta.groups) };
}
