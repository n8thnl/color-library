// Startup with a remembered working folder that still has permission: it opens, without images whose files are gone.
import { it, expect } from 'vitest';
import { boot, $ } from './harness.js';
import { libraryFolder } from './startup.js';
import { metaSet } from '../../src/storage/idb.js';
import { S } from '../../src/app/state.js';

it('reopens the working folder', async () => {
  const toasts = [];
  await boot({
    before: async () => {
      const project = { app: 'image-color-picker', version: 1, current: 'f1', groups: [], images: [
        { id: 'f1', name: 'from folder.png', origW: 200, origH: 100, file: 'images/f1.png' },
        { id: 'gone', name: 'gone.png', file: 'images/gone.png' }] };
      await metaSet('dir', await libraryFolder('boot-folder', JSON.stringify(project)));
      new MutationObserver(recs => recs.forEach(r => r.addedNodes.forEach(n => toasts.push(n.textContent))))
        .observe($('#toast'), { childList: true });
    },
  });
  expect(S.images.map(i => i.name)).toEqual(['from folder.png']);
  expect(toasts).toEqual(['Missing images/gone.png', 'Opened “boot-folder”']);
  expect($('#storageInfo').textContent).toBe('Saving to folder “boot-folder”');
});
