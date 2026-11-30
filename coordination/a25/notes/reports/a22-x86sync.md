# a22-x86sync (lead 2's agent, alpha.23): why x86's separate sound window makes the Mac stream's lip sync wander

Branch `s59-a22-x86sync` from `s59-a22-fade` c6574998b (made by hand), worktree `N/wt/a22-x86sync`. No commits yet.
No CI asked. Steps: `N/reports/a22-x86sync-progress.md`.

## Cause (checkpoint 1, Wed 25 Nov 00:23)
**x86 moved the stream's sound out of the picture page, and with it the only thing that kept that page's pictures on
real time.** A muted picture that has a sound track plays on its sound's clock, and muted that sound goes to
Chromium's timer-paced stand-in sink (render/cue-clock.ts and picture-fade.ts found the same). On a starved media thread
the stand-in's late pulls are skipped and the picture loses time. Before x86 the same page also played the stream's
sound, whose pulls come from the sound device's real-time thread and kept that media thread awake; after x86 nothing
does. The picture page's videos then fall behind, are jumped every 0.25 s (PICTURE_LIMITS), and the recording's
flashes come late or are skipped, while the sound page (pulled by its device) stays exact.

Evidence:
1. The kept CI recordings, read with the bundled FFmpeg (scripts N/logs/a22-x86sync/ana/):
   - x86, CI's Mac (a22-fade-1124-145657-55108, "Drashti 2026-11-24 04-28.mkv"): beeps exactly 1.000 s apart on the
     file's clock, the file at real time (28.9 s of sound for 29.2 s of encoding); flashes irregular, 0.63-2.1 s
     apart, 8 of 29 missing, each 3-5 frames long (so not the encoder's sampling): the PICTURE wanders.
   - phase1, one page (a22-fade2-1124-170732-87569 repeat1, "06-21.mkv"): flashes exactly 1 s apart.
2. A local Electron 44.4.5 trial (no app, no e2e, a generated clip; N/logs/a22-x86sync/exp-clock/): a muted video in a
   hidden window, its media time against the wall clock over 25 s, the processes throttled with `taskpolicy -b` as a
   stand-in for CI's slow Mac:
   | the page | media clock / real time |
   |---|---|
   | the muted video alone (x86's picture page) | 0.20-0.21 |
   | + an AudioContext holding its output with the keep constant | 0.20-0.22 (no help) |
   | + an <audio> of the file through Web Audio (phase1's stream page) | 0.95-0.96 |
   | the video's own sound pulled by the page's silent graph (cue/fade clock) | 1.000 (within 12 ms) |
   | the same, routed 8 s into play | 0.2 until then, then 1.000, no jump |
   Unthrottled, every set-up keeps real time on this Mac. A Chromium trace shows no renderer backgrounded
   (is_backgrounded false for all four), so it is not process priority.
3. Why Windows is steady: there the stand-in loses time only on a busy media thread (a22-fade-picture's 0.3-0.8 of
   real time in a two-1080p crossfade); S6's single small video leaves it idle and on time.

Not the cause: AudioContext.outputLatency/baseLatency (the encoder takes the graph's samples as rendered, before any
output latency); the two pages' clocks (both Date.now() on one computer); the encoder's timestamps (it counts frames
against sound samples, and the sound is exact); the sound page's 30 s silent stand-in (its constant holds it while
recording: the file runs at real time).

### S6's set-up weakness in the phase1 baseline (the brief's third point)
- "Only 3 flashes after the +200 ms settle": phase1 has no keep constant; 30 s after the stream page opened Chromium
  moved its mix to the silent stand-in sink, and the file's clock ran at ~0.4x (16.9 s of sound for 22.6 s of
  encoding). A phase1 product fault, already fixed on this branch by a22-cue's constant.
- "Players 0.26-0.36 s apart for 20 s": most likely phase1's 2% sound correction (SOUND_LIMITS) on the slow VM; this
  branch closes it at 8% (STREAM_SOUND_LIMITS, QA23-FADE-7). Not x86's.

## Design options for lead 2 (recommendation first)
- **A (rec.)**: on the stream's picture page only, while it captures for the encoder (live or recording), every playing
  picture's sound is pulled by the page's silent graph (the cue/fade clock), so its clock is the sound device's, like
  the sound page's players.
  - Hooked in render/playback.ts through a provider only program/main.tsx sets: background, slide and deck videos are
    covered without touching L8's files.
  - One shared, counted route per element in render/cue-clock.ts, so a cue's or a crossfade's stop never unhooks it.
  - Its keep constant only while capturing (or a cue waits). Chromium cannot give a taken sound back, so a picture
    taken while recording stays on the graph until it is let go; with the constant off, that graph drifts back to
    Chromium's stand-in after 30 s, as the sound page's does: an idle stream page holds no output open (QA22-CUE-2).
  - Red first: unit tests for the route, its count and the constant's gate; S6 gains a per-flash bound (every flash
    within the limit of the half's trail), red on this head on CI's Mac (one Mac ask, through lead 2), green after.
- **B**: A on every page (the hall's and LIVE's pictures against the audio player window have the same two-renderer
  shape). Wider; it holds the hall's output while a show plays. A later step.
- **C**: give the stream's sound back to the picture page (undo x86's split). Loses x86's reason (sound stalls behind
  picture decoding on two-core Windows).

