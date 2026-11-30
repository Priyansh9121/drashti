# a22-review-x86: a read-only review of Codex x86's stream sound renderer (for alpha.23, with the crossfade)

Reviewer: a22-review-x86 (lead 2's agent), Tue 24 Nov 2026 09:2x-10:0x AEDT. Read only. No commits, no runs, no CI.

What I read:
- x86's 14 commits (c53424b9d..2f3970380).
- The cherry-picks on s59-a22-fade (59267d562..12de0302d). Their source and tests are byte-identical to x86's, checked by diff.
- a22-cue's additions on s59-a22-fade at f1ab400ba: d37053022, 3cd58a433/e6b65d4ed, d6ba2d6e1/c7041219f, 970d10053/ad7546f6a, 166383843, c263b9569, 61b5eaf93.
- The reports: x86.md, a22-cue.md, a21-s5b.md, a22-fade.md and its progress file, a21-review-a22.md, QA22-CUE-2, QA22-FADE-1.
- The CI result files a22-cue-1124-010916-72036 through -030305-96378.

Line numbers below are on **s59-a22-fade f1ab400ba** unless a line says otherwise.

## Verdict: MERGE AFTER FIX

The verdict covers x86's renderer **as carried in s59-a22-fade**. Never merge s59-x86-stream-sound by itself (M1).

The design is right, and it is safe for the hall's screens and the stream:
- The sound page is its own hidden BrowserWindow with the secure webPreferences (sandbox, contextIsolation, no Node). It is not offscreen, its background throttling is off, and it uses the same `persist:drashti-stream` partition. See stream-sound-window.ts:30-49.
- Its permission is only `media` with audio, and only for its own stream-sound.html, routed by the window's role (program-window.ts:70-90).
  - It never gets a camera (both the request and the check handler say no) or output selection (only `media` passes).
  - It never gets screen capture: the display handler needs isProgram (program-window.ts:92-105), and the page has no liveWindow group.
- The picture's encoder is never blocked. pipeline.ts:583-594 fills silence after 300 ms with no PCM, so a sound fault never stops the stream's picture or the recording.
- Main merges each kind of input report only from the page that owns it (stream-service.ts:762-775).
- The restart rule is right: 5 restarts a minute, then the 6th stays stopped with its own notice. Try again clears both stops (stream-service.ts:1494) and works in Simple Mode (e2e) and in Pro Mode (unit).
- Picture repairs re-pair only the picture's ports (27ad0397b).
- The meter port and the speech port are closed and replaced on each re-pair.
- The inaudible constant follows QA22-CUE-2: c7041219f, `soundInUse` at stream-service.ts:481, `keepAwake` at stream-sound/main.ts:18. It is on only while live, recording, a sound tap listens, or a cue waits. The sound page exists only while the stream page is wanted, so an idle Drashti holds no output open.
- The tests:
  - No test gained a timeout, retry, skip or sleep, and no expectation was loosened.
  - Each red failed for its stated reason (b65adfc81, d3953fed5, 836c75764, 38939137e).
  - 166383843 takes back only a check that never ran. That check could not pass in its case, because the stream does not mix its own sound there. It is not a loosening.

What keeps it from MERGE: two MUST points, then the CI below, which has never run on the Mac for this code.

## MUST

**M1. Merge only through s59-a22-fade (or carry 970d10053 + ad7546f6a with it).**
- On x86's own head 2f3970380 the sound page has no `PAGE_GROUPS` entry, so `window.drashti` is empty.
- stream-sound/main.ts:77 (`window.drashti.output.onTestClock`) then throws before `onContext` and `connectEngine` run.
- **Scenario:** the stream gets the mix track with no microphone and none of Drashti's own sound. CI a22-cue-1124-010916-72036 (e6b65d4e, before the bridge fix) failed stream-sound-recovery.spec 3 of 3 for this reason.
- **Fix:** already made, at page-groups.ts:101 and in page-groups.test.ts. Lead 2: never merge s59-x86-stream-sound alone.

**M2. Prove that the stream's sound comes back after a sound-page restart, not only that a microphone opened.**
- stream-sound-recovery.spec.ts:55 and :82 wait only for `inputs.sound === 'on'`, which is the new page's own microphone report. Then the test checks the recording's file and since.
- Nothing checks that PCM reaches the encoder again. The re-pair is pairEncoderSound on did-finish-load (stream-service.ts:650-656), and its only test, in stream-sound-renderer.test.ts, counts postMessage roles on mocks.
- **Scenario:** a fault in that re-pair (soundReady ordering, the worker's port, the transfer into the utility process) makes the stream and the recording silent after any sound crash. The operator sees the meter, and nothing else, until No sound fires after NO_SOUND_MS. The feature's main recovery claim is unproven end to end.
- **Fix:** after one ordinary restart and after Try again, stop the recording and check the last ~3 s of its sound with testFfmpeg (volumedetect or astats). Expect the fake microphone's beep (not silence).
- **Proof that the check can fail:** run it once on a scratch head without the pairEncoderSound call. That branch is never merged.

## SHOULD

**S1. A cue can stay waiting on a sound page that is gone (lead 2's point 3: partly real).**
- After an ordinary restart there is no problem:
  - The new page's `IPC.engine.subscribe` calls `videoCuePageJoined` (index.ts:5361-5364), which works out the required pages again from `videoCueParticipants` (show-engine.ts:645-657, index.ts:2028-2029).
  - A manual Go works them out again too (show-engine.ts:769).
- When the page dies with no successor (the 6th crash, the cap), nothing works them out again. `reportVideoCue` and the automatic Go use the stored `cue.required` (show-engine.ts:619, 944), which still holds `sound:<old id>`.
- **Scenario:** a playlist crossfade or Next is cued while live, and the stream's sound page hits its cap. The cue never becomes ready, so its automatic Go is never scheduled (show-engine.ts:940-962). The hall's next video does not start at its moment. Also, a single crash just before an automatic Go delays the hall's Go until the new sound page reports ready.
- The picture page had the same coupling before x86. The second page doubles the exposure.
- **Fix:** when the sound page (or the picture page) goes, is capped or closes, call `engine.videoCuePageJoined('')`, as the screens' onChange does (index.ts:2896). For example, a `soundChanged` dependency of StreamService beside `programChanged`.
- **Red:** a unit test where an automatic cue waits, the sound page hits its cap, and the cue drops `sound:` and goes.
- Lead 2 may promote this to MUST: it lets a stream sound fault reach the hall.

**S2. The cap reads as a microphone fault.**
- At the 6th crash, stream-service.ts:667 sets `inputs.sound = 'failed'`.
- stream-service.ts:836 then says "The sound input “X” would not start." The No sound notice repeats it with "Until then the stream has no sound."
- **Scenario:** in the middle of a show, the operator goes to check the mixer and cable. The red notice beside it says the stream's sound stopped. With no input chosen, the message reads "The sound input  would not start." with an empty name.
- **Fix:**
  - Leave `inputs.sound` as it was at the cap.
  - While `soundStopped`, make inputsMessage and noSoundMessage say "The stream’s sound has stopped. Press Try again."
  - stream-service.ts:1324 should say "sound", not "page".

**S3. The preview's meter freezes when the sound page is down or hung.**
- preview.ts:88-91 lets the meter fall back only when a level report arrives.
- capture.ts:467-484 just relays what the sound page sends, so with no sound page, nothing arrives.
- **Scenario:** loud music is playing and the sound page crashes and hits its cap (or hangs). The operator's meter holds its last peak, around -10 dB, while the stream is silent.
- **Fix:** with no meter reading for 500 ms, capture.ts sends level -100 and sets data-level and data-sound to 'starting'. A port with no reading counts as no sound.

**S4. No hang watchdog for the sound page (lead 2's point 2: real, not a regression).**
- A crash restarts the page (render-process-gone); a hang does not. Electron's 'unresponsive' comes from input, and this hidden window gets none.
- **Scenario A, main thread hung:** the audio thread and the PCM worker still run, so the stream keeps sound. But the page stops following the show:
  - a video's sound keeps playing after it is taken down;
  - a new cue's sound never starts and never reports ready (S1 again);
  - the meter freezes (S3) and input changes are ignored.
- **Scenario B, whole process hung:** silence fills, No sound fires after NO_SOUND_MS, and there is no Try again, because `soundStopped` is false.
- Before x86, a hang of the program page did all this and froze the picture too, and PictureWatch only re-pairs a port. So this is no worse than before.
- **Fix:** a heartbeat like the hall screens' watchdog. The sound page reports once a second, and main restarts it through the same RestartCap path after about 5 s of silence. Fine for alpha.24 if time is short.

**S5. video-cue-audio-queue.spec.ts:100 now stalls the wrong page.**
- The 500 ms busy loop runs on the picture page (`stream.evaluate`), but the PCM now comes from the sound page.
- The test passes trivially. It no longer shows that the PCM path survives a stall of the main thread of the page that owns it. a22-fade measured that page's event loop lagging up to 609 ms on CI's Windows.
- **Fix:** run the same busy loop on `streamSound` too, with the same assertions.

**S6. Lip sync across the two processes is unproven (lead 2's point 1: real as a proof gap).**
- Both pages read `engineNow() = Date.now() + 0` on this computer (render/clock.ts:28). The structure is the same as the hall's screens with the hall's audio player, so the design is sound.
- But each page's own playback error now adds up, and nothing measures the stream's own picture against its own sound.
  - sound-delay.spec.ts:155-162 compares the **hall's** picture with the stream's sound.
  - sound-delay and stream-program ran only on Windows on this code (a22-cue-1124-020305-89756; the Mac job was cancelled).
- **Fix:** in sound-delay.spec, also check `trailing(streamPicturePage, picture, streamSound, streamed)` within 0.05 s of 0.2. `trailing()` already takes any picture page. Then run it on both systems with repeat 3 (C2).

**S7. 166383843: yes, bring the gain observer back where it can run.**
- In video-cue-cost.spec.ts the stream mixes its own sound and its mix is in use.
- Observe `audio[data-crossfade-gain]` on `streamSound`, with the crossfade case's checks: the gains sum to about 1, the incoming gain only rises, and it stays within 0.04 of the engine's fade, as for the hall's audio player.
- It protects a22-fade's ease: the envelope must keep following engine time (program/sound.ts applyLevels), never the element's currentTime.

**S8. Least privilege: the picture page can still ask for a microphone.**
- program-window.ts:45 allows 'audio' for the picture page's requests, though nothing there opens a microphone any more.
- **Fix:** refuse 'audio' in the request handler (:75). Keep the check handler as it is, so its device listing and the recovery spec's id check still work. Assert the refusal in stream-program.spec.

**S9. locked-requests.ts:21 `SCREEN_PAGES` lacks 'stream-sound'.**
- While Drashti is not let in (a self-test with its controls locked, or the 'stopped' phase), the picture page's reads and reports still run.
- The sound page's do not: `engine.subscribe`, `snapshot`, `stream.page.context`, `reportInputs` and `videoCueReady` are all refused.
- **Fix:** add 'stream-sound' here and in locked-requests.test.ts:34.

## nits
- **N1.** stream-sound.html:6-8 CSP: `media-src 'self' blob: drashti-media:`. The page needs only `drashti-media:`, as audio.html has. Pin it in csp.test, and watch L8's csp pin when phase1 (alpha.22) is merged.
- **N2.** Captions alone or Record sound alone still open the 1080p offscreen picture page. programWanted() at stream-service.ts:557-559 includes soundListeners. Opening the picture page only for pictureWanted() would save a renderer on two-core computers. stream-service.test.ts:64 pins the old behaviour.
- **N3.** openSound waits on checkSystemAccess, which asks macOS about the camera first. So the sound page waits for a camera question (an old coupling).
- **N4.** speech-pcm.spec.ts:96 builds its fixture from stream.html's CSP. The tap now runs under stream-sound.html's.
- **N5.** README.md:91, the guides and api.md say "(alpha.22)": it is alpha.23 now.
- **N6.** The constant also holds the output while captions alone listen (soundListeners). That is reasonable, because the speech tap runs on that graph, but it is wider than QA22-CUE-2's words. Record it as the lead's choice.
- **N7.** The utility worker keeps every old sound or picture port it was given (worker.ts `frames`). This is old behaviour, a few per crash.

## What in x86's design would fight a22-fade's "ease" (correct by speed)
- **E1. The forced jump at Go.**
  - At a cued video's Go, the engine changes the background's seek; the cue was made paused at show-engine.ts:713.
  - `soundMoved` (audio/sounds.ts:78-84) is then true, and program/sound.ts:225 calls `current.resync()`.
  - resync makes playback.ts jump "however short" (the `sent` path, playback.ts:215 and :504-512).
  - The ease seam must cover resync's forced jump, not only check()'s re-aims. Otherwise sound.ts must not resync a move that is inside the ease's bound.
- **E2. The incoming element must survive Go.**
  - setOwnSound keys each element by sound.key. A key that changes at Go drops the cued element (sound.ts:205-212) and makes a fresh one (:230), which has to seek.
  - A fresh element is a jump the ease cannot avoid. Add a unit test that retainCueSounds (:193) keeps the same element through Go and into the fade.
- **E3. A lagging event loop.**
  - The sound page's timers lag up to 609 ms on CI's Windows. A speed held past its next check overshoots, about 48 ms at 8% for 0.6 s.
  - Read the offset again at every check, bound the speed by the offset left, and never integrate.
  - The "within 50 ms from 1.5 s" bound may be limited by that computer, not by the design.
- **E4. The picture side still jumps.** The stream's pictures (picture page) still correct by jumps during a fade. a21-s5b saw freezes of 150-965 ms on two-core Windows. With the sound eased and the picture jumping, lip sync can be off by more than 0.1 s for the length of a freeze. The owner's trade covers only the sound: say so to him.
- **E5. A fresh element after a restart.**
  - A sound page that restarts during a fade makes fresh elements. Their first positioning must stay a jump: a fresh element 0.3 s off, eased at 8%, would need about 4 s, longer than the fade.
  - Ease only an element that was prepared or already playing, not one made after the fade began.
- **E6. A slow mix with nothing in use.** With the stream not in use (a crossfade with only the preview open), the mix may run on Chromium's timer-paced stand-in output, slow under load. The ease then sees a steady lag, stays at 8% and ends in the 0.5 s jump. That is harmless off air, but keep it out of tests that do not stream.

## What needs CI to judge (a22-fade's asks, after "alpha.22 PUBLISHED", in lead 2's order)
- **C1.** stream-sound-recovery.spec.ts, os=both, with M2's new check. It has never run on the Mac; on Windows it passed once, at ad7546f6 (020305-89756).
- **C2.** sound-delay.spec.ts (with S6's stream-against-stream check) and stream-program.spec.ts, os=both, repeat=3. This is the lip sync across two renderers; the Mac is unproven.
- **C3.** The neighbours on both systems, once each. a22-cue-1124-010940-78143 was withdrawn and never finished.
  - The specs: record-sound, sound-tone, stream-live, sound-everything, sound-levels, music, sound, stream-link, stream-page, speech-pcm, video-cue-crossfade:298, and video-cue-audio-queue with S5.
  - Add the unit tests for S1-S3 and S9.
- **C4.** video-cue-cost.spec.ts, os=both, repeat=5 (a22-fade's ask 1/2, with S7's observer). It also shows the separate process ids, no picture decoding on the sound page, and latencyHint 1.
- **C5.** The release gate's full e2e on both systems. It covers the second hidden window at start-up and at quit (Electron 44's crash when quitting while a window is being made, Session 37) and any spec that counts windows.
- **Not judgeable on CI** (no sound device there):
  - the constant moving the mix from the stand-in to the real device at go-live (a glitch in the stream's first moment?);
  - unplugging or switching the default output mid-show (a22-cue's risk 2);
  - the device clock over a long show;
  - saved device ids from an existing install. CI proves only that both pages use the same id namespace within one run, which the recovery spec checks.

## CHANGELOG line (unchanged from x86, for the lead after acceptance)
The stream's sound keeps playing while a video's picture is busy decoding, including during a crossfade on a slower computer.
