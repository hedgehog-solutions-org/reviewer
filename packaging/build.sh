#!/bin/bash
# Build the app for the system this runs on, and test that what was built opens.
# Usage: packaging/build.sh
#   macOS:   dist/Reviewer.app and dist/Reviewer.dmg
#   Windows: dist/Reviewer.zip (run under Git Bash)
#   Linux:   dist/Reviewer.tar.gz (the test needs a display, or xvfb-run for one)
# Needs Python 3.10+ and Node.js (npm, to build the page). On macOS REVIEWER_ARCH=universal2
# builds for Apple silicon and Intel at once (needs a universal Python, such as the
# python.org installer's).
set -euo pipefail
cd "$(dirname "$0")/.."   # the repository root
PKG=packaging
VENV=$PKG/.venv

case "$(uname -s)" in
  Darwin) OS=mac ;;
  Linux) OS=linux ;;
  MINGW*|MSYS*|CYGWIN*) OS=windows ;;
  *) echo "No build for $(uname -s)"; exit 1 ;;
esac
if [ $OS = windows ]; then PYTHON=python; BIN=$VENV/Scripts; else PYTHON=python3; BIN=$VENV/bin; fi

if [ ! -x "$BIN/python" ]; then
  $PYTHON -m venv "$VENV"
fi
"$BIN/python" -m pip install -q -r "$PKG/requirements.txt"

# The page's style sheet (Sass) and script (TypeScript) are compiled; the app carries only
# the result.
npm ci --no-audit --no-fund --silent
npm run --silent build

# The icons are kept in the folder; they are redrawn only where the tools for it exist.
if [ $OS = mac ] && command -v rsvg-convert >/dev/null; then
  SET=build/Reviewer.iconset
  rm -rf "$SET" && mkdir -p "$SET"
  for size in 16 32 128 256 512; do
    rsvg-convert -w $size -h $size "$PKG/icon.svg" -o "$SET/icon_${size}x${size}.png"
    rsvg-convert -w $((size * 2)) -h $((size * 2)) "$PKG/icon.svg" -o "$SET/icon_${size}x${size}@2x.png"
  done
  iconutil -c icns "$SET" -o "$PKG/Reviewer.icns"
  if command -v magick >/dev/null; then   # the Windows build's icon
    magick "$SET/icon_256x256.png" -define icon:auto-resize=256,48,32,16 "$PKG/Reviewer.ico"
  fi
fi

rm -rf dist/Reviewer dist/Reviewer.app dist/Reviewer.dmg dist/Reviewer.zip dist/Reviewer.tar.gz
"$BIN/pyinstaller" --noconfirm --distpath dist --workpath build/pyinstaller "$PKG/reviewer.spec"

if [ $OS = mac ]; then
  rm -rf dist/Reviewer   # the unbundled copy
  codesign --force --deep --sign - dist/Reviewer.app
  RUN=(dist/Reviewer.app/Contents/MacOS/Reviewer)
else
  RUN=(dist/Reviewer/Reviewer)
fi

# The test: the built app, with settings of its own in an empty folder, has to show its page
# in its window (smoke_test in src/reviewer/interfaces/desktop/app.py).
SCRATCH=$(mktemp -d)
trap 'rm -rf "$SCRATCH"' EXIT
if [ $OS = windows ]; then
  SCRATCH_PATH=$(cygpath -m "$SCRATCH")
  export APPDATA="$SCRATCH_PATH"
else
  SCRATCH_PATH=$SCRATCH
  export HOME="$SCRATCH" XDG_CONFIG_HOME="$SCRATCH/.config"
fi
if [ $OS = linux ] && [ -z "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ]; then
  RUN=(xvfb-run -a "${RUN[@]}")
fi
echo "Testing the built app..."
REVIEWER_SMOKE_TEST="$SCRATCH_PATH/smoke.log" "${RUN[@]}" || {
  echo "The built app did not show its page:"
  cat "$SCRATCH/smoke.log" 2>/dev/null || true
  exit 1
}

case $OS in
  mac)
    STAGE=build/dmg
    rm -rf "$STAGE" && mkdir -p "$STAGE"
    cp -R dist/Reviewer.app "$STAGE/"
    cp "$PKG/Read me first.txt" "$STAGE/"
    ln -s /Applications "$STAGE/Applications"
    hdiutil create -quiet -volname Reviewer -srcfolder "$STAGE" -format UDZO -ov dist/Reviewer.dmg
    echo "Built: $(pwd)/dist/Reviewer.dmg ($(lipo -archs dist/Reviewer.app/Contents/MacOS/Reviewer))"
    ;;
  windows)
    (cd dist && ../"$BIN/python" -m zipfile -c Reviewer.zip Reviewer)
    echo "Built: $(pwd)/dist/Reviewer.zip"
    ;;
  linux)
    tar -czf dist/Reviewer.tar.gz -C dist Reviewer
    echo "Built: $(pwd)/dist/Reviewer.tar.gz"
    ;;
esac