## Lead 2's answer (QA23-X86SYNC-1, answered by lead 2, the owner asleep), word for word
"Go ahead with A (logged as QA23-X86SYNC-1, answered by lead, the owner asleep). Conditions, each with a test: (1)
nothing audible leaves the picture page through the silent graph, so the stream never gets the sound twice and the hall
gets none; (2) when the stream and recording stop, the picture page falls back and holds no sound output open after the
30 s stand-in (QA22-CUE-2); (3) the hall's screens behave exactly as today (B not taken); (4) routing on or off mid-play
causes no jump, and an element that leaves or is replaced releases its route (no leak across many cues). Red first,
unit tests, then S6's per-flash bound. Mac CI: yes, one ask, but tonight it's one Mac ask at a time and cap-realc's is
running now. Build and run local checks as a worker first, write the ask (os=macos, S6's spec only, repeat 1 for the red
proof on the old head if you need it, then the green), and ask me just before you send it. If the gate goes green, no
NEW Mac ask may start until the Release run's Mac build has a runner. Windows-only asks are free. The crossfade and x86
stay held by the owner's QA23-FADE-8; this is the proof he decides on later."

## The fix (design A), commits on s59-a22-x86sync
- 65782c5d7 **Red** (test only): S6 (tests/e2e/stream-lip-sync.spec.ts) also holds every flash a second after the
  one before (within the limit, 0.083 s) and each beep within the limit of the half's own median offset. Read against
  the kept recordings: phase1's flash gaps 0.967-1.033 s and beeps at most 62 ms from their median (passes); x86's
  gaps 0.63-2.1 s and beeps up to ~300 ms from it (fails).
