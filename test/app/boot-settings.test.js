// A returning visitor: settings saved on an earlier visit apply from the start.
// They must be stored before the app's modules load, so those are imported after.
import { it, expect } from 'vitest';
import './clean.js';

localStorage.setItem('icp-colorinfo', 'hsl');
localStorage.setItem('icp-guide', 'on');
localStorage.setItem('icp-autosave', 'off');

it('starts with the saved settings', async () => {
  const { boot, $ } = await import('./harness.js');
  await boot();
  expect($('[name=colorinfo][value=hsl]').checked).toBe(true);
  expect($('#guide').classList.contains('show')).toBe(true);
  expect($('#guideCb').checked).toBe(true);
  expect($('#autosave').checked).toBe(false);
  expect($('#status').textContent).toBe('Unsaved');   // the sample image waits for Save
});
