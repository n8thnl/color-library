// Startup with a remembered folder that needs permission again: Reconnect asks for it.
import { it, expect, vi } from 'vitest';
import { boot, $, until, toastText } from './harness.js';
import { libraryFolder } from './startup.js';
import { metaSet } from '../../src/storage/idb.js';
import { S } from '../../src/app/state.js';

it('asks to reconnect, and opens the folder once allowed', async () => {
  vi.spyOn(FileSystemHandle.prototype, 'queryPermission').mockRejectedValue(new Error('unsupported'));
  const ask = vi.spyOn(FileSystemHandle.prototype, 'requestPermission');
  await boot({ before: async () => metaSet('dir', await libraryFolder('boot-reconnect')), wait: () => $('#reconnect') });
  expect($('#empty').textContent).toMatch(/Working folder boot-reconnect needs permission again/);
  expect($('#empty b').textContent).toBe('boot-reconnect');
  expect(S.current).toBeNull();
  ask.mockResolvedValueOnce('denied');
  $('#reconnect').click();
  await until(() => ask.mock.calls.length === 1);
  expect(S.current).toBeNull();
  ask.mockRejectedValueOnce(new Error('No user gesture'));
  $('#reconnect').click();
  await until(() => toastText() === 'No user gesture');
  ask.mockResolvedValueOnce('granted');
  $('#reconnect').click();
  await until(() => S.current?.name === 'from folder.png');
});
