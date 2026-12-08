# Color Library

Pick colors from your images and keep them as named palettes. Runs in the browser as a single HTML file,
or as a native, sandboxed Mac app.

- Click an image to pick a color; dots mark where each color came from and can be dragged
- Several named palettes per image; reorder colors and palettes by dragging
- A gallery with groups and tags; pinch and scroll zoom; resizing and PNG export
- Unlimited undo, autosave, light and dark appearance
- Storage in the browser or app, or in a working folder on disk
- Export and import `.icpal` files, or copy the whole library as text

## Run it

**Browser:** open `color-picker.html` in Chrome or Edge (the working-folder option needs the File System Access API).

**Mac app (native):**

```bash
./native/build.sh
open "dist/native/Color Library.app"
```

**Mac app (Chrome launcher, older):** `./build-mac-app.sh` makes `dist/Color Library.zip`.

## Layout

| Path | What it is |
|---|---|
| `color-picker.html` | The whole app: UI, storage, undo, import/export |
| `native/main.swift` | WKWebView host, custom `colorlibrary://` scheme, panels, downloads |
| `native/Bridge.swift`, `native/native-fs.js` | Folder and save-file access for the page, through security-scoped bookmarks |
| `native/add-csp.py` | Build step: strict Content-Security-Policy for the app's copy of the page |
| `native/Menus.swift` | The Mac menu bar, wired to `window.__app` |
| `native/MenuSelfTest.swift` | `--selftest-menus`: drives the real menus and checks the page |
| `native/Screenshots.swift`, `native/store/` | App Store screenshots, demo library, support and privacy page |
| `APP-STORE.md` | How to sign, package and submit to the Mac App Store |

## Tests

```bash
"dist/native/Color Library.app/Contents/MacOS/ColorLibrary" --selftest          # web features in WKWebView
"dist/native/Color Library.app/Contents/MacOS/ColorLibrary" --selftest-menus    # menu bar end to end
```
