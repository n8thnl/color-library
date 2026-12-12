# Color Library

Pick colors from your images and keep them as named palettes. It runs in the browser as one self-contained
HTML file, or as a native, sandboxed Mac app.

- Click an image to pick a color, or drag a lasso to average an area; dots mark where each color came from and can be dragged
- Several named palettes per image; reorder colors and palettes by dragging
- A gallery with groups and tags; pinch and scroll zoom; resizing and PNG export
- Unlimited undo, autosave, light and dark appearance
- Storage in the browser or app, or in a working folder on disk
- Export and import `.icpal` files, or copy the whole library as text to paste elsewhere

Nothing leaves your machine: the page loads no outside resources and makes no network requests.

## Run it

```bash
npm ci
npm run build          # → dist/color-picker.html
```

Open `dist/color-picker.html` in a browser. Everything works from disk; saving to a working folder needs
Chrome or Edge (the File System Access API).

**Mac app** (needs Xcode's command line tools):

```bash
./native/build.sh
open "dist/native/Color Library.app"
```

`docs/app-store.md` covers signing and submitting to the Mac App Store. `./build-mac-app.sh` makes an
older kind of app that opens the page in Chrome's app mode.

## Develop

```bash
npm run dev            # serves src/ unbundled at http://localhost:8765
```

Edit `src/` and reload; there is no build step while developing. Requires Node 20 or later.

| Path | What it is |
|---|---|
| `src/index.html`, `src/styles.css` | The page's markup and styles |
| `src/main.js` | Wires the UI modules to the page and opens the library |
| `src/lib/` | Pure logic: colors, geometry, sanitizing outside data, encoding, undo history, pixel sampling |
| `src/storage/` | IndexedDB and working-folder formats |
| `src/app/` | The UI, one module per area: `viewer` (drawing, zoom), `pointer` (gestures), `overlay` (dots and outlines), `side` (palettes), `gallery`, `io` (import/export/paste), `storage` (autosave, folders), `history` (undo), `controls` (shortcuts, menu actions), `settings` (menus, theme) |
| `scripts/build.mjs` | Bundles `src/` into `dist/color-picker.html` and adds its Content-Security-Policy |
| `native/` | The Mac app: WKWebView host (`main.swift`), file access for the page (`Bridge.swift`, `Paths.swift`, `native-fs.js`), menu bar (`Menus.swift`), icon (`icon.svg`; `npm run icon` renders `AppIcon.icns` from it) |
| `test/` | Unit tests (Vitest, in Chromium) |
| `e2e/` | End-to-end tests (Playwright) against the built page |

The UI modules share one state object, `S` in `src/app/state.js` (the images, groups and what is selected),
and call each other's render functions directly; there is no framework. Data from outside the running page
(imported files, pasted text, a working folder's `project.json`) always passes through `src/lib/sanitize.js`.
The formats are described in [docs/file-formats.md](docs/file-formats.md).

## Test

```bash
npm test                 # unit tests
npm run test:coverage    # …with coverage, which must stay at 100% of src/
npm run test:e2e         # builds, then runs the end-to-end tests
npx playwright install chromium   # once, if the browser is missing
```

`APP_DIR=src npx playwright test` runs the end-to-end tests against the unbundled source instead.

The Mac app has its own checks:

```bash
npm run test:native      # path containment for the file bridge
APP="dist/native/Color Library.app/Contents/MacOS/ColorLibrary"
"$APP" --selftest        # web features, storage and CSP inside WKWebView
"$APP" --selftest-menus  # every menu command, end to end
```

`--selftest-folder` switches the dev app to a test folder; run `"$APP" --reset-folder` afterwards.

## Security

See [SECURITY.md](SECURITY.md) for what the app protects against and how to report a problem.

## License

[Apache License 2.0](LICENSE)
