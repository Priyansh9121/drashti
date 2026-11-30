# a22-fade-picture — the stream's picture in a crossfade on a slow two-core Windows PC (next release) — A BUILT (local), CI after the release

Branch `s59-a22-fade-picture`, worktree `N/wt/a22-fade-picture`, made by hand from s59-a22-fade a31db8961. Local only:
no CI and no perf runs until lead 2 says (after the release is published). Progress: `N/reports/a22-fade-picture-progress.md`.
Evidence readers (python3 -I, read only): `N/logs/a22-fade-picture/`:
- `pic_events.py <report> [system] [page]`: each fade's media events on a page (0 hall, 1 LIVE, 2 stream picture page);
- `fade_freeze.py`, `still_time.py`: per fade and page, how long each picture was frozen in a jump, and its clock still;
- `pic_speed.py`: each picture's own time against the wall clock around a fade (media s per wall s / mean rate);
- `pic_timeline.py`, `main_tasks.py <trace> <pid>`: a renderer's Media/main threads per 100 ms in a drawing trace;
- `flv_colour.py <ffmpeg> <flv>`: the received recording's frames by colour (red, blue, blend) and its still runs;
- `atts.py`: a kept report's attachments.

## Where the picture stalls (evidence: a22-fade-1124-103850-84620, x86's sound page in; older runs agree)

All numbers are CI's two-core Windows (software decode and drawing) unless a line says Mac.

1. **The recording (what the stream sends).** The stream's recording shows NO crossfade on CI's Windows: 0 blended
   frames in 11 of 13 Windows recordings since x69 (x69 48363 ×5, a21-s5b 84026 ×3 (one had 9), 41645 ×2 (one had 105),
   a22-cue 8880, 96378, a22-fade 84620 ×4). The Mac: 120-129 per recording (about 40 a fade). On Windows the picture stands
   still on the outgoing video for 1.0-3.7 s and then cuts to the incoming one.
2. **The encoder drops the frames (copy to the encoder / encode).** The stream's encoder (x264, software) runs below normal
   priority (pipeline.ts `belowNormal`: "streaming must never slow a slide change"). Its input backlog fills while the pages
   decode, and the worker drops the frames it cannot take; FFmpeg repeats the last one. Frames dropped per round
   (`droppedFrames` deltas, all four Windows tries of 84620): crossfade rounds +212..+349, Cue rounds +8..+66, plain 0..+10.
   The Mac (VideoToolbox, hardware): 0 in every round.
3. **The pages' own pictures jump (the clock's re-aim jump), on every page, the hall too.** In each fade the outgoing
   (and often the incoming) picture is jumped again and again: each jump lands 0.1-1.0 s later (some not within the
   2 s fade), still behind, and is aimed again at once (playback.ts: `IN_STEP` 2/30 s after a landing, `REAIMS`, the
   0.25 s picture `jumpOver`, the seek lead capped at 0.5 s). A jumping picture is frozen.
   - Frozen in jumps per fade (84620, ms): stream page 36-4352, the hall 631-2956, LIVE 238-4170. The Mac: 0-230.
   - Round-0 trace (retry 0, stream page): the outgoing was aimed at 1.66 → 2.095 → 3.24 → 4.18 s, one jump after the
     other through the whole fade; each landing waited 290-530 ms on the Media thread (decode from the keyframe, then
     its muted sound's HAVE_ENOUGH) and 120-340 ms more on the busy main thread.
   - So the operator guide's new sentence (84d2e72d3: the hall's screens are not affected) is not what CI shows: the
     hall's pictures freeze in jumps just as the stream page's do.
4. **Why the outgoing falls behind first (decode load + its clock).** Chromium plays a muted picture with sound on its
   sound renderer's clock, pulled by a stand-in sink on the page's own Media thread (the trace: the outgoing's
   `AudioRendererImpl::Render` on `Media`, every ~20 ms, with gaps of 307-819 ms on the stream page, the hall and LIVE).
   Late pulls are skipped, so its time is lost: the outgoing ran at 0.3-0.8 of real time between jumps. The incoming,
   whose sound a cued picture routes to the page's silent graph (render/cue-clock.ts, the audio device's thread), ran at
   1.00 when not jumped. The Media thread itself is not saturated (vpx 10-55% of each 100 ms); the whole two-core
   machine is: three pages × two 1080p VP8 decodes, their compositing, the capture's copy and the encoder.
5. **Not the cause:** the sound page's PCM reaches the encoder evenly through every fade (capture rows: gaps ≤ 141 ms,
   media = wall), so the encoder's sound-paced frame writer is not starved of sound.

