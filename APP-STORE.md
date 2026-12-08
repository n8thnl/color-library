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
| Privacy Policy URL | https://claude.ai/artifact/5memqqtxpTtDSp7KbZMgmA#privacy (share it publicly first; see below) |
| Support URL | https://claude.ai/artifact/5memqqtxpTtDSp7KbZMgmA#support (needs a contact line before you submit) |
| Age rating | Answer "None" to everything → 4+ |
| Encryption | Already answered in the app (`ITSAppUsesNonExemptEncryption = NO`) |
| Review notes | "Everything is stored locally. Optional: File ▸ Save to a Folder on Disk… uses the standard folder picker (security-scoped bookmark). No account or sign-in." |

### Draft listing text

**Name:** Color Library
(Alternatives if the name is taken: *Color Library – Palettes*, *Palette Library*, *Color Library: Pick & Save*)

**Subtitle (30 max):** Build palettes from your images

**Promotional text (170 max):**
Pick colors straight from your photos, keep them as named palettes, and organize everything with groups and tags. All on your Mac, no account needed.

**Description:**
Color Library turns your images into palettes you can keep.

Click anywhere on a picture to pick a color. Each color stays pinned to the spot it came from, so you can see exactly where it lives and drag it to fine-tune. Give an image as many palettes as you like, name them, and reorder colors and palettes by dragging.

• Pick colors from any image, averaged over 1, 3×3, 5×5 or 9×9 pixels
• Multiple named palettes per image, with dots on the picture showing every pick
• A gallery for all your images, with groups and tags to find things fast
• Copy colors as HEX, CSS variables, JSON or rgb()
• Resize images and save them as PNG
• Unlimited undo, autosave, and light and dark appearance
• Keep your library in the app or in a folder of your choice
• Share with a single .icpal file, or copy the whole library as text

Your images and palettes never leave your Mac. No account, no tracking.

**Keywords (100 max):**
`palette,color picker,eyedropper,swatch,hex,design,colour,scheme,photo,artist,theme,inspiration`

### The support and privacy page

Source: `native/store/site/`. It's private until you open it on claude.ai and share it with **anyone with the link**; Apple's reviewers must be able to open it without signing in.

### Privacy policy draft (the page has the full version)

> **Color Library Privacy Policy**
> Color Library does not collect, store or share any personal data. Images, palettes and settings stay on
> your Mac, in the app's own storage or in a folder you choose. The app makes no network requests, has no
> analytics or advertising, and has no accounts. Contact: <your email>.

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
