#!/usr/bin/env bash
# Build a Chrome Web Store upload ZIP from the extension root.
# Excludes private keys, packaged CRX files, git metadata, and dev docs.

set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
VERSION="$(grep -m1 '"version"' "$ROOT/manifest.json" | sed 's/.*: *"\([^"]*\)".*/\1/')"
OUT="$ROOT/../pixel-perfect-overlay-chrome-store.zip"

rm -f "$OUT"
cd "$ROOT"

zip -r "$OUT" \
  manifest.json \
  popup/ \
  content/ \
  icons/ \
  -x "*.pem" \
  -x "*.crx" \
  -x ".DS_Store" \
  -x "*/.DS_Store"

echo "Created: $OUT (v$VERSION)"
unzip -l "$OUT"
