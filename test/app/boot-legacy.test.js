// First start: a sample image, which gets the single palette that the very first version kept in localStorage.
import { it, expect } from 'vitest';
import { boot, listHexes } from './harness.js';
import { S, activePal } from '../../src/app/state.js';

it('moves the old palette onto the sample image', async () => {
  await boot({ before: () => localStorage.setItem('icp-palette', JSON.stringify([{ r: 1, g: 2, b: 3 }, { r: 255, g: 255, b: 255 }])) });
  expect(S.current.name).toBe('Sample sunset.png');
  expect(S.current).toMatchObject({ origW: 1200, origH: 800 });
  expect(activePal().alias).toBe('Palette 1');
  expect(listHexes()).toEqual(['#010203', '#ffffff']);
  expect(activePal().colors[0]).toMatchObject({ u: null, v: null });
  expect(localStorage.getItem('icp-palette')).toBeNull();
});
