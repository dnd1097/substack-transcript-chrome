#!/usr/bin/env bash
# Builds the Chrome extension.
# Run from the chrome-extension/ directory: bash build.sh

set -e
cd "$(dirname "$0")"

# Regenerate PNG icons in case SVG source changed
echo "Generating icons…"
python3 icons/generate_icons.py

OUT="substack-transcript-chrome.zip"
rm -f "$OUT"

zip -r "$OUT" \
  manifest.json \
  service-worker.js \
  content.js \
  icons/icon-16.png \
  icons/icon-32.png \
  icons/icon-48.png \
  icons/icon-128.png \
  popup/ \
  options/

echo ""
echo "Built: $(pwd)/$OUT"
echo ""
echo "─── Load in Chrome ──────────────────────────────────────────────"
echo "  1. Open chrome://extensions"
echo "  2. Enable Developer mode (top-right toggle)"
echo "  3. Click 'Load unpacked'"
echo "  4. Select this folder: $(pwd)"
echo ""
echo "  No zip needed — Chrome loads directly from the source folder."
echo "  Changes take effect after clicking the ↺ refresh button."
echo "────────────────────────────────────────────────────────────────"
