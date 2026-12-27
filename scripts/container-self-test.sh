#!/bin/sh
# Checks an installed Amberfader package in a clean container. CI passes this
# text to `sh -c` there, for the .deb and the .rpm.
#
# Root in a container cannot start Chromium's sandbox, so every check but that
# one must pass. The self-test runs offscreen, so the desktop's platform
# plugins are checked with ldd (the Wayland server plugins are never loaded).
set -eu

cd /opt/amberfader/lib/PySide6/Qt
ldd libexec/QtWebEngineProcess plugins/platforms/*.so plugins/xcbglintegrations/*.so \
  plugins/wayland-decoration-client/*.so plugins/wayland-graphics-integration-client/*.so \
  plugins/wayland-shell-integration/*.so > /tmp/libraries.log
if grep "not found" /tmp/libraries.log; then exit 1; fi

echo "Python: $(/usr/bin/python3 --version)"
QT_QPA_PLATFORM=offscreen QTWEBENGINE_DISABLE_SANDBOX=1 amberfader --self-test \
  > /tmp/self-test.log 2>&1 || true
cat /tmp/self-test.log
# The verdict line prints only when the self-test ran to the end.
grep -q "^amberfader self-test: " /tmp/self-test.log
grep -q "^self-test: attach: ok" /tmp/self-test.log
if grep "^self-test: .*: FAILED" /tmp/self-test.log | grep -v "renderer sandbox"; then exit 1; fi
