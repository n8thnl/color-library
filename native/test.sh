#!/bin/bash
# Unit tests for the native code that doesn't need the app (macOS, Xcode command line tools).
set -euo pipefail
cd "$(dirname "$0")/.."
OUT="$(mktemp -d)"
swiftc -parse-as-library native/Paths.swift native/tests/PathsTests.swift -o "$OUT/paths-tests"
"$OUT/paths-tests"
