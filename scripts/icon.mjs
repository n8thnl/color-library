// Renders native/icon.svg into native/AppIcon.icns and the support page's icon.png (macOS: needs iconutil).
// Run it after changing the icon: npm run icon. Each size is drawn from the vector, so small sizes stay sharp.
import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const svg = (await readFile(join(root, 'native/icon.svg'))).toString('base64');
const tmp = await mkdtemp(join(tmpdir(), 'icon-'));
const set = join(tmp, 'AppIcon.iconset');
await mkdir(set);

const browser = await chromium.launch();
const page = await browser.newPage();
async function render(px, file) {
  await page.setViewportSize({ width: px, height: px });
  await page.setContent(`<style>*{margin:0}img{display:block}</style>
    <img src="data:image/svg+xml;base64,${svg}" width="${px}" height="${px}">`);
  await page.screenshot({ path: file, omitBackground: true });
}
for (const s of [16, 32, 128, 256, 512]) {
  await render(s, join(set, `icon_${s}x${s}.png`));
  await render(s * 2, join(set, `icon_${s}x${s}@2x.png`));
}
await render(256, join(root, 'native/store/site/icon.png'));
await browser.close();

execFileSync('iconutil', ['-c', 'icns', set, '-o', join(root, 'native/AppIcon.icns')]);
await rm(tmp, { recursive: true });
console.log('Wrote native/AppIcon.icns and native/store/site/icon.png');
