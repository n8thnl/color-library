# File formats

Color Library reads and writes these formats. Libraries saved by earlier versions must keep opening, so
any change has to stay compatible: new fields optional, old ones still read.

Values below are in the units the app stores them in:

- **Colors** are `{ id, r, g, b, u, v, hidden?, area? }`. `r`, `g` and `b` are 0–255. `u` and `v` (0–1 across the
  image, or `null` for a color added by hand) are where it was picked. `hidden` leaves its dot off the image.
  `area` is a lasso's outline, `[u0, v0, u1, v1, …]`.
- **Palettes** are `{ id, alias, hidden?, colors }`.
- **Images** are `{ id, name, origW, origH, w, h, created, group, tags, palettes, activePal }`. `origW × origH` is the
  picture's own size and `w × h` the working size colors are read at. `created` is in ms since 1970.
  `group` is a group id or `null`, and `tags` are lower-case strings without `#`.

## `.icpal` (Export ▸ Save file)

The name stands for *image color palette*. A file holds images, their palettes, or both, as JSON:

```json
{
  "format": "icpal", "version": 1, "app": "image-color-picker", "exported": "2026-01-31T12:00:00.000Z",
  "contains": { "images": true, "palettes": true },
  "images": [{
    "id": "…", "name": "Sunset.png", "origW": 1200, "origH": 800, "w": 1200, "h": 800, "created": 1767225600000,
    "tags": ["warm"], "group": "Studies",
    "palettes": [{ "id": "…", "alias": "Sky", "colors": [{ "id": "…", "r": 196, "g": 80, "b": 122, "u": 0.5, "v": 0.2 }] }],
    "activePal": "…",
    "type": "image/png", "data": "<base64 of the image file>"
  }]
}
```

- `group` is the group's **name**: on import it joins a group of that name (matched case-insensitively) or makes one.
- An entry with `data` is a new image. One without `data` adds its palettes to the image with the same `id`,
  or else to the selected image. When the aspect ratios differ (or the entry has none), the dots are dropped
  and the colors kept.
- Imported palettes and colors get new ids, so importing a file twice gives two copies.
- `"Palettes only"` exports leave out `type` and `data`; `"Images only"` exports leave out `palettes` and `activePal`.
- A file with a higher `version` is imported as far as it can be.

Imports are cleaned (`src/lib/sanitize.js`). Unknown fields are dropped and numbers clamped to their ranges.
Names are cut at 300 characters, palette and group names at 200, and tags at 40. Outlines keep 3–2000
points. `type` must be an `image/…` MIME type. The working size is held to 12000 px a side, unless the
picture itself is larger.

## Copied state (Export ▸ Copy as text)

`ICPAL1:` followed by the base64 of the gzipped `.icpal` JSON. Pasting it (⌘V anywhere on the page, or
File ▸ Paste copied state) imports it. Pasting plain `.icpal` JSON also works.

## Working folder

```
project.json      { "app": "image-color-picker", "version": 1, "current": "<image id>", "groups": [{ "id", "name", "collapsed" }],
                    "images": [{ …image fields…, "file": "images/<id>.<ext>" }] }
images/<id>.<ext> each image's original file, written once
```

`project.json` is rewritten on every save. Image files are written when an image is added and removed when
it is deleted. A folder may be shared or come from someone else, so `project.json` is cleaned like an
import, and `file` must name a file directly inside `images/`.

## Browser storage

IndexedDB database `image-color-picker`, version 2:

| Store | Key | Value |
|---|---|---|
| `images` | `id` (keyPath) | An image record, with its file as `bytes` (ArrayBuffer) and `type`. Older records hold a `blob` instead; they're rewritten on the next save. |
| `meta` | `"groups"` | The gallery's groups |
| `meta` | `"dir"` | The working folder: a `FileSystemDirectoryHandle`, or in the Mac app `{ kind: "nativeDir", id, name }` |

`localStorage`:

| Key | Values |
|---|---|
| `icp-theme` | `system`, `light`, `dark` |
| `icp-autosave` | `on`, `off` |
| `icp-colorinfo` | `none`, `rgb`, `hsl`: the line under each hex |
| `icp-guide` | `on`, `off`: the controls guide |
| `icp-palette` | The very first version's single palette, `[{ r, g, b }]`. It moves onto the sample image on first start, then is removed. |

## The Mac app's bridge

`native/native-fs.js` gives the page the File System Access calls it uses (`showDirectoryPicker`,
`showSaveFilePicker`, file and folder handles) over the `native` message handler in `native/Bridge.swift`.
Messages are `{ op, … }` and replies are values, or errors written `"<Name>Error: message"`, which become
`DOMException`s. The menu bar runs page commands through `window.__app.run(name, arg)` (see
`src/app/controls.js`). The page reports what to enable and check through the `state` handler.
