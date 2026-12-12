#!/bin/bash
# Builds "Color Library.app" (and a .zip of it) from the web page (dist/color-picker.html).
# The app opens the page in its own Chrome/Edge/Brave window (app mode, no tabs or address bar),
# which keeps folder saving working. Falls back to the default browser if none is installed.
set -euo pipefail
cd "$(dirname "$0")"

APP_NAME="Color Library"
BUNDLE_ID="local.colorlibrary.app"
VERSION="1.0"
OUT="dist"
APP="$OUT/$APP_NAME.app"

rm -rf "$APP" "$OUT/$APP_NAME.zip"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
node scripts/build.mjs
cp dist/color-picker.html "$APP/Contents/Resources/color-picker.html"

# ---------- launcher ----------
cat > "$APP/Contents/MacOS/ColorLibrary" <<'LAUNCHER'
#!/bin/bash
HERE="$(cd "$(dirname "$0")/../Resources" && pwd)"
PAGE="$HERE/color-picker.html"
# Percent-encode spaces etc. so the file:// URL is valid
URL="file://$(python3 -c 'import sys,urllib.parse;print(urllib.parse.quote(sys.argv[1]))' "$PAGE" 2>/dev/null || echo "${PAGE// /%20}")"

for b in "Google Chrome" "Microsoft Edge" "Brave Browser" "Chromium" "Google Chrome Canary"; do
  for root in "/Applications" "$HOME/Applications"; do
    BIN="$root/$b.app/Contents/MacOS/$b"
    if [ -x "$BIN" ]; then
      # Runs as a separate app-style window; hands off to the browser if it's already open.
      "$BIN" --app="$URL" --window-size=1440,920 >/dev/null 2>&1 &
      exit 0
    fi
  done
done

# No Chromium browser found: open in the default browser (folder saving needs Chrome/Edge).
open "$PAGE"
osascript -e 'display notification "Opened in your default browser. Install Chrome or Edge for folder saving." with title "Color Library"' >/dev/null 2>&1 || true
LAUNCHER
chmod +x "$APP/Contents/MacOS/ColorLibrary"

# ---------- Info.plist ----------
cat > "$APP/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>$APP_NAME</string>
  <key>CFBundleDisplayName</key><string>$APP_NAME</string>
  <key>CFBundleIdentifier</key><string>$BUNDLE_ID</string>
  <key>CFBundleVersion</key><string>$VERSION</string>
  <key>CFBundleShortVersionString</key><string>$VERSION</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleExecutable</key><string>ColorLibrary</string>
  <key>CFBundleIconFile</key><string>AppIcon</string>
  <key>LSMinimumSystemVersion</key><string>10.13</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>CFBundleDocumentTypes</key>
  <array>
    <dict>
      <key>CFBundleTypeName</key><string>Color Library file</string>
      <key>CFBundleTypeExtensions</key><array><string>icpal</string></array>
      <key>CFBundleTypeRole</key><string>Viewer</string>
    </dict>
  </array>
</dict>
</plist>
PLIST

# ---------- icon ----------
cp native/AppIcon.icns "$APP/Contents/Resources/AppIcon.icns"

# Ad-hoc signature so macOS treats the bundle as intact (not notarized).
codesign --force --deep --sign - "$APP" >/dev/null 2>&1 || true

# Zip for transfer (ditto keeps bundle metadata intact)
ditto -c -k --keepParent "$APP" "$OUT/$APP_NAME.zip"
echo "Built: $APP"
echo "Zip:   $OUT/$APP_NAME.zip ($(du -h "$OUT/$APP_NAME.zip" | cut -f1))"