## Options (cost and risk to the hall and the stream)
- **A. A crossfade's pictures are brought back by speed, not jumps (chosen to build).** BackgroundMedia passes
  playback.ts's existing `ease` seam (a22-fade's) for the two pictures of a crossfade, on every page, from the crossfade's
  state to its end: no re-aim after a start or landing, no jump for a small move the engine sends, speed by the usual
  proportional rule within the limits, a jump only past them. Removes the jump freezes on the hall, LIVE and the stream
  page, and the CPU each jump wastes (a flush and a re-decode from the keyframe, three pages at once). Cost: small, in one
  file plus a limits constant. Risk: a picture may run up to the jump limit behind its sound during a fade (lip sync); on
  a fast computer nothing changes (in step, dead band 12 ms). Outside fades nothing changes.
- **B. Every picture on the page's silent graph (its clock on the audio device's thread).** Stops the outgoing losing
  time. Widens QA21-S5-3 (the graph and the output held only while a cued picture uses it) to every background video:
  the owner's call. A later step if A's measuring still shows the outgoing jumping.
- **C. The encoder at normal priority during a crossfade or a Cue.** The stream's own frozen picture (item 2) is mostly
  this. Trades the hall's smoothness for the stream's on a two-core PC: the owner's call, after A's measuring shows how
  much A alone frees.
- **D. Decode the incoming ahead into a frame queue:** ~3 MB a frame (I420 1080p) × tens of frames × three pages, a new
  video path for the hall, and no help for the outgoing or the encoder. Not proposed.
- **E. Hardware decode:** a chipless two-core PC has none, VP8 rarely has one on Windows; nothing to switch on. Not proposed.
- **F. The stream page's lower resolution for the outgoing:** decoding costs the file's size, not the drawn size; it saves
  only compositing on one page. Not proposed.

## Questions and answers
- QF-1 (to lead 2, 11:40): the pictures' numbers. Lead 2's decision, word for word: "QF-1, my decision: yes, design A
  with the sound's numbers: up to ±8% with pitch kept, a jump only past 0.5 s, from the crossfade's start to its end;
  outside fades nothing changes."
- The owner, relayed by lead 2: QA23-FADE-5 "Hold the crossfade (Rec.)" (the crossfade and its guide sentence stay off
  the release being published). B and C are for the owner after A is measured; C also covers Cue's 8-66 dropped stream
  frames, which the owner chose to ship now and fix after (QA23-CUE-4).

## Commits (s59-a22-fade-picture)
- ec043f7ba Red. FADE_PICTURE_LIMITS (= FADE_SOUND_LIMITS), a no-op seam render/picture-fade.ts,
  render/picture-fade.test.ts (when a real crossfade is on; its two pictures; the ease's window with a manual Go's 0 ms
  pair and a picture made inside its fade left out; startPlayback with a slow stand-in picture: the outgoing one losing
  a quarter of its time and the incoming one moving 0.15 s late are never frozen in a jump in the fade; out of a fade a
  0.3 s offset still jumps as before), and video-cue-cost.spec.ts's new check: no picture on the hall, LIVE or the
  stream page frozen in a jump at any moment of a fade (each page's seeking..seeked/emptied of its background videos;
  a jump begun before the fade counts), with the recording's blended frames kept as evidence (not asserted).
- 7ef746fff Fix. picture-fade.ts: crossfadeOn (a crossfade with a length, not over by the engine's time, held while
  paused: as program/sound.ts after a22-review-fade M1), crossfadeOf (the outgoing picture by its playback's key, the
  incoming one by its cue), pictureEase (FADE_PICTURE_LIMITS while its crossfade is on; one made inside that fade is
  put in place as ever, E5). BackgroundMedia.tsx: each VideoSlot is told the crossfade it is one of and passes
  pictureEase to startPlayback; playback.ts's own `ease` (a22-fade's seam, unchanged) does the rest. The operator
  guide's crossfade note says what is true now.
- 70cef80ad The test's stand-in `ended` as a readonly field (eslint), the ease calls as Prettier writes them.
- f09e26e2b Merge of s59-a22-fade's final head 9a9c2c520 (no conflicts).

## Checks (local, worker)
- unit-115122 (red, ec043f7ba): picture-fade.test.ts 6 failed / 2 passed, each for its reason: the seam's null/false;
  the outgoing picture frozen 820 ms and the incoming one 1,400 ms in jumps inside the fade (as on CI); the two
  as-before guards pass.
- checks fade-picture-whole (7ef746fff, whole suite): 3 typechecks 0, build 0; unit 942 files passed / 1 failed /
  1 skipped, 7,559 tests passed / 1 failed / 18 skipped. The one failure was a22-fade's own red then
  (sound-fade.test.ts, fb293edde; fixed in its cbcf5fd0a). eslint 1 error and prettier on picture-fade.test.ts: fixed in
  70cef80ad.
