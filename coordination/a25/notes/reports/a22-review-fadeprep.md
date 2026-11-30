# a22-review-fadeprep: a read-only look at s59-a22-fadeprep eb4a82329 (the held crossfade stack) for alpha.23

Reviewer: a22-review-x86 (lead 2's agent), Wed 25 Nov 2026 08:5x-09:1x AEDT. Read only: no edits, commits, runs or CI.

What I read:
- N/a21/brief-a23-review-generic.md and N/reports/a22-fadeprep.md with its progress file.
- The first-parent commits 04852562d..eb4a82329: 13e590ad9, a5a3facb8, caf9c014d, 30af502ba, b4d8c6cf7, eb4a82329.
- The stack's net source change over alpha.22 (78614c41c..eb4a82329): BackgroundMedia.tsx, cue-clock.ts, playback.ts, picture-fade.ts, shared/media.ts, program/sound.ts, index.ts, locked-requests.ts.

Line numbers are on eb4a82329.

## Verdict: MERGE (when its CI is green; the stack stays held by QA23-FADE-8)

No code MUST:
- The merge is the plain union of both sides.
- The state, IPC and page-group shapes don't interact.
- ENGINE_STATE_VERSION stays 32, and there are no migrations.
- S2 and S3 do what I meant (S2 within lead 2's QFP-2 A).
- With the crossfade off, nothing new reaches the hall's screens except S1's intended change below.
- One MUST-condition, not a code fix: with the crossfade off this stack still changes **every stream** against alpha.22, so it merges only on green Mac proof (M1).
- Identity: every commit is Priyansh9121's noreply address, with no Co-Authored-By line.

## MUST (condition)
**M1. Merge only after the Mac proof, because "crossfade off" is not alpha.22 for the stream.**
- These stream changes run on both systems even when no crossfade is saved:
  - x86's separate sound window;
  - the stream's own sounds catching up at up to 8% (QA23-FADE-7, the owner's "Yes, 8% on the stream"; program/sound.ts limits: STREAM_SOUND_LIMITS);
  - the picture page's pictures pulled by its silent graph while capturing (QA23-X86SYNC-1; program/main.tsx:279, cue-clock.ts:289 StreamPictureClock);
  - the stream mix's constant while its sound is in use.
- The owner held "crossfade + x86" (QA23-FADE-8) until the Mac's lip sync is fixed.
- So the two Mac asks a22-fadeprep.md lists are the merge condition, beside Windows 80663, which is running:
  - x86sync's green Mac ask (stream-lip-sync + stream-link, repeat 2);
  - the combined ask on both systems (repeat 2).

## The merge 13e590ad9 (phase1 78614c41c)
- I compared each of the five automatically merged files with both parents:
  - the merge result less the branch side equals exactly phase1's change from the merge base 4dcb34cbb;
  - the merge result less phase1 equals exactly the branch's change.
- So nothing was added or lost by hand. The only files that differ from both parents are the 10 both sides changed: those five, plus README, the admin guide, api.md, design.md and the operator guide.
- **Shapes, names and groups:**
  - **ipc.ts:** phase1 adds new channels (library:print-words / save-words-pdf, media:combine-*, trim-statuses, export-file, playlists:*running-order*, lowerthirds:watch-live / live, screens:open-stage-preview) and `app.notice`'s optional `mediaId`. The branch only widens the `IPC.stream.port` role type ('sound-meter' | 'video-out'). There are no shared names and no shared types.
  - **preload/index.ts:** the branch's change is only the port-role type (:37-40); phase1's are its new bridge calls.
  - **page-groups.ts:** phase1 widens 'lower-thirds' (+media, output); the branch adds the 'stream-sound' key (:101). These are different keys, and the release check, page-groups.test.ts, has both entries; whole2 passed.
  - **OpenPlaylist.tsx:** phase1's Copy/Print/Save running order sits in the export section; the branch's Crossfade… sits in the play options. They don't touch.
  - **index.ts:** the branch's 25 lines (the sound window, isSound, cue participants, programChanged/soundChanged, the test clock, pageContext) sit apart from phase1's 369. Phase1's print and save waits use `streaming.inUse()` / `wanted()`, which are unchanged by x86. Phase1's captions-service changes have no coupling to the stream's sound.
- **docs/operator-guide.md conflict:** resolved right. Phase1's "### Combining videos" (:586) is kept whole, then "## 15. Cue a video and blend playlist videos" (:596). No code or test refers to the heading.
- **ENGINE_STATE_VERSION:** 32 at the merge base, on both parents and at the head. The branch changes no engine state, recovery or DB file over alpha.22, so there is nothing to migrate. Its shared/stream.ts additions (`soundInUse?`, `soundPageStopped?`) are optional and travel only main→pages / main→operator.

## S2 as built (a5a3facb8 red, caf9c014d fix): meets the intent within QFP-2 A
- **What it does:**
  - While `soundStopped`, the Stream panel's sentence (stream-service.ts:846) and the No sound notice (:925-926) say "The stream’s sound has stopped. Press Try again." The notice ends "Until then the stream has no sound." or "…the sound recording gets no sound.".
  - Record sound's refusal says "sound", not "page" (:1338).
  - Try again sets the input to 'starting' (:1519).
- **The red** failed for its reason (unit-082338) and checks the panel sentence, both No sound reasons, Record sound and Try again's state.
- **The input stays 'failed'** at the cap so No sound comes after 3 s on air, not 20 s: lead 2's QFP-2 A, and the right trade.
- **nit:** the Sound input row still reads "Would not start" (StreamPanel.tsx:98/:104). A renderer-only words change would fix it: the row says "Stopped" while `status.soundPageStopped` is set. That keeps QFP-2 A's timing.
- **nit:** inputsMessage has one sentence slot, and a camera that is missing or failed (:840-845) takes it before the sound-stopped sentence. The red "The stream’s sound has stopped" notice still shows, so this is acceptable.

## S3 as built (30af502ba red, b4d8c6cf7 fix): meets the intent
- **The red:** level-meter.ts is the meter's old rule moved unchanged, with a no-op tick. It failed for its reason: -10 dB held 1.3 s with no report.
- **The fix:**
  - preview.ts:62-65 ticks every 100 ms, and :95 handles each report.
  - With no report for 300 ms, the meter falls 2 dB a tick to -100.
  - A real report still shows its peak at once.
- **Placement:** keeping it off capture.ts (the picture page's data-level / data-sound, which tests and Route C read) is right. My point was the operator's meter, and that is fixed for the Stream panel and the screens dashboard's stream card (both use usePreview).
- **nit:** on two-core Windows the sound page's 609 ms lag gives a dip of about 6 dB, then a jump back. 500 ms would ride over the lag seen and still fall within half a second.

## With the crossfade off: what reaches the hall (nothing new except S1)
- **BackgroundMedia.tsx:144** passes `ease: pictureEase(...)`.
  - That returns limits only while `crossfadeOn` is true (picture-fade.ts:28-29, :50-59): a real fade with durationMs > 0 that is not over.
  - It never applies at a manual Cue Go's 0 ms pair, and never otherwise.
  - :200/:208 `crossfadeClock` takes a picture only under the same rule (picture-fade.ts:73-88), and only into a graph that already runs (cue-clock.ts:220, :237).
- **playback.ts:**
  - With `ease` null (:407), correction, re-aims and moves are exactly alpha.22's expressions.
  - `pictureClock` is null on every page but the stream's picture page (:495; set only at program/main.tsx:279; picture-clock-pages.test.ts).
- **cue-clock.ts, a Cue on the hall (holder 'graph' only):**
  - `users` and `waking` count together, so `keepAwake` keeps the constant on exactly as alpha.22's always-on one (:137).
  - The wake, suspend and rest logic is moved unchanged (:190-216, `wake`, `dropUser`).
  - The route is taken under the same conditions.
  - One change, a fix: two holders of one element no longer disconnect each other (`hold`, :98).
- **The engine (the hall's Cue):** index.ts:4102 (programChanged) and :4106-4107 (soundChanged) call `videoCuePageJoined('')`. A cue's pages are then worked out again when a stream page goes or restarts.
  - In alpha.22 a closed or restarting stream page stayed required until another recompute.
  - Now the hall no longer waits on it. This is S1's intended change. It only ever removes waits, and a new page joins by its own subscription.
- **The stream** (not the hall) changes even with the crossfade off: see M1.

## SHOULD
- **R1. The Route C clock seam will break against this stack.**
  - The seam is s59-cap-realc-graph 250608caf, QA23-REALC-3, the owner's "By when it played (Rec.)" 08:06. It is not in phase1 yet.
  - Its `IPC.stream.pageTestSound` handler answers only `streaming.isProgram(e.sender)`, and its clip plays inside StreamSound.useInput (program/sound.ts).
  - **Scenario:** in this stack StreamSound runs on the sound page, so the seam answers null. caption-ai-real.spec then hears no clip, or the fake microphone, and fails. program/sound.ts's `input` shape also overlaps textually.
  - **Fix:** whichever lands second makes the handler answer `isStreamSound`, as pageContext does at index.ts:9288, and keeps its call in the 'stream' group. Prove it with caption-ai-real.spec on the merged head.
- **R2. Add caption-ai-chain.spec.ts to the stack's next Windows ask.**
  - This is phase1's Route C chain, through route-c-in-app.ts.
  - The fake microphone's file is now opened by the sound page, and its levels reach the picture page's data-level by the meter relay, so it is a new path for that spec.
  - 80663's list has `captions` but not this spec.

## What only CI can judge
- Windows 80663 (running, run 45494604385): the strict sound checks, pictureFreezes = [], pictureClocks, blendedFrames, S6's per-flash bound, the Cue rounds, the stream and sound neighbours, and the S2/S3 units.
- The Mac asks of M1.
- caption-ai-chain on the stack (R2).
- The full gate on both systems once the hold is lifted.
