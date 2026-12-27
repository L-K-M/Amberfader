# Manual test plan: live acceptance

Everything below needs Amberfader signed in to YouTube Music, on Linux and on
macOS. Synthetic tests cover the machinery; they cannot prove today's
selectors.

## Gate

Run the sign-in, persistence, playback, hidden playback, controls, reload and
memory checks in [`embedded-browser.md`](embedded-browser.md#gate) first.

## Selector evidence

Change a selector only with evidence from a live page:

1. Start Amberfader with `QTWEBENGINE_REMOTE_DEBUGGING=127.0.0.1:9222` in the
   environment. While that port is open, any local process can control the
   embedded browser and read your signed-in session, so use it only to
   capture evidence and then restart Amberfader without it.
2. Open `http://127.0.0.1:9222` in a Chromium-based browser and inspect the
   YouTube Music page.
3. Save a sanitized fixture (no account names, queries or tokens) under
   `web/tests/fixtures/`, and record the observation, its date and the
   session type in `docs/compatibility.md`.

## Acceptance matrix

- [ ] Start Amberfader with YouTube Music signed in. The player attaches after
      the page loads and shows the current track without waiting for a
      playback event.
- [ ] The player shows artwork, title, artist and album for the playing track.
      If the cover is absent, record the page image's origin.
- [ ] On a Retina display, the cover is sharp in the player and in Cover view
      for a song and for a music video, not an enlarged 60 px thumbnail.
- [ ] Pause playback, quit and relaunch. The same cover returns without a site
      playback event.
- [ ] While paused, change the player image's source or let its srcset image
      finish loading. The player updates when the image resolves.
- [ ] Artwork downloads slower than a position sample still finish. Changing
      tracks or switching to a cached cover never displays an older result.
- [ ] Launch Amberfader again from the desktop menu or Dock. The second launch
      raises the existing window only after an activation acknowledgement.
- [ ] Play, pause, previous, next each act exactly once per click and report
      honest failures (no silent double-fire, no fake success).
- [ ] Seek clamps to the seekable interval; a seek issued for a previous
      track is rejected `stale_target`.
- [ ] Volume drag reconciles against observed volume; mute toggles observed
      muted state.
- [ ] Search returns rows; playback is uninterrupted.
- [ ] Selecting a result starts that song; a re-render mid-search does not
      play the wrong row.
- [ ] Compare the heart with YouTube Music's Like button. Click to like, then
      unlike. Each request acts once and the icon changes only after
      `aria-pressed` confirms it. Unknown or conflicting controls disable the
      heart. Switch tracks while a request is pending. Repeat with the
      YouTube Music window narrower than 936 px, and after starting with
      `--background` without opening it: the heart still shows the state.
- [ ] Search twice, close and reopen the search window, and restart
      Amberfader. The window shows the saved newest-first queries and played
      artists. Clicking either entry submits a search. **Clear recents**
      empties both lists until new activity.
- [ ] Use **Start mix** on a song result. Verify the correct row's menu opens,
      its mix playlist starts, and no Play/Shuffle action fires. Repeat after
      playing a result (the player page is open), with reordered results, a
      newer search, and a result that has no mix action.
- [ ] Leave an unrelated YouTube Music menu open, then request a mix. The
      player asks you to close it rather than using its actions. Slow or
      unconfirmed mix activation reports an uncertain outcome and never
      retries.
- [ ] Reload from the YouTube Music window's toolbar: the player reports the
      reload, then reattaches. Commands issued for the old page fail
      `stale_target`.
- [ ] Open the Google sign-in page: the player reports that YouTube Music is
      showing another page.
- [ ] Hide the YouTube Music window and keep listening. **Show YT** brings
      it back.
- [ ] No playback action is retried after an uncertain timeout; a pending
      outcome is surfaced instead.
- [ ] Closing the player quits Amberfader and stops the music.
- [ ] With **Block ads** on, play tracks for at least an hour as a
      non-Premium account. Record any audio or video ad and the page's
      behavior. Turn it off, reload, and confirm the page still plays.
- [ ] With **Continue playing automatically** on, leave music playing for
      several hours with the YouTube Music window hidden, without pressing
      **Show YT**. Repeat after closing that window and after a hidden reload.
      If YouTube Music shows
      "Video paused. Continue watching?", Amberfader closes it and playback
      resumes. Capture the prompt's markup (see Selector evidence) the first
      time it appears. Turn the option off, reload, and confirm the next prompt
      waits for your input.

## Soak

- [ ] Compare CPU use while playing with the YouTube Music window hidden and
      visible. Record the difference in `docs/compatibility.md`.
- [ ] 8-hour continuous listening with the player open. Record the combined
      RSS of Amberfader and its QtWebEngine processes at start and end (the
      command is in the gate), skip counts and any reattaches. Numbers go into
      `docs/compatibility.md`.

## Packaging

- [ ] The `.deb` installs; `amberfader` launches from the desktop menu and a
      terminal.
- [ ] Inspect the `.deb` with `dpkg-deb --field PACKAGE.deb Depends`. Its Python
      bounds match the `rpds.cpython-*.so` modules in `/opt/amberfader/lib/rpds`.
      Confirm the target's `/usr/bin/python3` is one of them.
- [ ] The `.rpm` installs on Fedora and openSUSE; `amberfader` launches from the
      desktop menu and a terminal.
- [ ] The `.flatpak` installs and launches; sign-in survives a restart.

## Linux Faces

Run these checks on both X11 and Wayland, including the Flatpak build. Offscreen
tests verify rendering and state preservation, not compositor integration.

- Open **☰ → Faces…**, or **Ctrl+,**. Preview and apply each bundled face.
  On Aureole and Viridian, check that covers fill their circular sockets and
  leave the original bezel visible. Focus and pending outlines follow the
  button shapes; clicking a transparent button corner does not issue a command.
  Opening the player or clicking a control leaves no focus outline; press Tab
  and check that an outline follows keyboard focus.
  Check that utility/transport controls stay inside the metal panels and both
  sliders stay on the glass. Viridian's five readouts share the screen center;
  Aureole's readouts form a centered group in its oval. Check normal and long
  metadata, including unknown/pending/offline states. Open Cover view to see
  the complete image.
- Drag the header or empty metal drag region. Check that transparent cutouts do not intercept
  clicks, and that minimize, close, and second-instance activation work.
- Repeat with `--scale 1.0`, `--scale 1.5`, and `--scale 2.0`, including a small
  display. All controls must remain reachable, and fonts/slider endpoints must
  stay inside the same panel. Drag the declared empty area, including the
  upper empty glass on Viridian. Switch between centered and left-aligned
  faces; their typography must reset without changing playback.
- Switch faces while playing, while a like request is pending, and with search
  results open. Playback and queries must remain intact; the heart must wait
  for reported state; recents, play-result, and **Start mix** must still work.
- Click the cover. Change tracks and faces with Cover view open; check artwork
  updates and absent-artwork placeholders.
- With Lightbox, or another face that sets `coverBackdrop`, on X11, Wayland,
  Flatpak and macOS:
  drag the window by the bare cover, by the frame round it, by a readout on it
  and by a button's transparent corner. Click the bare cover several times
  without moving the pointer: the window stays put, and the next click on a
  key acts at once, with no lingering window move or pointer grab. Over the
  bare cover the pointer stays an arrow without the cover tooltip, and a click
  never opens Cover view. Right-click the cover
  for the face menu, and open Cover view from **☰**, from **View**, and with
  Tab to the cover and Enter. Check that the window shape keeps the whole cover
  where the glass is clear. Switch to another face; clicking its cover opens
  Cover view again.
- On Lightbox, play tracks with real light, dark and busy covers, and with no
  cover (the placeholder). Every readout must stay readable on the glass, in
  normal and long metadata and in the pending and offline states. Tab to the
  cover and check that its focus outline shows on light and dark covers.
  Repeat with `--scale 1.0`, `--scale 1.5` and `--scale 2.0`; on a Retina or
  other 2x display the cover must be sharp at `--scale 1.0`. Check the rounded
  window corners over light and dark wallpaper.
- Restart the app and verify the saved face. Remove its user-pack folder and
  restart; expect Amber Classic and an explicit face error.
- Install a local face folder through the native and Flatpak file choosers.
  Check saved paths, reject duplicate IDs, and remove the installed folder.
- Close the player and confirm Amberfader quits.

For Plasma's panel menus, follow the X11/Wayland and Flatpak checks in
[KDE global menu](global-menu.md#verification). Menu layout and editor checks
can run without YouTube Music; playback checks still need a live session.

## Audion face import

- On macOS and Linux, choose **File → Import Audion face…** in the editor.
  Browse a converted face folder, a collection folder, and a collection ZIP.
  Check filtering, original credits, conversion notes and the selected preview.
- Cancel importing with an edited document open, including uncommitted inspector
  text. Confirm the draft remains intact. Accept an import and save to a new
  folder; move the source away, reopen the saved copy and install it on Linux.
- Check original sprites, bitmap clocks and soft alpha edges at 1x, 1.5x and 2x.
  Move, resize and rotate the clock and a button in the editor. Check unavailable
  legacy fonts use a local fallback without a download prompt.
- In the player, test popup seek and volume, Escape cancellation, disabled
  controls, track changes during a gesture and switching back to bundled faces.
  Check the right-click menu exposes commands absent from the original artwork.
  Playback acceptance still requires the live YouTube Music session gate.
- Choose **File → Import all Audion faces from ZIP…** with Panic's
  `Faces - 2021-01-05.zip`. Check progress, **Stop**, the summary and its
  details. Confirm the faces appear under **Installed** in the editor's Faces
  panel and in the player's **Faces** window, and that importing again reports
  them as already installed. Restart the player with the collection installed
  and confirm it starts without a noticeable delay.
- Open the editor and check the Faces panel lists installed and built-in faces.
  Edit an installed face, save, and confirm the player shows the change after
  selecting it again. A built-in face must open as an unsaved copy.
- In Flatpak, select the containing folder through the native file picker,
  then a ZIP. Verify access includes the selected face's images. An unreadable
  source must show an error and leave the existing document intact.
