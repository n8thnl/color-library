// Private browsing (or storage turned off): localStorage throws. The app starts, and settings still work for the visit.
// The stubs must be in place before the app's modules load, so everything is imported after them.
import { it, expect, vi } from 'vitest';

for (const m of ['getItem', 'setItem', 'removeItem']) vi.spyOn(Storage.prototype, m).mockImplementation(() => { throw new DOMException('denied', 'SecurityError'); });
Object.defineProperty(navigator, 'storage', { configurable: true, value: { persist: () => { throw new Error('no'); } } });

it('starts and changes settings without storage', async () => {
  const { boot, $ } = await import('./harness.js');
  const { S } = await import('../../src/app/state.js');
  const { setColorInfo } = await import('../../src/app/side.js');
  const { setGuide, applyTheme } = await import('../../src/app/settings.js');
  const { setAutosave } = await import('../../src/app/storage.js');
  await boot();
  expect(S.current.name).toBe('Sample sunset.png');
  expect($('[name=colorinfo][value=rgb]').checked).toBe(true);
  expect($('#autosave').checked).toBe(true);
  expect($('#guide').classList.contains('show')).toBe(false);
  setColorInfo('hsl'); setGuide(true); applyTheme('dark'); setAutosave(false);
  expect($('[name=colorinfo][value=hsl]').checked).toBe(true);
  expect($('#guide').classList.contains('show')).toBe(true);
  expect(document.documentElement.dataset.theme).toBe('dark');
  expect($('#autosave').checked).toBe(false);
});
