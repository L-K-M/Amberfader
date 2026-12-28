#!/usr/bin/env bash
# Builds every Amberfader target and stages results in dist/.
#
# Usage: scripts/build.sh [target...] [--clean] [--check] [--install] [--run]
#   targets: wheel deb rpm flatpak macos   (default: all this machine can build)
#   A missing toolchain skips a target on a default run, but fails when the
#   target was named explicitly.
#
#   wheel    python wheel + sdist (uv build)            -> dist/*.whl, dist/*.tar.gz
#   deb      per-user .deb packaging                    -> dist/amberfader_<ver>_*.deb
#   rpm      that .deb, repacked                        -> dist/amberfader-<ver>-1.*.rpm
#   flatpak  the wheel on Flathub's PySide BaseApp      -> dist/amberfader_<ver>.flatpak
#   macos    Amberfader.app in an ad-hoc signed .dmg    -> dist/Amberfader-<ver>-macos-arm64.dmg
#
#   --clean    remove dist/ first
#   --check    print the plan and exit
#   --install  build the macOS apps and install them into /Applications, then
#              reveal them (implies the macos target)
#   --run      launch the installed/built app (implies the macos target)
#
# Requirements: Node 22+ (page scripts, every target), Python 3.11+ + uv
# (wheel), dpkg-deb (deb, rpm), rpmbuild (rpm), flatpak + flatpak-builder + uv
# (flatpak, Linux only; it installs its runtime and BaseApp from Flathub).
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1

if [[ "${1:-}" == "-h" || "${1:-}" == "--help" ]]; then
  awk 'NR==1 && /^#!/ {next} /^#/ {sub(/^# ?/,""); print; next} {exit}' "$0"
  exit 0
fi

DIST="dist"
CLEAN=0
CHECK=0
INSTALL=0
RUN=0
EXPLICIT=""
TARGETS=()

for arg in "$@"; do
  case "$arg" in
    --clean) CLEAN=1 ;;
    --check) CHECK=1 ;;
    --install) INSTALL=1 ;;
    --run) RUN=1 ;;
    --*) echo "!! unknown option: $arg (see --help)" >&2; exit 2 ;;
    *) TARGETS+=("$arg") ;;
  esac
done

