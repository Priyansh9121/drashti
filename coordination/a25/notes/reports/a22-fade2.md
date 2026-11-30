# a22-fade2 (lead 2's agent): the crossfade's two missing proofs, M2 and S6 (a22-review-x86)

Branch `s59-a22-fade-tests` from `s59-a22-fade` 1251bcc4d (phase1 4d53dcf20 already in it), worktree
`N/wt/a22-fade2`. Tests and test helpers only; no product code (a22-fade's). a22-fade merges this branch.

## Design

### The readers (tests/e2e/av-sync.ts, unit tests src/main/testing/av-sync.test.ts)
- A recording is read back with the bundled FFmpeg, both on the file's own clock (`-copyts`):
  - the picture: each frame's time and mean brightness (`scale=32:18,format=gray,showinfo`);
  - the sound: mono 48 kHz samples (`-f f32le`), placed by the first sound frame's time (`ashowinfo`).
- Flashes: the first frame past halfway from the dark to the bright frames. Beeps: the first sample at least a quarter
  as loud as the loudest (never below 0.02), after 0.3 s quieter, to the sample. Each flash is paired with its nearest
  beep within 0.4 s; the offset is + when the sound comes later than the picture (as sound-delay.spec's `trailing`).
- Local trial with the bundled FFmpeg on generated clips (no e2e, no app): the S6 spec's own clip 120 flashes and 120
  beeps, median 0.04 ms; its sound moved +200 ms reads 200.1 ms; re-encoded to Matroska H.264 + AAC (the encoder's
  priming) 0.1 ms; cut at 0.37 s and moved to start at 5.3 s, -3.0 ms (the frame grid).

### M2 (stream-sound-recovery.spec.ts)
- a22-fade's draft (e8f41e072) read the recording's peaks, but:
  - its beep level was relative to the file's loudest window, so a silent file counted every window as a beep;
  - the crashes began before the encoder had written anything, so the encoder's first start could pair whichever
    sound page was there and hide a missing re-pair on load.
- Now: the first crash only once the recording has bytes; sound = a 50 ms window with a sample of at least 0.02
  (-34 dBFS; the encoder's own silence fill is 0); after the first ordinary restart, at least 2 such windows from
  0.5 to 3.5 s after the new page said its input was on (placed by `recording.since`; the encoder fills silence
  while no sound comes, so the file keeps up with the clock); after Try again, at least 2 in the file's last 3.5 to
  0.5 s. Each count is printed in the CI log.
- Red: the scratch branch `s59-a22-fade-tests-m2probe` 34d6513d6 (never merged): on load, a restarted sound page is
  given its encoder-audio port, but the worker never gets the other end (the review's "the worker's port"). The unit
  suite cannot see it (src/main/stream 28 files / 119 tests pass on that head); the recovery spec must.

### S6 (stream-lip-sync.spec.ts, new)
- A generated 120 s clip: black, a white full-frame flash of 0.1 s at each half second past the second, and a 1 kHz
  beep of 0.1 s at the same instants (FFmpeg lavfi, H.264 + AAC).
- The stream's own sound only (no microphone, no camera, `mixOwnSound`), the weak preset (720p30), recorded on this
  computer; nothing is streamed.
- One recording, so the stream mix's output keeper stays on all through: 10 s with sound delay 0, then the video's
  own +200 ms (Sound and picture…, `media.setPlayback`) and 10 s more. Before each half, the stream's picture page and
  sound page in step by the hall's rule (within 0.05 s of 0 / 0.2 s, element times). The flashes are split by the
  file's clock placed from `recording.since`, leaving out 1.5 s before the change and 0.5 s after the pages are in
  step again (the file's zero falls a moment after since).
- The limit: 0.05 s (the hall's rule, sound-delay.spec.ts) + 1/30 s (one frame of the recording at every preset: a
  flash shows only from the first frame the encoder takes after it is drawn; it takes the newest picture for each
  1/30 s of sound) = 0.083 s, on the median of the recording's flash/beep pairs (at least 6).
- +200 ms must come out 0.2 s later within the same limit: the control that the measure sees an offset.
- Each recording's offsets are printed in the CI log and attached.

## Commits
- dc8a31a4e (s59-a22-fade-tests): the readers + unit tests, M2 tightened, S6 new. Test only.
- 34d6513d6 (s59-a22-fade-tests-m2probe, local scratch, never merged): the M2 red probe.

## Checks and CI (real numbers)
- checks fade2-1: typechecks 0, prettier 0, unit av-sync 6/6, build 0; eslint 1 error (no-unsafe-return in the unit
  test's expect.closeTo map), fixed.
- checks fade2-2 (dc8a31a4e's tree): ALL CLEAN (3 typechecks, eslint 0, prettier 0, unit 6/6, build).
- checks fade2-probe (34d6513d6): ALL CLEAN, unit src/main/stream 28 files / 119 tests passed.
- CI a22-fade2-1124-110327-29936 (dc8a31a4e; recovery, lip-sync, sound-delay, stream-program + unit av-sync; both,
  repeat=2; run 45295561584): SUCCESS on every job. Ubuntu whole unit suite 942 files / 7,541 tests passed (32
  skipped, as before + 0), lint clean. Windows e2e 16 passed (2.7 min), Mac e2e 16 passed (6.0 min), no retry, nothing
  flaky; unit av-sync 6/6 twice on each. Job log kept: N/logs/a22-fade2/ci-110327.log.
- CI a22-fade2-1124-110630-33152 (the M2 red probe 34d6513d6; recovery; windows once; run 45297349511): WITHDRAWN while
  running (lead 2, ~11:45: the crossfade is held for the next release, no CI today). So M2's red is NOT yet seen.

### What the green run measured (from the CI log's printed lines)
- M2, loud 50 ms windows (at least 2 needed): Windows after a restart 12 and 5, after Try again 12 and 12; Mac after
  a restart 5 and 7, after Try again 10 and 6.
- S6, each beep after its flash (ms; + = the sound later):
  - Windows, no delay: 46.6 44.1 35.2 35.2 35.2 35.2 35.2 35.2 35.2 35.2 35.2 (median 35.2) and 58.6 58.6 60.9 63.1
    60.6 60.6 56.5 58.8 61.0 63.3 (median 60.6). +200 ms: median 242.4 and 256.1. Steady: the stream's sound comes
    35-61 ms after its picture in the recording, each flash within 12 ms of the rest.
  - Mac, no delay: -192.9 7.1 -58.9 -192.9 -92.9 107.1 -25.9 -225.9 7.1 (median -58.9) and -11.2 185.4 -214.6 51.7
    -184.8 53.9 -179.1 -22.8 -255.8 49.9 (median -17.0). +200 ms: 169.8 69.8 202.8 136.8 242.5 73.0 (median 153.3)
    and 142.9 45.9 101.2 367.2 206.9 372.9 39.9 (median 142.9).
  - Every median is inside the limit (0.083 s), so the spec passed. But on CI's Mac each flash lands anywhere from
    256 ms after its beep to 185 ms before it, in whole frames (the offsets of run 1 are 7.1 ms + k x 33.3 ms, k from -7
    to +3): the stream's picture in the recording runs up to 7 frames behind or 3 ahead of its sound from second to
    second. A median rule cannot see that.

## Open points (handover, 11:4x: the crossfade is HELD for the next release, lead 2)
1. **M2's red is not seen yet.** Next time CI is open: from this worktree, `git switch s59-a22-fade-tests-m2probe`,
   `HEAVY_ROLE=worker HEAVY_WHO=a22-fade2 N/bin/ci-ask tests/e2e/stream-sound-recovery.spec.ts os=windows`, switch
   back. It must fail at "the sound reaches the recording again after a sound page restart". The probe branch is
   never merged (its checks ALL CLEAN: it passes the unit suite, so only this e2e can catch the fault).
2. **S6 on CI's Mac: a finding for lead 2 (not a failure).** The recording's per-flash lip sync on CI's Mac spreads
   -256 to +185 ms (Windows: steady 35-61 ms). Is it x86's two pages, or the Mac VM (its video plays at about 0.85x,
   Session 31-36) as before x86? To tell: the same spec on phase1, where the stream's sound plays in its picture page
   (a baseline branch from phase1 with av-sync.ts + stream-lip-sync.spec.ts and `const soundPage = picturePage;`;
   made and dropped unsent at 11:4x when CI closed), macos, repeat=2, with keep=1. Options for lead 2:
   A (rec.) run that baseline first; if phase1 is steady, x86 makes the Mac's stream picture wander and that is a
     fault for a22-fade before the crossfade ships; if phase1 spreads the same, it is the Mac VM, and the spec keeps
     its median rule;
   B also bound each flash (for example 90% of flashes within the limit) once the baseline says what holds;
   C keep the median rule as it is (passes today; blind to the spread).
3. a22-fade's drafts of S5, S7 and sound-delay.spec's S6 (element times) are in e8f41e072, unchanged by me; they ran
   green here only for sound-delay (both systems, twice).
4. a22-fade merges `s59-a22-fade-tests` dc8a31a4e (test only; four files: tests/e2e/av-sync.ts,
   tests/e2e/stream-lip-sync.spec.ts, tests/e2e/stream-sound-recovery.spec.ts, src/main/testing/av-sync.test.ts).

## CHANGELOG line
None: tests only (the crossfade's line is a22-fade's).

## Continued (Tue 24 Nov ~17:00, lead 2: the crossfade back on for 01:00, then 00:30)

### S6 baseline on phase1: x86's two pages make the Mac's wander much worse
- Scratch branch `s59-a22-fade2-s6base` 1a511cf1a (never merged) = local phase1 5b417c553 (7cc139dad, b248f8f40 in it;
  no stream sound renderer) + only av-sync.ts, av-sync.test.ts and stream-lip-sync.spec.ts, the sound read from the
  one stream page. checks fade2-s6b ALL CLEAN. CI a22-fade2-1124-170732-87569 (run 45338147030, macos, repeat=2,
  keep=1): 1 failed, 1 flaky.
- Each beep after its flash (ms), CI's Mac, the recordings that completed:
  | build | no sound delay | +200 ms |
  |---|---|---|
  | phase1 (one page), recording 1 | 8.7 to 63.2 (median 41.7) | 217.1 (only 1 pair: 3 flashes after the settle) |
  | phase1 (one page), recording 2 | 20.9 to 89.5 (median 27.8) | 213.9 to 251.3 (median 216.9) |
  | x86 (two pages), dc8a31a4e run 1 | -225.9 to 107.1 (median -58.9) | 69.8 to 242.5 (median 153.3) |
  | x86 (two pages), dc8a31a4e run 2 | -255.8 to 185.4 (median -17.0) | 39.9 to 372.9 (median 142.9) |
  | x86, a22-fade's 93ae1adcb | -235 to +64 (median 102, failed) | |
- So: before x86 the Mac's recorded flash-to-beep spread is 37-69 ms, the sound 28-42 ms after its picture; with
  x86's separate sound page it is 300-440 ms, sometimes the sound 0.26 s early. **x86's split worsens the stream's own
  lip sync on CI's Mac** (Windows was steady with x86: 35-61 ms).
- The baseline's other two tries failed before recording, at the spec's precondition (the one page's video against
  its sound element 0.36 s and 0.26 s off for 20 s), and once with too few flashes after the settle: the Mac VM is
  slow even with one page. The spec needs its precondition and the second half made sturdier before it is a gate;
  that does not change the comparison above.

### M2's Mac time mapping (lead 2's item 2)
- Red: a22-fade-1124-145657-55108 (Mac, 93ae1adcb): 0 beeps after the restart, both tries; the encoder's first frame
  came 5 s after `recording.since` (it waits for the show on screen), so the window fell 5 s late, past the next crash.
- Fix 66211114f on s59-a22-fade-tests (fast-forward of a22-fade's 7f54e8a34 + one test-only commit): the restart is
  placed from the moment the file's first bytes are seen (polled every 50 ms; the file began at most then), the
  restart's sound runs 5 s (was 4), window 0.5-4 s after it; Try again stays placed from the file's end. checks
  fade2-m2map ALL CLEAN. CI a22-fade2-1124-171612-20441 (run 45339218316; recovery spec, both, repeat=2): SUCCESS,
  Windows 2 passed, Mac 2 passed, no retry, nothing flaky. Loud 50 ms windows (after a restart, after Try again; at
  least 2 needed): 8, 6; 7, 6; 7, 12; 10, 6 (Windows first, then Mac).
- The M2 red probe ran in a22-fade's batch: a22-fade-1124-145703-55179 (34d6513d6, Windows) FAILED for its reason (0
  beeps after the restart, both tries). M2's check can fail.

## Handover after QA23-FADE-8 (the owner: "Hold crossfade + x86 (Rec.)"), for the next release

**First thing to fix before S6 (stream-lip-sync.spec.ts) can be a gate: its set-up on the slow Mac VM.** In the
phase1 baseline (a22-fade2-1124-170732-87569, CI's Mac, one stream page), 3 of 4 tries failed before any lip-sync
verdict:
- twice the precondition never held: the stream's picture and its sound element did not get within 0.05 s of each
  other for the whole 20 s (they stayed 0.36 s and 0.26 s apart), so no recording was made;
- once the second half had only 3 flashes after the +200 ms settle (6 pairs needed), so its verdict was never reached.
To fix, in the test only, red first on the Mac:
- start the recording only once the pages have been in step for a moment (several readings in a row), and keep the
  hall's rule 0.05 s. Do not loosen it; find out why the one page's elements stay 0.26-0.36 s apart on that VM first,
  because that may itself be a product fault (the Mac VM's video plays at about 0.85x);
- give each half enough time after the settle for at least 6 flashes (for example, run on until 8 flashes are counted
  after the settle, not a fixed 10 s), and say in the failure how many seconds of picture the half held;
- keep the median rule and add a per-flash bound once a steady baseline says what holds (option B above).
Then run the baseline again on phase1 (scratch branch s59-a22-fade2-s6base, worktree N/wt/a22-fade2-s6base; never
merged) and x86's branch side by side, Mac repeat=2 each.

State at the hold:
- s59-a22-fade-tests 66211114f: M2 green on both systems (a22-fade2-1124-171612-20441); S6 spec as at dc8a31a4e.
- Scratch branches, never merged: s59-a22-fade-tests-m2probe 34d6513d6 (M2 red, seen failing for its reason in
  a22-fade-1124-145703-55179) and s59-a22-fade2-s6base 1a511cf1a (the baseline).
- Measured: on CI's Mac the stream's recorded flash-to-beep spread is 37-69 ms with one page (phase1) and 300-440 ms
  with x86's separate sound page; Windows is steady with x86 (35-61 ms).
