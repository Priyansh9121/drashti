# a22-fade — the crossfade with Codex x86's stream sound renderer — HELD for the next release, with x86 (QA23-FADE-8)

## HANDOVER for the next release (Tue 24 Nov 2026 ~17:40; supersedes the handovers below)
The owner, QA23-FADE-8, word for word: "Hold crossfade + x86 (Rec.)". a22-fade2's Mac baseline showed that x86's
separate sound window makes every Mac stream's lip sync wander 300-440 ms, against 40-70 ms today on one page. No
final ask was sent, and none of mine is queued.

**Heads.** All local, never pushed.
- s59-a22-fade **c6574998b** is the integration of everything, in order:
  - x86's renderer, with a22-cue's bridge fix and its gated constant;
  - the speed correction: eae91b9a4, then M1 76dd8bc9b;
  - S1 6eb9193bd and S9 37c33a064;
  - the late-start lead, plus R2-M1 9f3f59c44;
  - QA23-FADE-7: 8% on the stream outside fades, 33a6dcecc, with its guide words 6ac534ea8;
  - the strict cost spec: 1626b0feb, 'media' trace 7f54e8a34, settle bound 0.05 s, S7 back;
  - design A (f09e26e2b) and B (c8b31d126) from a22-fade-picture;
  - a22-fade2's M2 and S6 (dc8a31a4e, 66211114f);
  - Cue s59-a22-cue 4dcb34cbb, with its :292 and rate fixes;
  - phase1 5b417c553.
- Whole suite ALL CLEAN on f9ff5c6e0 (978 files / 7,998 tests), the head just before B. B's merge c6574998b had no
  conflicts and has not been checked locally on this branch: B's own whole suite on c8b31d126 was clean.
- Reviews: a22-review-fade's third review is MERGE at 1139051ae, with R3-M1 (words) fixed since. B's review was
  preliminary: no MUST.

**What must come first: the Mac's stream lip sync with two processes (x86's split).**
- On the Mac, the stream's picture page and its separate sound page drift 300-440 ms apart. Every stream is
  affected, not only crossfades.
- Until that is understood and fixed, nothing that rests on x86's renderer can ship: the crossfade, S1, S9, the lead,
  8% on the stream. The evidence is a22-fade2's S6 baseline and stream-lip-sync.spec.ts.
- Candidate causes to measure first:
  - each page's own playback error, now added up across two pages;
  - the sound page's start of its graph against the picture page's capture timestamps;
  - the encoder pairing two ports from two renderers.

**Last CI evidence**, the combined ask a22-fade-1124-145657-55108 on 93ae1adcb:
- **Mac:** the cost spec was green twice: strict sound checks, S7, the picture check, 116-132 blended frames.
- **Windows:** the tones overlapped 1600 ms, with 0 silence and 0 jumps. It failed only on (a) the 20-sample floor in
  the traced fade, and (b) two fades over 100 ms whose outgoing sound never settled. Both are fixed since, in
  7f54e8a34 and 33a6dcecc, and neither fix has run on CI yet.
- M2's red probe failed for its reason (R2-S4 closed).

**Asks waiting.** Send them only when lead 2 says, on the head after the lip-sync fix and the newest phase1.
- One combined ask, os=both, repeat=2:
  - the cost spec, the crossfade case :312 (check the line), stream-sound-recovery, stream-lip-sync, sound-delay and
    stream-program;
  - video-cue-primed, background-handover, skips, markers, time-bar and sound-tone;
  - the units playback, picture-fade, sound-fade, stream-sound-renderer, video-cue-page-gone, locked-requests and
    av-sync.
- The Mac lip-sync proof first, before anything else.

**Words.** The operator guide's crossfade paragraph at c6574998b claims nothing about the hall that CI hasn't shown. The
CHANGELOG line is below. Both wait with the feature.

## Back on (Tue 24 Nov 14:3x): the owner, word for word: "Yes, try for 01:00"
- **The terms:** green on CI on both systems, nothing flaky, the strict tests unloosened (QA23-FADE-4), reviewed, and
  READY by 01:00. Otherwise the crossfade stays out, with no question.
