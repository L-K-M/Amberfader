#!/usr/bin/env bash
# Builds dist/Amberfader-<version>-macos-arm64.dmg: Amberfader.app and the
# Amberfader Face Editor.app, both frozen with PyInstaller, ad-hoc signed
# (the release is unsigned, see docs/standalone-plan.md D2), in a disk image
# with an Applications link.
#
# Usage: scripts/build-macos.sh <version> <dist-dir>
# Needs: macOS on Apple silicon, Xcode command line tools (iconutil, sips,
# codesign, hdiutil), a Python 3.12 environment with PyInstaller and this
# project installed (PYTHON selects it; default python3), and the page
# scripts built (npm run build).
set -euo pipefail
cd "$(dirname "$0")/.."

VERSION="${1:?usage: build-macos.sh <version> <dist-dir>}"
DIST="${2:?usage: build-macos.sh <version> <dist-dir>}"
[[ "$(uname -s)" == Darwin ]] || { echo "error: build-macos.sh runs on macOS" >&2; exit 1; }
[[ "$(uname -m)" == arm64 ]] || { echo "error: the app is built on Apple silicon" >&2; exit 1; }
for f in adapter.js ad-filter.js; do
  [[ -f native/amberfader/embedded/web/$f ]] ||
    { echo "error: page scripts missing; run npm run build" >&2; exit 1; }
done

WORK="$DIST/macos"
rm -rf "$WORK"
mkdir -p "$WORK/Amberfader.iconset"

echo "-- icon from media-sources/icon.png"
for size in 16 32 128 256 512; do
  sips -z "$size" "$size" media-sources/icon.png \
    --out "$WORK/Amberfader.iconset/icon_${size}x${size}.png" >/dev/null
  double=$((size * 2))
  sips -z "$double" "$double" media-sources/icon.png \
    --out "$WORK/Amberfader.iconset/icon_${size}x${size}@2x.png" >/dev/null
done
iconutil -c icns "$WORK/Amberfader.iconset" -o "$WORK/Amberfader.icns"

echo "-- PyInstaller"
for spec in amberfader face_editor; do
  AMBERFADER_VERSION="$VERSION" AMBERFADER_ICNS="$PWD/$WORK/Amberfader.icns" \
    "${PYTHON:-python3}" -m PyInstaller --noconfirm --clean \
    --distpath "$WORK/dist" --workpath "$WORK/build" "packaging/macos/$spec.spec"
done
APPS=("$WORK/dist/Amberfader.app" "$WORK/dist/Amberfader Face Editor.app")
for APP in "${APPS[@]}"; do
  [[ -d "$APP" ]] || { echo "error: PyInstaller did not produce $APP" >&2; exit 1; }
done

echo "-- verify the ad-hoc signatures"
for APP in "${APPS[@]}"; do
  codesign --verify --deep --strict "$APP" ||
    { echo "error: signature of $APP does not verify" >&2; exit 1; }
  # Capture first: grep -q can close the pipe and make codesign fail with SIGPIPE.
  SIGNATURE_INFO="$(codesign -dv "$APP" 2>&1)" ||
    { echo "error: could not inspect signature of $APP" >&2; exit 1; }
  grep -Fxq "Signature=adhoc" <<< "$SIGNATURE_INFO" ||
    { echo "error: $APP is not ad-hoc signed" >&2; exit 1; }
done

echo "-- disk image"
STAGE="$WORK/dmg"
mkdir -p "$STAGE"
for APP in "${APPS[@]}"; do
  # ditto preserves the signature, resource forks and permissions.
  ditto "$APP" "$STAGE/$(basename "$APP")"
done
ln -s /Applications "$STAGE/Applications"
OUT="$DIST/Amberfader-${VERSION}-macos-arm64.dmg"
rm -f "$OUT"
# macOS runners can briefly report a busy resource while creating the image.
for attempt in 1 2 3; do
  if hdiutil create -volname Amberfader -srcfolder "$STAGE" -ov -format UDZO "$OUT" \
      >/dev/null 2>"$WORK/hdiutil.err"; then
    cat "$WORK/hdiutil.err" >&2
    break
  else
    status=$?
  fi
  cat "$WORK/hdiutil.err" >&2
  if [[ $attempt -eq 3 ]] || ! grep -Fq 'create failed - Resource busy' "$WORK/hdiutil.err"; then
    exit "$status"
  fi
  sleep "$((attempt * 2))"
done
(cd "$DIST" && shasum -a 256 "$(basename "$OUT")" > "$(basename "$OUT").sha256")
echo "-- built $OUT"