- checks fade-picture-render (70cef80ad, render/): ALL CLEAN, 51 files / 371 tests.
- checks fade-picture-final (f09e26e2b, whole suite): ALL CLEAN: 943 files passed / 1 skipped, 7,560 tests passed / 18 skipped; 3 typechecks, eslint, prettier, build. READY-LOCAL.

## CI (none yet: after the release, when lead 2 says)
The asks are listed in the progress file under "CI asks for after the release".

## Open points
- B (every picture on the page's silent graph) and C (the encoder's priority during a crossfade or a Cue) are the
  owner's, after A's CI and Windows measuring: the cost spec's report now has blendedFrames, pictureFreezes and the
  per-round dropped frames to judge them.
- On CI's two-core Windows the outgoing picture's own time may still run slow (its muted sound's stand-in sink); with
  A it is eased up to 8% and jumps only past 0.5 s, so a 2 s fade may still hold one jump of it. The new e2e check
  is strict (no picture frozen in a jump in a fade): if it stays red for that reason only, that is the evidence for B.
- phase1 is not merged in (the release lead's phase1 is mid-release): merge the published phase1 before the CI ask.

## B: every picture of a crossfade on the page's silent graph (the owner's QA23-FADE-6, "Try B in parallel (Rec.)")
Branch `s59-a22-fade-pictureb`, worktree `N/wt/a22-fade-pictureb`, made by hand from s59-a22-fade 93ae1adcb (A in).
- a539a5c76 Red: no-op seams fadeClock (cue-clock.ts) and crossfadeClock (picture-fade.ts); fade-clock.test.ts and a
  new case in picture-fade.test.ts (a picture whose own clock runs at 0.4x through a 2 s fade must show no jump and
  nothing still for 100 ms; outside a crossfade and at a manual Go's cut nothing is taken). unit-170748: 3 failed /
  25 passed, each for its reason (nothing taken; the graph rested while the outgoing picture still played; the 0.4x
  picture jumped twice in the fade).
- f56ee7691 Fix: cue-clock.ts fadeClock (a playing picture's sound taken into the page's silent graph mid-play, only
  into a graph that is made and running and not resting, never started for it (QA22-CUE-2), never a picture already on
  it (its cue's), unmuted only into the graph, kept as a graph user until the picture is let go); picture-fade.ts
  crossfadeClock (once its real crossfade is on; never outside one, never at a manual Go's cut); BackgroundMedia.tsx
  (each VideoSlot keeps one for its element, let go after its playback when it unmounts). Cost spec evidence:
  pictureClocks.
- be03fd31b a22-review-fade's SHOULD (preliminary review of f56ee7691: no MUST): each picture's own time every 20 ms
  for 600 ms after its clock changes, and the longest it stood still while playing then (evidence only).
- c8b31d126 eslint (prefer-optional-chain).
- checks fade-pictureb-whole (be03fd31b): unit 968 files / 7,866 tests passed; eslint 2 errors, fixed in c8b31d126.
  checks fade-pictureb-final (c8b31d126, whole suite): ALL CLEAN, 968 files passed / 1 skipped, 7,866 tests passed /
  18 skipped. READY-LOCAL; a22-fade merges it for the one combined ask.
- Not judgeable here: whether Chromium keeps a picture moving smoothly the moment its sound changes sinks mid-play
  (pictureClocks' longestStillMs on CI shows it), and that a graph-pulled outgoing keeps real time on CI's Windows
  (the incoming, cue-routed, ran at 1.00 in 84620).

## CHANGELOG line (draft)
During a crossfade on a slower computer, the pictures on the hall's screens and the stream keep moving instead of
pausing for a moment: a picture a little out of step is brought back by playing slightly faster or slower.

## Handover (STOPPED 17:37, Tue 24 Nov; for the next release)
- The owner held the crossfade and x86's sound window for the next release (QA23-FADE-8, relayed by lead 2: the Mac
  stream's lip sync wanders 300-440 ms with x86's separate window). Nothing of this is in the release.
- A: s59-a22-fade-picture f09e26e2b (already in s59-a22-fade from 93ae1adcb). B: s59-a22-fade-pictureb c8b31d126 on
  s59-a22-fade 93ae1adcb, a22-review-fade's SHOULD included (be03fd31b); whole suite ALL CLEAN; posted on the board
  for a22-fade. Both local only: no CI was ever asked for either.
- Next: merge B into s59-a22-fade's newest head, merge the published phase1, then one targeted ask (the asks listed in
  N/reports/a22-fade-picture-progress.md: the cost spec + video-cue-crossfade + background neighbours + the unit
  files, both, repeat 2). Read the cost spec's report: pictureFreezes (must be []), pictureClocks (each clock change's
  longestStillMs: B's mid-play switch), blendedFrames and each round's dropped frames (option C, the encoder's
  priority, is still the owner's).
