# Putting Color Library on the Mac App Store

The app itself is ready: sandboxed, privacy manifest included, export-compliance key set, icon at every size,
and screenshots made. What's left needs your Apple Developer account, so it's yours to do.

Bundle ID: `com.n8thnl.colorlibrary` · Team ID: `94SG4R6K2K`
(If you change the bundle ID, build with `BUNDLE_ID=… MAS=1 ./native/build.sh`.)

## 1. One-time setup (about 20 minutes)

1. **Register the App ID.** [developer.apple.com → Identifiers](https://developer.apple.com/account/resources/identifiers/list) → **+** → *App IDs* → *App*.
   Description "Color Library", Bundle ID *Explicit* `com.n8thnl.colorlibrary`. No capabilities needed.
2. **Create the two certificates.** Easiest in Xcode: *Xcode → Settings → Accounts* → your team → *Manage Certificates…* → **+**:
   - **Apple Distribution** (signs the app)
   - **Mac Installer Distribution** (signs the .pkg)

   This puts them in your keychain. Check with `security find-identity -v`.
3. **Make the provisioning profile.** [Profiles](https://developer.apple.com/account/resources/profiles/list) → **+** → *Distribution → Mac App Store Connect* →
   choose the App ID, then the Apple Distribution certificate → name it "Color Library App Store" → **Download**.
   Save it as **`native/ColorLibrary.provisionprofile`**.
4. **Create the app record.** [App Store Connect → Apps](https://appstoreconnect.apple.com/apps) → **+** → *New App*:
   platform macOS, name "Color Library" (if it's taken, see the alternatives below), primary language, the bundle ID above, SKU `colorlibrary`.
5. **Install Transporter** (free, from the Mac App Store) and sign in with your developer Apple ID.

## 2. Each release

```bash
VERSION=1.0 BUILD=3 MAS=1 ./native/build.sh   # raise BUILD for every upload
```

This builds `dist/appstore/ColorLibrary-1.0-1.pkg`, signed and ready to upload (store builds go to `dist/appstore/`, so they never replace the copy in `dist/native/` you run locally). Drag it into Transporter → **Deliver**.
After 10–30 minutes of processing, the build appears in App Store Connect. `BUILD` must go up with every upload,
even for the same version.

A store-signed app won't launch on your own Mac outside the store. To try the exact build, add it to
**TestFlight** (App Store Connect → TestFlight) and install it with the TestFlight app. For everyday local
testing, use `./native/build.sh` (ad-hoc) or `SIGN=dev ./native/build.sh`.

## 3. The listing (App Store Connect → your app → macOS App)

| Field | What to put |
|---|---|
| Screenshots | `native/store/screenshots/*.png` (2880×1800). Regenerate with `./native/store/screenshots.sh` |
| Category | Graphics & Design (secondary: Productivity) |
| Price | Your call (Pricing and Availability) |
| App Privacy | **Data Not Collected**. Nothing leaves the Mac. |
| Privacy Policy URL | https://gist.github.com/n8thnl/2d6d34bbae6adef3a262e266a11e9f4d#privacy-policy |
| Support URL | https://gist.github.com/n8thnl/2d6d34bbae6adef3a262e266a11e9f4d#support |
| Age rating | Answer "None" to everything → 4+ |
| Encryption | Already answered in the app (`ITSAppUsesNonExemptEncryption = NO`) |
| Review notes | See *App Review notes* below. Untick "Sign-in required". |

### App Review notes

```
No account or sign-in is needed. Everything is stored locally on the Mac.

To try it: the app opens with a sample image. Click anywhere on the image to add a color to the palette on the right; a dot marks where each color came from. Drag a dot to move it, right-click it to remove it, and hover a swatch to see it large. File > Add Images (Cmd-O) opens your own images, or drag image files onto the window.

Native macOS features: full menu bar with keyboard shortcuts, native open and save panels, full screen, light and dark appearance, and optional storage in a folder the user picks (File > Save to a Folder on Disk...), kept with an app-scoped security bookmark.

Entitlements: user-selected read-write files, app-scoped bookmarks, and network client. The app makes no network requests; the network client entitlement is only there because WebKit's web content process needs it to start in the sandbox. The page runs under a Content Security Policy that only allows loading its own bundled files.

Privacy: no data is collected, no analytics, no ads, no tracking.
```

### Draft listing text

Aimed at painters working from reference photos. Promotional text can change any time; subtitle and keywords only with a new version.

**Name:** Color Library
(Alternatives if the name is taken: *Color Library – Palettes*, *Palette Library*, *Color Library: Pick & Save*)

**Subtitle (30 max):** Palettes from reference photos

**Promotional text (170 max):**
Pull colors from your reference photos, keep a palette for every painting, and see any color large on screen while you mix. All on your Mac, no account needed.

**Description:**
Color Library is a home for the colors in your reference photos.

Open a reference and click to pick colors. Each one stays pinned to the spot it came from, so you always know which shadow or highlight it belongs to, and you can drag a pin to fine-tune it. Keep as many palettes per image as you like: one for the sky, one for the skin tones, one for the final painting.

Mixing a color? Hover any swatch to see it large, then hold your brush or palette knife up to the screen and compare.

• Pick colors from any photo, averaged over 1, 3×3, 5×5 or 9×9 pixels to smooth out noise
• Multiple named palettes per image, with pins on the picture showing where every color came from
• Hover a swatch for a large preview; hold Option to see the photo under the pins
• A gallery for all your references, with groups (one per project or series), tags and renaming
• Show colors as HEX alone, or with RGB or HSL values
• Resize images and save them as PNG
• Unlimited undo, autosave, and light and dark appearance
• A built-in controls guide whenever you need a reminder
• Keep your library in the app or in a folder of your choice
• Share with a single .icpal file, or copy palettes as HEX, CSS, JSON or rgb() for digital work

Your photos and palettes never leave your Mac. No account, no tracking.

**Keywords (100 max):**
`painting,painter,artist,mixing,acrylic,oil,watercolor,gouache,eyedropper,color picker,swatch,colour`

### The support and privacy page

A secret GitHub Gist (anyone with the link can view it, no sign-in): https://gist.github.com/n8thnl/2d6d34bbae6adef3a262e266a11e9f4d. Edit it with `gh gist edit 2d6d34bbae6adef3a262e266a11e9f4d`; the URL stays the same. `native/store/site/` is an older HTML version that isn't published.

### Privacy policy draft (the page has the full version)

> **Color Library Privacy Policy**
> Color Library does not collect, store or share any personal data. Images, palettes and settings stay on
> your Mac, in the app's own storage or in a folder you choose. The app makes no network requests, has no
> analytics or advertising, and has no accounts. Contact: n8thnl@protonmail.com.

## 4. Submit

Choose the processed build under *Build*, fill in the fields above, then **Add for Review → Submit**.
Review usually takes 1–3 days. Common first-time rejections, and how this app already handles them:
- *Sandbox / entitlements*: only user-selected files, app-scoped bookmarks, and network client (needed by WebKit).
- *Privacy manifest*: `PrivacyInfo.xcprivacy` declares UserDefaults (CA92.1) and file dates (3B52.1).
- *"Web wrapper" (guideline 4.2)*: the app has a native menu bar, keyboard shortcuts, native open/save panels
  and folder access. Mention these in the review notes if a reviewer raises it.

## Files

- `native/build.sh`: builds the app. `MAS=1` makes the store .pkg
- `native/PrivacyInfo.xcprivacy`: the privacy manifest
- `native/store/make-demo.py`: makes the demo pictures and palettes used for screenshots
- `native/store/screenshots.sh`: makes the screenshots (dev builds only; the store build doesn't include the demo)