- d41cc3874 **Red** (unit, lead 2's four conditions): render/cue-clock.test.ts (the stream picture clock: taken
  mid-play with no seek, pause or speed change; only into the gain of nothing; the output awake only while capturing,
  or while a cue waits; routes let go with their pictures, none left after 40 cues; a cue's or a crossfade's stop never
  unhooks it; waits for a resting graph; none where no graph or a refused source), render/playback.test.ts (a muted
  picture given once, already muted, let go after its file; never a heard sound; nothing where none is set),
  src/main/picture-clock-pages.test.ts (only program/main.tsx sets it; its entry is stream.html's alone). Seen
  failing for its reason: unit-003040, 12 failed / 58 passed (StreamPictureClock and setPictureClock missing; no setter).
- 95ac45329 the fix:
  - render/cue-clock.ts: one route per picture on the page's silent graph whoever holds it (cue 'graph', crossfade
    'fade', stream 'stream'; data-cue-clock shows the first of those), so no stop unhooks a picture another still
    holds; the graph's constant (`awake`) on only while a user wants the output awake. `StreamPictureClock`: while the
    encoder takes the page's pictures (context.capturing: live or recording) each playing picture is taken into the
    graph once it runs, mid-play; capturing stops: the constant comes off (exact zeros, so Chromium's 30 s stand-in
    takes the output: QA22-CUE-2), the taken picture stays pulled (a taken sound cannot be given back; unpulled, its
    picture would stop), a waiting one is not taken; each route let go with its picture.
  - render/playback.ts `setPictureClock`: each muted picture given as its playback starts, let go after it stops and
    lets go of its file. program/main.tsx alone sets it (the hall's screens, LIVE and every other page unchanged).
  - S6 also checks the picture on the graph while recording and not before (judged after the lip-sync verdicts, so the
    red proof fails on the lip sync itself).
  - cue-clock.test.ts: in one new test the stand-in context starts after the picture is taken (a resting graph wakes a
    moment after it is asked, as in the cue tests); no expectation changed.
- Checks: fix1 (targeted) typechecks/prettier/build clean, unit 15 files / 121 tests passed, eslint 1 error in the
  new test (a type assertion), fixed; fix2 ALL CLEAN (15 files / 121 tests). BASE=c6574998b (the fade head this
  branch starts from), so eslint/prettier read only this branch's files.
- No guide words: nothing an operator sees or does changes.
- Whole suite whole1 on 95ac45329 (BASE=c6574998b): ALL CLEAN, 980 files / 8,017 tests passed (18 skipped, as before).
- CI: Windows-only a22-x86sync-1125-004133-68652 on 95ac45329 (S6 and its neighbours + 3 units). Mac: waiting for lead 2.

## a22-review-x86sync (MERGE AFTER FIX on 95ac45329) and what was done
- **M1** (a picture whose sound was taken once and plays again after capturing stopped is never pulled again):
  - Local trial first (N/logs/a22-x86sync/exp-replay/, Electron 44.4.5, a generated clip): a taken element, its
    route let go, given its file again and played. Unthrottled it still played (4.95 s in 5 s); throttled with
    `taskpolicy -b` it ran at 0.18 of real time unrouted (2.74 s in 15.2 s) against 1.000 routed again (15.04 s in
    15.02 s). So not a freeze here but the slow idle pace, on a busy computer.
  - Red 47a10dddc (unit-010357: 4 failed / 21 passed, each for its reason): the replay after capturing stopped is
    pulled (resumed, routed, unmuted, 'stream', the constant off); DeckStep's Previous/Next replay of one element,
    three rounds while capturing and three after; and S1 below. The many-cues test now expects the graph up while
    capturing and resting once capturing stops (S1's rule; its other expectations unchanged).
  - Fix 18ef7b893: `take()` engages an element that already has a source on the page whether or not it captures, its
    output not kept awake then; a rest leaves such a picture waiting for the graph.
- **S1** (the graph rests and wakes between pictures while capturing): taken. From its first picture while capturing,
  the clock is one awake user of the graph until capturing stops: on air the device neither stops nor starts between
  pictures, and the next picture is taken as its playback starts, before it plays.
- **S2** (stream links on the stream page not covered): NOT taken, written down as a known gap. A link's live-stream
  player (render/live-playback.ts) cannot seek and gives up at any speed but 1 on CI (x54); moving its sound onto
  another clock is untried and could make it give up, so it is neither cheap nor plainly safe. The CHANGELOG line now
  says "videos".
- **S3** (the S6 red not yet seen on CI's Mac): the red ask below, first in line after a22-ltlive.
- Nits: the holder's index guarded; the awake count no longer clamped at 0. hold() reusing a route of another graph:
  one graph per page in production, left. The stream-service gap when the operator stops in the second the worker
  restarts (no contextChanged): not this branch's file, for lead 2.
- Checks: m1-1 ALL CLEAN (render, program and stream-sound folders + the pages test: 67 files / 459 tests); whole suite whole2 on 18ef7b893 ALL CLEAN (980 files / 8,020 tests, 18 skipped as before).
- **Mac red proof** a22-x86sync-1125-010934-5321 (run 45411122916, s59-a22-x86sync-red 65782c5d7 = the fade head +
  S6's new bounds, macos, repeat 1, keep=1): FAILED FOR ITS REASON. Try 1 (56.3 s) reached the verdicts: each beep
  after its flash -25.7 -176.6 -24.4 -157.4 89.6 -121.7 71.5 -195.5 65.7 -134.3 98.8 ms (median -25.7 ms, inside the
  old median rule: the old spec would have passed), and failed at the new bound "no sound delay: each flash a second
  after the one before (ms between flashes: 1167 1833 1133 767 1200 800 1267 733 1200 767)". The retry (26.6 s)
  stopped at the set-up ("the stream's two pages in step first": 0.074 s against 0.05; the wander itself, before any
  recording) and proves nothing either way. Job log N/logs/a22-x86sync/ci-010934.log.
- Windows CI a22-x86sync-1125-004133-68652 on 95ac45329 (run 45408389357, 01:14): SUCCESS. Ubuntu whole unit suite
  979 files / 8,003 tests passed (32 skipped), lint clean; Windows e2e 14 passed (2.5 min), no retry, nothing flaky;
  units 3 files / 78 tests. S6 on Windows: no delay 72.8-72.9 ms each (was 35-61 on x86 before this fix), +200 ms
  237.6-270.6 ms. Steadier (0.1 ms spread against 26), but the sound now comes a steady ~73 ms after its picture:
  inside the limit (83 ms) by 10 ms. Likely the encoder's own mapping (pictures and sound placed as they arrive, the
  sound's way through Web Audio, its track and worker later than the picture's), no longer hidden by the picture's
  lag. Watch it in the Mac green; if a median passes 83 ms there, it is a finding to bring to lead 2 (compensating
  that latency), never a wider limit. Job log N/logs/a22-x86sync/ci-004133.log.
- Re-review of 18ef7b893: MERGE once the Mac red and green are in, no MUST. Its two asks done: 04852562d (test only)
  covers SlideView's retry through startPlayback and the page's clock (checks retry2 ALL CLEAN, 2 files / 72 tests);
  links kept out of the CHANGELOG line. stream-link.spec.ts added to the Windows ask and to the green Mac ask.
- Windows CI a22-x86sync-1125-012104-27216 on 04852562d: the same specs + stream-link.spec.ts, 3 units.

## The Mac asks to send (each only after lead 2 says, one at a time)
1. Red proof, the old head: from N/wt/a22-x86sync-red (s59-a22-x86sync-red 65782c5d7 = c6574998b + S6's new bound,
   never merged): `HEAVY_ROLE=worker HEAVY_WHO=a22-x86sync N/bin/ci-ask tests/e2e/stream-lip-sync.spec.ts os=macos
   repeat=1 keep=1`. Expected: fails at "each flash a second after the one before" or "each beep within 83 ms of the
   half's median" (the wander), not at the set-up.
2. Green, the fix: from N/wt/a22-x86sync (s59-a22-x86sync 04852562d, after its Windows ask and lead 2's word):
   S6 with repeat=2 and stream-link.spec.ts with repeat=1. ci-ask takes one repeat per ask, so either one ask
   `tests/e2e/stream-lip-sync.spec.ts tests/e2e/stream-link.spec.ts os=macos repeat=2 keep=1` (stream-link twice;
   rec.: one Mac slot) or two asks (S6 repeat=2, then stream-link repeat=1).
   Expected: both halves' flashes a second apart, each beep within 83 ms of its median, marker 'stream' while recording.

## Open points
- B (lead 2: not taken): the hall's screens' muted pictures run on the same stand-in clock against the audio player's
  window; on a busy computer they can lose time the same way (the known "CI Mac VM video at 0.85x"). A later step.
- video-cue-cost.spec.ts goes live: with this, the stream page's crossfade pictures are on the graph through the fade
  (fadeClock then takes nothing more). It belongs to the crossfade's own combined ask (held, QA23-FADE-8).
- After a recording stops, a picture already taken keeps playing on the graph; once Chromium's stand-in takes the
  silent output (30 s), that picture is paced as a muted one is today (the preview only, off air).

## CHANGELOG line (for the lead, with x86)
On a busy computer, the videos in the stream (backgrounds, slides and decks) keep in time with the stream's own sound
while it is live or recording.

## Lead 2's finding to explain: Windows S6 at 72.9 ms after the fix (35-61 before)
Lead 2's three questions, from the code and the runs:
- **Does the picture page's graph add its outputLatency/baseLatency to the pictures' clock?** Not that I can see. Chromium's
  media element source passes no output delay, so the routed picture's clock is the graph's pull itself. Locally
  (exp4, N/logs/a22-x86sync/exp-picture-lag/: each shown frame's media time against the element's own currentTime at
  its presentation), the offscreen window's picture is 23 ms ahead of its clock muted and 12 ms ahead on the graph
  (median): routing does not put the picture earlier.
- **Does the encoder place sound by arrival?** It counts the sound by its samples (exact) and gives each frame the newest
  picture as the sound arrives (pipeline.ts writeAudio). Frame k (stamped k/30 s) is written once the sound reaches
  (k+1)/30 s, so it shows the picture of a frame later than its stamp: by itself the sound comes 0-33 ms after its
  picture, and where in those 33 ms depends on where the flash falls on the frame grid. On top of that the sound's own
  way to the encoder (its render, track, worker, port) is longer than the picture's. That is why the offsets step by
  whole frames (33-34 ms) and why each run sits at its own level.
- **Is the sound page's own latency compensated?** No: neither page's way to the encoder is compensated. Each page's
  element is kept on the engine's time to within its correction's dead band (|offset| < 12 ms: speed 1), so two pages
  can also settle up to ~24 ms apart, steady through a run.
- Numbers, Windows S6 with no sound delay, by run (median, ms): before the fix 35.2 (a22-fade2 110327 run 1) and 60.6
  (run 2); after it 72.9 (68652) and 50.8 (27216, offsets 16.8-85.6). The repeat=3 runs on both heads follow.
- **Windows S6, five runs on each head** (no sound delay; each run's median, then its flashes' range, ms):
  | head | run medians | flashes, lowest to highest | mean of medians |
  |---|---|---|---|
  | before the fix (x86: dc8a31a4e x2; 65782c5d7 x3, a22-x86sync-1125-013241-43288) | 35.2, 60.6, 65.4, 47.0, 53.4 | 14.0 to 65.4 | 52.3 |
  | after it (95ac45329 68652; 04852562d 27216 and x3, a22-x86sync-1125-013241-43298) | 72.9, 50.8, 34.4, 11.1, 70.0 | 0.4 to 85.6 | 47.8 |
  With the +200 ms delay: before 214.4-275.7, after 205.0-281.3. Every run passed; no retry.
- **So the fix did not move Windows.** The 72.9 was one run's level, not a shift. Within a run the offsets sit on whole
  recording frames (16.8 / 50.8 / 85.6; 0.4 / 34.4 / 67.4: 33-34 ms apart): the encoder's frame grid, a flash landing on
  one frame or the next as the pages' small corrections move it. Each run's level is where its flashes fall on that
  grid, plus where each page settled inside its ±12 ms dead band.
- **What could still be corrected (options for lead 2, recommendation first):**
  - **A (rec.): nothing for this proof.** Windows is at today's offset (means 48 against 52 ms), every run inside the
    limit, and S6's per-flash bound held in all ten.
  - **B: the encoder's one-frame bias, as its own item for later (alpha.24 at the earliest).** Give frame k the newest
    picture when the sound reaches k/30 s, its own stamp, not (k+1)/30 s (pipeline.ts writeAudio's `due`). Every
    stream's and recording's sound would come 33 ms earlier against its picture: Windows' means ~15-19 ms, phase1's Mac
    medians 28-42 -> about -5 to 9. But it moves every stream by a frame, the camera's too (an operator's tuned sound
    delay is then a frame off), so it is a show change for the owner, red first with a unit test of the frame mapping,
    off x86's path.
  - **C: compensate each page's way to the encoder** (timestamps through both pages to the worker). Larger, and
    unmeasured per computer; not now.
- The red Mac proof's retry stopped at the set-up (the pages 0.074 s apart, limit 0.05): the known slow-VM set-up
  weakness (a22-fade2's handover), noted; the set-up is not loosened.
- Lead 2's answer, word for word: "A: no change for this proof. B goes to the owner as QA23-X86SYNC-2, held: it would
  move every stream's sound by a frame, a show change. Leave the head as it is."

## State (Wed 25 Nov ~02:1x)
- s59-a22-x86sync **04852562d** (local, never pushed): 65782c5d7 Red S6, d41cc3874 Red unit, 95ac45329 the fix,
  47a10dddc Red M1/S1, 18ef7b893 M1/S1 fix, 04852562d SlideView retry test. Whole suite whole2 ALL CLEAN on 18ef7b893
  (980 files / 8,020 tests); 04852562d adds one test (checks retry2 ALL CLEAN). Review: MERGE once CI's Mac S6 red and
  green are in (a22-review-x86sync, re-review), no MUST.
- CI: the Mac red seen failing for its reason (a22-x86sync-1125-010934-5321). Windows green on 95ac45329 (68652) and
  04852562d (27216, and S6 x3 in 43298); the old head's S6 x3 (43288) green.
- Waiting: the green Mac ask, `tests/e2e/stream-lip-sync.spec.ts tests/e2e/stream-link.spec.ts os=macos repeat=2
  keep=1` from N/wt/a22-x86sync on 04852562d, only on lead 2's word (Mac on hold for the alpha.22 gate; 67440 was
  withdrawn before it was sent).
- Scratch, never merged: s59-a22-x86sync-red 65782c5d7 (worktree N/wt/a22-x86sync-red).
- Held by the owner's QA23-FADE-8 with the crossfade and x86; QA23-X86SYNC-2 (B) held for the owner.
