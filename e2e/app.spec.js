// The page as a whole: it runs from a file, loads nothing from elsewhere, and its CSP stops injected script.
import { test, expect } from '@playwright/test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { openWithHalves, clickImage, colorRows, RED, hexOf } from './helpers.js';

const built = !process.env.APP_DIR;   // the CSP is added by the build
const distFile = fileURLToPath(new URL('../dist/color-picker.html', import.meta.url));

test('the built page runs straight from disk', async ({ page }) => {
  test.skip(!built, 'needs the build');
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(pathToFileURL(distFile).href);
  await expect(page.locator('.thumb')).toHaveCount(1);
  await expect(page.locator('.thumb .name')).toHaveValue('Sample sunset.png');
  expect(errors).toEqual([]);
});

test('nothing is fetched from anywhere but the page itself', async ({ page }) => {
  const outside = [];
  page.on('request', r => { const u = new URL(r.url()); if (!['blob:', 'data:'].includes(u.protocol) && u.hostname !== 'localhost') outside.push(r.url()); });
  await openWithHalves(page);
  await clickImage(page, 0.25, 0.5);
  await expect(colorRows(page)).toHaveCount(1);
  expect(outside).toEqual([]);
});

test('the Content-Security-Policy blocks script that gets into the page', async ({ page }) => {
  test.skip(!built, 'needs the build');
  await openWithHalves(page);
  const result = await page.evaluate(async () => {
    const blocked = [];
    document.addEventListener('securitypolicyviolation', e => blocked.push(e.effectiveDirective));
    document.body.insertAdjacentHTML('beforeend', '<img src="data:," onerror="window.__xss = 1"><img src="https://example.com/x.png">');
    const s = document.createElement('script'); s.textContent = 'window.__xss = 2'; document.body.append(s);
    await new Promise(r => setTimeout(r, 300));
    return { xss: window.__xss, blocked };
  });
  expect(result.xss).toBeUndefined();
  expect(result.blocked).toEqual(expect.arrayContaining(['script-src-attr', 'script-src-elem', 'img-src']));
});

test('the page keeps working under its CSP (no blocked resources of its own)', async ({ page }) => {
  const blocked = [];
  await page.exposeFunction('__blocked', d => blocked.push(d));
  await page.addInitScript(() => document.addEventListener('securitypolicyviolation', e => window.__blocked(e.effectiveDirective + ' ' + e.blockedURI)));
  await openWithHalves(page);
  await clickImage(page, 0.25, 0.5);
  await expect(page.locator('#list .hex')).toHaveText([hexOf(RED)]);
  expect(blocked).toEqual([]);
});
