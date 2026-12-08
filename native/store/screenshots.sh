#!/bin/bash
# Makes the App Store screenshots into native/store/screenshots/ (2880×1800 on a Retina Mac).
set -euo pipefail
cd "$(dirname "$0")/../.."
[ -f native/store/demo.icpal ] || python3 native/store/make-demo.py
./native/build.sh >/dev/null
OUT="$("dist/native/Color Library.app/Contents/MacOS/ColorLibrary" --screenshots 2>/dev/null | tee /dev/stderr | sed -n 's/^SCREENSHOTS //p')"
rm -rf native/store/screenshots && mkdir -p native/store/screenshots
cp "$OUT"/*.png native/store/screenshots/
ls -1 native/store/screenshots
