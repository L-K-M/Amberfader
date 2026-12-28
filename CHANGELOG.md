# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.5.0] - 2026-12-28

### Added

- An `.rpm` for Fedora and openSUSE, repacked from the `.deb`.
- The Flatpak carries its version, so software centers and `flatpak list` show
  it.
- The face editor is rebuilt as a Mac document app. Each face opens in its own
  window with an element sidebar, an Element/Face inspector with collapsible
  sections and color wells, and a symbol toolbar. Menus cover every command
  with standard shortcuts, Undo names each change, and Edit commands follow
  the focused field. The **Face Gallery** replaces the Faces panel for
  templates and installed faces. The editor adds Open Recent, Revert to Saved,
  Show in Finder, Finder and Dock opening on macOS, and crash recovery of
  unsaved faces. Dropped PNGs go to the element under the pointer.
- The face editor opens with the Face Gallery listing the installed and
  built-in faces. Installed faces open for editing in place; built-in faces
  open as a copy.
- **File → Import Audion Collection…** in the face editor converts
  and installs every face in an Audion collection ZIP, with progress and a
  Stop button. Importing the same ZIP again skips installed faces.
- The player's **Faces** window has a filter box to find a face by name.
- Four cover-first faces: Nightglass, Inner Sleeve, Instant Print and J-Card.
  A 384 to 412 px cover fills about half the window, and the controls sit
  around it on a smoked-glass strip, a record's inner sleeve, an instant
  photo's chin and an unfolded cassette insert.
- Faces can use the album cover as their backdrop. The format 2 field
  `coverBackdrop` draws the background over the cover, so clear or tinted
  glass shows it, and lets controls and the drag region sit on it. Presses on
  the cover, or anywhere else no control takes, move the window; Cover view
  opens from the menu or the keyboard.
  The face editor turns it on with **Album art as backdrop**. Older versions
  of Amberfader reject faces that use it.
- The Lightbox face uses the cover as its backdrop: the cover fills the
  window, and the track details and controls float on smoked glass over it.

### Changed

- The `.deb` installs on every distribution with Python 3.12 to 3.15, such as
  Ubuntu 26.04 and Debian 13, and no longer only with the Python of its build
  machine.
- The face editor no longer asks to save an unchanged copy of a template,
  such as the Amber Classic copy it starts with, when you open another face
  or close the editor.
- Up to 1024 installed faces load, up from 64, so all three of Panic's
  Audion collection ZIPs (883 faces together) fit. A catalog cache (`.catalog.json` in the faces
  folder) keeps listing them fast: about 0.4 s for 900 faces instead of 4.6 s.
- A YouTube Music window narrower than 1024 px zooms the page out instead
  of switching to a narrower layout. Your own zoom applies up to that width.
- Covers are fetched at up to 768 px instead of the player bar's 60 px
  thumbnail, falling back to the thumbnail if the larger image fails. The
  player draws them at the display's pixel density instead of enlarging a
  1x image on 2x displays.

### Fixed

- Rotated face controls preserve transparent corners in the player, matching
  the face editor preview.
- Imported faces with controls on the album cover: after a face with a
  rotated cover, the cover could hide those controls, and previews painted it
  over controls listed before it. In the face editor, a selected cover took
  clicks meant for them. The cover now stays beneath every control.
- The heart stayed **♡?** (unknown) when YouTube Music hid its Like button:
  in a window narrower than 936 px or zoomed in, after closing the window
  before the first page finished loading, with `--background`, or after a
  reload while the window was hidden. Pages that load behind the hidden
  window now get its full size.
- The empty-cover placeholder stays crisp in large cover apertures instead of
  blurring.

## [0.4.1] - 2026-12-04

### Fixed

- The Flatpak starts with the current KDE 6.11 runtime. PySide and Qt
  WebEngine match Qt 6.11.3, and import errors now show their underlying
  cause and Flatpak-specific guidance.

### Changed

- Linux and macOS packages include third-party license notices and source
  information.

## [0.2.0] - 2026-10-06

### Changed

