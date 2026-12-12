// Startup in the Mac app when the remembered folder can't be reopened (moved, deleted): Reconnect picks it again.
import { it, expect } from 'vitest';
import { boot, $, until, toastText } from './harness.js';
import { libraryFolder } from './startup.js';
import { metaSet } from '../../src/storage/idb.js';
import { S } from '../../src/app/state.js';

it('asks for the folder again', async () => {
  let dir;
  await boot({
    before: async () => {
      dir = await libraryFolder('boot-lost');
      await metaSet('dir', { kind: 'nativeDir', name: 'Old folder' });
      window.__nativeFS = { restoreDir: async () => { throw new Error('stale bookmark'); } };
    },
    wait: () => $('#reconnect'),
  });
  expect($('#empty b').textContent).toBe('Old folder');
  window.showDirectoryPicker = async () => dir;
  $('#reconnect').click();
  await until(() => S.current?.name === 'from folder.png');
  expect(toastText()).toBe('Opened “boot-lost”');
});
