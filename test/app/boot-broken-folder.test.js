// Startup with a remembered folder whose library can't be read: it says so, and browser storage is offered.
import { it, expect } from 'vitest';
import { boot, $, until, toastText } from './harness.js';
import { libraryFolder } from './startup.js';
import { metaSet, metaGet } from '../../src/storage/idb.js';
import { S } from '../../src/app/state.js';

it('reports the folder and offers browser storage', async () => {
  await boot({ before: async () => metaSet('dir', await libraryFolder('boot-broken', '{nope')), wait: () => $('#useBrowser2') });
  expect(toastText()).toMatch(/^Could not open folder: /);
  $('#useBrowser2').click();
  await until(() => toastText() === 'Using browser storage');
  expect(await metaGet('dir')).toBeUndefined();
  expect(S.images).toEqual([]);
  expect($('#empty').textContent).toBe('Drop, paste, or add images to get started.');
});
