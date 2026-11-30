# a22-x86sync progress (lead 2's agent, alpha.23): the Mac stream's lip sync with x86's separate sound window

- 00:02 Wed 25 Nov: read a23-night-common, my brief, a22-fade2.md, x86.md, a22-review-x86.md, a22-fade.md's handover.
  Worktree N/wt/a22-x86sync on s59-a22-x86sync from s59-a22-fade c6574998b (by hand, node_modules + vendor linked).
- 00:1x: read the two kept CI recordings with the bundled FFmpeg (no e2e):
  - x86 (a22-fade-1124-145657-55108, Mac, "Drashti 2026-11-24 04-28.mkv"): the BEEPS are exactly 1.000 s apart on the
    file's (sound) clock and the file runs at real time (28.9 s of sound for 29.2 s of encoding); the FLASHES are
    irregular (gaps 0.63-2.1 s; 8 of 29 missing; offsets -235..+391 ms). So the sound page is steady; the picture
    page's pictures wander and skip.
  - phase1 baseline (a22-fade2-1124-170732-87569 repeat1, "06-21.mkv"): flashes exactly 1 s apart. Its file holds
    only 16.9 s of sound for 22.6 s of encoding: after set-playback (12 s in) the file's clock ran at ~0.4x, from about
    30 s after the stream page opened = Chromium's silent stand-in sink (phase1 has no keep-awake constant). That is
    the baseline's "only 3 flashes after the settle": a phase1 fault, already fixed on this branch by a22-cue's
    constant (x86's file runs at real time). And in it the picture slowed WITH the sound (still 1 flash per file
    second): the whole renderer slowed once it played no audio.
- 00:2x: local Electron 44.4.5 experiment (no app, no e2e; N/logs/a22-x86sync/exp-clock/, a generated placeholder
  clip): hidden windows (offscreen and not), a muted <video> with a sound track, its media time against the wall
  clock for 25 s, all processes throttled with `taskpolicy -b` to stand in for CI's slow Mac:
  | the page | media clock / real time |
  |---|---|
  | muted video alone (x86's picture page) | 0.20-0.21 |
  | + a running AudioContext with the keep constant only | 0.20-0.22 (no help) |
  | + an <audio> of the same file through Web Audio (phase1's stream page) | 0.95-0.96 |
  | the video's own sound pulled by the page's silent graph (the cue/fade clock) | 1.000 (within 12 ms) |
  | the same, routed 8 s into play | 0.2x until then, 1.000 after (no jump) |
  Unthrottled, all keep real time (this Mac is fast). Chromium's trace: no renderer is backgrounded (is_backgrounded
  false for all), so it is not process priority.
- CAUSE: a muted picture with a sound track runs on Chromium's timer-paced stand-in sink (cue-clock.ts and
  picture-fade.ts say so too); on a starved media thread its late pulls are skipped and it loses time. Phase1's
  stream page also played the stream's sound, whose real-time pulls kept that thread awake (0.95x); x86 moved the
  sound away, so the picture page's videos lose time (0.2x throttled here), fall behind and are jumped every 0.25 s:
  the recording's flashes come 0.1-0.4 s late or are skipped, while the sound page (pulled by its device) is steady.
- The S6 set-up weakness in the phase1 baseline: (a) "3 flashes after the settle" = phase1's silent stand-in sink 30 s
  after the page opened (fixed on this branch by the constant); (b) "players 0.26-0.36 s apart for 20 s" = most likely
  phase1's 2% sound correction (SOUND_LIMITS) on the slow VM, now 8% here (QA23-FADE-7); not x86's.
