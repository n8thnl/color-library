// Shared setup for the startup-scenario test files.
import { saveFolder } from '../../src/storage/folder.js';
import { halves } from './harness.js';

/** A folder on the origin-private file system holding a one-image library (or `projectText` as its project.json). */
export async function libraryFolder(name, projectText) {
  const root = await navigator.storage.getDirectory();
  await root.removeEntry(name, { recursive: true }).catch(() => {});
  const dir = await root.getDirectoryHandle(name, { create: true });
  const blob = await halves();
  await saveFolder(dir, { images: [{ id: 'f1', name: 'from folder.png', blob, created: 1, origW: 200, origH: 100, w: 200, h: 100, palettes: [], activePal: null, group: null, tags: [] }], current: 'f1', groups: [] }, new Map());
  if (projectText != null) {
    const w = await (await dir.getFileHandle('project.json')).createWritable(); await w.write(projectText); await w.close();
  }
  return dir;
}
