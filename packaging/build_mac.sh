#!/bin/bash
# Build dist/Reviewer.app and dist/Reviewer.dmg.   Usage: packaging/build_mac.sh
# Needs Python 3.10+ (python3) and Node.js (npm, to build the page). REVIEWER_ARCH=universal2
# builds for Apple silicon and Intel at once (needs a universal Python, such as the
# python.org installer's).
set -euo pipefail
cd "$(dirname "$0")/.."   # the repository root
PKG=packaging
VENV=$PKG/.venv

if [ ! -x "$VENV/bin/python" ]; then
  python3 -m venv "$VENV"
fi
"$VENV/bin/pip" install -q -r "$PKG/requirements.txt"

# The page's style sheet (Sass) and script (TypeScript) are compiled; the app carries only
# the result.
npm ci --no-audit --no-fund --silent
npm run --silent build

# The icon is kept in the folder; it is redrawn only where the tool for it exists.
if command -v rsvg-convert >/dev/null; then
  SET=build/Reviewer.iconset
  rm -rf "$SET" && mkdir -p "$SET"
  for size in 16 32 128 256 512; do
    rsvg-convert -w $size -h $size "$PKG/icon.svg" -o "$SET/icon_${size}x${size}.png"
    rsvg-convert -w $((size * 2)) -h $((size * 2)) "$PKG/icon.svg" -o "$SET/icon_${size}x${size}@2x.png"
  done
  iconutil -c icns "$SET" -o "$PKG/Reviewer.icns"
fi

rm -rf dist/Reviewer dist/Reviewer.app dist/Reviewer.dmg
"$VENV/bin/pyinstaller" --noconfirm --distpath dist --workpath build/pyinstaller "$PKG/reviewer.spec"
rm -rf dist/Reviewer   # the unbundled copy
codesign --force --deep --sign - dist/Reviewer.app

STAGE=build/dmg
rm -rf "$STAGE" && mkdir -p "$STAGE"
cp -R dist/Reviewer.app "$STAGE/"
cp "$PKG/Read me first.txt" "$STAGE/"
ln -s /Applications "$STAGE/Applications"
hdiutil create -quiet -volname Reviewer -srcfolder "$STAGE" -format UDZO -ov dist/Reviewer.dmg

echo "Built: $(pwd)/dist/Reviewer.dmg ($(lipo -archs dist/Reviewer.app/Contents/MacOS/Reviewer))"
