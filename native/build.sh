#!/bin/bash
# Builds the native, sandboxed "Color Library.app" into dist/native/ (App Store builds: dist/appstore/,
# so a store build never replaces the copy you run and test).
#   ./native/build.sh            build, signed ad-hoc (enough to run and test on this Mac)
#   SIGN=dev ./native/build.sh   sign with your Apple Development certificate (macOS may ask for keychain access)
#   BUNDLE_ID=com.you.app ./native/build.sh
#   MAS=1 ./native/build.sh      Mac App Store build: signs with your Apple Distribution certificate, embeds
#                                native/ColorLibrary.provisionprofile and makes a signed .pkg for Transporter.
#                                VERSION=1.1 BUILD=2 MAS=1 ./native/build.sh for later releases (BUILD must go up).
set -euo pipefail
cd "$(dirname "$0")/.."

APP_NAME="Color Library"
BUNDLE_ID="${BUNDLE_ID:-com.n8thnl.colorlibrary}"   # must match your App Store Connect record
VERSION="${VERSION:-1.0}"
BUILD="${BUILD:-1}"
OUT="dist/native"; [ "${MAS:-}" = "1" ] && OUT="dist/appstore"
APP="$OUT/$APP_NAME.app"

rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources/web" "$OUT/obj"

# Page (built with its Content-Security-Policy, which blocks injected script and stops data leaving)
node scripts/build.mjs
cp dist/color-picker.html "$APP/Contents/Resources/web/index.html"
cp native/native-fs.js "$APP/Contents/Resources/web/native-fs.js"
cp native/PrivacyInfo.xcprivacy "$APP/Contents/Resources/PrivacyInfo.xcprivacy"

# Icon: rendered from native/icon.svg by `npm run icon`
cp native/AppIcon.icns "$APP/Contents/Resources/AppIcon.icns"

# Compile a universal binary (Apple silicon + Intel)
FLAGS=()
[ "${MAS:-}" = "1" ] && FLAGS=(-D APPSTORE)   # store builds leave out the self-test / screenshot modes
for arch in arm64 x86_64; do
  swiftc -O ${FLAGS[@]+"${FLAGS[@]}"} -target "$arch-apple-macos12.0" -framework Cocoa -framework WebKit \
    native/main.swift native/Bridge.swift native/Paths.swift native/Menus.swift native/MenuSelfTest.swift native/Screenshots.swift -o "$OUT/obj/ColorLibrary-$arch"
done
lipo -create "$OUT/obj/ColorLibrary-arm64" "$OUT/obj/ColorLibrary-x86_64" -output "$APP/Contents/MacOS/ColorLibrary"

cat > "$APP/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>$APP_NAME</string>
  <key>CFBundleDisplayName</key><string>$APP_NAME</string>
  <key>CFBundleIdentifier</key><string>$BUNDLE_ID</string>
  <key>CFBundleShortVersionString</key><string>$VERSION</string>
  <key>CFBundleVersion</key><string>$BUILD</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleExecutable</key><string>ColorLibrary</string>
  <key>CFBundleIconFile</key><string>AppIcon</string>
  <key>LSMinimumSystemVersion</key><string>12.0</string>
  <key>LSApplicationCategoryType</key><string>public.app-category.graphics-design</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>NSPrincipalClass</key><string>NSApplication</string>
  <key>NSHumanReadableCopyright</key><string>© $(date +%Y) n8thnl</string>
  <key>ITSAppUsesNonExemptEncryption</key><false/>
</dict>
</plist>
PLIST

ENT="native/ColorLibrary.entitlements"

# No extended attributes in the bundle: App Store Connect rejects any file still carrying
# com.apple.quarantine (e.g. a profile from ~/Downloads), and codesign dislikes Finder info.
xattr_clean() { xattr -cr "$APP"; }

if [ "${MAS:-}" = "1" ]; then
  # --- Mac App Store ---
  PROFILE="${PROFILE:-native/ColorLibrary.provisionprofile}"
  [ -f "$PROFILE" ] || { echo "Missing $PROFILE: download your Mac App Store profile (see docs/app-store.md) and save it there."; exit 1; }
  security cms -D -i "$PROFILE" > "$OUT/obj/profile.plist"
  TEAM="$(/usr/libexec/PlistBuddy -c 'Print :TeamIdentifier:0' "$OUT/obj/profile.plist")"
  PROFILE_APPID="$(/usr/libexec/PlistBuddy -c 'Print :Entitlements:com.apple.application-identifier' "$OUT/obj/profile.plist")"
  [ "$PROFILE_APPID" = "$TEAM.$BUNDLE_ID" ] || { echo "Profile is for $PROFILE_APPID, expected $TEAM.$BUNDLE_ID"; exit 1; }
  cp "$PROFILE" "$APP/Contents/embedded.provisionprofile"
  # The sandbox entitlements plus the app and team identifiers the store requires
  ENT="$OUT/obj/store.entitlements"
  cp native/ColorLibrary.entitlements "$ENT"
  /usr/libexec/PlistBuddy -c "Add :com.apple.application-identifier string $TEAM.$BUNDLE_ID" \
                          -c "Add :com.apple.developer.team-identifier string $TEAM" "$ENT"
  find_id() { security find-identity -v ${2:-} | sed -n "s/.*\"\($1[^\"]*($TEAM)\)\".*/\1/p" | head -1; }
  APP_ID="$(find_id 'Apple Distribution:' '-p codesigning')"
  [ -n "$APP_ID" ] || APP_ID="$(find_id '3rd Party Mac Developer Application:' '-p codesigning')"
  PKG_ID="$(find_id 'Mac Installer Distribution:')"
  [ -n "$PKG_ID" ] || PKG_ID="$(find_id '3rd Party Mac Developer Installer:')"
  [ -n "$APP_ID" ] || { echo "No Apple Distribution certificate for team $TEAM in the keychain (see docs/app-store.md)."; exit 1; }
  [ -n "$PKG_ID" ] || { echo "No Mac Installer Distribution certificate for team $TEAM in the keychain (see docs/app-store.md)."; exit 1; }
  xattr_clean
  codesign --force --options runtime --entitlements "$ENT" --sign "$APP_ID" "$APP"
  codesign --verify --strict "$APP"
  PKG="$OUT/ColorLibrary-$VERSION-$BUILD.pkg"
  if [ -n "$(xattr -lr "$APP")" ]; then echo "Extended attributes left in the app:"; xattr -lr "$APP"; exit 1; fi
  productbuild --component "$APP" /Applications --sign "$PKG_ID" "$PKG"
  pkgutil --check-signature "$PKG" | head -3
  echo "Built: $PKG  (upload it with Transporter)"
  exit 0
fi

# Dev builds carry the demo library for --screenshots (see native/store/screenshots.sh)
[ -f native/store/demo.icpal ] && cp native/store/demo.icpal "$APP/Contents/Resources/demo.icpal"

# Sign: Apple Development identity if present (ad-hoc otherwise), sandbox entitlements, hardened runtime
IDENTITY=""
if [ "${SIGN:-}" = "dev" ]; then
  IDENTITY="$(security find-identity -v -p codesigning | sed -n 's/.*"\(Apple Development:[^"]*\)".*/\1/p' | head -1)"
fi
xattr_clean
codesign --force --options runtime --timestamp=none --entitlements "$ENT" \
  --sign "${IDENTITY:--}" "$APP"
codesign --verify --strict "$APP"
echo "Built: $APP  (signed: ${IDENTITY:-ad-hoc})"
