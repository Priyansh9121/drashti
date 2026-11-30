# a22-fadeprep (lead 2's agent, alpha.23): the held crossfade stack, brought up to date in one branch

**HELD by the owner's QA23-FADE-8 ("Hold crossfade + x86 (Rec.)").** Prepare only: nothing merges anywhere, nothing
is pushed. When the owner decides, `s59-a22-fadeprep` is the one branch to merge (the crossfade, design A + B, x86's
sound window, x86sync's lip-sync fix, a22-fade2's tests, and phase1 78614c41c).

Branch `s59-a22-fadeprep`, worktree `N/wt/a22-fadeprep` (made by hand from s59-a22-x86sync 04852562d, as a22-fade2's
brief did). Steps: `N/reports/a22-fadeprep-progress.md`. Logs: `N/logs/a22-fadeprep/`.

## Commits on s59-a22-fadeprep (over 04852562d)
- 13e590ad9 Merge phase1 78614c41c (one docs conflict, resolved below).
- a5a3facb8 Red S2 (test only); caf9c014d S2's fix (stream-service.ts).
- 30af502ba Red S3 (the meter's rule moved unchanged into stream/level-meter.ts + its test; preview.ts calls it);
  b4d8c6cf7 S3's fix (level-meter.ts).
- eb4a82329 formatting only (Prettier). Head: **eb4a82329**. All Priyansh9121's noreply address, no Co-Authored-By.

## The merges, in turn
| merged | result |
|---|---|
| base: s59-a22-x86sync 04852562d | holds s59-a22-fade c6574998b (the whole crossfade integration) + x86sync's fix |
| s59-a22-fade-tests 66211114f | Already up to date (in c6574998b since a22-fade's 17:19 merge) |
| s59-a22-fade-picture f09e26e2b (design A) | Already up to date (in c6574998b since 93ae1adcb) |
| s59-a22-fade-pictureb c8b31d126 (design B) | Already up to date (a22-fade merged it at 17:37 = c6574998b) |
| phase1 78614c41c (alpha.22's third release commit) | 13e590ad9: one conflict, docs only |

**On B (the brief: "if a22-fade2's handover says B is the chosen picture path, else leave B out and say so").**
a22-fade2's handover says nothing about B. B is not mine to leave out any more: it is already in the base, and
x86sync's fix is built on it. x86sync rewrote render/cue-clock.ts around one shared, counted route per picture whose
holders are a cue ('graph'), B's crossfade ('fade') and the stream page ('stream'); B's `fadeClock` now goes through
that shared `hold()`. Taking B out would mean reworking x86sync's reviewed code, not preparing a merge. So the head is
A + B. The owner's QA23-FADE-6 lets the crossfade ship on "A or A+B" green on the strict tests and reviewed. This
head's Windows ask is the first CI run of A+B together (pictureFreezes, pictureClocks, blendedFrames in the cost
spec's report). See question QFP-1 below.

**The one conflict, docs/operator-guide.md.** phase1 added "### Combining videos" just before "## 15. Cue a video";
this branch renamed that heading "## 15. Cue a video and blend playlist videos". Resolved: phase1's section whole,
then this branch's heading. Nothing else references the heading (git grep).

**Code files both sides changed, merged by git and read by me:** src/main/index.ts, src/preload/index.ts,
src/preload/page-groups.ts, src/renderer/src/playlists/OpenPlaylist.tsx, src/shared/ipc.ts. In each, phase1's hunks
and the branch's are apart: x86's sound window, its port roles ('sound-meter'), its page group, Crossfade… offered.
Phase1's other changes in this area (captions' Whisper and stand-in engines, SlideView, the speech files in
src/main/speech/) touch none of the branch's files. ENGINE_STATE_VERSION is unchanged by either side since the base
(32).

## The SHOULDs (S2/S3/S5/S7 of a22-review-x86)
- **S7 (the stream's crossfade gains in the cost spec): already done.** Back since 93ae1adcb (a22-review-fade R2-S3,
  confirmed in its third review): video-cue-cost.spec.ts:1032-1051.
- **S2 (the cap reads as a microphone fault): TAKEN, words only.** Red a5a3facb8 (unit-082338: the Stream panel's
  sentence was "The sound input “Generated input” would not start."), fix caf9c014d. While the sound page is stopped
  at its cap:
  - the Stream panel's sentence and the No sound notice say "The stream’s sound has stopped. Press Try again."
    (No sound adds "Until then the stream has no sound." as before);
  - Record sound's refusal says "The stream’s sound has stopped. Press Try again before recording sound." (it said
    "page");
  - Try again sets the sound input to 'starting', as an ordinary crash does, so the new page never reads as "would
    not start" before it reports.
  - **Not taken from the review's fix:** "leave inputs.sound as it was at the cap". The input stays 'failed' at the
    cap, because a 'failed' input makes No sound come after 3 s; 'starting' would delay it to 20 s on air. So the
    Stream panel's Sound input row still says "Would not start" while the page is stopped (the sentence under it is
    now right). Question QFP-2.
- **S3 (the preview's meter freezes with no sound page): TAKEN, on the operator's meter only.** Red 30af502ba (the
  meter's rule moved unchanged into stream/level-meter.ts, its tick a no-op; unit-082754: -10 dB held after 1.3 s
  with no report), fix b4d8c6cf7 (unit-083018: 3/3). With no level report for 300 ms the Stream panel's meter keeps
  falling at its 20 dB a second to -100; the next report shows at once.
  - **Why not the review's place (capture.ts on the picture page):** that sets the picture page's body data-level and
    data-sound, which tests read (route-c-in-app.ts's caption timing, stream-program.spec.ts:249), and the sound page's
    event loop lags up to 609 ms on CI's two-core Windows: a 500 ms rule there would flicker data-sound to 'starting'
    on a slow PC. The operator's meter alone carries no such risk: a late report means a short dip (2 dB a tick from
    300 ms on: up to ~8 dB for the 609 ms lag seen), and the next report shows at once.
- **S5 (video-cue-audio-queue.spec's long frame on the sound page too): NOT taken.** ee52e89ab took it out because
  CI's Mac reached 33.2 ms of its 33.3 ms bound on that round (a22-fade-1124-103850-84601), so it adds a near-certain
  Mac flake to the next gate, and Mac CI is held, so it can't be proven here. For the next Mac window: put
  e8f41e072's round back, run it on the Mac with repeat=3, and bring the numbers to lead 2 (the bound is the owner's
  rule: never wider).
- **Other points still open from the reviews** (none small and safe enough to take blind): S4 (a hang watchdog for the
  sound page), S8 (refuse 'audio' to the picture page's requests, with an e2e assertion), N1 (stream-sound.html's
  CSP), N2-N4, N6-N7 (a22-review-x86); N5's "(alpha.22)" labels (README's stream sound recovery line, comments in
  page-groups.ts and program-window.ts): to be set to the release it ships in, at the merge.

## Checks (real numbers)
- checks whole1 (whole suite `src`, worker) on the merge 13e590ad9: 3 typechecks 0, eslint 0, prettier 0, build 0;
  unit 1,008 files passed / 1 failed / 1 skipped, 8,202 tests passed / 1 failed / 18 skipped. The one failure,
  src/main/links/youtube-run.test.ts:33 (a child at "normal" priority read nice 5), came from how I started the run: a
  zsh background job (`( … ) &`), which zsh's BG_NICE runs at nice 5, inherited by the test's child. The file alone in
  the foreground: unit-082237, 1 passed. Other agents' whole-suite logs show the same failure for the same reason
  (a22-fix-nextback, a22-l8, a22-mt, a22-save-trim, a22-x96fix, cap-next): worth one line to every agent.
