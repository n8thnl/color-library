# Security

## Reporting a problem

Please report vulnerabilities privately through GitHub: **Security ▸ Report a vulnerability** on this
repository. Don't open a public issue. Include the steps or file that shows the problem.

## What the app protects against

Color Library has no server, no accounts and no network access, so the risks come from content you open:

| Untrusted input | Where it enters |
|---|---|
| `.icpal` files and pasted state strings | File ▸ Import, paste, drag and drop |
| A working folder's `project.json` and image files | File ▸ Choose working folder (the folder may be shared or downloaded) |
| Image files | Add images, paste, drag and drop |

Protections, from the page outwards:

- **Data is cleaned at the boundary.** Everything read from outside the page goes through `src/lib/sanitize.js`:
  - Only known fields are kept, as plain values: numbers clamped, strings cut to a length, tags normalized.
  - Image data must have an `image/…` type.
  - Working sizes are held to 12000 px a side unless the picture itself is larger, so a file can't make the app allocate a huge canvas.
  - A folder's `project.json` may only name files directly inside its `images/` folder.
- **Text is never markup.** Names, aliases and tags are escaped (`esc` in `src/lib/text.js`) wherever they go into HTML.
- **A Content-Security-Policy is built into the page** (`scripts/build.mjs`):
  - Only the page's own inline scripts run, allowed by hash, so markup that got in anyway can't run script.
  - Nothing can be loaded from or sent to another origin (`default-src 'none'`; images and data only from the page itself, `blob:` and `data:`).
  - No forms, frames, plugins or `<base>`.

  The end-to-end tests check this (`e2e/app.spec.js`), and so does the Mac app's `--selftest`.
- **The Mac app is sandboxed.** It can reach only the folders the user picks, through security-scoped bookmarks. The page reaches files only through `native/Bridge.swift`, which:
  - answers only the app's own page (main frame, `colorlibrary://` origin);
  - keeps every path inside the chosen folder, following symlinks as far as the path exists, so a link planted in a shared folder can't lead out of it (`native/Paths.swift`, tested by `npm run test:native`);
  - lets a Save dialog's choice be written only once.

  The app loads only its own bundled page: links to websites and mail open in the default apps, and other navigations are refused. Web Inspector is turned off in App Store builds.

## Supported versions

Fixes go into the latest release only.