- 00:23 CHECKPOINT 1 to lead 2: cause found; design options A (rec.)/B/C in N/reports/a22-x86sync.md; waiting for the go.
- 00:30 65782c5d7 Red S6 (per-flash bound + no flash skipped, test only). Red unit d41cc3874 (cue-clock, playback, src/main/picture-clock-pages): unit-003040 12 failed / 58 passed, each for its reason (StreamPictureClock / setPictureClock missing; no setter of the page clock).
- 00:3x 95ac45329 the fix (cue-clock shared routes + StreamPictureClock, playback setPictureClock, program/main.tsx;
  S6 also checks the clock marker). checks fix1: eslint 1 error (a test's type assertion), fixed; fix2 ALL CLEAN
  (15 files / 121 tests). Whole suite whole1 (BASE=c6574998b): ALL CLEAN, 980 files / 8,017 tests (18 skipped as before).
- 00:41 Windows-only CI a22-x86sync-1125-004133-68652 on 95ac45329: stream-lip-sync, sound-delay, stream-program,
  stream-sound-recovery, video-cue-crossfade, video-cue-primed, background-handover + units cue-clock, playback,
  picture-fade. Scratch branch s59-a22-x86sync-red 65782c5d7 (worktree N/wt/a22-x86sync-red; never merged) ready for
  the Mac red proof. Asking lead 2 before each Mac ask.
- 00:42 READY-LOCAL s59-a22-x86sync 95ac45329; asking lead 2 for the Mac red proof (s59-a22-x86sync-red 65782c5d7, S6 only, os=macos repeat=1 keep=1), then the green (95ac45329, repeat=2 keep=1).
- 00:42 lead 2: both Mac asks approved as written, red first then green, but NOT YET (a22-ltlive holds the one Mac slot); lead 2 says when. a22-review-x86sync reviews 95ac45329 read-only: head left alone unless the Windows ask fails.
- 01:0x review a22-review-x86sync MERGE AFTER FIX (M1; S1, S2). Local trial exp3 (N/logs/a22-x86sync/exp-replay/): a taken element, its route let go, played again: unthrottled 4.95 s in 5 s; throttled (taskpolicy -b) 2.74 s in 15.2 s unrouted (0.18x) against 15.04 s rerouted (1.000). Red 47a10dddc (unit-010357: 4 failed / 21 passed, each for its reason). Fix 18ef7b893; checks m1-1 ALL CLEAN (render, program, stream-sound folders + pages test: 67 files / 459 tests).
- 01:09 Mac RED ask a22-x86sync-1125-010934-5321 queued on s59-a22-x86sync-red 65782c5d7 (lead 2's go). Whole suite whole2 on 18ef7b893: ALL CLEAN, 980 files / 8,020 tests (18 skipped).
- 01:2x 04852562d test only: SlideView retry through startPlayback (checks retry2 ALL CLEAN, 72 tests). Windows CI 68652 on 95ac45329: SUCCESS (Windows e2e 14 passed; S6 no delay 72.8-72.9 ms each, +200 ms 237.6-270.6). Windows CI a22-x86sync-1125-012104-27216 on 04852562d (+ stream-link.spec.ts). CHANGELOG line names backgrounds, slides and decks (no links).
- 01:2x Mac RED a22-x86sync-1125-010934-5321 (run 45411122916, 65782c5d7) FAILED for its reason: try 1 offsets -195.5..+98.8 ms (median -25.7, old rule passes), failed at "each flash a second after the one before" (gaps 733-1833 ms); its retry stopped at the set-up (pages 0.074 s apart). Log N/logs/a22-x86sync/ci-010934.log.
- 01:3x lead 2: treat the Windows +12..38 ms as a finding. Local trial exp4 (N/logs/a22-x86sync/exp-picture-lag/): the shown picture against its own currentTime, offscreen window: muted on its own clock 23 ms ahead, on the graph 12 ms ahead (median; a normal window 10 and 35): routing does not put the offscreen picture later than its clock. Pre-fix Windows S6 per-run constants already differ by 25 ms (35.2, 60.6); one post-fix run 72.9. Windows S6 repeat=3 asked on both heads to compare: a22-x86sync-1125-013241-43288 (65782c5d7, old) and a22-x86sync-1125-013241-43298 (04852562d, new).
- 01:52 Windows CI a22-x86sync-1125-012104-27216 on 04852562d: SUCCESS (Windows e2e 21 passed, 6.2 min, no retry). S6:
  no delay 52.6 85.6 18.6 16.8x4 50.8x4 ms (median 50.8), +200 ms 216.1 / 250.1. Log N/logs/a22-x86sync/ci-012104.log.
- 01:53 green Mac ask a22-x86sync-1125-015338-67440 on 04852562d (stream-lip-sync + stream-link, macos, repeat 2, keep=1).
- 01:54 WITHDREW the green Mac ask a22-x86sync-1125-015338-67440 (lead 2: a22-trimsave has the Mac slot); re-send as it was when lead 2 says.
- 02:06 lead 2: Mac CI on HOLD again (the alpha.22 gate failed on a Mac flake); the green Mac ask waits for lead 2. Windows S6 x3 on the OLD head 65782c5d7 (43288, run 45417510312, 3 passed): medians 65.4, 47.0, 53.4 ms (each flash 14.0-65.4), +200 ms 214.4-262.1. Log N/logs/a22-x86sync/ci-013241-43288.log.
- 02:07 Windows S6 x3 on the NEW head 04852562d (43298, run 45417990978, 3 passed): medians 34.4, 11.1, 70.0 (flashes 0.4-78.8), +200 ms 205.0-281.3. Five runs each: before 35.2-65.4 (mean 52.3), after 11.1-72.9 (mean 47.8): no shift; frame-grid steps of 33-34 ms within runs. Options A (rec., no change)/B (encoder one-frame bias, later)/C to lead 2.
- 02:10 lead 2: A (no change); B to the owner as QA23-X86SYNC-2, held; head left at 04852562d; the green Mac ask on hold until lead 2 says. CHECKPOINT: READY-LOCAL 04852562d, waiting.
- 08:56 green Mac ask a22-x86sync-1125-085609-11105 queued on 04852562d (lead 2: Mac open, one at a time, first through).
- 09:03 lead 2 WITHDREW the green Mac ask a22-x86sync-1125-085609-11105 before it was sent (alpha.22 gate fixes first, the owner's "Fix first"; nothing about this branch). Not re-sent; waiting for lead 2.
