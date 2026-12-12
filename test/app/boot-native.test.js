// Startup in the Mac app with a remembered folder: the app reopens it from what was stored.
import { it, expect } from 'vitest';
import { boot, toastText } from './harness.js';
import { libraryFolder } from './startup.js';
import { metaSet } from '../../src/storage/idb.js';
import { S } from '../../src/app/state.js';

it('reopens the folder through the app', async () => {
  let asked;
  await boot({
    before: async () => {
      const dir = await libraryFolder('boot-native');
      await metaSet('dir', { kind: 'nativeDir', name: 'boot-native', token: 'abc' });
      window.__nativeFS = { restoreDir: async saved => { asked = saved; return dir; } };
    },
  });
  expect(asked).toEqual({ kind: 'nativeDir', name: 'boot-native', token: 'abc' });
  expect(S.current.name).toBe('from folder.png');
  expect(toastText()).toBe('Opened “boot-native”');
});
