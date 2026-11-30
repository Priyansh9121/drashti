# a22-fadeskip (lead 2's agent, alpha.23): why the stream's sound skipped 231 ms in run 45513574785's retry

**Heads: s59-a22-soundkeep ff851688d** (phase1; red 11ba17c12, fix af19a6465 Windows GREEN 76026, review fixes
ff851688d: Windows repeat 2 a22-soundkeep-1125-135935-72402 running; Mac ask waits for lead 2: the review's MUST). **s59-a22-fadeskip cdb99e3fc** (the stack; red 383f6aee5): Windows 49 passed; only the cost spec's
known picture check red. a22-fadeprep has been told to merge it.

## STATE (Wed 25 Nov ~12:5x): two branches, the same fix
- **s59-a22-soundkeep** (from phase1 c88b1a6e8, worktree N/wt/a22-soundkeep, HEAVY_WHO=a22-soundkeep, the worktree's
  name): ships alone in alpha.23 (lead 2: QFS-0 A, QFS-1 A).
  - Red 11ba17c12: the unit test, the e2e with the worker on the stream PICTURE page (phase1 has no sound page), and
    the shared constant.
  - Fix: the same encoder-audio.ts change as cdb99e3fc. Its constant's comment says "the stream's sound capture"
    rather than "the sound page's capture" (the one line that differs from the stack's).
  - checks red1 (encoder-audio + pipeline units): typechecks 0 / 0 / 0, eslint 0, prettier 0, unit 1 failed (the
    red: "expected [ { track } ] to deeply equal [ { track, maxBufferSize: 30 } ]") / 10 passed, build 0.
  - **Fix af19a6465**: checks fix1 (src/renderer/src/program, src/main/stream, src/shared) **ALL CLEAN**:
    typechecks 0 / 0 / 0, eslint 0, prettier 0, 184 files / 1,378 tests passed, build 0.
  - Windows-only CI a22-soundkeep-1125-130323-76026 on af19a6465. 15 specs: video-cue-audio-queue (both tests),
    stream-program, -live, -page, -link, -pictures, -places, -main-frames, -warm, -panel-warm, record-sound,
    recording-disk-fault, no-sound, sound-delay and speech-pcm; units encoder-audio and pipeline.
- **s59-a22-fadeskip cdb99e3fc** (from the stack's cbfda78f0): for the crossfade stack. a22-fadeprep has been told to
  merge it (board 12:4x).
- **Windows-only CI (lead 2 approved):**
  - fadeskip red proof a22-fadeskip-1125-124413-55699, on the scratch branch s59-a22-fadeskip-red e0bde17ac: the
    e2e red alone, with the unit red taken back out so CI's whole unit suite passes.
  - fadeskip fix a22-fadeskip-1125-124429-57637 (cdb99e3fc): 18 stream and recording specs incl. video-cue-cost and
    stream-sound-recovery, plus the encoder-audio and pipeline units.
  - soundkeep red proof a22-soundkeep-1125-125325-12407, on the scratch branch s59-a22-soundkeep-red d88b7efba.
  - Both scratch branches are never to be merged.
- a22-fadeprep's newest run (115335-81323, cbfda78f0) read the same way (logs: stalls.py): pauses up to 175 ms, only
  ~20 ms lost twice. The loss depends on how starved the PC is; 105151's retry was the worst.

## CI results (Windows only, lead 2 approved)
| ask | head | result |
|---|---|---|
| a22-fadeskip-1125-124413-55699 (run 45527959048) | e0bde17ac (stack + the e2e red alone) | **RED for its reason**, both tries: 610 ms of sound for 762.8 ms elapsed, then 600 for 764.1 (~150-160 ms lost to the 250 ms hold); the first test passed |
| a22-soundkeep-1125-125325-12407 | d88b7efba (phase1 + the e2e red alone) | **RED for its reason**, both tries: 620 ms for 762.7 and 760.9 ms (~140 ms lost). **So alpha.22 as published has it** |
| a22-fadeskip-1125-124429-57637 (run 45528046061) | **cdb99e3fc** (the fix on the stack) | details below |
| a22-soundkeep-1125-130323-76026 (run 45531245778) | **af19a6465** (the fix on phase1) | **SUCCESS**: Ubuntu whole unit suite + lint, gitleaks; Windows e2e **47 passed** in 10.0 min, no retry, nothing flaky (the held-worker test :170, the long-frame test :126, all 15 stream and recording specs); units 2 / 2 |

**a22-fadeskip-1125-124429-57637 in detail:**
- **The new test passed:** 36,480 frames = 760 ms of sound for 761.3 ms elapsed, so nothing was lost. The longest gap,
  255.8 ms, is the hold itself.
- 49 Windows e2e passed, nothing flaky: every stream and recording spec named, plus stream-sound-recovery and
  stream-lip-sync. Ubuntu's whole unit suite, lint and gitleaks are green.
- **ONE test failed, both tries: video-cue-cost.spec.ts, at its picture check** ("no picture on the hall, LIVE or the
  stream's page is frozen in a jump": 30 and 72 entries).
  - That is the open picture question (QFP-6 item 3 and the stale-element count, held for the owner), not this fix.
- The cost spec's sound, on this head, was in step:
  - every fade's heard readings within 50 ms after 1.5 s (max 50);
  - 0 silent, 0 jumps, 0 underflows, the tones overlapping 1,600 ms;
  - the capture record shows no pause of 150 ms or more in this run and no sound lost.
- This run was lighter than 105151's retry, so it is not a replay of the 335 ms pause. The held-worker test is the
  direct proof.
- For a22-fadeprep: the stream showed 126 and 108 blended frames here (0-5 before item 3).

## Mac ask for soundkeep (WRITTEN, NOT SENT: only through lead 2, one at a time)
From N/wt/a22-soundkeep on af19a6465:
```
HEAVY_ROLE=worker HEAVY_WHO=a22-soundkeep N/bin/ci-ask tests/e2e/video-cue-audio-queue.spec.ts tests/e2e/stream-program.spec.ts tests/e2e/stream-live.spec.ts tests/e2e/record-sound.spec.ts tests/e2e/no-sound.spec.ts tests/e2e/speech-pcm.spec.ts unit=src/renderer/src/program/encoder-audio.test.ts unit=src/main/stream/worker/pipeline.test.ts os=macos repeat=1
```
- Its verdict: the held-worker test must pass on the Mac too; Chromium's queue is the same on both systems. The rest
  are its neighbours.

## a22-review-soundkeep (MERGE AFTER FIX) and what was taken, on s59-a22-soundkeep only (ff851688d)
- MUST 1 (a Mac green of the new test): the Mac ask above, sent only on lead 2's word (the Mac hold for alpha.22's
  Release run). Now on ff851688d.
- **SHOULD 1, taken.** encoder-audio.ts's comment now says that a longer pause loses all but its newest 300 ms. The
  encoder places that 300 ms after the silence it has filled, and the stream then runs up to 300 ms longer.
- **SHOULD 2, taken.** The held-worker test also requires
  `longestPcmWait(deliveries, held.from, held.to) >= 200`: the held worker is the one sending the sound. This only
  makes it stricter.
- **SHOULD 3, not on this branch (the review's "later").** It asks for a pipeline unit test of a late burst on a fake
  clock, and a cap on the gain (QFS-1 B).
- **nit, taken.** `Math.ceil(STREAM_SOUND_QUIET_MS / 10)`, still 30; the unit's expectation is the same.
- **nit, noted.** A 300 ms burst at 1080p BGRA can count up to ~6 repeated frames as dropped in the status (the same
  picture; telemetry only).
- checks review1 (program + pipeline units, foreground): ALL CLEAN. Typechecks 0 / 0 / 0, eslint 0, prettier 0,
  9 files / 47 tests, build 0.
- The stack's copy (s59-a22-fadeskip cdb99e3fc) is left as it is: a22-fadeprep owns it.

## For the reviewer
- s59-a22-soundkeep: `git diff c88b1a6e8 af19a6465`, 5 files. encoder-audio.ts (+11), shared/stream.ts (+6),
  pipeline.ts (the constant, same 300), encoder-audio.test.ts (+1 test), video-cue-audio-queue.spec.ts (the harness
  moved into functions, unchanged; +1 test).
- s59-a22-fadeskip: `git diff cbfda78f0 cdb99e3fc`, the same change, with the e2e on the sound page.
- Scratch branches, never to merge: s59-a22-fadeskip-red e0bde17ac and s59-a22-soundkeep-red d88b7efba.

## What "up to 300 ms" of timeline gain means for an operator (lead 2's ask)
How the encoder keeps time (pipeline.ts):
- The stream's length is the sound it has been given: one picture for every 1/30 s of sound, each the newest
  picture at that moment.
- When the sound has been quiet for 300 ms, it adds silence to keep time.

What a pause in the stream's PCM worker (S ms) does, before and after the fix:

| the worker's pause | before (Chromium's 100 ms) | after (300 ms) |
|---|---|---|
| under ~100 ms | nothing lost | nothing lost (unchanged) |
| 100-300 ms | **S - 100 ms of sound and picture skipped** (the 231 ms here) | **nothing lost.** The held sound arrives at once; the picture holds still for up to S, then goes on |
| over 300 ms, the silence fill fires | ~300 ms silence, S - 100 ms lost; the stream gains up to ~100 ms | ~300 ms silence, S - 300 ms lost; the stream gains up to ~300 ms |
| over 300 ms, the fill does not fire (the 335 ms here) | S - 100 ms skipped | S - 300 ms skipped (~35 ms here) |

- **Lip sync: unchanged after the moment.**
  - The encoder places each picture as the sound arrives, so pictures and sound share one clock.
  - Only during the burst does the stream show the newest picture still while the held sound plays. That is a short
    freeze, the picture up to S ahead of the sound, and then they are together again.
  - Today that same burst is 100 ms long, after a skip of both.
  - The gain never leaves the sound behind or ahead of the picture afterwards.
- **The stream's length.** The gain means the stream runs that much longer than the time it covers.
  - A recording of the hour is up to 0.3 s longer, with a 0.3 s silence in it where the fill came, just as today has
    one there.
  - YouTube viewers are up to 0.3 s further behind the room from then on.
  - Each such pause adds its own; nothing takes it back. That is as today, at most 0.1 s each today.
- **Can it happen in normal running? Practically no.**
  - It needs the PCM worker, a tiny thread that only copies sound, to be held up for over 300 ms: an overloaded PC.
  - In two ~105 s runs of the cost spec, CI's two-core Windows had one such pause. That is the heaviest test there is:
    two 1080p videos decoded and drawn in software, plus a software x264 stream. The fill did not fire even then.
  - The operator's real PC has more cores and real drawing hardware.
  - A sound page that has crashed or restarted holds nothing (a new capture starts empty), so it adds no gain.
- The guide words are unchanged: an operator sees no new control or message.

**CORRECTION of QFP-7's cause** (lead 2's message below): it is NOT pipeline.ts writeAudio; see "What it was not".

Branch `s59-a22-fadeskip` from s59-a22-fadeprep **cbfda78f0** (made by hand: `git worktree add`, node_modules and
vendor linked), worktree `N/wt/a22-fadeskip`. Steps: `N/reports/a22-fadeskip-progress.md`. Logs: `N/logs/a22-fadeskip/`.
HELD with the crossfade stack (QA23-FADE-8). Nothing pushed or merged; s59-a22-fadeprep untouched.

## Cause: the stream sound page's PCM capture dropped it (product), not the encoder
**The stream sound page's PCM worker did not run for 335 ms, and Chromium's capture queue in front of it kept only the
newest 100 ms.** About 230 ms of the stream's mixed sound was thrown away before the encoder ever saw it.

- The capture is program/encoder-audio.ts: `new MediaStreamTrackProcessor<AudioData>({ track })`, read by a Worker
  ("Drashti stream sound", encoder-audio-worker.ts + pcm-forwarder.ts) that posts each chunk to the encoder's port.
- No `maxBufferSize` is given, so Chromium's default for audio holds 10 frames. Each frame is a 10 ms chunk
  (480 samples), so the queue holds 100 ms.
  - Chromium's source (media_stream_track_processor.cc): `uint16_t buffer_size = track->kind() == "video" ? 1u :
    10u;`. maxBufferSize, when given, is used as is, up to 65,535.
  - When the queue is full, frame_queue.h's PushLocked drops the OLDEST frame (`queue_.TakeFirst()`). It counts
    `discarded_frames_` and leaves a "FrameQueue::Push no space left" trace event in the 'mediastream' category, which
    our 'media' trace leaves out. Nothing reaches the page.
- So whenever that worker is held up longer than ~100 ms, the stream silently loses everything past the newest 100 ms.
  No seek, no 'waiting', no underflow and no sampler can see it: the media elements and the graph are on time.

### Evidence: the retry's own capture record (s5-capture-queue.json, the cost spec's probe in that worker)
The probe recorded every chunk the worker read: its read time and Chromium's capture timestamp. Rows around the first
fade (ms from the fade's moment; script `N/logs/a22-fadeskip/stalls.py`, raw rows `drops.py`):

| | read at | chunk's own time | waited in the queue |
|---|---|---|---|
| last chunk before the stall (row 1828) | +223 | +220.6 | 2 ms |
| first chunk after it (row 1829) | **+558** | **+460.3** | **98 ms** |
| the next 11 chunks | +558 to +563 | +460 to +563, every 10 ms | 98 down to 0 ms |

- **The worker read nothing for 335 ms.** The chunks from +240 to +440 (about 23 chunks, **~230 ms**) were never read.
- Chromium's chunks kept coming on time throughout: the timestamps run on their 20 ms grid either side of the hole.
- The first chunk after the stall had waited 98 ms, and 12 came out at once: a full queue of 10, plus 1-2 in flight.
- That adds up: 335 ms read gap = 230 ms dropped + ~100 ms held + 5.
- **A second stall, +727 to +891 ms (164 ms):** one old chunk, then the chunks 760-780 missing: **~49 ms**.

### The recording heard exactly those holes (the kept received.flv, decoded; a22-fadeprep's reader)
- At 23.78-23.80 s on the recording's clock, both sounds' heard positions step forward together. The outgoing goes
  -18,680 -> -18,460 ms (+220) and the incoming -23,557 -> -23,343 ms (+214). Their gains jump 0.10 -> 0.24. No
  silent window.
- **0.28 s of recording later (24.08 s), the second step: +50 / +48 ms.** The capture resumed at +460 and the second
  hole came at +741: 281 ms of content apart. The recording's 0.28 s matches it.
- More holes line up too. The capture's 90 ms hole at +2.07 s falls where the incoming steps +76 ms (25.14 s). Fade
  1's -6.3 s hole (28 ms) falls where the incoming steps +36 ms (48.44 s).

### What it was not
- **Not the speed correction's time-stretch.** That would move one eased sound, not both by the same amount, and not
  the gain envelope with them. Each element's sampler stayed within 9 ms of its clock.
- **Not a buffer underrun hidden from the counter.** The graph kept rendering on time.
  - In the trace, the two audio-only renderers (the sound page and the audio player) pulled AudioRendererImpl::Render
    with a longest gap of 11.9 and 21.9 ms over the traced round.
  - The capture's own timestamps show every chunk produced on time. The missing ones were produced, then discarded.
- **Not the media element's own catch-up.** That is per element, and the sampler saw nothing.
- **Not the encoder, the pusher or the receiver.**
  - The FLV's audio tags run every 21-22 ms and its video every ≤34 ms, with no gap, over 108.35 s (retry) and
    109.95 s (try 1).
  - a22-fadeprep's suspect, pipeline.ts writeAudio's `backlog > ENCODER_BACKLOG * 2` (64 MB), cannot fire. A frame
    is written only below 32 MB, and the weak preset's frame is at most 3.7 MB (1280 × 720 BGRA). So the encoder's
    input never passes ~36 MB.
  - The worker's silence fill (300 ms) did not fire either: there was no silence in the recording.

### How often, and where
- Over each ~105 s CI run on the two-core Windows, the worker paused 90-335 ms about 30 times.
- Every pause over ~110 ms lost sound: 13 skips in try 1 (15-90 ms; ~0.25 s in all) and 17 in the retry (15-230 ms;
  ~0.65 s), inside and outside fades.
- **The same capture is in phase1, so alpha.22 has it too.** encoder-audio.ts is the same file, with the same
  default, since 293423138 (21 Nov, "forward PCM independently of the drawing renderer").
  - On one page (phase1) the worker sits in the stream's picture page.
  - On the held stack (x86) it sits in the stream sound page.
  - So every stream on a starved PC can skip a moment of its sound, not only a crossfade.

## The fix (red first, on s59-a22-fadeskip)
**Have Chromium hold as much of the stream's sound as the encoder waits for before it fills silence:**
`maxBufferSize: STREAM_SOUND_QUIET_MS / 10` (30 chunks = 300 ms). STREAM_SOUND_QUIET_MS (300) is now one shared
constant in shared/stream.ts, used by both the capture and pipeline.ts's fillSilence, so the two can't drift apart.
- **A held-up worker under 300 ms now loses nothing.** On resume it reads the queue at once (12 chunks in 5 ms in the
  data). Every pause in this run but the one 335 ms pause is covered; that one would lose ~35 ms rather than 230.
- **In steady use nothing changes.** The reader keeps up (a chunk waits 3-5 ms at the median), so the queue stays
  near empty: no added delay and no lip-sync change. Memory: 30 × 480 × 2 × 4 bytes = 115 KB.
- **Pictures:** the encoder counts frames by sound. The sound held through a pause now arrives late in one burst.
  The stream then shows the newest picture for that stretch (a freeze of up to the pause), where before it lost the
  stretch from both picture and sound.
- **Pauses over 300 ms stay as they were.** The encoder's fill already covers those with silence. Why the queue is
  not longer (a design point, QFS-1):
  - If the fill fires and the held sound then arrives too, the stream's timeline gains what the queue held (300 ms
    now, 100 ms before).
  - A queue longer than the fill wait would make that gain larger still.
- Nothing an operator sees or does changes, so no guide words.

## Commits (all as the repo's user, Priyansh9121's noreply address, no Co-Authored-By)
- **RED 383f6aee5**: the unit test, the e2e test, and the shared constant (a no-op seam).
  - **Unit test** (src/renderer/src/program/encoder-audio.test.ts): the default capture asks for
    `maxBufferSize: STREAM_SOUND_QUIET_MS / 10`. unit-121321: 1 failed for its reason ("expected [ { track } ] to
    deeply equal [ { track, maxBufferSize: 30 } ]"), 1 passed.
  - **E2E test, CI only** (tests/e2e/video-cue-audio-queue.spec.ts): "The stream keeps all its sound while the sound
    page's PCM worker is held up for a quarter of a second".
    - It uses the spec's generated PCM stand-in. The first test's harness is moved into functions, with its observer
      script and assertions unchanged.
    - It busy-holds the sound page's encoder-audio worker for 250 ms, then holds 48 kHz PCM to its full duration
      (frames / 48 >= elapsed - 33 ms, the first test's bound).
    - Expected red today by ~130-150 ms (250 - the 100 ms queue - in flight); green with the fix.
  - **The shared constant:** STREAM_SOUND_QUIET_MS in shared/stream.ts, used by pipeline.ts's fillSilence (same 300).
- **FIX cdb99e3fc**: encoder-audio.ts `PCM_QUEUE_CHUNKS = STREAM_SOUND_QUIET_MS / 10` (30), passed as
  `maxBufferSize`; the shared constant's comment says the capture holds it.

## Checks (real numbers)
- checks red1 (BASE=cbfda78f0; encoder-audio test + src/main/stream/worker):
  - typechecks 0 / 0 / 0, build 0;
  - unit 1 failed (the red, for its reason) / 39 passed;
  - eslint 2 (an interface, and a bare waitForTimeout: now letTimePass with its reason), prettier 2 files: fixed.
- checks red2 (BASE=cbfda78f0; encoder-audio test + pipeline.test.ts) on the red: typechecks 0 / 0 / 0, eslint 0,
  prettier 0, unit 1 failed (the red, for its reason) / 10 passed, build 0.
- **checks fix1** (BASE=cbfda78f0; src/renderer/src/program, src/renderer/src/stream-sound, src/main/stream,
  src/shared) on cdb99e3fc: **ALL CLEAN**. Typechecks 0 / 0 / 0, eslint 0, prettier 0, **191 files / 1,402 tests
  passed**, build 0.
- Not run: the whole suite. Only encoder-audio.ts, the constant and its two readers changed.

## CI asks as first written (since sent on lead 2's yes; results under "CI results")
The red proof first (the e2e seen failing for its reason), from a scratch worktree on 383f6aee5 (branch
s59-a22-fadeskip-red, never merged): `HEAVY_ROLE=worker HEAVY_WHO=a22-fadeskip N/bin/ci-ask
tests/e2e/video-cue-audio-queue.spec.ts os=windows repeat=1`. Expected: the new test fails at "48 kHz PCM keeps its
full duration while the sound page's PCM worker is held up", ~130-150 ms short; the first test passes.
Then the fix ask, written, NOT sent (from N/wt/a22-fadeskip on cdb99e3fc):
```
HEAVY_ROLE=worker HEAVY_WHO=a22-fadeskip N/bin/ci-ask tests/e2e/video-cue-audio-queue.spec.ts tests/e2e/video-cue-cost.spec.ts tests/e2e/stream-lip-sync.spec.ts tests/e2e/stream-program.spec.ts tests/e2e/no-sound.spec.ts tests/e2e/stream-sound-recovery.spec.ts unit=src/renderer/src/program/encoder-audio.test.ts unit=src/main/stream/worker/pipeline.test.ts os=windows repeat=1
```
- The red e2e should first be seen failing on CI on the red commit (a scratch ask, the spec alone), then green on the
  fix.

## Lead 2's message (~12:4x), word for word
"Lead 2 to a22-fadeskip: a22-fadeprep has found the likely cause of the 231 ms skip (its newest section in
N/reports/a22-fadeprep.md). In src/main/stream/worker/pipeline.ts, `writeAudio` throws a sound chunk away (`if
(backlog(child.stdin) > ENCODER_BACKLOG * 2) return;`) whenever the encoder's input is more than twice its 32 MB limit
behind, which happens when the encoder falls behind on video. The stream then silently loses that stretch.
Decided (QFP-7, answered by lead, owner away): B + C.
- Never drop sound for a full encoder input: drop pictures first, and give sound its own much longer bound. Sound is
  only ~0.4 MB/s.
- Count any dropped sound, and say so in the log and the stream status, so a skip is never silent.
It affects EVERY stream, so build it on a NEW branch, s59-a22-soundkeep, from phase1 c88b1a6e8 (`N/bin/mkwt
a22-soundkeep s59-a22-soundkeep`), not on the crossfade stack. That way it can ship in alpha.23 on its own.
Red first: a unit test with a fake encoder input that backs up, where sound must not be dropped while pictures are, and
the count must be reported. Nothing else on the stream path changes.
Confirm or correct the cause first, from your own analysis. Local checks as a worker, in the foreground, then one
Windows ask (the stream and recording specs). Mac goes one at a time through me. Tell a22-fadeprep when it's green, so
the stack merges it."

**My answer: CORRECTED, so s59-a22-soundkeep is NOT made yet** (board line 12:4x).
- writeAudio's 64 MB drop cannot fire on any preset. Frames are written only while the input is under 32 MB, and one
  frame is at most 3.7 MB (weak, 720p BGRA) or 8.3 MB (1080p BGRA), so the input tops out at ~36-41 MB. Sound alone
  would need ~70 s with the encoder reading nothing.
- The kept recording's FLV timestamps are continuous: nothing was lost from the encoder on.
- The capture record shows the missing sound never left the sound page.
- So B + C in pipeline.ts would not remove this skip.
  - B ("sound its own much longer bound") would only matter with a hung encoder. There the 64 MB guard is what stops
    the stream from filling memory with sound (0.4 MB/s, ~1.4 GB an hour).
  - C there would count nothing.
- See QFS-0.

## Questions for lead 2 (my recommendation first). ANSWERED by lead 2 (~12:4x, owner away, logged): QFS-0 A, QFS-1 A (300 ms)
- **QFS-0 (what s59-a22-soundkeep from phase1 carries).** The same idea as yours (every stream, ships alone in
  alpha.23), applied to the real cause.
  - **A (rec.): this fix, built afresh on phase1 c88b1a6e8, red first.**
    - The same unit test, encoder-audio.ts and the shared constant.
    - The e2e, adapted to phase1: there the encoder-audio worker sits on the stream's PICTURE page, since phase1 has no
      sound page.
    - Then one Windows ask: video-cue-audio-queue (both tests), stream-program, stream-live, record-sound, stream-page,
      no-sound, sound-delay, stream-lip-sync and speech-pcm, plus the encoder-audio and pipeline units.
    - The stack keeps s59-a22-fadeskip (the same fix with the e2e on the sound page) or merges soundkeep, whichever
      lands first.
  - B: QFP-7's B + C as decided. Not recommended: it would not remove this skip (above), and B loosens a memory guard
    for a hung encoder.
  - C (with A, later): make a capture skip never silent. The PCM worker can see a hole in Chromium's chunk timestamps
    after a stall (Chromium's own discarded count is not exposed to the page) and report the sound lost in the log
    and the status. An estimate: a graph that renders late also leaves a hole. So it is a separate, smaller step.
- **QFS-1 (the queue's length).**
  - **A (rec.): 300 ms, the encoder's own silence wait** (built). Every pause under it loses nothing. Over it, the stream
    behaves as today, except that a fill followed by the held sound adds up to 300 ms (not 100 ms) to the stream's
    timeline. That needs a pause over 300 ms; it was seen once in two runs.
  - B: longer (e.g. 1 s), plus a cap in pipeline.ts that never lets the timeline run ahead of real time by more than
    the fill. That is pipeline.ts code on every stream, for a later step.
  - C: read the capture on the graph's own audio thread (an AudioWorklet, like the speech tap), which kept running
    through the stall. That would be a redesign of x86's sound page; not now.
- **QFS-2 (where it ships).**
  - **A (rec.): the fix also goes to phase1 for alpha.23 on its own**, not held with the crossfade. phase1's
    encoder-audio.ts is the same file, and the two commits cherry-pick without conflict onto it (to be checked at the
    time).
  - B: only with the held stack.

## CHANGELOG line (for the lead)
On a busy computer, the stream's sound no longer skips a moment when Drashti's stream sound is held up briefly (less
than about a third of a second).
