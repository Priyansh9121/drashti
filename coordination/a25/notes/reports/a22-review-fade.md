# a22-review-fade: a read-only review of the crossfade's speed correction (s59-a22-fade, for alpha.23)

Reviewer: a22-review-fade (lead 2's agent), Tue 24 Nov 2026 11:2x AEDT. Read only: git read commands and files. No
commits, no runs, no CI.

**Range reviewed: f1ab400ba..2621e8960.** 2621e8960 was the branch's head when I started. The branch has since moved
to a31db8961 (37c33a064, 84d2e72d3, a31db8961). I only glanced at those three; notes are at the end.

What I read:
- the commits 8d5d7f4d2, 1ba6d0242, eae91b9a4, 3f939be01, e8f41e072, 6eb9193bd, 2621e8960;
- the merge 1251bcc4d, through `git show --remerge-diff`;
- a22-fade.md and a22-fade-progress.md (whole, and again after both grew while I read), a22-review-x86.md;
- QA22-FADE-1 and QA23-FADE-2/3 in questions.md;
- around the changes: render/playback.ts, program/sound.ts, audio/sounds.ts, audio/cue-start-sounds.ts,
  shared/video-cue.ts, show-engine.ts (goVideoCue, scheduleVideoCue, videoCuePageJoined, dispose), stream-service.ts
  (the sound and picture page lifecycle), index.ts (videoCueParticipants, the stops' order).

Line numbers are on 2621e8960.

## Verdict: MERGE AFTER FIX (one MUST)

The seam is small and right for every other caller. The crossfade's own behaviour matches the owner's answers. One
MUST: the ease also runs at an ordinary manual Go, and a little past a real fade's end, because it keys on the
envelope rather than on the fade's time.

### What I checked and found right
- **Outside a fade, nothing changes for any other playback caller.**
  - Only program/sound.ts:269 passes `ease` (git grep over src).
  - Left out, `options.ease?.() ?? null` is null (playback.ts:393). Then:
    - `playbackCorrection(offset, limits)` is as before;
    - the re-aim (:421) and the small-move jump (:423) conditions reduce to the old ones;
    - `preservesPitch` is never touched (:434).
  - The end-point holds still use `limits.jumpOver` (:378, :387). The fade's jumpOver is the same 0.5 s.
  - StreamSound has one user only (stream-sound/main.ts:11). For a sound with no envelope its ease is null.
- **Pitch is kept.**
  - `preservesPitch = true` is set while easing, only on the speed branch (playback.ts:434).
  - It is Chromium's default, and nothing in src sets it false.
- **The bound.**
  - FADE_SOUND_LIMITS is `{ jumpOver: 0.5, maxRateChange: 0.08 }` (shared/media.ts:373).
  - The usual proportional rule applies: 2 × the offset per second, with a 12 ms dead band.
  - The rate is worked out again at every check from the offset read then. Nothing is integrated (E3).
- **No new jump or gap.** While easing, a sound jumps only past 0.5 s (`correction.seek`) or at a loop's wrap timer
  (:448-471).
  - Re-aims are held back, but the start and landing are still measured, so no stale measurement aims a jump after
    the fade.
  - A small move the engine sends is eased, not jumped.
  - A player made inside a fade still jumps into place. That is the old behaviour (E5), not a new jump.
- **E2 (the cued player carries on through Go).**
  - goVideoCue keeps the cue's mediaId and startedAt (show-engine.ts:791), so the key `background:<id>@<startedAt>`
    survives Go.
  - sound.ts:222-225 stores the new sound before `resync()`, so the Go's resync reads the ease with the envelope on
    (E1).
  - For a Go state that arrives on time, the resync's `moved` is used up in the prepare branch anyway (playback.ts:342,
    :353-359). The ease matters for two things: a Go state that reaches a lagging page after its moment, and the start
    measurement at least 300 ms after it began playing.
- **S1 (a cue waiting on a sound page that is gone).**
  - soundChanged is called on a crash, on the cap, when the page closes because nothing needs it, and on 'closed'
    (stream-service.ts:645, :686, :692).
  - updateSound now clears `streamSound` before `destroy()`, so a 'closed' event emitted inside destroy() cannot call
    it twice. The renderer test counts exactly 7 calls.
  - programChanged now re-works the cue too. It is also called after the picture page loads and when it is resized
    (:602, :810). That is harmless: videoCuePageJoined('') returns at once with no cue and when nothing changed
    (show-engine.ts:646-658).
  - At quit, the 'stream' stop runs before 'engine timers' (the stops run in reverse order), so a 'closed' event
    inside close() reaches a live engine. dispose then cancels any wait it scheduled.
  - Nothing blocks the main process.
- **The merge 1251bcc4d.**
  - Only docs/admin-guide.md and docs/api.md conflicted. Both sides were kept, and crossfades are now section 33.
  - The references to "section 32" (admin-guide.md:697, api.md:716) mean caption models and are still right.
  - Phase1 touched none of the branch's code files except index.ts, in unrelated places.
- **Tests: nothing loosened in this range.**
  - x86's `fadeJumps` check is unchanged.
  - S5 keeps its three assertions and runs them on both pages (the probe's 'begin' resets its counts).
  - S6 keeps 0.05 s and 20 s.
  - M2 and S7 only add checks.
  - The reds were each seen failing for their reason:
    - 8d5d7f4d2 on Windows (CI 84620; the Mac passed);
    - 1ba6d0242: 4 failed;
    - 3f939be01: soundChanged was called 0 times;
    - 2621e8960: 1 failed.
- **Commits:** Priyansh9121's noreply address, no Co-Authored-By line. No "ProPresenter", and nothing private in the
  diff.
- **The owner's answers.**
  - QA22-FADE-1: by speed. Yes.
  - QA23-FADE-2: ±8%, pitch kept, a jump only past 0.5 s or at a wrap. Yes.
    - Its start is the crossfade's ask (the state's arrival, one Go lead of ~120 ms before the fade), as the
      question's option A said.
    - Its end: M1.
  - QA23-FADE-3: the guide line is not in the reviewed range. 84d2e72d3 adds it (end notes).

## MUST

**M1. The ease runs outside a crossfade: at every manual Go from a playing video, and past a real fade's end.**
- program/sound.ts:269 eases while `own.sound.envelope` is set. That envelope is the engine's pair, which also exists:
  - **for a manual Go from a playing video**, as a 0 ms pair. goVideoCue makes it with
    `durationMs: automatic ? … : 0` (show-engine.ts:799), and a wait takes it away at `fade.at + 0` (:920).
    retainCueSounds also gives a hard Go's lead a 0 ms envelope (cue-start-sounds.ts:25-37).
  - **until the state that takes it away reaches the sound page**: main's timer, then IPC, then that page's event
    loop, which lagged up to 609 ms on CI's two-core Windows.
- **Scenario (a manual Go on a slow two-core Windows PC, the stream mixing Drashti's own sound):**
  - The operator cues the next video while a video plays and presses Go.
  - The incoming sound starts late, up to 0.2 s on that page's timers (a31db8961's measurement).
  - Its start is measured at the first check at least 300 ms after it began playing at rate 0 (playback.ts:412-415),
    about 180-430 ms after the Go. That is the measurement that re-aimed the incoming sound on Windows
    (a22-fade.md, Step 2).
  - If the 0 ms pair's take-away has not reached the page by then, the measurement is taken under the ease and
    dropped (:421). The start is never re-aimed: it plays 8% faster until the state arrives, then 2% a second.
  - A 0.2 s late start then leaves the stream's sound 0.05-0.17 s off its picture for about 7 s after an ordinary Go.
    Before this branch, it was re-aimed.
  - If the Go's state itself reaches the lagging page after its moment, the Go's move is eased (:423), not jumped.
- **Why it matters:**
  - The owner chose speed for crossfades only.
  - No test sees this: sound-fade.test.ts mocks retainCueSounds to null and has no 0 ms pair.
  - By the same mechanism, a real crossfade's sound keeps the 8% bound past the fade's end, for the take-away's delay
    (up to ~0.6 s on that PC) plus one check.
- **Fix** (program/sound.ts:269; import `videoFadeProgress` from shared/video-cue). It is still read at every check:
  ```ts
  ease: () => {
    const e = own.sound.envelope;
    return easeable && e && e.fade.durationMs > 0 && videoFadeProgress(e.fade, engineNow()) < 1
      ? FADE_SOUND_LIMITS
      : null;
  },
  ```
  - videoFadeProgress (shared/video-cue.ts:26) is 0 from the ask to the fade's start, so the start is unchanged.
  - It holds still while a fade is paused (`pausedAt`), so a paused fade keeps the ease.
  - It reaches 1 at the fade's end by the engine's time, the same clock as the envelope's gains.
  - A 0 ms pair and the hard Go's 0 ms envelope never ease.
- **Red first, in sound-fade.test.ts.** Both fail on 2621e8960:
  - (a) a 0 ms pair (the manual Go): the incoming player's ease is null at and after `fade.at`;
  - (b) a 2 s fade whose envelope is still carried after `fade.at + 2000`: the ease is null.
- If lead 2 would rather ease a manual Go too, that is a new question for the owner, not this branch's choice.

## SHOULD

**S1. E5 has no red seen failing.**
- `easeable` (sound.ts:262) and its check, "a player made inside a fade: as before", arrived in the fix eae91b9a4 itself.
- Before the fix nothing eased, so that check passed trivially. Brief rule 3 asks for a red seen failing.
- Proof (local, a few minutes):
  - drop `easeable &&` from the ease;
  - see that check fail;
  - restore it;
  - note the result in the progress file.

## nits
- **N1.** The S1 wiring in index.ts:3823-3833 has no test of its own. Its two halves do: stream-sound-renderer.test.ts
  and video-cue-page-gone.test.ts. Acceptable.
- **N2.** admin-guide.md section 33 says "Manual cues recover paused … No source file is rewritten." twice (:816 and
  :820). It is a22-cue's text, carried by the merge. Drop the last paragraph.
- **N3.** While easing, a landing's learned lead (playback.ts:409) is measured after up to one check at 8%, so up to
  ~20 ms of speed correction is in it. The next aimed jump (a loop's wrap) can be that much off and is then eased.
  This is negligible: no change needed.
- **N4.** The code comment and the report say the ease runs "from the crossfade's state". questions.md:1816 records
  the owner's answer as "from the crossfade's start". The question's option A said "from the crossfade's ask", which
  is what is built, one Go lead (~120 ms) wider. Lead 2 can say so to the owner in the same line as M1.

## After my head (seen only, not reviewed in full: for the next delta review)
- **37c33a064 (S9):** adds 'stream-sound' to SCREEN_PAGES (locked-requests.ts), as the red 2621e8960 asks. Never merge
  2621e8960 without it: on its own it is a red head.
- **84d2e72d3 (QA23-FADE-3):**
  - The operator guide now says that on a slower two-core Windows PC with no graphics chip, the stream's picture may
    pause for a moment during a crossfade, and that the hall's screens are not affected. This follows the owner's
    answer.
  - Word nit: "so there is no gap in the sound" is absolute, but a sound more than half a second out still jumps. Say
    "rather than skipping" alone.
- **a31db8961 weakens 8d5d7f4d2's fade checks:**
  - each sound is judged from its first moving sample in the fade, no longer from the ask;
  - the most it may be off is now max(0.1 s, where it began) + 30 ms, not 0.1 s;
  - at 1.5 s it must be within 50 ms, or 60 ms nearer than it began;
  - the sample floor is 5, not 20.

  Its message says "nothing that ever passed is loosened". But the Mac passed the strict checks in both repeats of
  red run 84620.
  - Suggest: keep the strict bounds for a sound that begins the fade within 0.1 s (the Mac's case), and a floor of 20
    samples on the Mac.
  - The measured 0.2 s start, coming back in 2-3 s, is beyond QA22-FADE-1's "~0.1 s for a second or two". That goes to
    the owner, as a22-fade.md says.

## What only CI can judge
- **Two-core Windows:**
  - whether 8% closes a late start inside the fade on that page's real lag (E3);
  - whether rate changes on a starved page bring underflows;
  - the cost spec's fade, silence and gain (S7) checks.
- **The Mac:**
  - the stream's own picture against its own sound (S6's new row, sound-delay.spec), never run;
  - M2's recovery checks, their first Mac run.
- **M2's beep windows** assume the recording file's time 0 is `recording.since`. If the file starts more than about 1 s
  later, the window after the first restart reaches into the next crash. This is now a22-fade2's spec.
- **After M1's fix:** the cost spec's manual 'cue' rounds on Windows. They should behave as before this branch.
- **a22-fade-1124-103850-84601** (on 1251bcc4d) is superseded by everything since: the S9 fix, a31db8961 and M1's fix.
  Withdraw it and ask once on the final head.
- **Not judgeable on CI** (no sound device): how 8% with the pitch kept sounds on real music and speech through the
  mandir PC's output. Someone should listen to one crossfade on that computer.

---

# Second review (Tue 24 Nov 2026 14:3x-14:5x AEDT): the crossfade back on for 01:00

Read only, as before. Ranges:
- s59-a22-fade 2621e8960..9a9c2c520;
- s59-a22-fade-picture 9a9c2c520..f09e26e2b;
- s59-a22-fade-tests dc8a31a4e (from 1251bcc4d);
- b38d1cbe4's settle wait.

Reports re-read: a22-fade.md (its handover), a22-fade-progress.md, a22-fade-picture.md and its progress file,
a22-fade2.md and its progress file, QA23-FADE-4 in questions.md. Line numbers are on 9a9c2c520 or f09e26e2b.

## Verdict (all three merged as planned): MERGE AFTER FIX (two MUST)
- My M1 is fixed exactly as asked: red 1438aa11c, then fix 76dd8bc9b.
- S1 is proven: 1438aa11c's message records E5's check failing with `easeable` dropped.
- S9 is in (37c33a064).
- The revert 1626b0feb brings 8d5d7f4d2's strict checks back exactly: 100 ms, 20 samples, 50 ms by 1.5 s.
- Nothing that phase1 ships was loosened.
- Two new MUST points follow, then the design answer for the hall.

## MUST

**R2-M1. The late-start lead stays with the incoming sound for its whole life, so a pause and Play outside any
crossfade now makes a gap.**
- What the code does:
  - cbcf5fd0a sets `leadMs` once at the Go (sound.ts:329-339) and never clears it.
  - `timing()` aims the player that far ahead for good (sound.ts:302, aheadBy :43).
  - sound-fade.test.ts even asserts "its lead stays with it".
- Scenario: a video came in by an automatic crossfade and plays on for minutes. The operator pauses it on the time
  bar, then presses Play.
  - **At the pause:** the stream's sound runs on for the lead (~50-120 ms) out of the delay, after the hall has
    stopped.
  - **At Play:** the engine resumes with `seek.at = now` (engine/playing.ts:287). The ahead clock makes the player
    `lead` behind at once. Outside a fade, a move the engine sends that is further off than 2/30 s is re-aimed by a
    jump (playback.ts:423). That is every time on the Mac (lead ~110 ms), and on Windows whenever lead + latency is
    over 66 ms.
  - So Play gives `lead` ms of silence (the delay holds the pause's silence), then a silent jump: ~30 ms on a Mac, up
    to 1.9 s on a two-core Windows PC.
  - Before cbcf5fd0a, Play resumed in place.
  - A paused crossfade does the same, eased rather than jumped: `lead` of silence, then `lead` behind.
- **Fix:** drop the lead while the sound is held paused. Nothing plays into the delay then, so there is no pitch
  change, and Play starts it in place. In setOwnSound, before `if (moved) current.resync()` (sound.ts:244):
  ```ts
  if (current.leadMs > 0 && sound.seek?.paused) {
    current.lead.delayTime.setValueAtTime(0, this.ctx.currentTime);
    current.leadMs = 0;
    delete current.el.dataset['leadMs'];
  }
  ```
- **Red first in sound-fade.test.ts:** after the lead'd Go, a paused seek, then a resume `{ at: now, toMs }`. The resumed
  player's `timing().seek.at` must equal the resume's `at`, and its delay's value must be 0. Both fail on 9a9c2c520.

**R2-M2. The guide claims something about the hall that CI has not shown.**
- **On s59-a22-fade 9a9c2c520,** operator-guide.md:581 still says "The hall's screens are not affected". a22-fade-picture's
  CI evidence (84620) contradicts it: the hall was frozen 0.6-3.0 s of each 2 s fade. So s59-a22-fade must never ship
  without f09e26e2b's rewrite, or a fix.
- **On f09e26e2b,** the rewrite says "there, the stream gives way to the hall's screens". That reads as "the hall keeps
  moving", and no CI run of design A has shown it yet. Also, the outgoing picture may still jump on that PC (the design
  answer below).
- Suggested words, until the combined ask's new picture check is green for the hall page on Windows, twice: "On a
  slower Windows PC with two cores and no graphics chip, the pictures may stand still for a moment during a crossfade,
  the stream's most, while the sound carries on. During a crossfade, a picture or the stream's sound that is a little
  out of step is brought back by playing slightly faster or slower, rather than skipping."

## Design A: is the hall's freeze in jumps gone? Partly.
- **Gone in a real fade, on every page:** the chain of re-aims after a start or a landing, and the jump for a small move
  the engine sends.
- **What I checked holds:**
  - **Outside a crossfade nothing changes.** `crossfadeOn` needs a length and the fade's progress below 1
    (picture-fade.ts:23). `crossfadeOf` matches only the outgoing picture's key or the incoming picture's cue id. The
    ease is null otherwise, and playback.ts is unchanged since 2621e8960.
  - **A manual Go's cut is unchanged:** its 0 ms pair never eases.
  - **A paused fade holds the ease:** `pausedAt`.
  - **A picture made inside its fade is not eased** (`madeIn`, :50). The cued picture's ease, made at Cue, survives
    Go, because the playback effect's deps hold no fade (BackgroundMedia.tsx:192).
- **Not gone where the outgoing's own clock runs slow.** a22-fade-picture measured that clock at 0.3-0.8× on CI's
  two-core Windows (its report, item 4). 8% cannot hold that:
  - Starting in step, the outgoing passes 0.5 s within a 2 s fade whenever its clock runs below ~0.69× (own × 1.08 <
    0.75). It passes sooner if it began the fade behind; b38d1cbe4's settle check lets it begin up to 0.3 s behind.
  - Past 0.5 s it jumps, lands still slow, and can jump again.
  - The unit test models only 0.75× (picture-fade.test.ts:305).
  - So the new strict picture check may stay red on CI's Windows for this alone. That would be the evidence for B
    (the picture on the page's silent clock), which is the owner's call.
  - With 01:00 near, lead 2 may put B to the owner now. A unit case at 0.5× would document the limit.

## SHOULD
- **R2-S1 (CI judges): the lead replaces the warm-up.**
  - It replaces the Go lead's rate-0 warm-up (playback.ts:353-359) with a play() from paused when the Go arrives.
  - a22-cue measured that kind of start at Go as 65-122 ms late for pictures (the comment there).
  - If the sound's start is as late, the late start moves rather than goes.
  - The Mac passed the strict checks without the lead (84620, both repeats) and could now get worse. Read the Mac's
    samples around `fade.at` in the combined ask.
- **R2-S2: the hall's lip sync in a fade is a new trade the owner was not asked about.**
  - The hall's pictures are now eased, up to 0.5 s behind.
  - The hall's own sound (the audio player) still corrects by jumps.
  - QF-1 was lead 2's decision, and the owner's answers covered the stream's sound. Say this to the owner in one line.
- **R2-S3: bring S7 back.**
  - S7's assertions were taken out in b38d1cbe4. They had passed on the Mac in 84601.
  - The one stale sample (sum 1.031, 63 ms) is most likely applyLevels reading `engineNow()` once per sound
    (sound.ts:363-366), with the two reads split by a preemption on a starved two-core runner.
  - The heard envelope is scheduled once per fade on the audio thread, so it is not affected.
  - Fix: one `const now = engineNow()` per applyLevels call. Then S7 can come back.
- **R2-S4: M2's red is not yet seen.** The probe ask was withdrawn. Send 34d6513d6 (stream-sound-recovery, Windows,
  once) in the batch. M2 is closed only when it fails there.
- **R2-S5: S6's median can hide a wander.** S6 passes on its median while CI's Mac flashes wander from -256 to +185 ms.
  Run a22-fade2's phase1 baseline (its option A, macOS, repeat=2) before calling S6 closed.

## nits
- **R2-N1.** In 9a9c2c520's pre-fade clamp (cost spec :66), `heard < expected ? expected` also hides the outgoing's lag
  in the Go lead. Limit it to `s.lead > 0`.
- **R2-N2.** Every own sound now passes a DelayNode at 0 s (sound.ts:263). Outside a cycle, the Web Audio spec makes
  that no delay. sound-delay and stream-lip-sync on the combined head confirm it.
- **R2-N3.** ee52e89ab puts video-cue-audio-queue.spec.ts back byte for byte to f1ab400ba's. That is no loosening, and
  S5 stays open.

## Item 4: b38d1cbe4's settle-before-Next wait is legitimate, with one fix
- **Why it is legitimate:**
  - It is a precondition that matches real use: an automatic crossfade comes at a video's end, after the video has
    played a while.
  - It relaxes and skips no assertion. A round that does not settle is crossfaded and judged in full, and the report's
    actions say "not settled".
- **The fix:** its bound, 0.3 s (:566), is looser than the strict check it sets up (0.1 s through the fade). A "settled"
  sound can enter the fade 0.25 s off and fail at once, for a pre-fade offset. Use 0.05 s.
- **Record the limit:** an early Next within a few seconds of a video's start on a slow PC can still meet an
  unsettled outgoing sound and jump in the fade, by the owner's 0.5 s rule. That comes from the start's own re-aim
  chain, outside any fade, and was there before this branch.

## Part 3: s59-a22-fade-tests dc8a31a4e, tests only: MERGE
- **CI green on both systems, repeat 2** (45295561584).
- **M2 is tightened against e8f41e072's draft:**
  - an absolute floor of 0.02, so a silent file can no longer pass;
  - the encoder is writing before the first crash.
- **S6** is a new spec with a +200 ms control.
- **No product code.** It merges cleanly into f09e26e2b (merge-tree).
- Open: R2-S4 and R2-S5.

## Commits
Priyansh9121's noreply address on all 22 commits, no Co-Authored-By line. The merges 202aacaa8 and f09e26e2b
conflicted only where expected: 202aacaa8 kept this branch's Crossfade… and its docs; f09e26e2b had no conflicts.

## Only CI can judge, in the one combined ask
- The cost spec on both systems:
  - the strict sound checks with the lead (R2-S1, the Mac above all);
  - the new picture check on Windows (the design answer above).
- sound-delay and stream-lip-sync with the 0 s delay node.
- The M2 probe (R2-S4).
- The cost spec's manual Cue rounds on Windows: as before this branch.

---

# Third review (Tue 24 Nov 2026 17:1x-17:3x AEDT): ahead of READY

Read only. Ranges:
- s59-a22-fade 9a9c2c520..1139051ae: my earlier points' fixes, 7f54e8a34, 40c008fca/33a6dcecc, and the merges
  7d4939b36, c29f93c23, 1139051ae;
- the branch's newer head 8f7af6498 (62cb8306b, a22-cue's; the guide line);
- B on s59-a22-fade-pictureb: a539a5c76 (red) and f56ee7691 (fix). B is not READY-LOCAL yet: its whole-suite checks
  were queued at 17:14.

## Verdict
- **s59-a22-fade at 1139051ae: MERGE**, after `checks fade-p1-whole` is read clean (queued 17:07, result not yet seen).
- **At 8f7af6498: MERGE AFTER FIX**, one MUST (R3-M1, words only).
- **B f56ee7691:** no MUST found in the code. It is a preliminary read until its checks are clean.

## Checked and right
- **R2-M1 (e0296f842 red, 9f3f59c44 fix):**
  - While held paused, a sound with a lead sets its delay to 0, clears `leadMs`, and drops data-lead-ms (sound.ts,
    before its resync), so Play resumes it in place.
  - The red failed for its reason (data-lead-ms still '120').
- **R2-S3:** applyLevels reads `engineNow()` once, and S7's checks are back (93ae1adcb).
- **R2-M2:** the guide line at 93ae1adcb is the suggested wording, with no claim about the hall.
- **Item 4:** the settle bound is 0.05 s (cost spec :599).
- **R2-N1:** the pre-fade clamp now applies only to a sound with a lead.
- **7f54e8a34 loosens nothing.**
  - Its only assertion on the trace reads `vpx_codec_decode` (:728-736), which is a 'media' event.
  - The dropped categories were people's evidence only.
  - The strict bounds are unchanged: 100 ms, 50 ms by 1.5 s, and 20 samples per sound per fade on both systems (:954).
- **33a6dcecc (QA23-FADE-7, "Yes, 8% on the stream (Rec.)"):** only StreamSound's players move to STREAM_SOUND_LIMITS
  (0.5 s, 8%, sound.ts:305). Every other caller is as before:
  - the hall's audio player keeps SOUND_LIMITS (audio/main.ts:337);
  - BackgroundMedia, SlideView and DeckStep keep their picture limits (their changes since 9a9c2c520 are phase1's L8
    and x19 merges);
  - playback.ts's rules are unchanged, so no new jump; only the speed bound is wider.
  - Pitch: outside a fade it rests on Chromium's default preservesPitch (true). Nothing in src sets it false.
  - Stable: at 8%, the proportional rule converges while the checks come less than 1 s late (seen: up to 0.61 s).
- **The phase1 merge 1139051ae:**
  - Its one conflict was engine/state.ts, resolved right: ENGINE_STATE_VERSION stays 32 (this branch's cue and
    crossfade shapes), with phase1's note that the stage message's colours need no number.
  - The note's old claim that a node on 31 draws its own colours was dropped. That is right, because a 31 node now
    reads 32 as incompatible.
  - readsEngineVersion still reads 31 whole, and the seven version pins say 32.
  - c29f93c23 and 7d4939b36 merged with no conflicts.
- **Commits:** all 384 commits in the range are Priyansh9121's noreply address, with no Co-Authored-By line.

## MUST

**R3-M1. The guide's new sentence and the owner's record say "skips only when more than half a second out". The code
does not do that outside a crossfade.**
- Where: 8f7af6498, operator-guide.md:581, and questions.md QA23-FADE-7's summary ("a jump only past 0.5 s, for the
  stream's own sound everywhere").
- 33a6dcecc's own message says "the re-aims at a start or a landing are unchanged". So outside a fade, a stream sound
  more than 2/30 s off after its start or a landing is still re-aimed by a jump, up to twice (playback.ts:421). A small
  move the engine sends is still jumped (:423).
- The guide's own example, "just after a video starts", is exactly where those re-aims jump first.
- **Fix the words:** "...it plays up to 8% faster or slower, at the same pitch, until it is back. Just after a video
  starts or is moved, it may still skip once or twice to find its place." Keep "The hall's sound is as before."
- **Fix the record:** tell the owner in one line that outside crossfades only the speed bound changed; the skips that
  find a sound's place at its start stay.

## B (f56ee7691), preliminary
- **What is right:**
  - fadeClock takes only a graph that is already running and not resting (cue-clock.ts runningPageGraph). It never
    starts one, so no output is held open for it (QA22-CUE-2).
  - It never takes a picture the graph already pulls (`data-cue-clock`).
  - It counts as a graph user until the picture is let go, after the picture's own playback stops (the effect order in
    BackgroundMedia.tsx).
  - It acts only when `crossfadeOn` is true, so never outside a crossfade and never at a manual Go's 0 ms cut.
  - Nothing is heard: the source is made and connected to the 0-gain sink before the picture is unmuted, and only into
    the graph. A picture without CORS still drives its clock: Chromium pulls it and zeroes it.
- **Where it acts:** in a playlist, every outgoing picture after the first crossfade was itself a cue, so it is already
  on the graph's clock. B matters for an outgoing picture that started without a cue: the playlist's first video, or
  one put up directly. That is the cost spec's case every round.
- **SHOULD (R3-S1):** the strict picture check sees only seeks. The moment a playing picture's sound changes sinks
  mid-play (the "step of tens of ms" the commit names) is not measured. Add each picture's media time against the wall
  clock, around its `data-cue-clock` turning to 'fade', to the report's evidence. Then CI shows whether the step is a
  visible stall.
- It merges cleanly with 8f7af6498 (merge-tree).

## Only CI can judge
- The combined ask:
  - the cost spec's strict sound checks with the lead and 8% (the Mac above all);
  - the picture check on Windows, with A alone or A+B;
  - S7's 0.04 bound, which now leaves ~80 ms for a pause between applyLevels' one clock read and the observer.
- sound-delay and stream-lip-sync with the 0 s delay node and 8% outside fades.
- The M2 probe (34d6513d6).
- B's sink-switch step (R3-S1).
