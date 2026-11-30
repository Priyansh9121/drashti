# a24-golive: the operator window's Go work after LIVE's first moving frame

Claude builder for lead 2, Sat 28 Nov 2026 from 00:2x. Worktree N/wt/a22-golive, branch s59-a22-golive, from phase1
194292987. Cause: N/reports/a24-goearly.md, "Joined run 2, Mac M6". LIVE's real start was +22 ms. Released at LIVE's
rate, the operator window's Go work held its main thread from +17 to +118, so the spec saw no frame callback until
the third moving frame.

## Change

- render/cue-started.ts: two signs per cue.
  - 'rate': its rate set at Go, told by LIVE's ratechange as before.
  - 'shown': its first frame presented past where it was held, told by the new `watchFirstMove`
    (requestVideoFrameCallback; never for the held trimmed frame).
  - `cueShown` counts as a start too.
  - `afterCueStart(cueId, sign)` and `heldUntilStarted(…, sign)` default to 'rate'. `heldUntilShown` is the keeper's.
  - The 250 ms fallback and `cueGaveUp` are unchanged.
- render/BackgroundMedia.tsx:
  - LIVE's tellStart effect notes where its picture is held (the rate-0 warm-up), then on its start watches for the
    first moving frame. The watch is stopped with the effect.
  - A slot's activation waits for 'rate' on LIVE (`cueStartTeller`, its opacity, unchanged) and for 'shown' on a
    Screens preview.
- render/useCuedStart.ts: the scene keeper (LIVE's and the previews') and its release wait for 'shown'.
- The hall, the stream and the stage do not use these paths (no cueStartFirst), so they are unchanged.
- No words a user sees.

## Commits

- 53fb96645 Red: 3 tests (cue-started 2, go-moment 1). Each fails on its assertion: the work runs at the rate, and
  the 'shown' hold is false after the rate.
- 21b37def5 Fix, with lead 2's rule-3 tests:
  - go-moment: a Go cancelled or cleared within 250 ms runs nothing, not at the frame and not at the fallback; a Go
    replaced runs the new cue's work only at its own frame.
  - cued-start: the keeper held past the rate lets go at once on a Clear all, a Go undone, and a new cue's Cue.
  - cue-started: watchFirstMove (once, never for the held frame, stop); LIVE's own wait stays on the rate.

## Checks

- unit 26/26 (cue-started, go-moment, cued-start).
- checks golive ALL CLEAN: 3 typechecks, eslint 0, prettier, 483 render tests, build 0.
- unicode clean. Owner identity; no Co-Authored-By.

## CI

- Windows a22-golive-1128-003358-25669, run 46008263038, job 140542772576 (log read): **e2e 87 passed, 0 failed,
  0 flaky**, 3 skipped (the parked crossfade), no retry. That covers the 6 video-cue specs + live-column,
  live-sections, screens, deck-native-outputs (projector previews), live-holds-picture, at repeat 3. cost:104 and
  held-decoder 3 of 3. Units 26/26 x3. Ubuntu (whole suite) and gitleaks success.
- Mac: line 124 in N/ci/macq-a24.txt, the 6 video-cue specs + 3 units at repeat 5.

## Not covered by a unit test

- BackgroundMedia's and useCuedStart's choice of sign is JSX/hook wiring; the unit suite has no React renderer. The
  sign semantics and the waits are unit-tested; the wiring is proved by the e2e lines.

## CHANGELOG line (for the lead)

"At a cued video's Go, the operator window's previews now update just after LIVE's picture starts moving, so LIVE's
start is never held up by them."

## Review fixes (a24-review-golive.md: MERGE AFTER FIX)

- c237e1507: MUST-1. The tellStart effect's body moved into cue-started.ts as `tellCueStart(v, cueId)`. It is
  identical but for indentation (checked line by line, whitespace aside), and BackgroundMedia's effect is
  `return tellCueStart(v, cueId)`.
  - Five stand-in tests: warm-up then rate (rate told, 'shown' only at the first moving frame, once); keepAwake's wakes
    are no start; one watch through the later rates; no warm-up (watched from currentTime); stop and a new cue on the
    same element.
  - Mutations, each put back: no `??=` fails 1; 'shown' at the rate fails 3; a dead watch fails 4.
  - The NIT comments: cued-start.ts, go-moment.ts, Scene.tsx, cue-started.ts.
- checks golive-must ALL CLEAN (488 render tests, build 0); units 31/31 three times locally; unicode clean.
- Windows a22-golive-1128-012559-51403, run 46016005841: units 31/31 x3; Ubuntu whole suite 9852 passed, 32 skipped.
- Mac: line 124 (a22-golive-1128-012237-50077) was taken at 01:23 on 21b37def5. The move is verbatim, so it stands for
  c237e1507's behaviour.

## Mac line 124 (a22-golive-1128-012237-50077, run 46015446467, 21b37def5): crossfade:306 repeat 2, LIVE 35.21

- **LIVE's rate came at +36.0** (trace: pid 23867 SetPlaybackRate 1 at +36.0; warm-up at -72). The sound window was late
  too (+51); the hall (+1.9) and the stream (+3.5) were not.
- LIVE's first moving frame **1.033 was seen** (callback +65, expected display +68.2), so start = 68.2 - 33.3 = 35.2: the
  late rate alone. golive did what it was built for here. The first frame's callback came, and the keeper and the
  previews, which now wait for that frame, cannot have run over it.
- What held the rate: LIVE's main thread. Its timer ran at -26, then nothing until +61, and no rendering step from -60
  to +60. A task began about 1 ms before the early check was due (Go-25), so goearly could not get in. What that task
  was is not in the evidence. It is not golive's deferred work, which waits until at least +65; most likely it is the
  operator window's own render of the Go state.
- Across the run, LIVE's first callback was the first moving frame in 8 of 11 attempts, and its rate was over 15 ms late
  in 2 (+15.5, +36.0). goearly's own Mac line (no golive) had 10 of 10 and every rate under 8 ms. The samples are
  small, and this run shows no gain from golive.
- The 1.9 ms over the bound is the rate's lateness, not the vsync phase. Fixing it means keeping the operator window idle
  from before Go-25, i.e. deferring its whole Go-state render (the larger alternative in a24-bgblack-crossfade303.md
  section 6). Not safe by 09:00.