# --install/--run are about the macOS app: with no explicit targets they build
# just that, and with explicit targets they make sure `macos` is among them.
if [[ $INSTALL -eq 1 || $RUN -eq 1 ]]; then
  if [[ ${#TARGETS[@]} -eq 0 ]]; then
    TARGETS=(macos); EXPLICIT=1
  else
    found=0
    for t in "${TARGETS[@]}"; do [[ "$t" == macos ]] && found=1; done
    [[ $found -eq 0 ]] && TARGETS+=(macos)
  fi
fi

if [[ ${#TARGETS[@]} -eq 0 ]]; then
  TARGETS=(wheel deb rpm flatpak macos)
else
  EXPLICIT=1
fi

VERSION="$(sed -n 's/^__version__ = "\([^"]*\)"/\1/p' native/amberfader/__init__.py)"

declare -a OK=() SKIPPED=() FAILED=()

skip_or_fail() { # target reason
  if [[ $EXPLICIT -eq 1 ]]; then
    echo "!! $1: $2"; FAILED+=("$1")
  else
    echo ".. skipping $1: $2"; SKIPPED+=("$1")
  fi
}

have() { command -v "$1" >/dev/null 2>&1; }

# Every target ships the page scripts (npm run build); build them once.
PAGE_SCRIPTS=""
page_scripts() {
  [[ -n $PAGE_SCRIPTS ]] && { [[ $PAGE_SCRIPTS == ok ]]; return; }
  PAGE_SCRIPTS=failed
  if ! have node || ! have npm; then
    echo "!! page scripts: node/npm not found"; return 1
  fi
  if [[ ! -d node_modules ]]; then
    npm ci --no-audit --no-fund || return 1
  fi
  npm run --silent build || return 1
  PAGE_SCRIPTS=ok
}

if [[ $CHECK -eq 1 ]]; then
  echo "==> plan"
  echo "-- targets:  ${TARGETS[*]}${EXPLICIT:+ (explicit)}"
  echo "-- version:  $VERSION"
  echo "-- staged:   $DIST/"
  for t in node npm python3 uv dpkg-deb flatpak-builder; do
    printf -- "-- %-16s %s\n" "$t:" "$(command -v "$t" 2>/dev/null || echo missing)"
  done
  exit 0
fi

[[ $CLEAN -eq 1 ]] && { echo "==> cleaning"; rm -rf "$DIST"; }
mkdir -p "$DIST"

for target in "${TARGETS[@]}"; do
  case "$target" in
    wheel)
      echo "==> python wheel"
      if ! have uv; then skip_or_fail wheel "uv not found (https://docs.astral.sh/uv/)"; continue; fi
      page_scripts || { FAILED+=("wheel"); continue; }
      if uv build --out-dir "$DIST"; then
        OK+=("wheel → $DIST/")
      else
        FAILED+=("wheel")
      fi
      ;;
    deb)
      echo "==> deb"
      if ! have dpkg-deb; then skip_or_fail deb "dpkg-deb not found"; continue; fi
      page_scripts || { FAILED+=("deb"); continue; }
      if scripts/build-deb.sh "$VERSION" "$DIST"; then
        OK+=("deb → $DIST/")
      else
        FAILED+=("deb")
      fi
      ;;
    rpm)
      echo "==> rpm (the .deb, repacked)"
      if ! have dpkg-deb || ! have rpmbuild; then
        skip_or_fail rpm "dpkg-deb or rpmbuild not installed"; continue
      fi
      deb=("$DIST"/amberfader_"$VERSION"_*.deb)
      if [[ ! -f "${deb[0]}" ]]; then
        skip_or_fail rpm "no .deb in $DIST; build that target first"; continue
      fi
      if scripts/build-rpm.sh "${deb[0]}" "$DIST"; then
        OK+=("rpm → $DIST/")
      else
        FAILED+=("rpm")
      fi
      ;;
    flatpak)
      echo "==> flatpak (the wheel on Flathub's PySide BaseApp)"
      if [[ "$(uname -s)" != "Linux" ]]; then
        skip_or_fail flatpak "Flatpak builds run on Linux"; continue
      fi
      if ! have flatpak || ! have flatpak-builder || ! have uv; then
        skip_or_fail flatpak "flatpak, flatpak-builder or uv not installed"; continue
      fi
      page_scripts || { FAILED+=("flatpak"); continue; }
      wheels="$(mktemp -d)"
      if uv build --wheel --out-dir "$wheels" && scripts/build-flatpak.sh "$wheels"/amberfader-*.whl; then
        OK+=("flatpak → $DIST/")
      else
        FAILED+=("flatpak")
      fi
      rm -rf "$wheels"
      ;;
    macos)
      echo "==> macOS app"
      if [[ "$(uname -s)" != "Darwin" ]]; then
        skip_or_fail macos "the macOS app builds on macOS"; continue
      fi
      # The freeze needs PyInstaller and the project importable from one
      # interpreter. The bundled notices cover CPython 3.12. Use it or
      # bootstrap a venv with uv (uv.lock's versions and the same pin as CI,
      # which the bundled notices are checked for); else explain what's missing.
      PYTHON_BIN=""
      if python3 -c "import sys, PyInstaller; sys.exit(sys.version_info[:2] != (3, 12))" >/dev/null 2>&1; then
        PYTHON_BIN="python3"
      elif have uv; then
        VENV="$DIST/.macos-venv"
        echo "-- freeze env via uv (pyinstaller==6.22.3)"
        if uv venv --quiet --python 3.12 "$VENV" &&
           uv export --quiet --frozen --no-dev --no-emit-project --format requirements-txt \
             --output-file "$VENV/requirements.txt" &&
           uv pip install --quiet --python "$VENV/bin/python" --require-hashes -r "$VENV/requirements.txt" &&
           uv pip install --quiet --python "$VENV/bin/python" --no-deps . &&
           uv pip install --quiet --python "$VENV/bin/python" 'pyinstaller==6.22.3'; then
          PYTHON_BIN="$PWD/$VENV/bin/python"
        else
          skip_or_fail macos "could not create the PyInstaller env via uv"; continue
        fi
      else
        skip_or_fail macos "no Python 3.12 with PyInstaller and no uv to make one"; continue
      fi
      page_scripts || { FAILED+=("macos"); continue; }
      if PYTHON="$PYTHON_BIN" scripts/build-macos.sh "$VERSION" "$DIST"; then
        OK+=("macos → $DIST/")
        APPS=("$DIST/macos/dist/Amberfader.app" "$DIST/macos/dist/Amberfader Face Editor.app")
        if [[ $INSTALL -eq 1 ]]; then
          INSTALLED=()
          for APP in "${APPS[@]}"; do
            name="$(basename "$APP")"
            exe="${name%.app}"
            # macOS truncates process names to 15 chars (MAXCOMLEN), so
            # -x must match the truncated name or "Amberfader Face Editor"
            # never quits.
            short_exe="${exe:0:15}"
            if pgrep -x "$short_exe" >/dev/null; then
              echo "-- quitting running $exe"
              pkill -x "$short_exe"; sleep 1
            fi
            echo "-- installing /Applications/$name"
            if ! rm -rf "/Applications/$name"; then
              echo "!! cannot replace /Applications/$name (permissions?)" >&2
              FAILED+=("macos (install $name)"); continue
            fi
            # ditto preserves the signature, resource forks and permissions.
            if [[ -d "$APP" ]] && ditto "$APP" "/Applications/$name"; then
              OK+=("installed → /Applications/$name")
              INSTALLED+=("/Applications/$name")
            else
              FAILED+=("macos (install $name)")
            fi
          done
          if [[ ${#INSTALLED[@]} -gt 0 ]]; then
            if [[ $RUN -eq 1 ]]; then
              open "${INSTALLED[@]}"
            else
              open -R "${INSTALLED[@]}"
            fi
          fi
        elif [[ $RUN -eq 1 ]]; then
          if [[ -d "$DIST/macos/dist/Amberfader.app" ]]; then
            open "$DIST/macos/dist/Amberfader.app"
          else
            echo "!! nothing to run: $DIST/macos/dist/Amberfader.app missing" >&2
            FAILED+=("macos (run)")
          fi
        fi
      else
        FAILED+=("macos")
      fi
      ;;
    *)
      echo "!! unknown target: $target"
      FAILED+=("$target")
      ;;
  esac
done

echo
echo "Summary"
for x in ${OK[@]+"${OK[@]}"}; do echo "   ok      $x"; done
for x in ${SKIPPED[@]+"${SKIPPED[@]}"}; do echo "   skipped $x"; done
for x in ${FAILED[@]+"${FAILED[@]}"}; do echo "   FAILED  $x"; done
[[ ${#FAILED[@]} -eq 0 ]]
