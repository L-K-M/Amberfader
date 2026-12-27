# The .rpm carries the files of the .deb. scripts/build-rpm.sh passes their
# directory as payload and the version as deb_version; rpmbuild adds the
# libraries Qt links.
Name:           amberfader
Version:        %{deb_version}
Release:        1
Summary:        Compact classic-style player for YouTube Music
# The bundled software keeps its own licenses; see the copyright file.
License:        Unlicense AND (LGPL-3.0-only OR GPL-2.0-only OR GPL-3.0-only) AND GPL-3.0-only AND (GPL-3.0-only WITH Qt-GPL-exception-1.0) AND LGPL-2.1-or-later AND Unicode-DFS-2016 AND LicenseRef-Bundled-Python-Packages
URL:            https://github.com/L-K-M/Amberfader
# The versions scripts/build-deb.sh bundles compiled modules for.
Requires:       python3 >= 3.12
Requires:       python3 < 3.16
# Sound: Chromium loads this at run time and falls back to plain ALSA.
Recommends:     libpulse.so.0()(64bit)

# PySide6 brings all of Qt. Only modules and plugins the app never loads link
# these: SQL drivers, printing, the GTK theme, speech, NFC, multimedia with
# its FFmpeg, and the Wayland compositor and KMS parts, whose Qt libraries
# PySide6 leaves out.
%global optional_libraries lib(Qt6|bz2|pq|mysqlclient|fbclient|mimerapi|clntsh|odbc|cups|gtk-3|gdk-3|gdk_pixbuf|atk-1|pango|cairo|harfbuzz|speechd|pcsclite|pulse|wayland-server)[^/]*[.]so

%description
Amberfader plays YouTube Music in its own embedded browser (Qt WebEngine) and
shows a small player with artwork, playback controls, song search and
skinnable faces. Sign in once in the YouTube Music window.

%install
mkdir -p %{buildroot}
cp -a %{payload}/. %{buildroot}/
# Lets Chromium's sandbox start on Ubuntu. Fedora and openSUSE do not
# restrict it.
rm -r %{buildroot}%{_sysconfdir}/apparmor.d

%files
%{_bindir}/amberfader
%{_bindir}/amberfader-face-editor
/opt/amberfader
%{_datadir}/applications/ch.lkmc.amberfader.desktop
%{_datadir}/icons/hicolor/*/apps/ch.lkmc.amberfader.png
%dir %{_datadir}/doc/amberfader
%license %{_datadir}/doc/amberfader/copyright
%license %{_datadir}/doc/amberfader/Third-Party-Notices.txt
%license %{_datadir}/doc/amberfader/Rust-Licenses.html
%doc %{_datadir}/doc/amberfader/SOURCES.txt