- **I integrate on s59-a22-fade.** Merged so far:
  - s59-a22-fade-picture f09e26e2b, a fast-forward: design A, the pictures eased in a fade, its cost-spec check "no
    picture frozen in a jump", and its rewording of the guide, which no longer says the hall is unaffected;
  - s59-a22-fade-tests dc8a31a4e: M2, and S6's stream-lip-sync.spec.ts;
  - s59-a22-cue 592d6ad32: Cue's :292 fix, with phase1 7cc139dad.
  - None of these conflicted.
- b38d1cbe4's settle-before-Next wait: judged legitimate by a22-review-fade, with its bound now 0.05 s.
- **The second review's fixes (a22-review-fade, MERGE AFTER FIX).**
  - R2-M1: the lead dropped while held paused. Red e0296f842, fix 9f3f59c44, with R2-S3's single clock read.
  - 93ae1adcb:
    - R2-M2: the reviewer's guide words, which claim nothing about the hall;
    - item 4: the settle bound is 0.05 s;
    - R2-N1: the heard-position floor applies only to a sound with a lead;
    - S7's gain checks are back.
- **Checks.**
  - Whole suite on c29f93c23: ALL CLEAN, 967 files / 7,859 tests.
  - Targeted on 93ae1adcb: ALL CLEAN, 76 files / 504 tests.
- **CI.**
  - a22-fade-1124-145657-55108 is the one combined ask on 93ae1adcb: the cost spec, the crossfade case :312,
    stream-sound-recovery, stream-lip-sync, sound-delay, stream-program, video-cue-primed, background-handover, skips,
    markers, time-bar and sound-tone, plus 7 units. Both systems, repeat=2.
  - a22-fade-1124-145703-55179 is the M2 red probe 34d6513d6, Windows only.
  - Both were sent early, so that a fault leaves time before 01:00. After the ~20:00 phase1: merge, whole suite, and
    re-ask only what it touches.

## Combined ask a22-fade-1124-145657-55108 (93ae1adcb, both, repeat=2), 15:36: what blocks READY
- **Mac: the cost spec is green on both repeats.** That covers the strict sound checks, S7's gains and the picture
  check, with 132 and 116 blended frames.
- **Windows: the fix works.** The tones overlapped 1600 ms in all 4 tries, with 0 silence, 0 fade jumps and 0
  underflows. Offsets stayed within 100 ms in 10 of 12 fades.
