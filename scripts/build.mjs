// Builds dist/color-picker.html: the whole app in one file that runs from disk, a web server or the Mac app.
// src/index.html's stylesheet link and module script are replaced by their inlined contents, and a strict
// Content-Security-Policy is added: only the page's own inline scripts run (allowed by hash), and the page
// can't load or send anything from elsewhere, so markup that got in somehow can't run script or leak data.
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const src = new URL('../src/', import.meta.url), out = new URL('../dist/color-picker.html', import.meta.url);

const { outputFiles: [bundle] } = await build({
  entryPoints: [new URL('main.js', src).pathname], bundle: true, write: false,
  format: 'iife', target: 'es2022', charset: 'utf8', legalComments: 'none',
});
const js = bundle.text, css = await readFile(new URL('styles.css', src), 'utf8');
if (/<\/script/i.test(js) || /<\/style/i.test(css)) throw new Error('inlined code would close its tag early');

let html = await readFile(new URL('index.html', src), 'utf8');
const swap = (from, to) => {
  if (!html.includes(from)) throw new Error(`index.html has no ${from}`);
  html = html.replace(from, () => to);
};
swap('<link rel="stylesheet" href="styles.css">', `<style>\n${css}</style>`);
swap('<script type="module" src="main.js"></script>', `<script>\n${js}</script>`);

const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
if (/<script\s[^>]*src=/i.test(html)) throw new Error('expected only inline scripts');
const hash = s => `'sha256-${createHash('sha256').update(s).digest('base64')}'`;
const policy = [
  "default-src 'none'",
  `script-src ${scripts.map(hash).join(' ')}`,
  "style-src 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "connect-src 'self' blob: data:",
  "font-src 'self' data:",
  "base-uri 'none'", "form-action 'none'", "frame-src 'none'", "object-src 'none'",
].join('; ');
swap('<meta charset="utf-8">', `<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="${policy}">`);

await mkdir(new URL('.', out), { recursive: true });
await writeFile(out, html);
console.log(`Built dist/color-picker.html (${Math.round(html.length / 1024)} KB, ${scripts.length} scripts allowed by hash)`);