- unit-082359 (after S2's fix): src/main/stream 28 files / 120 tests passed.
- unit-082754 (S3's red): level-meter 1 failed for its reason / 2 passed; unit-083018 (S3's fix): 3/3.
- **checks whole2 (whole suite `src`, worker, run in the foreground) on b4d8c6cf7: unit ALL PASSED, 1,010 files
  passed / 1 skipped, 8,207 tests passed / 18 skipped** (youtube-run.test.ts included); 3 typechecks 0, eslint 0,
  build 0; prettier 1 on two of my files (one long line each), fixed in eb4a82329 (formatting only).
- checks fmt on eb4a82329 (stream-sound-renderer + level-meter units): ALL CLEAN: 3 typechecks 0, eslint 0, prettier 0,
  2 files / 9 tests, build 0. **READY-LOCAL eb4a82329; Windows CI RED on the cost spec (below).**

## CI (Windows only; no Mac ask: Mac CI is held)
- **a22-fadeprep-1125-084705-80663** on eb4a82329, os=windows, repeat=1, queued 08:47. Specs: video-cue-cost,
  video-cue-crossfade, video-cue-primed, video-cue-audio-queue, background-handover, skips, markers, time-bar (the
  crossfade and Cue); stream-sound-recovery, stream-lip-sync, sound-delay, stream-program, stream-link, record-sound,
  stream-live, stream-page, speech-pcm, sound-tone, no-sound, sound-everything, sound-levels, music, sound, captions
  (the stream, x86's two pages, captions' tap on the sound page with phase1's caption changes). Units: playback,
  picture-fade, fade-clock, cue-clock, sound-fade, stream-sound-renderer, stream-service, video-cue-page-gone,
  locked-requests, av-sync, picture-clock-pages, level-meter. **Result (run 45494604385, DONE 09:25): FAILURE,
  RED, not flaky: one test failed both tries for the same check; everything else is green.**
- **Green:** gitleaks; Ubuntu typecheck, lint and the whole unit suite (1,009 files / 8,193 tests passed, 32 skipped);
  Windows units 12/12 files; Windows e2e 70 passed, nothing flaky: video-cue-crossfade (all four, the held cue :307
  too), the Cue neighbours, stream-sound-recovery, stream-lip-sync (S6: each beep 36.6-38.2 ms after its flash, +200
  ms 235.5-243.2, steady), sound-delay, stream-program (S3's meter poll), no-sound, captions, the rest.
- **Red: video-cue-cost.spec.ts:190 (the S5 cost spec), at :1013 "the out sound is seen through the fade", 14 then
  10 samples against the strict 20 (QA23-FADE-4).** From its S5_COST report (logs/a22-fadeprep/s5cost-lines.jsonl):
  | try | fade | samples (out/in) | most off, out / in (ms) | pictures frozen in a jump in that fade (ms) |
  |---|---|---|---|---|
  | 1 | 0 (the traced one) | 14 / 14 | 9 / 28 | hall 473, 444 |
  | 1 | 1 | 32 / 32 | 26 / 51 | hall 701, 532, 329, 75 |
  | 1 | 2 | 34 / 34 | 37 / 56 | hall 2000 (the whole fade) |
  | retry | 0 (traced) | 10 / 10 | 84 / **442** | LIVE 488, hall 196 |
  | retry | 1 | 13 / 13 | 42 / 49 | none |
  | retry | 2 | 24 / 24 | 12 / 43 | LIVE 255, 430 |
  Both tries: 0 silent samples, 0 jumps in a fade, 0 underflows, the tones overlap 1,600 ms; blended frames on the
  stream 5 and 0 (the stream still shows almost no blend on CI's Windows).
- **Causes (three, in the order the spec would meet them):**
  1. **The sampler starves, not the sound.** The sound page's 50 ms sampler went 0.77-0.81 s without a sample once
     each fade began on CI's two-core Windows (try 1 fade 0: samples at -52, 74, 114, then 922 ms; retry fade 0: -129,
     then 644 ms). In try 1 the sound itself stayed within 28 ms throughout. This is the same floor a22-fade saw on
     93ae1adcb (the traced fade got 6; untraced 15-39); 7f54e8a34's lighter 'media' trace did not cure it, and the
     retry's untraced fade 1 got 13 too. The test's floor is the owner's (QA23-FADE-4): not mine to change.
  2. **A real late start the 8% cannot close (retry, fade 0).** The incoming sound was 442 ms behind its clock at 0.64
     s into the fade, under the 0.5 s jump limit, so it was eased by speed as the owner chose (QA23-FADE-2) and closed
     only to 354 ms by the fade's end. That fails the 100 ms bound and the 50 ms-by-1.5 s bound on its own. It is the
     late-start lead's limit on a page that starved for 0.8 s at the fade's start.
  3. **A + B do not stop the pictures freezing on CI's Windows.** pictureFreezes is not empty in either try: the
     hall's pictures stood frozen in jumps for 444-701 ms (once 2,000 ms, the whole fade) and LIVE's 255-488 ms. The
     spec's strict picture check (:1028) comes after :1013 and was never reached, but it would fail on this data.
- **So the crossfade is not green on CI's Windows with A + B**, before any Mac proof. Options are for lead 2 and the
  owner (none is mine to take; the stack stays held):
  - (a) the sample floor on Windows: count across the three fades, or a sampler on the sound page's audio thread
    (an AudioWorklet) that a starved main thread can't delay. The second is a test-only change for a22-fade's spec,
    red first; the first changes the owner's floor (QA23-FADE-4).
  - (b) the late start on a starved page: a jump for an incoming sound that begins its fade more than ~0.2 s off
    (QA23-FADE-2's B was a jump from 0.25 s), or a longer Go lead. The owner's call.
  - (c) the hall's and LIVE's freezes: a22-fade-picture's option C (the encoder at normal priority during a crossfade)
    is the one named lever left; the frozen moments here are on the hall and LIVE, not only the stream page.
- What to read in it: the cost spec's strict sound checks (100 ms, 20 samples, 50 ms by 1.5 s) and pictureFreezes
  (must be []) with A+B on CI's two-core Windows, pictureClocks' longestStillMs (B's mid-play switch), blendedFrames and
  each round's dropped frames; S6's per-flash bound (x86sync); the Cue rounds as before.
- Still owed before the stack can ship (each for its own Mac window, through lead 2): x86sync's green Mac ask
  (stream-lip-sync + stream-link, repeat 2, keep=1), then the crossfade's combined ask on both systems, repeat 2
  (a22-fade.md's "Asks waiting"), on this head or its successor.

## Questions for lead 2 (options, my recommendation first)
- **QFP-1 (B in the stack).** B is already in the base, and x86sync's cue-clock.ts is built on it. A (rec.): keep
  A + B as the one stack, judged by this head's CI (QA23-FADE-6 allows A+B). B: the owner wants A only: a new branch
  that takes B's fadeClock and its BackgroundMedia hook out of x86sync's cue-clock.ts, red first, with a re-review of
  cue-clock.ts. Not recommended: B's whole purpose (an outgoing picture whose own clock runs slow) is the case A
  cannot hold below ~0.69x (a22-review-fade's design answer).
- **QFP-2 (S2's input state at the cap).** A (rec.): as built: the input stays 'failed' at the cap, so No sound comes
  after 3 s on air; the sentences say the sound has stopped; the panel's Sound input row still says "Would not start".
  B: the review's full fix: leave the input as it was ('starting'), and No sound then comes only after 20 s of
  silence (the red "The stream’s sound has stopped" notice is still at once). C: a new input state 'stopped' (the row
  says "Stopped", No sound counts it as gone): a wider change across shared/stream.ts, the panel's words and
  no-sound.ts, for a later step.

## CHANGELOG lines (for the lead, with the stack; the crossfade's, x86's and x86sync's lines are in their reports)
- If the stream's sound keeps failing and stops, the Stream panel, the No sound notice and Record sound now say that
  the stream's sound has stopped and to press Try again, rather than that the sound input would not start.
- The Stream panel's sound meter now falls back to silence when the stream's sound stops reporting, instead of holding
  its last level.

## Lead 2's answers (Wed 25 Nov ~08:5x), word for word
"QFP-1: A, keep A + B as one stack, judged by this CI; the owner's QA23-FADE-6 allows it. QFP-2: A, as built. Both are
logged in questions.md, and the stack stays held under QA23-FADE-8. ... Wait for Windows 80663 and bring me its result,
a red or flaky one with its cause. a22-review-x86, who wrote S2 and S3, will look at the merge and your S2/S3 fixes.
Leave S4, S8 and the nits for after its look."

## Lead 2 (~09:2x), word for word
"a22-review-fadeprep says MERGE once its CI is green, with no code MUST (N/reports/a22-review-fadeprep.md). Its
condition: the stack merges only after x86sync's Mac lip-sync ask and the combined ask on both systems are green, and it
stays held by QA23-FADE-8. When Windows 80663 is in, bring me the result. Add caption-ai-chain.spec.ts to the stack's
next Windows ask. Also note in your report: the Route C stream-clock seam on s59-cap-realc-graph answers only the
picture page, so whichever of the two merges second must switch it to x86's sound page. Write the combined both-systems
ask now, but don't send it: Mac is held."

## Merge note: Route C's stream-clock seam (s59-cap-realc-graph) and x86's sound page
- s59-cap-realc-graph a649b0cfb adds `IPC.stream.pageTestSound` (tests only: the stream plays a generated WAV on its own
  audio clock in place of its sound input). Its handler in src/main/index.ts answers only
  `streaming.isProgram(e.sender)`, the picture page, and its caller is src/renderer/src/program/sound.ts.
- On this stack program/sound.ts runs on x86's separate sound page (stream-sound/main.ts), so that handler would
  refuse it (null: no generated sound, Route C's real-clock tests hear nothing).
- **Whichever of the two merges second** switches the handler to `streaming.isStreamSound(e.sender)` (the sound page;
  the picture page no longer plays the stream's sound), checks that stream-sound's page group carries the call (its
  groups: engine, media, output, stream), and runs caption-ai-chain.spec.ts, caption-ai-real.spec.ts and
  route-c-placement.test.ts on both systems.
- caption-ai-chain.spec.ts goes in the stack's next Windows ask (lead 2) and in the combined ask below.

## The combined both-systems ask (WRITTEN, NOT SENT: Mac is held; send only on lead 2's word)
First, x86sync's green Mac lip-sync ask (from N/wt/a22-x86sync on 04852562d, or from here on this head, whichever lead 2
names):
```
HEAVY_ROLE=worker HEAVY_WHO=a22-fadeprep N/bin/ci-ask tests/e2e/stream-lip-sync.spec.ts tests/e2e/stream-link.spec.ts os=macos repeat=2 keep=1
```
Then the combined ask, from N/wt/a22-fadeprep on its head after the newest phase1 (merge phase1 first, whole suite):
```
HEAVY_ROLE=worker HEAVY_WHO=a22-fadeprep N/bin/ci-ask \
  tests/e2e/video-cue-cost.spec.ts tests/e2e/video-cue-crossfade.spec.ts tests/e2e/video-cue-primed.spec.ts \
  tests/e2e/video-cue-audio-queue.spec.ts tests/e2e/background-handover.spec.ts tests/e2e/skips.spec.ts \
  tests/e2e/markers.spec.ts tests/e2e/time-bar.spec.ts tests/e2e/sound-tone.spec.ts \
  tests/e2e/stream-sound-recovery.spec.ts tests/e2e/stream-lip-sync.spec.ts tests/e2e/sound-delay.spec.ts \
  tests/e2e/stream-program.spec.ts tests/e2e/stream-link.spec.ts tests/e2e/no-sound.spec.ts \
  tests/e2e/caption-ai-chain.spec.ts \
  unit=src/renderer/src/render/playback.test.ts unit=src/renderer/src/render/picture-fade.test.ts \
  unit=src/renderer/src/render/fade-clock.test.ts unit=src/renderer/src/render/cue-clock.test.ts \
  unit=src/renderer/src/program/sound-fade.test.ts unit=src/main/stream/stream-sound-renderer.test.ts \
  unit=src/main/stream/stream-service.test.ts unit=src/main/engine/video-cue-page-gone.test.ts \
  unit=src/main/access/locked-requests.test.ts unit=src/main/testing/av-sync.test.ts \
  unit=src/main/picture-clock-pages.test.ts unit=src/renderer/src/stream/level-meter.test.ts \
  os=both repeat=2 keep=1
```
- Why these: a22-fade.md's "Asks waiting" (the cost spec, the crossfade case, recovery, lip sync, sound delay, the
  stream program, the Cue neighbours, sound-tone, the seven units), x86sync's stream-link and units, S2's no-sound and
  stream-service, S3's level-meter, and caption-ai-chain (lead 2). keep=1 keeps S6's recordings for reading.
- Its verdict needs: every test passed on both systems, both repeats, no retry (failOnFlakyTests); in the cost spec's
  report pictureFreezes [] and the strict sound checks on the Mac above all (R2-S1).

## Lead 2 (after 80663), word for word
"It's logged as QA23-FADE-9, held for the owner: the sampler, the late start and the picture freezes are all his call,
and the crossfade stays held under QA23-FADE-8. Change nothing on eb4a82329 and send no CI. Stop here until I bring his
answer; the alpha.22 release fixes come first today."

**STOPPED** on s59-a22-fadeprep eb4a82329 (worktree N/wt/a22-fadeprep, clean). Next, on the owner's QA23-FADE-9
answer: build what he chooses for (a) the sampler, (b) the late start and (c) the picture freezes, red first; merge the
newest phase1; whole suite; then the Windows ask (with caption-ai-chain), and the Mac asks only on lead 2's word.

## QA23-FADE-9: the owner, word for word: "Try fixes, keep held (Rec.)". Lead 2's three items, and what I found before building
Lead 2's items: (1) the sampler onto the sound page's audio thread, the floor of 20 unchanged; (2) an incoming sound
more than ~0.2 s off at its fade's start jumps instead of easing; (3) the encoder at normal priority in a crossfade
only, only if (1) and (2) leave the freezes, measured first. Nothing is built yet: items 1 and 2 each meet a fact that
changes what they can do, so I ask first (QFP-3, QFP-4). Item 3 needs CI's two-core Windows to measure: it waits for
(1) and (2) and the CI pause.

### QFP-3 (item 1): an audio-thread sampler cannot read where a sound is
- The sampler (video-cue-cost.spec.ts:432-455) reads each sound element's currentTime, playbackRate, seeking and
  data-lead-ms every 50 ms. Only the page's main thread can read a media element: an AudioWorklet (the audio thread)
  sees only samples, and a Worker sees no elements. So "move the sampler" cannot keep what it measures.
- The audio thread can know a sound's position only if the sound itself says it. That means new test media: each
  generated video's sound carries a quiet position code (for example a slow frequency sweep in its own band, 2-3 kHz
  for one video and 4-5 kHz for the other, beside the 440/880 Hz tones the overlap check reads). With the pitch kept,
  a sweep's frequency at any moment is the media position playing then, whatever the speed correction does.
- Options (recommendation first):
  - **A (rec.): read the code from the received stream after the run**, no page thread at all. The spec already
    records what the stream sends (s5-received.flv). Each 20 ms of its sound gives each sound's heard position: about
    100 readings per sound per 2 s fade, against today's 10-34. The floor stays 20 per sound per fade, counted where
    that sound is loud enough to read (its crossfade gain at least 0.1, about 90% of the fade). The encoder's sound is
    sample-exact, so its clock is the samples, anchored to the engine by the outgoing sound's settled seconds before
    each fade (where today's sampler shows it within 12 ms). It measures what the stream actually sends, the owner's
    question. Cost: test-only, about 250 lines plus unit tests of the decoder on generated samples (local); proven only
    on CI. The existing sampler stays as evidence and for the silent and jump checks.
  - B: the literal audio thread: an AudioWorklet on the sound page decodes the same code live. It needs a test seam
    in program/sound.ts to tap each sound before the mix (product code touched for a test), with the same new media.
    No gain over A.
  - C: no new instrument: keep the sampler as it is. The floor then stays unmet on CI's two-core Windows (14, 10, 13),
    and the crossfade cannot pass there.

### QFP-4 (item 2): a jump in a fade fails two strict checks the owner kept
- The cost spec fails any jump inside a fade, whatever its size:
  - x86's check `fadeJumps` (:1003, "stream sound never jumps during a fade");
  - the strict silent check (:1008, "no stream sound is still jumping (silent) at any moment of a fade", QA23-FADE-4).
  So the 0.5 s jump (QA23-FADE-2) was only ever a last resort the test expects never to see.
- In the retry's failing fade, the incoming sound was late because its page's main thread did nothing for 0.77 s from
  the fade's start: its start ran late. A jump there must wait for that same starved page. On CI's two-core Windows
  a22-fade measured jumps landing 0.9-1.9 s after they began, silent until then. So a 0.2 s rule turns the retry's
  "354-442 ms behind" into "silent for up to ~1.9 s", and the test fails on the jump instead of the offset.
- Options (recommendation first):
  - **A (rec.): stop the start being late, rather than correct it after.** Start the incoming sound playing early,
    inaudible behind its lead delay, so its heard start is set on the audio thread and a starved main thread at the
    fade's moment can't delay it. Today the lead is set when the Go arrives (about 120 ms before the fade) and is at most
    0.49 s. Starting at Cue ready, or a second or more before an automatic crossfade, needs the engine to send that
    moment earlier (show-engine's automatic crossfade knows it seconds ahead). Product change, red first, no new jump.
  - B: as asked: a jump for an incoming sound more than 0.2 s off at its fade's start. Threshold, written exactly:
    |offset| > 0.2 s at the incoming sound's start measurement (the first check at least 300 ms after it began
    playing), in a real fade, the incoming sound only. Its jump fails fadeJumps and the silent check whenever it
    fires, so the owner must also say whether those two checks allow that one jump (a change to his strict test).
  - C: B, but only before any of its sound is heard: when its start itself runs more than 0.2 s late, start it at its
    clock's position instead of its start point. Audibly the same lateness as today but in step after; still a seek in
    the fade, so the same question about the two checks.

## QA23-FADE-9 as built (the owner, word for word: QFP-3 "Read it from the recording (Rec.)"; QFP-4 "Start it early, unheard (Rec.)")
Local only: CI and Mac held for alpha.22's publish. Nothing pushed or merged; held under QA23-FADE-8.

### QFP-3: each sound judged where the stream's recording heard it (test only)
- **The code.** The cost spec's two generated videos carry a quiet position sweep beside their tones (test-media.ts's
  new `sweep` option, setupVideoCue's second argument, used by the cost spec alone; every other spec's videos are as
  before): the 440 Hz video sweeps 2000 Hz + 500 Hz a second of the file (2-6 kHz), the 880 Hz one 7000 Hz + 500 Hz a
  second (7-11 kHz), each at 0.1 with its tone at 0.9. With the pitch kept, the frequency heard at any moment is the
  media position playing then (1 ms = 0.5 Hz).
- **The reader, tests/e2e/sweep-position.ts** (pure numbers; unit tests src/main/testing/sweep-position.test.ts):
  - readSweeps: every 20 ms, a 2048-sample Hann window (43 ms); each band's loudest FFT line, then between the lines by
    Goertzel at any frequency (a parabola on the log levels, five rounds); its level.
  - heardFades: each band's full level from the recording itself (its 99th percentile); the crossfades as the stretches
    where both sounds are heard (at least 0.3 s, gaps under 3 s joined), matched to the fades in order (a different
    count is an error, so the check fails rather than passes blind); the recording's clock roughly from each stretch's
    middle, then exactly from the outgoing sound's settled seconds (1 s to 0.1 s before the ask), matched to the page
    sampler's own median offset there (0 if it read none), twice; then each sound's readings from the ask to the
    fade's end where its crossfade gain is at least 0.1 and the window is not partly silent (its level at least 0.7 of
    what its gain gives).
- **The checks (video-cue-cost.spec.ts).** The owner's strict bounds on the heard readings: never over 100 ms off,
  within 50 ms from 1.5 s into the fade, and the floor of 20 readings a sound a fade counted there. The page sampler's
  bounds still hold wherever it saw a sound (only its floor moved); the silent check and x86's jump check are unchanged.
  The report gains `heardFades` (each fade's anchor and readings as [ms into the fade, ms off]).
- **Evidence (local).**
  - Red 15bdba983 (unit-095456: 7 failed, nothing read); fix cd430a7be (unit-095851: 7/7).
  - Trial with the bundled FFmpeg (no app, no e2e; logs/a22-fadeprep/trial-sweep and trial-src): the sweep through
    Opus 128k reads within 0.14 ms of its position; the two files mixed at half gain through the stream encoder's
    limiter and AAC 128k in FLV read within 0.4 ms of each other at a constant -26.3 ms (AAC's priming, taken out by
    the settled anchor); 391 windows in 85 ms (a whole run's recording: about 1-2 s).
- **Only CI can show:** the reader on a real run; the spec's heard checks are expected red on 80663's kind of fade
  until a press's incoming sound starts in time (QFP-5): the retry's 442 ms is a real late start.

### QFP-4: an automatic crossfade's incoming sound starts a second early, unheard (product)
- **Engine** (show-engine.ts scheduleVideoCue): an automatic crossfade's Go (a crossfade with a length) is sent
  `CROSSFADE_GO_LEAD_MS` (1,000 ms, shared/video-cue.ts) before its moment; a plain Next item (no crossfade) keeps one
  Go lead (120 ms). goVideoCue is unchanged, so the moment is the playlist's own and a cue ready later goes at once,
  at that moment, never later.
- **Stream sound page** (program/sound.ts): the lead's cap (its DelayNode's maximum) is 1.5 s, so leadIn starts the
  incoming player as the Go arrives, aimed the time left ahead (about a second), its sound into the mix through a
  delay of just that: the audio clock says when it is heard, however late the page's main thread is at the fade's own
  busy moment. The incoming player is eased from its start, as before: no new jump. Every strict check unchanged.
- **Red 160bfbd15** (unit-100632: 3 failed for their reasons: no crossfade at 14,500 or at 15,200; the lead capped at
  490 ms), **fix 2b5ff2aa7** (checks lead1 ALL CLEAN: engine, program, render, shared: 260 files / 2,260 tests). The
  existing crossfade tests (the moment, Pause/Play, the early Next at +120 ms, the timers that wake early) pass as they
  were.
- **What else this changes, for the reviewer and the owner:**
  - Every page has an automatic crossfade's state a second earlier. So the windows that run "from the crossfade's
    state" begin a second before an automatic crossfade, not 120 ms: the stream sound's ease (the outgoing sound is not
    re-aimed by a jump in that second), design A's picture ease and B's picture clock. All three only ease or steady
    the outgoing; the fade itself still starts at its moment. Keeping them at 120 ms would need a timer for B's clock
    (it is taken when the state changes): not done, for the reviewer to judge.
  - The operator window's playlist row and the time bar move to the incoming video a second before the blend begins,
    not 120 ms (they follow the state).
  - The hall's own sound and the pictures still start their incoming video by a timer at the moment, as before; on a
    starved page that timer is late (item 3 measures what is left).

### QFP-5 (for lead 2 and the owner): a press keeps its one Go lead, and the cost spec presses Next
- The automatic crossfade now has its second. But an early **Next** (or **Go** on a ready automatic cue) still makes
  its crossfade start one Go lead (120 ms) after the press, so its incoming sound still starts only ~110 ms ahead. On
  a page starved for 0.77 s, it begins late, as in 80663's retry (442 ms).
- **The cost spec crossfades every round by Next** (after its settle wait), so with QFP-4 alone it still meets that
  case and stays red on CI's two-core Windows.
- Options (recommendation first):
  - **A (rec.): a press on a ready automatic crossfade starts its blend a second after the press** (its moment
    `now + CROSSFADE_GO_LEAD_MS`), so every crossfade's incoming sound starts a second early, unheard. A press's cut (a
    manual Go, no crossfade) keeps its 120 ms. The operator sees the blend begin about a second after pressing Next
    rather than at once: a show change, the owner's. Two engine tests change their numbers (11,120 -> 12,000).
  - B: presses keep 120 ms; the cost spec stops pressing Next and lets each crossfade come at the playlist's own moment
    (its videos' ends), as real use does. Test-only precondition change; a press on a starved PC can still start the
    incoming sound late.
  - C: both: A for the show, and the spec measures the automatic path too.
- Item 3 (the encoder at normal priority in a crossfade) waits for QFP-5 and the CI pause: it is measured only if
  these leave the picture freezes.

### Checks on the head (2b5ff2aa7)
- checks whole3 (whole suite `src`, worker, in the foreground): **ALL CLEAN**: 3 typechecks 0, eslint 0, prettier 0,
  1,011 files passed / 1 skipped, 8,217 tests passed / 18 skipped, build 0.
- Commits since eb4a82329: 15bdba983 (red), cd430a7be, ed340f945 (QFP-3); 160bfbd15 (red), 2b5ff2aa7 (QFP-4). All
  Priyansh9121's noreply address, no Co-Authored-By line. **READY-LOCAL 2b5ff2aa7.** No CI (paused); the next Windows ask
  (when lead 2 lifts the pause) adds caption-ai-chain.spec.ts to 80663's list.

### QFP-5, the owner, word for word: "Blend 1 s after the press (Rec.)"
- **Red 684364d11:** as part of that answer, the two engine tests' moments change from one Go lead after the press
  (11,120) to a second after it (12,000): "an early Next uses the prepared pair at once" and "Go on an automatic
  crossfade cue keeps the playlist blend". New: a press within a second of the playlist's own moment blends at that
  moment (15,500), never later. unit-103914: 3 failed for their reasons (11,120, 11,120, 15,120).
- **Fix 55edc5200** (show-engine.ts goVideoCue): an early Go of an automatic cue with a length (a press: Next, or Go on
  that cue) is placed at min(now + CROSSFADE_GO_LEAD_MS, the playlist's own moment), and at least one Go lead away. So
  every crossfade's incoming sound starts about a second early, unheard behind its lead. A manual Go's cut and a plain
  Next item keep their one Go lead (video-cue.test.ts unchanged).
  - **One more expectation changed, the same change:** video-cue-edits.test.ts's Go on its automatic crossfade cue now
    blends at 2,000 (was 1,120), a second after the press; that test's purpose (the resolved copy pinned, the overlap
    capped by its output time, Go accepting its source row) is unchanged. Said in the commit.
  - The "never later than the playlist's own moment" is mine: a second after a press that late would let the outgoing
    video reach its end before the blend does.
  - checks press2 ALL CLEAN (src/main, program, render: 717 files / 6,230 tests).
- **What the operator sees:** after Next (or Go) on a ready automatic crossfade, the blend begins about a second later,
  not at once. The guide's crossfade paragraph doesn't promise when; I left it as it is, for the reviewer.

### Merge of phase1 c88b1a6e8 (alpha.22's fourth release commit) = a7ba6ed59
- One conflict, tests/e2e/video-cue-audio-queue.spec.ts's imports: both kept (phase1's PCM helper, longestPcmWait;
  this branch's streamSoundPage). Its bodies merged on their own: phase1's judged window beside x86's sound page.
- capture.ts and capture.test.ts merged on their own: phase1's hold for a frame captured after the show is on screen
  (the black first frame) beside x86's move of the stream's sound to its own page.
- **checks whole4 (whole suite, worker, foreground) on a7ba6ed59: ALL CLEAN**: 3 typechecks 0, eslint 0, prettier 0,
  1,012 files passed / 1 skipped, 8,228 tests passed / 18 skipped, build 0.

### Windows CI a22-fadeprep-1125-105151-7516 (a7ba6ed59, repeat 1): 80663's 24 specs + caption-ai-chain.spec.ts; units: 80663's 12 + video-crossfade + sweep-position
**Result (run 45513574785, DONE 11:29): FAILURE, one test, red both tries for the same reason; 71 other e2e passed,
nothing flaky** (caption-ai-chain, captions, video-cue-crossfade with its automatic crossfade, stream-lip-sync,
stream-sound-recovery, the rest). Ubuntu whole unit suite and lint, gitleaks, the 14 Windows units: green. (The
dispatcher could not delete its scratch branch s59-qc-a22-fadeprep-1125-105151-7516: GitHub's 500.)
- **The red: video-cue-cost.spec.ts:218, "the stream recording's position sweeps are read for every fade": my
  reader's own fault.** "the recording shows 8 crossfades of sounds 0+1, for 3 fades asked" (6 on the retry). Read
  back from the two kept recordings (logs/a22-fadeprep/ci-105151-flv, trial-src/stretches.ts): the three real
  crossfades are there each try (75-96 windows both heard, at PCM time = engine time - stream start + ~5.1 s), and the
  extra "stretches" are 1-4 isolated windows (a sound's start or stop: a click lifts both bands over 5% of their level)
  that my 3 s joining strung into stretches over 0.3 s; once, the third fade's stretch swallowed such windows 6 s
  later. Fix (test only, red first): stretches from contiguous runs only (gaps under 0.1 s, at least 10 windows), runs
  joined within 1.5 s.
- **Reading noise, a design point for the reviewer:** single readings jump 15-50 ms and back at once (e.g. +51 then
  -40), most likely the time-stretch's own splices while a sound plays a few % fast or slow: the heard position really
  comes from 20-40 ms either side there. Against a 50 ms bound that is a false failure waiting to happen. Option: judge
  the median of each 5 readings (100 ms). That is a choice of the instrument, not of the bound: lead 2's.
- **The sound, by the page's sampler (no longer starved enough to miss the floor): every fade in step.** Each sound
  20-49 samples a fade (the floor of 20 met in all six), at most 37 ms off (try 1: at most 16), no silence, no jump,
  no underflow; tones overlapped 1,600 and 1,500 ms. 80663 had 10-14 samples and a 442 ms late start.
- **The sound, heard (my reader run locally on the recordings, before its fix):** try 1's first fade: the outgoing
  sound's heard position steps forward 231 ms about 0.2-0.6 s into the fade and stays there, with no seek, no
  'waiting' and nothing in the sampler (its element stayed within 9 ms of its clock). So 231 ms of its sound were
  skipped in what the stream sent: what the sampler cannot see and the recording can. Try 0's three fades: steady
  (readings within about ±20 ms apart from the single-window noise above).
- **Pictures: freezes remain, so item 3 is next.** Real ones (the fade's own pictures): try 0, LIVE 204, 1068, 620,
  303, 38 ms and the hall 479 ms; try 1, LIVE 1184, 829, 125, 21, 186, 137 ms; the hall none; the stream page none.
  Blended stream frames 0 and 0. (80663: the hall 444-701 ms and LIVE 255-488 ms.)
- **A fault in the picture check itself:** most entries are 2,000 ms (whole fades) for pictures from EARLIER showings
  (e.g. the hall's first red, started with the stream, counted frozen through all three later fades): a jump begun on
  an element that was let go before it landed never ends in the watch (no 'seeked' or 'emptied' seen), so it counts as
  frozen in every later fade, though that element is no longer shown. 80663 had one such. Fix (test only): end a
  watched jump when its element leaves the page, or judge only the fade's two pictures. Lead 2's call: it changes what
  the owner's strict picture check counts, though only for pictures not on screen.

## QFP-6 (lead 2, word for word in the progress file): the reader fixed, item 3 built, the 231 ms skip written up
Lead 2's answers: 1 yes (the reader's contiguous runs, red first); 4 yes (item 3, red first, measured before and after
on CI's Windows); 2 (the median of 5 readings) and 3 (ending a watched seek when its element leaves) HELD for the
owner: raw readings kept, the picture check as it is. New date: publish Sun 29 Nov, freeze Sat 28 Nov 22:00.

### 1. The reader counts only contiguous runs (test only)
- Red 186d5cef2 (three 10 ms clicks 0.6 s apart, 4 s before the fade: "the recording shows 2 crossfades"; unit-113630),
  fix 6f1689914 (runs of windows within 50 ms of each other, at least 10 (0.2 s); runs under 1.5 s apart joined;
  unit-113657: 8/8). On the two recordings kept from 105151, read locally: 3 crossfades in each (was 8 and 6).

### 4. Item 3: the stream's encoder at normal priority through a crossfade only (product)
- Red 9ecdc1051 (no-op seams + tests; unit-113916: 4 failed for their reasons), fix cbfda78f0:
  - worker/pipeline.ts setCrossfade: the running encoder raised to normal priority (os.setPriority 0) and back below
    normal (10), each change once; an encoder started during a crossfade starts at normal. The connections (the
    pushers) stay below normal. New 'crossfade' message (worker/protocol.ts, worker.ts).
  - stream-service.ts setCrossfade: tells the worker each change once; a worker started during one is told at its start.
  - index.ts: one engine.onChange beside the stream service (board line posted): a real crossfade (a length) from its
    state to its end, held while paused. With QFP-4 the state comes a second before an automatic crossfade, so the
    encoder is at normal from then.
  - Outside crossfades nothing changes ("streaming must never slow a slide change"). The trade the owner was told
    (a22-fade-picture C): through a crossfade the hall's pages share the two cores with an encoder at normal priority.
- checks prio2 ALL CLEAN (crossfade-priority, encoder-crossfade, pipeline: 13 tests).
- **Measuring.** Before: a22-fadeprep-1125-105151-7516 (a7ba6ed59, same product less item 3). After: this head's
  Windows ask. Compared per crossfade round: the stream's dropped frames, the recording's blended frames, the real
  picture freezes on the hall, LIVE and the stream page, the hall's frame gaps (p95, over 50 ms), and the heard sound.

### The 231 ms skip in the stream's sound (a product question)
- **When:** the retry of 105151, its first crossfade (round 0, which is also the traced one), about 0.24 s into the
  fade on the recording's clock; then a second step of about 50 ms 0.3 s later. CI's two-core Windows, software
  drawing and decode, the stream live to a loopback receiver, x264 (software).
- **What:** both sounds' heard positions step forward together, the outgoing by 226 ms and the incoming by 215 ms,
  and their levels jump by the same 0.11 of the fade's gain (226 ms of a 2 s fade): 220-ish ms of the stream's mix
  never reached the recording (logs/a22-fadeprep/trial-src/around.ts on the kept recording). Not one sound: the mix.
  - Not the sound page: its media trace for that round shows its audio rendering steady (4,307
    AudioRendererImpl::Render calls in 8.2 s, the longest gap 22 ms), and its sampler kept each element within 9 ms of
    its clock, with no seek and no 'waiting'.
- **CORRECTION (lead 2, from a22-fadeskip's proof): the cause was NOT writeAudio, which cannot fire there.** It was
  the stream sound page's capture (program/encoder-audio.ts): Chromium's MediaStreamTrackProcessor holds 10 sound
  chunks (100 ms) and drops the oldest while its PCM worker is held up; a worker that did not run for 335 ms lost about
  230 ms. Fixed on s59-a22-fadeskip cdb99e3fc (a 300 ms capture queue), merged into this stack; s59-a22-soundkeep
  carries it for every stream from phase1. The paragraph below is my first, wrong reading, kept for the record.
- **My first reading (wrong), in the stream worker** (src/main/stream/worker/pipeline.ts writeAudio):
  `if (backlog(child.stdin) > ENCODER_BACKLOG * 2) return;` drops a PCM chunk outright when the encoder's input is
  more than twice its limit behind. In a crossfade on that PC the encoder, below normal priority, falls behind on
  video (the same rounds drop hundreds of frames), its stdin fills with pictures, and the sound written meanwhile is
  thrown away. `samples` is not advanced for it, so the file's timeline stays sound-paced: the stream loses that stretch
  of sound and of picture together, and runs that much behind real time. The silence fill (300 ms without PCM) never
  sees it, because PCM did arrive.
- **What could be done (for lead 2 and the owner; nothing built):**
  - A: item 3 (built now) may remove most of it, by letting the encoder keep up through a crossfade; this head's ask
    shows whether the step goes.
  - B: never drop sound for a full encoder input: sound is small (48 kHz stereo float, about 0.4 MB a second); drop
    pictures first (as already done for frames), and give sound a bound of its own much larger in time.
  - C: count what is dropped and say so in the log and the status, so a skip is never silent.

### Windows CI a22-fadeprep-1125-115335-81323 (cbfda78f0: the reader fix + item 3), run 45521677657: RED, one test
- Green: Ubuntu whole unit suite and lint, gitleaks, the 16 Windows unit files (147 tests), and 71 e2e tests, nothing
  flaky (caption-ai-chain, captions, the crossfade case, lip sync, recovery, the rest).
- Red: video-cue-cost.spec.ts:218, a different check each try (gh's plain log cut the end; the raw log has it,
  logs/a22-fadeprep/ci-115335-raw.log, reports s5cost-115335.jsonl, logs/a22-fadeprep/trial-src/compare.py):
  - try 1: the strict picture check (pictures frozen in jumps; see item 3 below). Every sound check before it passed,
    the heard ones included.
  - retry: "the in sound is heard within 100 ms of its clock through the fade": 102.3 ms, in round 2.
- **The reader works on a real run:** 3 crossfades found each try; 89-141 heard readings a sound a fade (the floor 20).
- **The sound, heard, per fade (most off, ms):** try 1: 26/30, 24/54, 45/58, nothing over 50 ms after 1.5 s; retry:
  12/7, 18/13, 26/102. The 102: round 2's incoming sound was heard 102 ms behind from its first reading (213 ms into the
  fade), closing by speed (-90 at 0.55 s, -66 at 0.8 s: about 7% a second) and in by 1.5 s. The sampler saw that
  element 49 ms behind at 71 ms. So even with its second's lead, that start landed about 0.1 s late: its play() from
  paused on the busy page, as R2-S1 foresaw. No common step of the 231 ms kind inside a judged fade this run.
  - **Option (lead 2 / the owner; not built):** the lead gives room to correct a late start unheard: measure the
    incoming player's start while its sound is still in the delay's leading silence, and shorten the delay by the
    lateness then (a change of delay is heard only when sound passes through it; here none has yet). No jump.
- **Item 3, before (105151, a7ba6ed59) and after (115335, + item 3), per crossfade round, CI's two-core Windows, one
  run each (so noisy):**
  | | before | after |
  |---|---|---|
  | stream encoder: frames dropped a crossfade round | 517, 451, 428 / 582, 475, 476 | 452, 461, 362 / 499, 416, 398 |
  | blended frames in the recording (each try) | 0 / 0 | 345 / 0 |
  | the hall: pictures frozen in a jump (fade's own) | 479 / none (1 in 6 fades) | 405, 382, 360, 118, 477, 210, 55, 803, 800, 87, 86 / 1062, 953, 239, 213 (15 in 6) |
  | LIVE: frozen in a jump | 204, 1068, 620, 303, 38 / 1184, 829, 125, 21, 186, 137 | 661, 301, 122, 98, 98 / 934, 699, 201, 143, 347, 213 |
  | the stream page: frozen in a jump | none | 1218 / 354 |
  | the hall's frame gaps in the round (p95 ms, over 50) | 62-94, 6-12 | 31-63, 0-8 |
  - So: about 10% fewer frames dropped and one try with a blend on the stream; but the hall's pictures froze in jumps
    15 times (up to 1.06 s) against once, and the stream page twice. That is the trade a22-fade-picture named for C, and
    it costs the hall: "nothing may make the show less safe, the hall's screens first".
  - **My recommendation for lead 2 and the owner: take item 3 back out** (revert cbfda78f0; its red 9ecdc1051 too),
    unless a second pair of runs says the hall's numbers were noise. The stream's dropped frames point at the encoder
    falling behind for any priority on two cores; the 231 ms sound loss (writeAudio's drop) is the part to fix first.

## QFP-7 (lead 2, answered by lead, owner away), as done
1. **Item 3 reverted:** a0d02a136 (the fix) and e20de03b7 (its red); the tree is again 6f1689914's. "The hall's screens
   come first."
2. **The 231 ms loss:** first sent to a22-fadeskip as pipeline.ts writeAudio; corrected (see above): the sound page's
   capture queue. **Merged s59-a22-fadeskip cdb99e3fc** (built on cbfda78f0) after the revert = **7e63746a2**, no
   conflicts: the 300 ms capture queue (encoder-audio.ts PCM_QUEUE_CHUNKS, shared/stream.ts STREAM_SOUND_QUIET_MS,
   pipeline.ts's silence fill on the same constant, video-cue-audio-queue.spec.ts's held-worker check) kept; item 3 out.
3. **The unheard late-start correction:** red d9e730515 (unit-123820: the lead still 1,000 for a start 120 ms late),
   fix c54c979b1 (program/sound.ts trimLead). 250 ms after an incoming player's lead is set (and every 100 ms while it
   is not yet playing), its position is read against its aimed clock. Its lead's delay and its aim are shortened by how
   late it landed (lengthened for an early one), once. Only if that is 5 ms or more, and only while its first sound is
   at least 50 ms from coming out of the delay (the fade's moment plus its lateness). Heard on time; nothing passes
   the delay yet, so no pitch change; no jump. `data-lead-trim-ms` says by how much (evidence for the cost spec's
   readers). checks trim1 ALL CLEAN.

### Windows CI a22-fadeprep-1125-125741-42694 (7e63746a2), run 45529571503: RED on the picture check only
- Green: Ubuntu whole unit suite and lint, gitleaks, the 15 Windows unit files, and **72 e2e tests**, nothing flaky.
- Red: video-cue-cost.spec.ts:218 at the strict picture check on both tries ("no picture … frozen in a jump at any
  moment of a fade"). **Every sound check passed on both tries, the heard ones included:**
  - heard: 86-145 readings a sound a fade (floor 20), at most 57 ms off, none over 50 ms after 1.5 s;
  - the incoming sound's first heard readings 5-16 ms off its clock in all six fades (105151/115335 had one at -102):
    the unheard late-start trim works; sampler: 20-30 samples a sound a fade, at most 35 ms; no silence, no jump.
- **Pictures frozen in a jump (the fade's own pictures):** try 1: LIVE 463, 228, 362, 272, 575, 482; the stream page
  972, 971, 1182, 824, 38; the hall none. Retry: the hall 422, 419, 653, 602, 27, 535, 534, 115; LIVE 473; the
  stream page 1021, 279. Blended stream frames 0 and 0; the encoder dropped 395-539 frames a crossfade round.
- **A correction to my item 3 reading:** without item 3 the hall froze in jumps 1, 0, 0 and 8 times a try over three
  runs (105151, 125741), with it 11 and 4 (115335). Item 3 still looks worse, but one pair of runs could not separate
  it from CI's own variance, as I said it might; with item 3 out, the hall's freezes remain anyway.
- **So the crossfade's sound is green on CI's two-core Windows by every strict check; what is left is the pictures:**
  A + B do not stop the hall's, LIVE's and the stream page's pictures freezing in jumps there (up to 1.2 s), and the
  stream still shows no blend. That is the owner's held picture question (QA23-FADE-8/9).

### Lead 2's clue: the stream's blend on s59-a22-fadeskip cdb99e3fc (126 and 108 frames) against 0 on 7e63746a2
- **What differs outside the tests** (git diff cdb99e3fc 7e63746a2): only (a) **item 3**, in cdb99e3fc (it is built on
  my cbfda78f0) and reverted in 7e63746a2 (index.ts, stream-service.ts, worker/pipeline.ts, protocol.ts, worker.ts),
  and (b) the unheard late-start trim, in 7e63746a2 only (program/sound.ts: the sound page's delay, nothing of the
  pictures or the encoder). The capture queue is in both.
- **Blend by run (each try):** with item 3: 345 / 0 (115335, cbfda78f0), 126 / 108 (45528046061, cdb99e3fc); without
  it: 0 / 0 (105151), 0 / 0 (125741). The blend follows item 3: 3 of 4 tries with it, 0 of 4 without. So the
  encoder at normal priority through a crossfade is what lets the stream encode the blended frames
  (a22-fade-picture's C), and its revert is what cost 7e63746a2 its blend.
- **The rest of fadeskip's run is not comparable as it stands:** the encoder dropped 8-37 frames a crossfade round
  (mine 362-582), and the hall drew with p95 31 ms and none over 50 ms in every round, with its pictures frozen in
  jumps 2 and 2 times a try. Its runner was faster across the board (fewer frames in the file, every page smoother),
  so how much of that is item 3 plus the queue and how much is the VM, one run can't say.
- **The hall with and without item 3, all four runs:** frozen in jumps 11, 4 (115335) and 2, 2 (fadeskip) a try with
  it; 1, 0 (105151) and 0, 8 (125741) without. Means 4.75 against 2.25, with a spread that overlaps. For lead 2 and
  the owner: item 3 brings the stream its blend; whether it costs the hall is within CI's noise so far. A fair
  answer needs paired runs (both heads, same runner type, a few each).

## Diagnosis: where the pictures' time goes in a fade (lead 2, QA23-FADE-9; diagnosis only, nothing judged)
- **The run:** a22-fadeprep-1125-134233-68030 (run 45536872440) on the scratch s59-a22-fadeprep-diag 68ae3f131
  (never merged; = 7e63746a2 + a wide trace of round 0's crossfade to its end, gzipped, and each process's CPU seconds
  before and after). The cost spec alone, Windows, repeat 1. Traces kept gzipped (12 MB each):
  logs/a22-fadeprep/diag-134233/; readers: trial-src/trace_busy.py, trace_window.py; CPU: diagcpu-134233.jsonl.
  - It failed as a diagnosis may: try 1 at the picture check (LIVE 188 and 143 ms, one fade), the retry at S7's gain
    check (the wide trace's own cost on two cores). Nothing judged from it.
- **CPU over the traced round (13.8 s between snapshots, two cores = 27.6 core-seconds available), both tries alike:**
  the GPU process 7.4 s (software compositing and drawing for every window: no GPU on CI), the stream page 3.0 s, LIVE
  (the operator window) 2.5 s, the hall 2.0 s, FFmpeg about 4.2 s (x264 2.8 s, the connection and the test's own
  receiver the rest), the stream worker 1.0 s, Main 0.6 s, the stream's sound page 0.6 s, the hall's sound 0.3 s.
- **Per thread in the 2 s before the fade and in the fade (try 1; the retry the same):**
  | thread | before: CPU ms / wall ms | in the fade: CPU / wall |
  |---|---|---|
  | GPU process, display compositor (VizCompositorThread) | 1,313 / 1,410 | 1,565 / 1,697 |
  | hall, Media (decode) | 163 / 580 | 257 / 750 |
  | stream page, Media | 164 / 595 | 253 / 743 |
  | LIVE, Media | 177 / 248 | 207 / 769 |
  | LIVE, VideoFrameCompositor | 34 / 705 | 25 / 841 |
  | hall, VideoFrameCompositor | 30 / 177 | 30 / 547 |
  | traced threads together | 1.17 cores | 1.42 cores (+ FFmpeg, about 0.3-0.4 of a core) |
- **Answers:**
  - *Decode, compositing or the encoder?* All three, on two cores, and the largest single share is not decoding:
    the GPU process's software display compositor runs at 0.65-0.8 of a core the whole time, before the fade too.
    In the fade the six VP8 decodes rise to about 0.3 of a core of CPU, but each page's decode thread then gets only
    27-34% of its wall time: it waits for a core. FFmpeg's x264 takes about 0.2-0.4 of a core.
  - *Who starves whom?* No one page: all three pages' decode threads starve together, and the pictures' frame
    compositors most (LIVE's runs 3-4% of its wall time). A jump's landing (a decode from the keyframe) then takes
    about three times as long, which is the freeze. LIVE starves most, matching it freezing most across runs.
  - *The runner:* this run's VM was one of the fast ones (the hall's frame gaps p95 31 ms, none over 50, in every
    round): pictures froze in jumps only twice in six fades, and **the stream blended 59 and 121 frames without item
    3**. So the earlier link of the blend to item 3 is weaker than I wrote: the blend tracks the runner's speed at
    least as much. Runs differ by runner too much to compare one against another; paired runs on the same kind of
    runner are needed, and the cost spec should record the runner's processor (diagnosis, test only).
- **Up to three fix candidates that don't change what the hall or the stream shows (not built; lead 2's answer
  first):**
  1. **(rec.) Each page decodes a copy no larger than it draws.** The stream page's output is 720p (the weak preset)
     and LIVE's preview is small, but both decode the 1080p originals. Drashti already makes lighter playing copies of
     large videos (Media information…, prepared while idle). Give the stream page a copy at its output size and LIVE a
     small one; the hall keeps the original. That cuts most of the decoding on four of the six decoders, and the
     drawing and compositing of those pages too. Cost: medium (a per-page choice of copy, its readiness, disk
     space and preparation time). Risk: low for the hall (unchanged); the stream's picture is the same at its
     output size. If a copy isn't ready, that page plays the original, as today.
  2. **LIVE's own copy drawn at a lower rate during a fade.** LIVE is the operator's preview, the most starved page,
     and part of the GPU process's compositing. Drawing its videos at 30 frames a second, or its blend as the hall's
     two stills crossing, only for the 2 s of a fade frees compositor and decode time. Cost: small. Risk: the
     operator's LIVE looks a little less smooth for 2 s, never the hall or the stream.
  3. **Less for the GPU process to composite during a fade: the operator window's other live pictures (the Stream
     panel's preview, the Screens cards) held for the fade.** Cost: small. Risk: none to the hall or the stream; the
     gain is uncertain (they are small and a few frames a second), so measure first.
  - Not proposed: item 3 again (the encoder at normal priority), unless paired runs on one runner type show it
    frees the stream without costing the hall.
- **Mac:** one Mac ask of the cost spec on 7e63746a2 when lead 2 lifts the hold (not sent).

## Lead 2's build list after the diagnosis (answered by lead, owner away), as far as done
### (a) Built, test only: the runner in the cost spec (b11a95268)
- `runner: { processor, logicalProcessors, gpu: 'software' | 'hardware' }` from os.cpus() and the GPU feature
  status: printed as S5_RUNNER, kept in s5-cost.json and S5_COST, an annotation, and the suffix
  " [runner: …, N logical processors (the app held to 2), software drawing]" on the messages of the silent, jump,
  heard, picture and gain checks. Every check is as it was. checks runner2 ALL CLEAN.

### (b) LIVE at a lower draw rate in a fade: measured first, NOT built (a question)
- From the diagnostic trace, the GPU process's software drawing per window (by each frame's damage size,
  logs/a22-fadeprep/trial-src/viz_per_display.py), over the traced 14.2 s:
  | window | frames a second | ms a frame | share of a core |
  |---|---|---|---|
  | the hall (1280x720 on CI) | 24.9 | 8.7 | 0.22 |
  | LIVE (845x475 and neighbours) | about 31 | 4.0-7.0 | 0.15 |
  | a 342x192 picture in the operator window (not identified) | 23.1 | 4.2 | 0.10 |
  LIVE's own renderer threads that draw frames are small beside that (its frame compositor 25-34 ms of CPU per 2 s).
- So a lower draw rate for LIVE frees at best about half its 0.15 of a core in the GPU process, for 2 s. And a
  video element's drawn rate can't be lowered: the only way is to draw each frame into a canvas ourselves, which costs
  a software YUV to RGB conversion and scale per frame in LIVE's own page, about what it saves. Its videos would still
  decode every frame.
- Options (recommendation first):
  - **A (rec.): don't build (b) as a lower rate.** What would free real time in LIVE is **(b')**: for the 2 s of a
    crossfade, LIVE pauses its two videos and shows their last frames crossing (the blend as stills), then its
    incoming picture catches up with one jump after the fade. That frees LIVE's two decodes and most of its drawing
    (about 0.25 of a core of the two). It changes LIVE's look for 2 s (stills, not moving) and adds one landing in LIVE
    just after the fade: the operator's preview only.
  - B: build (b) as asked (a canvas at 15 frames a second): expected gain about nothing; measured by the paired runs.
  - C: neither; go to candidate 1.

### (c) The operator window's other live pictures: measured, NOT built
- The Stream panel's preview draws at 5 frames a second (PREVIEW_FPS): too small to matter. The one other live picture
  the trace shows is a 342x192 region at 23 frames a second (0.10 of a core in the GPU process), not yet identified
  (not the Stream panel's 5 a second preview; the Screens card's projector preview plays stills). Pausing it would need
  knowing what it is: one look at the operator window in the cost spec's state (a test-only screenshot or a DOM list
  of its playing videos and canvases) would say. Left out, as lead 2 said, until a measure shows a gain.

### The paired runs: proposal
- A control on 7e63746a2 has no runner record. Better: send the three asks together on heads that all carry (a):
  b11a95268 (a) alone twice, or (a) + the chosen (b) twice with (a) alone as the control. Not sent: waiting for (b)'s
  answer.

### Candidate 1, DESIGN only: each page decodes a copy no larger than it draws
- **Which copy each page takes.**
  - The hall: always the original (or today's lighter copy when the source is over 1080p): unchanged.
  - The stream page: a copy at the stream preset's height (720p for the weak and good presets; none for a 1080p
    preset), only if smaller than the source. Never below the stream's own output.
  - LIVE (and the Screens card, if it ever plays video): a copy at 540p, the smallest at or above LIVE's drawn
    size at its device pixel ratio (845x475 on CI; about 1.3x at 1080p for most operator windows).
  - Chosen per page when a showing starts, by a page-level choice set only by program/main.tsx (the stream page) and
    the operator window's LIVE (the same seam pattern as x86sync's picture clock: no other page sets it).
- **Making them.** Today's lighter copies (convert/proxy-plan.ts, proxy-service.ts) make one copy, only for sources
  over 1080p on a slow computer, and the engine swaps the media for every page. Candidate 1 adds renditions
  beside the source, by height (720p, 540p), made while idle with the same FFmpeg path (one thread, the idle gate,
  registration as unlisted immutable media), each keeping the source's timeline exactly: same frame rate, same start
  time and duration, keyframes at least every 0.25-1 s, and the sound track, because the stream page's pictures are
  clocked by their own sound through x86sync's graph.
- **Waiting and fallback.** A page uses a rendition only if it is ready when the showing (or its cue) starts; else
  the original, as today. Never switched mid-showing (a switch is a reload and a freeze). Cue readiness (each page's
  first frame) is unchanged; a cue made before a rendition was ready keeps the original.
- **Disk and time.** A 720p copy is about 40-50% of a 1080p original's size, a 540p one about 25-30%: about 0.7 of
  the source again for both. Preparation one-threaded while idle: roughly a third to a half of the video's length for
  720p on two cores (to be measured), and less for 540p; only for videos in playlists that crossfade, or every
  1080p video on a two-core or software-video computer.
- **What changes in the media code.** The renditions in the media store and index (kept by the unused-media sweep
  while their source is kept; made from the resolved showing copy of Edit Video edits, and dropped when it changes);
  the page's file choice where BackgroundMedia, SlideView and DeckStep build a media URL; the copies' ipc and status
  for Media information…; the guides' "lighter copies" words.
- **Proof.** The cost spec's sweeps and S6's lip sync (the stream page's picture from a copy against the sound page's
  original) on both systems, and the cost spec's decode and freeze numbers before and after, paired by runner.
- **Risk.** The hall unchanged. The stream's picture the same at its output size; its lip sync depends on the copy's
  timeline matching (the proof above). More disk and idle CPU.

## Candidate 1 BUILT (lead 2, answered by lead, owner away): s59-a22-fadecopies from b11a95268 (held, QA23-FADE-8)
Worktree N/wt/a22-fadecopies. Each step red first:
- **The copies and their timeline** (src/main/media/page-copies.ts): red cf4dcc8e4, fix cdb450313 (+ 8e06b5f7a,
  the service). A landscape video taller than the height (VP8/VP9 in WebM, H.264 in MP4; no still, transparency or
  interlacing) gets a 720p and a 540p copy, `Media/page-copies/<sha256>-<720|540>p.<webm|mp4>`. FFmpeg:
  `-copyts`, `-fps_mode passthrough`, `-force_key_frames source` with the encoder's own keyframes off, the sound's
  packets copied (`-c:a copy`), only the picture scaled. **Pinned by a unit test on generated WebM and MP4
  placeholders with the bundled FFmpeg:** every frame at its source frame's time (90 of 90), keyframes where the
  source has them and nowhere else, the sound's packets identical, 1280x720.
- **The sweep (lead 2's hardest care):** sweepPageCopies and removePageCopiesOf look only at files named exactly
  `<sha256>-<720|540>p.<webm|mp4>` in Media/page-copies. Unit tests: a source still in the library keeps its copies;
  a source gone loses its copies and only those; a source whose bytes changed loses its old copies and keeps the new
  bytes' ones; other files, unfinished work (`.part`), folders, other heights, other containers, upper-case or short
  hashes, and a file of a copy's name outside the folder are never touched; no folder, nothing happens; removing a
  source removes its own copies only. In the app: the sweep runs once at start against every media row's sha256
  (deleted-but-undoable rows keep theirs), and media-removal.ts removes a source's copies with its other derived files
  when its file goes (the derived-files list includes the folder).
- **Making them** (PageCopies, red 088082a25, fix 8e06b5f7a): only on a slow computer (two cores or fewer, or
  software video, as the lighter copies), only while idle (nothing up, not on air, not recording; ConvertService's
  show gate too), one at a time in the background at one thread, of the videos in playlists whose crossfade is on
  (PlaylistRepo.crossfadeMediaIds: red 2d7098d84, fix 4ef7e09f7); published only under exactly its own name; a failure
  not retried until Drashti starts again.
- **Served** (red 136828252, fix 6e6949a17): `drashti-media://page/<id>/<720|540>`, only the ready copy of that
  video's current bytes; 404 otherwise.
- **Taken** (red 136828252 / 2e..., fix 6e6949a17 and the playback red/fix after it): a background video's playback
  (BackgroundMedia's `pageCopy`) on a page that says its height takes the smallest ready copy at or above it, as it
  starts, and keeps that file for its life. The stream's picture page says its preset's height below 1080p; the
  operator window says 540. **The hall's screens never say: every original.** A later try at a file, slides and
  decks: the original. **No copy: everything as before** (unit tests on the chooser and on startPlayback).
- **Wired** (c1822b510): Main tells the operator window and the stream page as copies come (media:page-copies-changed)
  and answers media:page-copies.
- **The cost spec's precondition** (the next commit): a crossfading playlist of its two videos, then their copies
  ready (60 s at most) before going on air. Every check as it was.

### (c) Identified (diagnostic a22-fadeprep-1125-143128-95339, scratch s59-a22-fadeprep-diag2 c165b3d1a, never merged)
- Mid-fade probe of the operator window (logs/a22-fadeprep/diag-operator-143128.json) and its screenshot:
  - **The 342x192 picture is LIVE itself**: the operator window's LIVE preview (`scene < live-preview < live-still`,
    341x192 on CI's 1008x681 window), its one video element. In the cost spec it sits **behind the open Stream panel**
    (the screenshot: the Stream panel covers the right column).
  - **The 845x475 region is the Stream panel's PROGRAM preview** (`stream-preview < stream-panel`: a 480x270 canvas
    shown at 843x473, drawn from the stream page's JPEGs at 5 a second), with its sound meter under it.
  - So my earlier per-window table had these two swapped: LIVE draws 23 frames a second (0.10 of a core in the GPU
    process), the Stream panel's preview and meter about 31 (0.15).
  - Odd, for a look before any fix: mid-fade, LIVE held ONE video element, and it was paused (readyState 4), where a
    crossfade has two playing. LIVE behind the Stream panel may be showing something other than the blend.
- **Not stopped:** neither is needless in normal use. LIVE is the operator's view of the hall when the panel is
  closed, and the Stream panel's preview is the operator's view of the stream. Only LIVE while the Stream panel
  covers it is hidden; stopping LIVE whenever a panel covers it is not about fades and changes LIVE's behaviour, so
  it is a question (QFP-8):
  - A (rec.): no fix now; candidate 1's copies already lighten both (LIVE and the stream page decode 540p/720p).
  - B: LIVE draws nothing while the Stream panel covers it (all the time, not only in fades), red first.
  - C: look first at why LIVE held one paused video mid-fade (it may be a fault of its own).

### The paired runs (sent together 14:56; the cost spec alone, repeat 1, Windows only), per runner
Candidate 1 = s59-a22-fadecopies 52dd8728c; control = s59-a22-fadeprep b11a95268 (both carry the runner record).
Each runner got one of each, so every comparison below is on the same processor. Numbers per round (3 rounds a try);
p95 = the 95th-percentile frame gap in ms; "drops" = the encoder's dropped frames in the round.

**AMD EPYC 9V45 (the fast runner), 4 logical processors, software drawing**
| | candidate 1 (a22-fadeprep-1125-145610-14847, run 45543434430) | control (-14866, run 45543533307) |
|---|---|---|
| result | PASSED, first try (1.5 m) | PASSED, first try (1.5 m) |
| stream's blend (blended frames) | 126 | 0 |
| encoder drops | 9 / 0 / 7 | 111 / 139 / 103 |
| picture freezes in a fade | none | none |
| p95 hall / LIVE / stream page | 31 / 31 / 33 every round | 31 / 31 / 67-100 |
| decoder drops hall / LIVE / stream | 6-13 / 3-5 / 0-6 | 20-33 / 24-30 / 20-22 |
| sound page gains seen per fade (S7, at least 10) | 40 / 38 / 39 (largest gap 115 ms) | 28 / 16 / 20 |
| heard out / in, worst | 35 / 17 ms | 49 / 33 ms |

**AMD EPYC 7763 (the slow runner), 4 logical processors, software drawing**
| | candidate 1 (-14848, run 45543460446) | control (-14865, run 45543500310) |
|---|---|---|
| result | FLAKY: try 1 failed one check (below), the retry passed | FAILED both tries (below) |
| stream's blend | 0 / 0 | 0 / 0 |
| encoder drops | 387 / 357 / 322; 387 / 360 / 294 | 516 / 485 / 404; 589 / 625 / 536 |
| picture freezes in a fade | **none in all 6 rounds** | **8**: hall 381, 250, 219, 314, 395 ms; LIVE 124, 319, 286 ms |
| p95 hall / LIVE / stream page | 31-47 / 31-47 / 33-167 | 16-109 / 16-94 / 33-167 |
| decoder drops hall / LIVE / stream | 13-38 / 7-31 / 10-24 | 5-67 / 3-72 / 1-80 |
| sound page gains seen per fade | 38 / 25 / **8**; 19 / 32 / 14 | 16 / 25 / 10; 5 / 15 |
| heard out / in, worst | 60 / 49 ms, none late after 1.5 s | (try 1 has no recording read: it stopped earlier) |

The failures, exactly:
- Candidate 1, try 1: "the stream sound page’s crossfade gains are seen through each fade", Expected >= 10,
  Received 8 (the third fade: readings at 22 ms ... 1342 ms, then none for the last 658 ms; 4 gaps over 150 ms, the
  largest 518 ms). Every picture, sound, heard and sampler check passed in both tries.
- Control, try 1: "the in sound is back within 50 ms of its clock 1500 ms into the fade" (the sampler's one reading
  54 ms at 1,927 ms, rate 1.064). Retry: "every crossfade round had its two sounds’ clocks", Expected 3, Received 2.
  The picture check was not reached in either try; its freezes above are from the report's raw readings.

What it says (nothing judged as fixed; held, QA23-FADE-8):
- **Pictures:** on the slow runner the copies took the freezes from 8 to 0, the hall's p95 from up to 109 ms to at
  most 47, and the encoder's drops down by about a third; on the fast one the encoder's drops from ~120 a round to
  ~5 and the stream blended (126 frames against 0). The hall plays the originals in both, so its gain is the GPU
  process and the decoders' time given back by LIVE and the stream page.
- **The one red on candidate 1 is not a picture:** it is S7's count of the sound page's gain mirror. The sound you
  hear crosses on the audio thread (applyVideoEnvelope schedules the whole ramp); `data-crossfade-gain` is written by
  the sound page's 50 ms main-thread timer and S7 counts those writes. 8 means that page's timer stalled up to
  ~0.5-0.66 s near the end of that fade. **It is old, not from the copies:** the same count was low on earlier slow
  runs (125741: 8 / 6 / 7; 115335: 24 / 6 / 6; a22-fadeskip 45528046061: 31 / 7 / 6; this control: 5 / 15) but the
  picture check, which comes first in the spec, always failed before S7 was reached. Candidate 1 is the first build
  where the pictures pass on a slow runner, so S7's count is now the next thing it meets.

### QFP-9 (a question for lead 2): S7's gain count on the slow runner, now that the pictures pass
- **A (rec.):** change nothing in the check; one test-only diagnostic Windows ask on a scratch branch from 52dd8728c
  (never merged) with marks on the sound page's level timer and its long tasks through each fade, to find what holds
  that page's main thread for ~0.5 s (its own work, the picture page sharing its process, or the GPU process), then
  bring you the cause and candidates that change nothing heard or shown. Build nothing until you answer.
- B: the sound page's renderer gets its own process or a higher priority in a fade: a priority change like item 3,
  which you took out; I'd not do it without the cause.
- C: count the gains somewhere the main thread can't stall (the audio thread): that changes what S7 measures, a
  loosening by the owner's rule, so not without him.

## QFP-9 A (lead 2, answered by lead, owner away): what stalls the stream sound page's level timer (diagnosis only)
Lead 2: "A. One test-only diagnostic Windows ask on a scratch branch from 52dd8728c, never merged, marking the sound
page's 50 ms level timer and its long tasks through each fade … Bring me the cause and candidates that change nothing
heard or shown. Build nothing until I answer. B and C stay out (C is the owner's)." QFP-8: A, no fix now.

### First, from the trace already in hand (diag-134233, first try, round 0: a fast runner, no copies)
logs/a22-fadeprep/trial-src/trace_sound.py reads the sound page's renderer (CrRendererMain) in that trace:
- Its timers stalled once for 317 ms in that fade. **In those 317 ms its main thread ran nothing: 0 ms of tasks,
  0 ms of CPU.** No work of its own was holding it.
- One 50 ms timer task took **117 ms of wall time for 0.1 ms of CPU**, so the thread was taken off its core in the
  middle of a task.
- Meanwhile the other traced threads used ~1.5 of the app's 2 cores (the GPU process's compositor ~0.9, the three
  pages' Media threads), with FFmpeg's ~0.2-0.4 core on top: the two cores were full.
- What that points to: the sound page's main thread waits for a core (normal priority), behind the busy threads. Its
  sound is not affected because the audio thread runs at a real-time priority and the whole ramp is scheduled there.
  The trace cannot show the thread's state (ready to run, or asleep), so the ask below reads it from Windows itself.

### The diagnostic (scratch s59-a22-fadeprep-diag3 b68d88c9c from 52dd8728c, never merged)
- program/sound.ts: the level timer's every tick marked by wall clock (only when the spec asks).
- The cost spec: the sound page's long tasks and long animation frames (with their scripts); a PowerShell pinned to
  the runner's OTHER two cores reads every ~100 ms the sound page's threads (state, wait reason, priority, CPU) and
  every app process's and FFmpeg's CPU. Per fade and per stall over 150 ms: the main thread's sampled states, its CPU,
  how many of the two cores were in use and by whom (DIAG_SOUND in the log). Every check as it was.
- Windows-only ask a22-fadeprep-1125-153250-40913, the cost spec alone, repeat 1. checks diag7 ALL CLEAN.

### The result: a22-fadeprep-1125-153250-40913 (run 45547536397), the SLOW runner (AMD EPYC 7763, 4 logical, software)
Raw log logs/a22-fadeprep/ci-a22-fadeprep-1125-153250-40913-raw.log; DIAG_SOUND lines diag-sound-153250.jsonl (read
by trial-src/diag_sound.py). The run: 1 flaky (try 1 failed the picture check, one freeze; the retry passed). A
diagnosis run is not judged: the sampler on the other two logical processors may share the app's physical cores.

- **12 stalls of the level timer over 150 ms in the six fades (150-490 ms each). In every one, every sample of the
  sound page's main thread found it READY: runnable, waiting for a core (27 of 27 samples). Never asleep (Wait),
  never throttled.** Its own CPU in all 12 stalls together: 31 ms. The "long tasks" over them (72-230 ms) are that
  thread's tasks taken off their core, not its work.
- **The app's two cores were full through every stall: 1.72-2.09 cores in use.** The GPU process alone used 0.72-1.09
  of them (its software compositor), then the stream page, the hall and LIVE (~0.1-0.3 each), then Main, the stream's
  utility and the audio service. Whole fades: 1.8-1.95 cores.
- The thread's priority is 8-9, normal. The sound threads at 15 (the audio rendering) got their time, so the
  crossfade you hear is whole: its ramp is scheduled on that thread (applyVideoEnvelope), and the recording's sweeps
  pass.
- **Cause:** on a two-core computer drawing in software, the GPU process's compositing (about one core) and the three
  video pages fill both cores in a fade, and Windows makes the sound page's normal-priority main thread wait 0.15-0.5 s
  at a time. Its 50 ms timer, which writes the gain mirror S7 counts, waits with it. It is not the sound page's own
  work, not Chromium throttling a hidden page, and nothing heard.

Candidates that change nothing heard or shown (built: none, as asked):
1. **(rec.) No product change.** The stall harms nothing heard or shown. What it trips is S7's count of a mirror that
   the waiting thread writes. Whether two cores must show S7's 10 readings is a question about the check, which is the
   owner's (your C), so nothing is built.
2. Less work for the GPU process with nothing visible changed: LIVE draws nothing while the Stream panel covers it
   (QFP-8 B; LIVE costs ~0.10 core of the GPU process). You answered QFP-8 A (no fix now); it would give back ~0.1
   of the ~0.9 core, probably not enough to end the stalls.
3. Only as a pointer: the levers that would end the stalls are priority (B, out) or a lighter compositor (a
   hardware GPU, or fewer pixels composited), and both change behaviour beyond this brief.

## a22-review-fadecopies (MERGE AFTER FIX) answered on s59-a22-fadecopies (lead 2; held, QA23-FADE-8)
Every item red first (a no-op stub where a new function was needed, so each red failed on its check), then its fix.
Head 15c6ae092 over 52dd8728c. Whole suite in the foreground (checks rev-whole): ALL CLEAN, 1,018 files passed / 1
skipped, 8,280 tests passed / 18 skipped.

**MUST**
- **M1** (red f604a38f2, fix fc13bff41; check in ad8870e7e/587074559): a page copy that fails on LIVE or the stream page
  loads the original on that page and tells Main nothing (render/playback.ts; render/page-copy.ts `pageCopyFailed`:
  that page plays that video's original from then on). Only the original failing reaches tellCannotPlay. Each copy is
  also read back by FFmpeg before it is published (saveCopy `validate`, `pageCopyCheck`): its planned size, its
  source's length within 50 ms, its sound if the source has one.
- **M2** (red ad8870e7e, fix 587074559): a video turned by its display matrix gets no copy (saveCopy `inspect`,
  `pageCopyInspect`: any "rotation of N degrees" other than 0). Red on a real placeholder turned with
  `-display_rotation 90`; the upright one still gets its copy.
- **M3** (1c85db476, test only, passes as built): the timeline test reads both files on their own timelines (`-copyts`)
  and compares FFmpeg's exact `Duration:` and `start:`, for VP8, VP9, H.264 without and with B-frames (with AAC), and
  H.264 and VP8 files starting 1.5 s in, each at 720p and 540p (12 cases). Nothing in the old checks loosened.
- **M4** (red ad8870e7e, fix 587074559): the sweep and a source's removal catch each delete and go on (one held file
  is left for a later start); start(), step() and ready() catch everything, say it once a run in plain words, and a
  video whose step failed is not tried again this run. Tests: an injected held file (EBUSY), a Media folder that is a
  file (mkdir fails), a library read that throws.

**SHOULD**
- **S1** (red ad8870e7e, fix 587074559): copies of what the engine plays: Edit Video's prepared version, then its
  lighter playing copy (`pageCopySource`); none while either is preparing. The pages' ready list is by that id.
- **S2** (same): `-threads 1 -filter_threads 1` before the input (as proxy-plan.ts), and `-map 0:V:0` (never a cover
  picture). The earlier "one thread" in this report and in 8e06b5f7a's message was wrong until now: the decoder and
  the filters used every core.
- **S3** (red 805160a1c, fix f9298f0c0): backups leave out `page-copies`.
- **S4** (red 7c7c6f1e1, fix c77424758): the Preloader loads Next's background video as its playback will take it (its
  page copy on a page that draws smaller); a slide's own video and every other page keep the original.
- **S5** (red ce5392700, fix ec5c2445b, words 15c6ae092): Media information… says "Smaller copies: 720p for the stream
  and 540p for LIVE, for crossfades on this computer"; the admin guide §33 has a paragraph (when they are made, what
  each page plays, a turned video, Trim and imports first, the folder, about 55 MB a minute, backups, deletion); the
  operator guide's crossfade freeze sentence and the manual's Lighter playing copies say them.
- **S6** (red 3ca4a0b5c, fix 587074559): MediaRepo.liveSha256s(): a row's bytes count only while it has its file
  (`path <> ''`): deleted-but-undoable and missing rows keep their copies, a purged row's go.
- **S8** (red 9edfaaa8e, fix a740ac0f8; measured, below): the stream's 720p copy at twice the bitrate of the presets
  that stream it (6 Mbps for the weak preset's 3), VP8 and H.264 alike; VP9 sources are copied as VP8.
- **S9** (red 3d2de0eb0, fix 5f6e006d6): CopyOptions `stopAtOnce`: a page copy is killed outright (SIGKILL) as a show
  starts, so FFmpeg never writes and moves an MP4's index then. The red saw FFmpeg finish its file on a plain stop.
- **S10** (same): a running page copy gives way at once to an operator's save or an import's file and starts again
  after it; lighter copies and analyses go on as before (the test names its job a page copy).
- **S11** (red ad8870e7e, fix 587074559): no copy work while a cue is armed (`pageCopiesMayWork`).
- **S12** (dfcb9a096, e2e, CI only): in the cost spec's first crossfade, the hall's screens play every original, LIVE
  a video's 540p copy and the stream's picture page their 720p ones.
- Not taken (not asked): S7's two integration tests, S13 (variable frame rate, no duration), the nits except two
  (start reads the folder once; the convert log names a page copy).

### S8 measured (logs/a22-fadeprep/s8-quality.log, s8b-quality.log; trial-src/s8_quality.sh, s8b_quality.sh)
Generated 10 s 1080p30 placeholders with fine moving detail and light grain (VP8 WebM 12 Mbps, VP9 WebM 12 Mbps, H.264
MP4 CRF 18). Each copy, then the weak preset's own x264 encode (720p, 3 Mbps CBR, veryfast) made from it, scored
against the original drawn at 720p (every frame, by frame number). One thread per encode, as the real job. The Mac's
times (Apple M5); a slow two-core PC is slower.

| source → copy (720p) | copy PSNR / SSIM | weak stream from it | time for 10 s | disk a minute |
|---|---|---|---|---|
| VP8: weak stream from the original | | 38.42 / 0.9806 | | |
| VP8 1.5 Mbps (as built) | 35.95 / 0.9627 (below the stream) | 35.33 / 0.9640 (-3.1 dB) | 1.8 s | 12 MB |
| **VP8 6 Mbps (now)** | **42.30 / 0.9858** | **37.61 / 0.9772 (-0.8 dB)** | 2.1 s | **47 MB** |
| VP8 constrained quality (CRF 10, 8 Mbps cap) | 43.44 / 0.9878 | 37.81 / 0.9782 | 2.3 s | 58 MB |
| VP9: weak stream from the original | | 38.87 / 0.9821 | | |
| VP9 6 Mbps, libvpx-vp9's fastest | 35.34 / 0.9628 (below the stream) | 34.45 / 0.9570 | 3.0 s | 47 MB |
| H.264: weak stream from the original | | 41.57 / 0.9737 | | |
| H.264 CRF 21 (as built) | 41.92 / 0.9744 (about the stream's) | 40.47 / 0.9716 | 5.3 s | 18 MB |
| **H.264 6 Mbps (now, cap 9 Mbps)** | **43.73 / 0.9771** | **40.46 / 0.9709 (-1.1 dB)** | 5.3 s | **46 MB** |
| H.264 CRF 14 | 45.73 / 0.9843 | 40.72 / 0.9719 | 6.5 s | 149 MB |

- The copies are now clearly above what the weak preset then encodes (VP8 +3.9 dB, H.264 +2.2 dB, SSIM higher too).
  Any copy is a second encoding, though: what the stream then sends is 0.8 dB (VP8) to 1.1 dB (H.264) below what it
  sends from the original, SSIM 0.003 lower. Even CRF 14 (149 MB a minute) leaves 0.9 dB, so the bitrate past 2x
  buys little. Whether that small, measured loss is acceptable is the owner's: lead 2's brief said nothing the
  stream shows changes, and this is a small change.
- **Idle-time cost:** on this Mac one thread makes the 720p copy at about 5x its length (VP8) or 2x (H.264), and the
  540p one faster. A two-core PC at about half the speed takes roughly 0.4 s (VP8) to 1 s (H.264) of idle time per
  second of video for the 720p copy, plus about half that for the 540p one. A 5-minute crossfading MP4 then costs
  about 8 minutes of idle time. The cost spec now logs S5_COPIES (time for its two 8 s videos) on CI's runner.
- **Disk cost:** about 47 MB a minute for the 720p copy and 7 MB for the 540p one (VP8 at 0.9 Mbps), about 55 MB for
  each minute of video. That is ~0.6x a 12 Mbps original, more than the 1.5 Mbps copies' ~0.2x.

## a22-review-fadecopies round 2 (MERGE AFTER FIX, R2-M1) answered on s59-a22-fadecopies (lead 2; held)
Each red first (no-op stubs where needed), then its fix:
- **R2-M1 (a) an armed cue** (convert red 65e590428, fix c4b32fd29; page copies red 2edef7ca8, fix bd7d865e9): CopyOptions
  `waitWhile`: a page copy waits while a cue is armed. One running stops at once (SIGKILL) and is requeued; one waiting
  does not start; both go on when the cue is gone. Main's engine listener calls `activityChanged` when a cue is armed
  too. The red saw a running copy not stopped.
- **(b) an import's conversion** (same commits): a running page copy gives way to a conversion ready to run (its
  import's hold over), as it does to files, and starts again after. The red saw the copy finish first.
- **(c) the words** (ca4608e9d): no "stays as good"; the paragraph says what was measured ("very slightly softer than
  from the original (about 1 dB lower)") until the owner decides.
- **(d) Media information…** (bd7d865e9): a new `media:page-copies-of` asks PageCopies.heightsFor(library id), which
  looks the copies up by the version the engine plays (each candidate carries its listed id).
- **The 720p copy only when the stream will take it** (bd7d865e9): PageCopies' heights are asked each time; Main gives
  the 720p only while the stream's preset is below 1080p (`streaming.context().height`), and only the heights asked
  now are offered (option B's leftover 720p too). The cost spec makes its copies after the weak preset is chosen
  (846a51413). The guide says "made only while its preset is below 1080p".
- **R2-S1** (bd7d865e9): a start that could not look at the copies there makes none this run; and a copy whose name was
  taken meanwhile is never published under a free name (`beforePublish` refuses another destination).
- **S13**: no copy of a source with no length. **The timeline tests** have 120 s each.
- Not taken: S7 (still), the S9 nit (space, cancel and quit stops), the S10 test's timing bound (watched).

### Option B against the full candidate: the pair (sent together 17:05; the cost spec alone, repeat 1, Windows)
**The two landed on different runner kinds, each seen once in this pair, so they cannot be compared with each other.**

| | full candidate c4e552c15 (a22-fadeprep-1125-170530-80613, run 45558112397) | option B db39f219c (-80614, run 45558142778) |
|---|---|---|
| runner | AMD EPYC 7763 (the slow kind seen before) | **Intel Xeon Platinum 8370C** (a kind not seen before; the slowest yet) |
| result | FAILED both tries: S7 "the incoming gain follows the engine’s fade" (0.041; retry 0.052, allowed 0.04) | FAILED: try 1 the picture check; retry "every crossfade round had its two sounds’ clocks" |
| picture freezes in a fade | **0** in 6 rounds | hall 969, 957, 42 / 547, 348, 338 / 1175, 712 ms; retry LIVE 141, 141 ms |
| stream's blend | 0 / 0 | 0 / 0 |
| encoder drops a round (fps) | 416 / 333 / 257; 462 / 401 / 333 (~29.9) | 624 / 490 / 450; 615 / 580 / 582 (**15-27 fps**) |
| p95 hall / LIVE / stream page (ms) | 31 / 31 / 67-100 | 16-62 / 16-78 / 33-1833 |
| copies made (S5_COPIES) | 15.4 s (720p + 540p) | 7.0-7.4 s (540p only) |
| S7 gain mirror: readings a fade / worst off its fade (count >= 10, off <= 0.04) | 40 / 17 / 42, worst 0.041; retry 15 / 11 / 15, worst 0.052 | 14 / **5** / 11, worst 0.001; retry 20 / 14 (third fade not recorded) |
| heard sound (recording's sweeps) | fewest readings 89; out <= 25 ms, in <= 28 ms; none late after 1.5 s; retry the same (24 / 23 ms) | fewest 90; out <= 35, in <= 45 ms; none late; retry not read (3 crossfades recorded for 2 asked) |
| sampler (player clocks) | <= 33 ms | <= 37 ms |

- Full candidate on the 7763: no picture freezes again (the control on this kind had 8). Its red is S7 on the sound
  page's gain mirror, from QFP-9's cause: the starved main thread wrote it up to 556 ms apart (11 readings in a fade).
- Option B on the 8370C: the hall's screens froze (they play the originals in both modes), the encoder fell to 15 fps
  in the first round, and the stream page's p95 reached 1.8 s. That says this runner is far slower than any seen. It
  says nothing yet about option B against the full candidate.
- S7 family: on the 7763 the full candidate's mirror values lagged (0.041-0.052); on the 8370C option B's values were
  exact but one fade had 5 readings (the count would have failed had the picture check not failed first). Both are
  QFP-9's starved sound-page thread, not the copies. The heard sound passed its bounds in every try that was read.
- QFP-10 (a question for lead 2): how to compare B with the full candidate fairly, since CI picks the runner:
  - **A (rec.):** one measurement-only scratch (never merged) whose cost spec runs twice in the same job, first with
    both copies and then with LIVE's only (two tests in one file, the app started afresh for each), so both modes
    always share a runner. One Windows ask, repeat 1; and a second one if the first lands on a kind already measured.
  - B: one more pair (two asks). Four kinds have come so far (9V45, 7763, 9V74, 8370C), so the chance that both land on
    the same kind is about one in four, and more pairs again after that.
  - A is the cheapest sure way: one ask whose job measures both modes on one runner.

### QFP-10 A: both modes on ONE runner (a22-fadeprep-1125-173805-16151, run 45562077089; scratch s59-a22-fadeprep-ab 1b664ab41 from ca4608e9d, never merged)
The cost spec ran twice in one job, the app started fresh for each. **Runner: AMD EPYC 9V74** (the kind 66474 had), so
a second ask was sent as agreed: a22-fadeprep-1125-180319-91752.

| on the 9V74 | both copies (as built) | option B (LIVE's 540p copy only; the stream page on the originals) |
|---|---|---|
| result | PASSED first try | FLAKY: try 1 failed "the in sound is heard back within 50 ms of its clock 1500 ms into the fade" (61 ms, once); the retry passed |
| picture freezes in a fade | 0 | 0 / 0 |
| stream's blended frames | **115** | **0** / 0 |
| encoder drops a round (fps) | **82 / 72 / 70** (29.8-29.9) | **287 / 260 / 245** (25.8-29.9); retry 268 / 224 / 182 |
| p95 hall / LIVE / stream page (ms) | 31 / 31 / **33** | 31-63 / 31-63 / **67-167**; retry 47-62 / 31-62 / 67-133 |
| S7 gain mirror: readings a fade / worst off | 41 / 38 / 36, worst 0.009 | 29 / 36 / 31, worst **0.044** (over 0.04; the heard check failed first); retry 17 / 26 / 18, worst 0.019 |
| heard sound | fewest 90; out <= 46, in <= 47 ms; none late after 1.5 s | fewest 90; out <= 34, in <= 61 ms; **1 late**; retry out <= 22, in <= 34, none late |
| sampler (player clocks) | <= 38 ms | <= 36 / 39 ms |
| copies made (S5_COPIES) | 16.2 s (720p + 540p) | 8.0-8.1 s (540p only) |

- On the same runner, the stream's own copy is what keeps the stream page light: without it the stream page decodes
  the 1080p originals, its frame gaps double or more, the encoder drops about three times as many frames, the
  stream never blends, and the cores it takes slow the hall too (p95 31 to 62 ms) and the sound page (S7 0.044, one
  incoming sound heard 61 ms late).
- So option B gives back the 0.8-1.1 dB a second encoding costs, at the price of what candidate 1 was built for. For
  the owner: on this evidence, both copies (as built) are the better trade on a two-core computer.

### Windows ask a22-fadeprep-1125-172104-89218 (ca4608e9d, run 45560020157): RED, read
Runner **AMD EPYC 7763** (the slow kind). Ubuntu and the secret scan green; the 11 unit files green twice; Windows
e2e: 99 passed, **1 failed, 2 flaky** (27.4 m).
- **video-cue-cost, repeat 1: FAILED both tries** at the picture check. Not one of the fades' own pictures: in every
  fade of both tries LIVE had ONE stale picture "frozen" the whole 2 s, always the same one, the plain round's
  background from the round's start (ids[0], started 13 ms after the stream went on air), kept through all three fades
  (~65 s). The fades' own pictures froze nowhere (0 in 12 rounds), as in every copies run.
- **video-cue-cost, repeat 2: FLAKY**: try 1 S7 "the incoming gain follows the engine's fade" (QFP-9's known cause),
  the retry passed.
- **video-cue-audio-queue.spec.ts:134: FLAKY**: its own long frame measured 499 ms where it checks >= 500 (it busy-waits
  500 ms on performance.now() but measures with Date.now()); the retry passed. That spec makes no copies.
- Copies: S5_COPIES 16.6-21.4 s on this runner (two 8 s videos, 720p + 540p).

**Whose fault.** Not the round 2 fixes: the stale "freeze" is the picture watch's own blind spot, seen without copies
too (the control b11a95268 on this kind, 14865: hall and LIVE; 125741 and 115335 on older heads; option B's 80614).
- The watch (cost spec, `pictureJumpWatch`) opens a jump on `seeking` and closes it on `seeked` or `emptied`, heard by
  listeners on `document`. BackgroundMedia lets go of its element in a passive effect's cleanup, which runs after React
  has removed the element (playback.ts: pause, remove src, `load()`): the `emptied` then fires on a detached element
  and never reaches `document`. **A background element removed while it was seeking stays "frozen" in the watch for
  the rest of the test**, though it is no longer on any screen. On a starved runner a seek is often in flight at the
  moment a cue's Go or a reset lets the old element go, so the strict check fails on a picture that is not there.
- QFP-11 (for lead 2; the check is the owner's, so I built nothing):
  - **A (rec.):** the watch also closes a jump when its element leaves the page (a MutationObserver on removed nodes,
    landing it at that moment), as its own comment says ("one let go of before it landed was frozen until then").
    Every real freeze still counts. Red first on CI: one ask with A beside the old reading, both written to the record.
  - B: first only record, for each jump still open at the end, whether its element is still in the page (no check
    changed), to prove the cause on the next slow runner.
- The audio-queue flake (test only, nothing loosened): its long frame runs until both clocks show 500 ms, so it is the
  half-second long frame the check asks for. Not built: a22-fadeskip's spec, and a 1 ms flake has no red to show
  locally. Your word.

### QFP-11: B built (lead 2), and QFP-6 item 3's evidence for the owner
- **B** (s59-a22-fadecopies 456d1bd22, test only): the cost spec's picture watch now records, for each jump still open, when
  its element left the page (a MutationObserver on the page's nodes; `left`), and each such freeze in the record says
  `stillOpen` and `leftPageMs` (from the fade's start; null while still in the page). The picture check's message adds
  how many of its freezes were of an element that had left the page. **The check is as it was.** checks qfp11b ALL CLEAN.
- **QFP-6 item 3, for the owner** ("does a watched jump end when its element leaves the page?"), the evidence so far:
  - Why it can stay open: the watch hears `seeked` and `emptied` on `document`; BackgroundMedia lets go of its element
    in a passive effect's cleanup, after React has removed it, so that element's `emptied` never reaches `document`.
  - The same pattern, a picture that is not one of the fade's own "frozen" for whole fades, in runs with and without
    the copies: the no-copies control b11a95268 (14865, EPYC 7763: hall and LIVE, both tries); older heads 125741 (LIVE
    and the stream page) and 115335 (the hall); option B db39f219c (80614, Xeon 8370C: hall, stream page); and
    ca4608e9d (89218, EPYC 7763: LIVE, the round's first background through all three fades, both tries of a repeat).
  - The fades' own pictures froze nowhere in any copies run on any runner kind (14847, 14848, 66474, 80613, 16151,
    89218).
  - B's record will show on the next slow runner whether each such entry's element had left the page, and when.
  - **Shown (2817, 456d1bd22, EPYC 7763):** all 5 stale entries (the hall, one video) were `stillOpen: true` with
    `leftPageMs` -6064, -8007, -24136, -36040 and -54112: each element had left the page 6-54 s before the fade it was
    counted "frozen" in. Every stale entry so far is a picture that was on no screen.

### QFP-10 A, the second: both modes on ONE runner again (a22-fadeprep-1125-180319-91752, run 45565232927; same scratch)
**Runner: AMD EPYC 7763** (the slow kind, where the freezes were). No third ask (a second only, as agreed).

| on the 7763 | both copies (as built) | option B (LIVE's 540p copy only; the stream page on the originals) |
|---|---|---|
| result | PASSED first try | FAILED both tries: S7 "the incoming gain follows the engine's fade" (0.06); retry "every crossfade round had its two sounds' clocks" (2 of 3) |
| picture freezes in a fade | 0 (no stale either) | 0 / 0 |
| stream's blended frames | 0 | 0 / 0 |
| encoder drops a round | 377 / 345 / 325 | 438 / 447 / 374; retry 632 / 489 / 482 |
| p95 hall / LIVE / stream page (ms) | 31 / 31 / 33-133 | 62-94 / 62-63 / 100-133; retry 16-62 / 16-63 / 33-167 |
| S7 gain mirror: readings a fade / worst off | 26 / 30 / 30, worst 0.030 | 34 / 15 / 20, worst **0.060**; retry 37 / **9** (third fade not recorded), worst 0.013 |
| heard sound | fewest 89; out <= 48, in <= 45 ms; none late | fewest 90; out <= 47, in <= 23 ms; none late; retry not read (3 crossfades recorded for 2 asked) |
| sampler (player clocks) | <= 35 ms | <= 40 / 43 ms |
| copies made (S5_COPIES) | 19.8 s | 7.3-9.2 s |

- The same as on the 9V74: without the stream's own copy the stream page decodes the 1080p originals; the hall's and
  LIVE's frame gaps double, the encoder drops more, and the starved sound page fails S7 (in both of B's tries here).
- **On both runner kinds measured side by side (9V74 and 7763), both copies passed first try and option B did not.**
  For the owner, on this evidence: keep both copies (as built); option B gives back the 0.8-1.1 dB of a second
  encoding, at the cost of what the copies were built for.

### B's record on a slow runner (a22-fadeprep-1125-183014-2817, run 45569728401; s59-a22-fadecopies 456d1bd22)
Runner **AMD EPYC 7763**. The cost spec FAILED both tries (repeat 1); Ubuntu and the secret scan green.
- **QFP-6 item 3, proven:** the retry's picture record had 5 stale entries on the hall, the same video
  (57a0d6ad…), each "frozen" for a whole fade. B's record says every one was still open and **its element had left
  the page 6.1, 8.0, 24.1, 36.0 and 54.1 s before the fade**. The strict check counts pictures that were no longer on
  any screen. (Not changed; the owner's.)
- **Also a real freeze:** in that try's second fade, LIVE froze one of the fade's own pictures for 245 ms (891 ms into
  the fade). That is the first own-picture freeze in any copies run (14847, 14848, 66474, 80613, 16151, 89218 and
  91752 had none). It is in the same fade as the next point.
- **The failures:**
  - Try 1: "every crossfade round had its two sounds' clocks" (2 of 3), the slow runner's known late snapshot. The
    recording was not read (3 crossfades recorded, 2 asked). The stream blended 221 frames.
  - Retry: "the out sound is heard within 100 ms of its clock through the fade": in its second fade both sounds were
    heard ~300 ms off (out 301 ms, in 284 ms), the others within 48 ms. Both at once by the same ~0.3 s points at
    the stream's sound capture losing about 300 ms (a22-fadeskip's 300 ms capture queue overflowing on a longer
    hold-up), not the copies. For a22-fadeskip and lead 2; nothing built.
- S7 passed in both tries (readings 30 / 30 and 28 / 23 / 40, worst 0.01). Encoder drops 249-476 a round.

## The owner's answers to QFP-6 items 2 and 3, built on s59-a22-fadecopies (lead 2; the crossfade stays held)
His words: item 2 "Median of 5 (Recommended)"; item 3 "Yes, stop at removal (Recommended)".
- **Item 3, a watched seek ends when its element leaves the page.** The watch moved as it was into
  tests/e2e/picture-jumps.ts (`watchPictureJumps`, sent to each page by `page.evaluate`), with unit tests on a
  stand-in page (src/renderer/src/render/picture-jumps-watch.test.ts). Red cdec479cf: the element leaving mid-jump kept it
  open (seen); fix 430e2b45e: its leaving ends it (`to` = when it left), B's record kept (`left`, and in the spec's
  record `leftPageMs`, `stillOpen` for one still open; the message says how many ended as their element left). Still
  judged as before: a jump that lands; one sent again as it lands (still frozen); one let go of in the page; and **one
  still in the page that never lands stays frozen** (another element leaving ends nothing of it).
- **Item 2, the heard 50 ms bound on the median of each 5 recording readings** (100 ms; every 20 ms). Red (the old rule
  as a stub) 1dfb375c7, fix 22f33981a: `closedMedians` in tests/e2e/sweep-position.ts, used by the cost spec's "heard back within
  50 ms of its clock 1500 ms into the fade". Unit cases: single readings at +61, -55 and +51 among 10 ms ones pass
  (the raw rule failed 3); five in a row 60 ms off fail; the whole late part 55 ms off fails (5 medians); the last 3
  readings 70 ms off fail (a part group); before 1.5 s is not this bound's; 50 passes, 51 fails. The bound, the 100 ms
  bound and the 20-reading floor are unchanged (the last two still on every reading). The sampler's own 50 ms check
  (player clocks every 50 ms) is not a recording reading and stays raw.
- Whole suite in the foreground (checks qfp6-whole2): ALL CLEAN, 1,019 files / 8,294 tests. Head 7221e7935.
- One Windows ask: a22-fadeprep-1125-203347-37879 (the cost spec + 16 neighbours + 13 units, repeat 2).

### Windows ask a22-fadeprep-1125-203347-37879 (7221e7935, run 45586604826): RED on the slowest runner kind
Runner **Intel Xeon Platinum 8370C** (seen once before, under option B: 80614). Ubuntu and the secret scan green; the
13 unit files green twice (the new watch and median tests among them); Windows e2e 100 passed, **2 failed** (the cost
spec, both repeats, both tries each); every neighbour passed.
- **Picture check (3 of 4 tries): real freezes of the fades' own pictures**, on the hall (614, 559, 580, 668 ms and
  smaller; the hall plays the originals in every mode) and on LIVE (724, 430, 177, 96 ms and smaller). **No stale entry
  at all in 12 rounds**: QFP-6 item 3's rule took out the phantoms (one record shows a picture whose element left the
  page 2 ms after its fade, counted only up to the fade's end, as it should be).
- **Heard 50 ms bound (median of 5), the other try:** the incoming sound of one fade was 51-54 ms off for 16 late
  readings (3 medians over 50): a sustained offset, which the median still fails, as the owner's rule says. In another
  try a single 72 ms reading was judged by its median and passed (the raw rule would have failed it).
- S7 (not reached, after the picture check): 6-8 readings in some fades and one value 0.051 off: QFP-9's starved sound
  page again.
- Encoder drops 310-537 a round, the stream page p95 100-433 ms, blend 0.
- **Whose fault:** not the QFP-6 changes, which both did what the owner chose (no phantoms; one splice let through,
  a sustained offset caught). The 8370C is the slowest kind CI has given: the hall froze with originals there under
  option B too (80614: up to 1,175 ms). Copies cannot lighten the hall, which plays every original. Nothing to build
  without a new decision; the crossfade stays held (QA23-FADE-9).