- Amberfader is now a standalone app. It plays YouTube Music in its own
  embedded browser (Qt WebEngine) and needs no Firefox, extension or native
  helper. Sign in once in the YouTube Music window. `amberfader` starts the
  app; PySide6 and Qt WebEngine are regular dependencies (`uv sync`).
- The page-side TypeScript moved from `extension/` to `web/`, and the
  version source moved from the extension manifest to
  `native/amberfader/__init__.py`.

### Added (standalone app)

- The Flatpak runs the standalone app with Chromium's renderer sandbox on.
  It is built from the wheel on Flathub's PySide BaseApp, whose Qt
  WebEngine sandboxes renderers through Flatpak's own sandbox, instead of
  repacking the deb, whose Qt WebEngine cannot. It moves to the KDE 6.11
  runtime (6.8 is end of life) and gains network and audio access. CI
  self-tests the installed bundle and checks that a second launch hands
  over to the first.
- The `.deb` declares the system libraries Qt WebEngine needs and ships an
  AppArmor profile, so Chromium's sandbox can start on Ubuntu 23.10 and
  later, which restrict unprivileged user namespaces.
- Linux packages install Amberfader's icon for the desktop entry, rendered
  from `media-sources/icon.png` at 128, 256 and 512 px. The player window
  reports the entry's ID (`ch.lkmc.amberfader`), so Wayland docks can match
  the window to it.
- Built-in ad blocking: blocks Google's ad hosts and YouTube's ad and
  ad-tracking endpoints (EasyList rules) and removes ad data from player
  responses, the technique uBlock Origin's filters use on music.youtube.com.
- Continue playing: closes YouTube Music's "Video paused. Continue
  watching?" prompt and resumes playback, as the YouTube NonStop extension
  does.
- Both are on by default, with switches in the Playback and ☰ menus, saved
  in `settings.json`. Neither is confirmed against live YouTube Music yet.

- macOS keeps Amberfader's files in `~/Library/Application Support/Amberfader`
  and `~/Library/Caches/Amberfader`. The first start moves faces, appearance,
  recent searches and the sign-in from the old XDG-style folders, never
  overwriting newer files.

- `amberfader --self-test` checks an installation on the scripted test
  page: attach, playback, search, the ad filter and, on Linux, Chromium's
  renderer sandbox.
- Wheels and sdists now include the page scripts; building a wheel without
  them fails with a reminder to run `npm run build`.

### Removed

- The Firefox extension, the native-messaging helper (`amberfader-helper`),
  `scripts/install-user`, `scripts/uninstall-user` and `scripts/doctor`.
  Remove the extension from Firefox yourself; recent searches from the
  extension are not carried over. Faces and appearance settings are kept.

### Added

- Audion face import in the visual editor: preview converted JSON/PNG folders
  and ZIP collections, then edit a portable copy with original sprites, bitmap
  clocks, transparency and credits. Version 3 faces support compact layouts,
  optional controls and popup seek/volume controls.

### Fixed

- Start mix after playing a search result: YouTube Music's player page hid
  the results and their menus, so Start mix reported no action menu.
  Amberfader now closes the player page with the site's own toggle first, or
  asks you to close it when that layout has no toggle.

## [0.1.0] - Unreleased

### Added

- Firefox MV3 extension: background router with sender-role validation,
  selected-tab binding tokens, and storage-backed recovery; YouTube Music site
  adapter (selectors pending Phase 0 verification); fake adapter for offline
  development and tests.
- Detached extension player window and separate search window (Stage A
  prototype UI).
- Controller extension page owning the `connectNative` port plus the artwork
  fetch/normalize service.
- Python native-messaging helper relaying framed JSON between Firefox stdio
  and a per-user Unix socket; PySide6 desktop application with single-instance
  activation.
- Versioned JSON message protocol with dual-language schema validation and
  shared example vectors.
- Per-user installer covering both deb/rpm and Flatpak Firefox native-host
  registration (Flatpak via `flatpak-spawn --host`), plus `doctor` diagnostics
  and `uninstall-user`.
- Phase 0 probe tooling for live YouTube Music validation.
