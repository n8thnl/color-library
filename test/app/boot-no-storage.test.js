// IndexedDB can't be opened (blocked by the browser): the app starts empty-handed and reports failed saves.
import { it, expect, vi } from 'vitest';
import { boot, until, toastText, $ } from './harness.js';
import { S } from '../../src/app/state.js';

it('starts with the sample and says saving failed', async () => {
  await boot({
    before: () => {
      vi.spyOn(indexedDB, 'open').mockImplementation(() => {
        const r = {}; setTimeout(() => { r.error = new DOMException('blocked', 'UnknownError'); r.onerror(); }); return r;
      });
    },
  });
  expect(S.current.name).toBe('Sample sunset.png');
  await until(() => toastText() === 'Save failed: blocked');
  expect($('#status').textContent).toBe('Unsaved');
});