- **The strict cost spec fails on Windows for two reasons:**
  - **(a) The 20-sample floor.** The fade traced by contentTracing (round 0, which x86's "no picture decoding on the
    sound renderer" check needs) got 6 samples: the trace starves the sound page's 50 ms sampler. Untraced fades got
    15-39, so one untraced fade was under 20 as well.
  - **(b) Two fades went over 100 ms (170 and 103 ms).** In both, the outgoing sound never settled before Next.
- **Mac: M2's recovery check fails on the test's time mapping, not on the product.** The Mac encoder's first frame
  came 5 s after `recording.since` (it waits for "the show on screen"), so the beep window is about 5 s off. The
  restarts themselves re-paired normally. This is a22-fade2's spec.
- **Mac: S6's lip-sync spec is flaky.** One repeat's beeps against flashes wandered from -235 to +64 ms (median 0.102
  against 0.083). This is a22-fade2's spec, and may be real wander across the two processes.
- **Options for lead 2 and the owner:**
  - (a) Keep 20 samples on the Mac. On Windows, count samples across the three fades, or trace a lighter set of
    categories ('media' alone serves x86's check). Changing the floor is the owner's call (QA23-FADE-4); the lighter
    trace is a test-only change.
  - (b) Longer generated test videos (e.g. 14 s against 8 s), so the settle wait has time before the playlist's own
    crossfade. A precondition change, for the reviewer.
  - M2: map the recording by the file's own start or end, not `recording.since` (a22-fade2, test only).
  - S6: a22-fade2 to judge whether the wander is real.

## HANDOVER for the next release (Tue 24 Nov 2026 ~12:00; the crossfade HELD: QA23-FADE-5)
The owner, QA23-FADE-5, word for word: "Hold the crossfade (Rec.)". a22-fade-picture found that on CI's two-core
Windows the hall's pictures also freeze in re-aim jumps during a crossfade (0.6-3.0 s), and that the stream shows no
blend in 11 of 13 recordings (N/reports/a22-fade-picture.md). Cue ships alone: its separable commits stay on s59-a22-cue.

**State.** s59-a22-fade is local only, never pushed, its head in the progress file's last line. In order, it holds:
- x86's renderer, with a22-cue's bridge fix and constant;
- the speed correction: red 1ba6d0242, fix eae91b9a4, E1/E2/E5;
- M1 (the ease only inside a real fade by the engine's time): red 1438aa11c, fix 76dd8bc9b; it also carries S1's
  proof that E5's check can fail;
- S1 (a cue on a dead sound page): red 3f939be01, fix 6eb9193bd;
- S9 (the sound page while locked): red 2621e8960, fix 37c33a064;
- QA23-FADE-4's strict test: revert 1626b0feb of the loosened a31db8961;
- the late start (the incoming sound started as its Go arrives, aimed ahead and heard through a lead delay): red
  fb293edde, fix after it;
- the guides (84d2e72d3, afd8d1c9a);
- the merges of app's local phase1 4d53dcf20 and a22-cue 41c695ef0.

**Wrong, keep off phase1.** 84d2e72d3's operator-guide sentence ("the hall's screens are not affected") is wrong
about the hall: rewrite it with the picture fix.

**Not done.** S2, S3, S4, S5 (taken back out), S7's assertions (one stale gain sample), S8, N1-N7.

**Tests not yet run on CI.**
- The cost spec must read the HEARD position: an element with `data-lead-ms` is aimed that far ahead.
  - In fadeOffsets, use `currentTime - leadMs/1000`, floored at the clip's start before the fade's moment (pre-roll is
    inaudible).
  - Then judge with the strict bounds (QA23-FADE-4 A).
  - Its sampler records the lead; see the progress file for whether that is committed.
- b38d1cbe4's settle wait (Next waits, at most until a second before the playlist's own crossfade, for the outgoing
  sound to settle) is still in. Lead 2 may take it out if it is judged a weakening.

**CI asks waiting (send only when lead 2 says), on the final head after phase1 is merged.**
- The cost spec, both systems, repeat=2. It has never run on the late-start fix.
- The crossfade case :298 and stream-sound-recovery (a22-fade2's M2), with sound-delay, stream-lip-sync and
  stream-program.
- The neighbours: record-sound, sound-tone, stream-live, sound-everything, sound-levels, music, sound, stream-link,
  stream-page, speech-pcm, video-cue-audio-queue.
- The units: playback.test, sound-fade.test, stream-sound-renderer.test, video-cue-page-gone.test,
  locked-requests.test, av-sync.test, cue-clock.test.
- The M1 fix also needs a Windows look at the cost spec's manual Cue rounds: they should behave as before this branch.

**Where a22-fade-picture's design A meets this branch.**
- A has BackgroundMedia (render/, a22-cue's area) pass playback.ts's `ease` for a crossfade's two pictures.
- The seam is already right for that: opt-in, read at every check, limits from the caller.
- Pictures need their own limits, e.g. a PICTURE_FADE_LIMITS beside FADE_SOUND_LIMITS in shared/media.ts.
- A's "in a real fade" must use the same rule as M1 (durationMs > 0 and videoFadeProgress < 1, by the engine's time),
  never the envelope's mere presence. Otherwise a manual Go's 0 ms pair eases the pictures too.
- If pictures and sound ease together, lip sync within a fade is the two players' offsets added. The cost spec's
  offset checks should then add the picture page's offsets beside the sound page's.
- The late-start lead delays the incoming sound by up to 0.49 s, measured from its element. A picture page that
  compares its pictures with the stream's sound must use the heard position (`data-lead-ms`).
- Its CPU finding (the encoder below normal, decode three pages at once) does not touch this branch's files.

Branch `s59-a22-fade`, worktree `N/wt/a22-fade`, start head `f1ab400ba` (s59-a22-cue + x86's 14 commits + d37053022 +
a22-cue's crossfade work). Progress: `N/reports/a22-fade-progress.md`. Readers: `N/logs/a22-fade/fade_offsets.py`
(each fade's stream sound page events with offsets), `fade_lag.py` (the sound page's event-loop lag around fades).

## The owner's answers (lead 2's chat, Tue 24 Nov 2026), word for word
- QA22-FADE-1 for alpha.23: "Correct by speed (Recommended)".
- QA23-FADE-2: "±8%, jump past 0.5 s (Rec.)": speed only from the crossfade's start to its end, up to ±8% with pitch
  kept; a jump only beyond 0.5 s or at a loop's wrap.

- QA23-FADE-3 (E4): "Ship, limit in the guide (Rec.)". The crossfade ships with its sound fix. The operator guide
  says that on a slow two-core Windows PC the stream's picture may pause for a moment in a crossfade, and that the
  hall's screens are not affected (84d2e72d3). The picture's own fix is for the next release.

## Lead 2's decision
- QA23-FADE-1: A. The opt-in "ease" option goes in render/playback.ts on s59-a22-fade, every other caller unchanged,
  after a board claim (posted). a22-cue has been told and won't edit the file.

## Step 1: x86's final local checks
- `checks fade-s1-whole` (worker, whole suite `src`) on f1ab400ba: ALL CLEAN. 3 typechecks exit 0, eslint 0, prettier
  0, 886 files passed / 1 skipped, 7,272 tests passed / 18 skipped, build 0.
- Quick read for the show's safety (the full review is a22-review-x86's): nothing found that makes the hall's screens,
  the stream, recovery or start-up less safe. Points for the review and the final proof are in the progress file
  (09:33): lip sync across two processes unproven on the Mac; no hang watchdog for the sound page (silence fills, no
  restart); a cue waiting on a sound page that crashed; one more renderer.

## Step 2: correct by speed — the evidence
- Mac (a22-cue-1124-030305-96378, f1ab400b, round 2): the outgoing sound landed a jump 292 ms before the fade (the
  test's reset), was ~0.08 s behind when its landing was measured and was re-aimed at +30 ms (a landing re-aim,
  `IN_STEP` 2/30 s); it landed in 28 ms.
- Windows (a22-cue-1124-023605-8880, try 1, overlap 100): a jump of the outgoing sound began 169 ms before the fade
  and landed at +1792 ms; the incoming sound was re-aimed at its start measurement (+364 ms) and landed at +2235 ms.
  Each jump took 1.87-1.96 s to land ON THE SOUND PAGE'S OWN RENDERER; its event loop lagged up to 609 ms then. The
  Mac's sound page lags 40-160 ms.
- So the jumps themselves silence a fade on a slow computer. Every jump comes from playback.ts: the start and landing
  re-aims (offset > 2/30 s after a start or landing, `REAIMS` 2), a small move the engine sends, and the 0.5 s
  jump-over (`SOUND_LIMITS`).

## Step 2: the proposed design (waiting for lead 2: QA23-FADE-1, QA23-FADE-2)
- **Where:** `render/playback.ts` gets one opt-in option (a22-cue's file: QA23-FADE-1). Only the stream's sound page
  (`program/sound.ts`, StreamSound's own sounds) passes it. Every other caller is unchanged.
- **When:** from the moment the sound carries its crossfade envelope (the crossfade asked, before its start) until the
  fade ends (a paused fade keeps it).
- **How:** no start or landing re-aim and no small engine-sent jump. The speed follows today's proportional rule
  (2 × the offset per second, dead band 12 ms), bounded at ±8% instead of 2%, with `preservesPitch` on. 0.1 s closes
  to within 50 ms in about 0.6 s and to within 12 ms in about 1.3 s.
- **Jumps that stay:** only further off than 0.5 s (today's sound jump limit; at 8% it would take about 6 s, longer
  than any fade), and a loop going round at its end.
- **Outside fades:** nothing changes.
- **Tests (red first):**
  - x86's "no jump during a fade" keeps deciding.
  - New in the cost spec: no stream sound is silent in a jump at any moment of a fade (a jump begun before it counts);
    each of the two sounds within 100 ms of its clock from the crossfade's ask to its end; within 50 ms from 1.5 s
    into the fade (sound-delay.spec's lip-sync bound).
  - Unit tests in render/playback.test.ts and program/.
- **Risk:** CI has no sound device, so its stand-in output may run a graph slow under load (a21-s5b: 0.67-0.9x in
  later fades on the picture page). No speed bound can follow that. The step records keep each sound's rate and
  position, so CI will show it if it happens.

## Step 2: as built (QA23-FADE-1 A, QA23-FADE-2 the owner's "±8%, jump past 0.5 s (Rec.)")
- **render/playback.ts `ease`** (opt-in; only program/sound.ts passes it), read at every check. While it gives limits:
  - no re-aim after a start or a landing (those are still measured, so no stale measurement aims it after the fade);
  - no jump for a small move the engine sends, the cue's Go resync included (a22-review-x86 E1);
  - speed by the usual proportional rule (2 × the offset per second, dead band 12 ms), bounded by the limits;
    `preservesPitch` kept on;
  - a jump only past the limits' jumpOver, and a loop still goes round at its end.
  - Every other caller passes none, so nothing changes for them.
- **shared/media.ts** `FADE_SOUND_LIMITS = { jumpOver: 0.5, maxRateChange: 0.08 }`.
- **program/sound.ts**: StreamSound's own sounds ease exactly while they carry their crossfade envelope.
  - The envelope is there from the crossfade's state until the engine takes the pair away at the fade's end. The state
    arrives one Go lead (~120 ms) before the fade's first moving frame, so a jump can't begin in that lead and land
    inside the fade. This is a little wider than "from the crossfade's start".
  - Only a player that was there before its fade is eased: the outgoing one, or the cue's prepared one, which carries
    on through Go (E2).
  - A player made inside a fade (this page started again during it) is put in place as ever, by a jump (E5).
- **The checks (unit):** a sound 0.1 s late in a fade is within 50 ms by 1.25 s and 20 ms by 1.5 s, never faster
  than 1.08; a landing 0.08 s off just before the fade is eased; a 0.2 s engine move is eased, 8 s jumps; a loop goes
  round; no ease means as before. StreamSound: prepared cue, then Go (resync already easing), then the fade's end.
- **E3 (a lagging event loop):** the rate is set again at every check from the offset read then. Nothing is
  integrated, so a check 0.6 s late overshoots by at most about 0.2 × the offset.
- **E4, for the owner:** the stream's pictures (the picture page) still correct by jumps in a fade. With the sound
  eased and a picture jumping, lip sync can be off for the length of a picture freeze (150-965 ms seen on CI's
  two-core Windows by a21-s5b). The owner's trade covers the sound only.
- **E6:** with the stream not in use (a crossfade with only the preview open), the mix may run slow on Chromium's
  stand-in output. The ease then sits at 8% and ends in the 0.5 s jump. That is harmless off air; the cost spec
  streams.

## Questions
### QA23-FADE-1 (for lead 2): the speed correction needs a seam in render/playback.ts (a22-cue's file)
Every jump that silences a fade is decided inside playback.ts's check: the start/landing re-aim (`IN_STEP`, `REAIMS`)
is hard-coded there, and the stream sound's player is that same startPlayback. `limits` alone can't stop those jumps.
- **A (recommended):** I add one opt-in option on s59-a22-fade: `ease?: () => CorrectionLimits | null`, read at each
  check. With limits given there is no re-aim, and the jump-over and top speed are the given ones. About 15 lines,
  with its own unit tests in render/playback.test.ts, after a board claim. Left out, every caller behaves exactly as
  today. a22-cue is told and takes it in its next merge.
- **B:** a22-cue adds the same seam on s59-a22-cue, and I merge it.
- **C:** the stream's sounds get a player of their own in program/ (no render/ edit). That copies ~400 lines of
  playback.ts's loops, holds, end points and cues. Not recommended.

### QA23-FADE-2 (for lead 2, a judgement call): the thresholds
- **A (recommended):** speed only from the crossfade's ask to the fade's end, up to ±8% (pitch kept). A jump only
  beyond 0.5 s, or a loop going round. After the fade, today's rules (2%, a jump beyond 0.5 s). Any rest left after
  the fade eases at 2%; only a sound that began more than ~0.16 s off can have a rest.
- **B:** as A, but a jump in a fade from 0.25 s. Lip sync is never worse than 0.25 s, at the cost of a gap for 0.25-0.5 s
  offsets (up to 1.9 s on a slow computer).
- **C:** as A at ±5% (gentler): 0.1 s is within 50 ms in about 1.0 s and within 12 ms in about 1.9 s; the test's 1.5 s
  bound holds.

## Step 4 (from the logs): the cut Windows fades
The cut fades come from the product's jumps; the test did not cut them. a22-cue-1124-020305-89756 (ad7546f6, Windows):
- Try 0: overlap 0. Try 1: overlap 700 ms. No underflows in either.
- The stream sound page jumped again and again: 31 and 35 jumps in about 60 s, 3-6 per sound. The start and landing
  re-aims chain while each jump lands slowly. The received tones go 440 -> silence -> 880 with holes.

023605-8880 try 1 (overlap 100 ms): the jumps landed 1.87-1.96 s after they began.

There is also a test gap: in 020305, 2 of 3 fades' snapshots came after the 2 s fade was over (no engineAt), so x86's
jump check never looked at those fades. The red reads the clocks from the state before and the incoming sound's seek,
so it judges all three fades.

## Commits
- 8d5d7f4d2 Red (test only): video-cue-cost.spec.ts.
  - The stream sound page records each sound's position every 50 ms.
  - Each fade's two sounds are read against their clocks.
  - No sound may be still jumping (silent) at any moment of a fade.
  - Each sound stays within 100 ms of its clock from the ask to the end, and within 50 ms from 1.5 s into the fade.
  - x86's jump check is unchanged.
  - `checks fade-red-steps`: ALL CLEAN. Its CI waits for lead 2's order after "alpha.22 PUBLISHED".

## Commits since the red e2e (s59-a22-fade)
- 1ba6d0242 Red unit (speed correction). checks fade-red-ease: 4 failed / 39 passed, each for its reason.
- eae91b9a4 Fix: playback.ts `ease` + StreamSound's fade ease (E1, E2, E5). checks fade-fix-ease: program/, render/,
  stream-sound/ and audio/ 66 files / 428 tests passed; eslint's one nit fixed in the commit.
- 3f939be01 Red S1. The renderer test failed for its reason (soundChanged called 0 times); the engine guard is
  video-cue-page-gone.test.ts.
- e8f41e072 Test only: M2, S6 (both handed to a22-fade2 from here), S5, S7.
- 6eb9193bd Fix S1: soundChanged on crash, cap or close; index.ts asks videoCuePageJoined('') on soundChanged and
  programChanged.
- 1251bcc4d Merge app's local phase1 4d53dcf20. Docs conflicts only, both sides kept: the admin guide's crossfades
  section is now 33.
- `checks fade-merge-whole` (whole suite) on 1251bcc4d: ALL CLEAN. 942 files passed / 1 skipped, 7,549 tests passed /
  18 skipped; typechecks, eslint, prettier and build clean.

## CI
- a22-fade-1124-101046-23401 (1ba6d0242): no verdict on the e2e. Its red unit tests stop CI's Ubuntu job first, so
  Mac and Windows were skipped. Superseded by -84620.
- a22-fade-1124-103850-84620: RED e2e 8d5d7f4d2, cost spec, both, repeat=2.
- **a22-fade-1124-103850-84601: the fix on 1251bcc4d**, 16 specs + 4 units, both systems, repeat=2. It failed. What it
  showed:
  - **Windows:** 92 passed. The cost spec failed both repeats.
    - The tones overlapped 1600 ms in all 4 tries, with 0 underflows.
    - Judged the new way, 11 of 12 fades were brought back by speed (1.08 up to 0.92 down) with no silence.
    - In the 12th, the outgoing sound came in 1.5 s off: it began only ~3 s before, and its start's jumps landed
      0.9-1.5 s late. Past 0.5 s it jumped, by the owner's rule.
    - The old strict checks also failed on 103 and 106 ms (over 100) and on 14 samples (under 20).
  - **Mac:** 92 passed.
    - stream-sound-recovery failed at M2's check: no beeps after the restart. a22-fade2's to judge; Windows passed.
    - video-cue-audio-queue was flaky: one 42 ms PCM gap in the drawing page's round, a known Mac VM flake.
- **What I did about it.**
  - ee52e89ab: S5's second round goes to the next release. Its round reached 33.2 of a 33.3 ms bound.
  - b38d1cbe4: the cost spec gives the outgoing sound its chance to settle before Next, bounded by the playlist's
    own crossfade moment.
  - b38d1cbe4: S7's assertions go to the next release (one gain sample 63 ms stale); its gains stay in the report.
- **a22-fade-1124-113133-4341:** b38d1cbe4, cost spec, Windows only, repeat=2. An early check of the new judging.

## The review's points (a22-review-x86), where they stand
- M1: nothing to build. Merge x86's renderer only through s59-a22-fade.
- M2, S6: a22-fade2's (lead 2's split). Its drafts are in e8f41e072 and have not been run yet.
- E1, E2, E5: in eae91b9a4. S1: in 3f939be01 and 6eb9193bd.
- S5, S7: a few lines each, in e8f41e072 (test only).
- S9 (a few lines, lead 2's ask): red 2621e8960, fix 37c33a064.
- **The red e2e, a22-fade-1124-103850-84620 (8d5d7f4d2, no fix).**
  - The Mac passed both repeats.
  - Windows failed every try for the right reasons: sounds silent in jumps through the fades (up to 23 samples),
    jumps landing up to 1.7 s behind, the tones' overlap down to 300 ms, and x86's jump check (up to 26 jumps).
- **Two assumptions of my new checks that CI's Windows broke.**
  - The sound page's 50 ms sampler got only 15-38 samples a fade.
  - A sound can BEGIN a fade 0.2 s off with no jump: the incoming one's Go lands up to 0.225 s late on that page's
    late timers, and a sound a little off before the fade eases by 2%.
- **The fix to the checks, a31db8961.** Each sound is now judged from its first moving sample in the fade:
  - never further off than max(0.1 s, where it began) + 30 ms;
  - by 1.5 s in, back within 50 ms or at least 60 ms nearer than it began;
  - a floor of 5 samples.
  - The silence check and x86's jump check are unchanged.
- **For the owner, with the numbers.** On the slow two-core PC a fade's sound can begin about 0.2 s out of step with
  no jump. At 8% it then takes about 2-3 s to come back, longer than the "~0.1 s for a second or two" first expected.
  No gap either way.
- For the next release:
  - the stream's picture in a crossfade (its jumps freeze it for 150-965 ms on a two-core PC; QA23-FADE-3);
  - S2 (the cap reads as a microphone fault): drafted, not applied.
  - S3 (the preview's meter freezes with no sound page).
  - S4 (a hang watchdog for the sound page).
  - S8 (refuse 'audio' to the picture page's requests).
  - S9 (`SCREEN_PAGES` lacks 'stream-sound').
  - N1-N7.
- Pictures: none of this changes a Manual picture. The UI is unchanged; the admin guide's section number changed in
  text only.

## CHANGELOG line (at READY; claims nothing about the hall that CI has not shown)
During a crossfade, the stream's sound no longer drops out for a moment on a slower computer. The stream's own sound,
a little out of step with its picture, is brought back by playing up to 8% faster or slower at the same pitch, not by
skipping. (Beside a22-fade-picture's line for the pictures, if design A or B ships.)

## CHANGELOG line (earlier draft, superseded)
During a crossfade, the stream's sound no longer drops out for a moment on a slower computer: a sound a little out
of step is brought back by playing slightly faster or slower.
