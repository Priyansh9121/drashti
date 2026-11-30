# a22-review-x86sync (lead 2's read-only reviewer): s59-a22-x86sync 95ac45329 on s59-a22-fade c6574998b

Read whole: brief-a23-review-generic.md, a22-x86sync.md, a22-x86sync-progress.md, x86.md, a22-review-x86.md,
a22-fade2.md, QA23-X86SYNC-1 and QA22-CUE-2 in questions.md. Commits read: 65782c5d7 (Red, S6), d41cc3874 (Red,
unit), 95ac45329 (the fix). Read-only: git show/diff/grep in app/, no runs, no CI, no gh.

## Verdict: MERGE AFTER FIX (M1), then the Mac red and green
The design follows lead 2's answer (A, the stream's picture page only, while live or recording). Nothing audible can
leave the picture page, the hall's screens and every other page behave exactly as before, and the tests only add
checks. One new failure mode needs a fix first (M1): an element whose sound was taken once and then plays again after
capturing stopped is never pulled again, so its picture stands still. The whole branch stays HELD under the owner's
QA23-FADE-8 anyway. This review does not release it.

## What holds (checked)
- **Nothing audible.** The only sink is the graph's gain, set to 0 at creation (cue-clock.ts:47-49). Its type is
  `AudioNode`, and no code anywhere sets its gain (grep: `.sink` is used only in cue-clock.ts; speech-tap's `sink` is a
  different graph). Every route goes source -> that gain -> destination (cue-clock.ts:104). The picture is unmuted only
  after the connect (:111) and muted again before the disconnect (:129-131). Once an element has a source, Chromium
  sends its sound only to that node, so the element is never heard directly, even unmuted. The picture page's capture
  takes no sound (program/capture.ts:285-287 `audio: false`). The encoder's sound comes only from the sound page, so
  the stream cannot get the sound twice, and the page's own output hears exact zeros (+ the 2^-25 constant). A reload
  makes a new graph at 0. Crossfade, Cue and volume changes never touch the gain.
- **One source per element.** One `sources` WeakMap is shared by cue, fade and stream (cue-clock.ts:78, :102). In
  production every caller uses the one page graph. No other module on stream.html calls createMediaElementSource
  (audio/main.ts is the audio page, program/sound.ts is used only by stream-sound/main.ts, and opening-sound is the
  operator window's). A refused source leaves the picture muted on its own clock (tested).
- **Other pages unchanged.** `pictureClock` is null except where program/main.tsx:279 sets it. stream.html is the only
  page that loads program/main.tsx (static test). On the hall, LIVE and every other page, cue/fade go through the new
  hold/addUser/dropUser but behave the same as before: cue and fade always count as "awake", so waking == users, the
  constant never comes off, and they rest/wake as before. data-cue-clock still shows 'graph'/'fade' there. The
  program window already has `autoplayPolicy: 'no-user-gesture-required'` (program-window.ts:142), so unmuting mid-play
  is not paused by Chromium.
- **Idle (QA22-CUE-2).** No AudioContext is made until a picture plays while capturing (StreamPictureClock's graph is
  made lazily). When capturing stops, the constant comes off (exact zeros, so Chromium's 30 s stand-in takes the
  output). A picture still waiting is not taken. When the last picture is let go, the graph suspends. `capturing` is
  `liveWanted || recordWanted` (stream-service.ts:312-314), the same switch as the sound page's soundInUse. A stream
  that fails to start either never sets it (an early refusal) or keeps it while the operator still wants it, as the
  sound page does. A crash or reload drops the page's context.
- **Routes.** Holders are counted per element (cue-clock.ts:91-133): a cue's or a crossfade's stop never unhooks a
  picture the stream holds, and the graph never suspends under it (one shared users count). Let-go is idempotent; it
  runs after `pause(); removeAttribute('src'); load()` (playback.ts:534-538) and removes a waiting listener
  (cue-clock.ts:308-312, :367-370). route() checks `held.has(h)` and `capturing` (:335), so a picture removed or a
  capture stopped while the graph wakes is never taken. Background slots are keyed `mediaId@startedAt#attempt`
  (BackgroundMedia.tsx:634), so replaced backgrounds get new elements and let go of the old ones.
- **No seek, pause or rate change.** StreamPictureClock writes nothing to the element apart from `muted` (tested with
  a recording element). The 8% stream sound correction (STREAM_SOUND_LIMITS, the sound page) and PICTURE_LIMITS (5%,
  a jump past 0.25 s) are unchanged. Both follow the engine's time, and both pages now run on the default device's
  clock.
- **Tests.** Only additions in all three test files (no removed or loosened line). S6 keeps its median rule and adds
  two strict bounds (each flash 1 s +/- 83 ms after the one before, and each beep within 83 ms of the half's median).
  The fix commit's one test edit (cue-clock.test.ts:562-566, `context.start()` moved after `take`) keeps the same
  expectations and matches the real wake: a resting graph is suspended and then resumed, so it runs only after the
  take. The unit red was seen (unit-003040: 12 failed / 58 passed, `StreamPictureClock is not a constructor`,
  `setPictureClock is not a function`).
- **L8's files untouched** (SlideView, SlideLayerView, Preloader, WarmUp, src/main/import/, display copies,
  transitions-running): the branch changes only picture-clock-pages.test.ts, program/main.tsx,
  cue-clock.ts/.test.ts, playback.ts/.test.ts and stream-lip-sync.spec.ts.
- **Commits:** Priyansh9121 noreply for author and committer, no Co-Authored-By line. No guide or CHANGELOG change.
  The proposed CHANGELOG line is plain (see S2 for one overclaim).

## MUST
**M1. An element taken once and played again after capturing stopped is never pulled: its picture stands still on
the stream page** (cue-clock.ts:303-314 with :306, :128-131; playback.ts:495, :537-538).
- Mechanism: createMediaElementSource is permanent. Chromium hands every new player of that element to the same
  node (HTMLMediaElement re-wraps the new player's audio source provider with the existing client), and the provider
  has dropped its own sink for good. The branch says so itself: "a taken sound cannot be given back; unpulled, its
  picture would stop".
- The gap: a playback's stop releases the 'stream' route, so the source is disconnected. On the element's next
  playback, `take()` routes it only `if (this.capturing)`. After capturing has stopped, nothing pulls the source, the
  media time stops, and playback.ts re-aims the picture by jumps every check (it judders at best).
- Elements that ARE replayed on the stream page:
  - DeckStep.tsx StepVideo: one `own` element across `[mediaId, attempt, startedAt, lateMs, loop, role]`
    (:337-371). The keys `clip:${index}:${clipId}` move between the playing slot and the waiting slot (:703-724), so
    Previous then Next replays the very element.
  - SlideView.tsx's video: one element across `[el.mediaId, attempt, tries, start]` (:886-910), for example a retry
    after a GPU process restart or a file landing.
- Failure scenario: the operator records (or goes live with) a deck whose click 2 has a clip, and the stream page
  takes it. He stops the recording; the preview, Video out (x30) or the window for Zoom stays on. He presses Previous
  and then Next. Click 2's clip stands still or judders in the preview, on Video out and in Zoom, while the hall plays
  it. It plays again only at the next Go Live or Record, where it is jumped into place on air.
- During capture, a smaller form of the same gap: if the graph rested between pictures (see S1), the replayed element
  is stalled until the device restarts.
- Fix: in `StreamPictureClock.take()`, an element that already has a source on this page (`sources.has(v)`) is
  engaged even when not capturing, with `awake: false` unless capturing. It is pulled like a picture taken before the
  capture stopped: zeros, then Chromium's stand-in after 30 s, which is within lead 2's condition 2. The graph is woken
  if it rests.
- Red first, a unit test: capturing on, take(v), let go, capturing off, take(v) again. Expect the route connected,
  `muted` false, data-cue-clock 'stream', the constant off, and a resting graph asked to resume.
- Worth one local Electron trial like exp-clock before the fix (a taken element, disconnected, given a new src and
  played, its media time over 5 s) to put a number on the freeze.

## SHOULD
**S1. During capture the graph rests and wakes between pictures** (cue-clock.ts:154-165 dropUser, :317-352 engage).
- What happens: when the last held picture stops before the next one starts (React runs cleanups before setups), the
  users count reaches 0, the graph suspends, and the next take wakes it (suspend + resume, then waits for 'running').
- Failure scenario: on air, slide A (video) -> slide B (no video) -> slide C (video). C's video first plays on the
  stand-in clock until the device restarts (on a slow PC, hundreds of ms), and is then switched mid-play. Each change
  stops and starts the picture page's audio device while live. S6 cannot see this: it plays one video for the whole
  recording.
- Fix: while capturing, StreamPictureClock holds one awake user of its own from its first take until
  setCapturing(false). New pictures are then routed at startPlayback, still paused or at rate 0, never mid-play, and
  M1's in-capture stall goes too.
- Unit test: capturing on, take v1, let go v1. Expect the context not suspended. Then take v2 and expect it routed at
  once.

**S2. Stream links on the stream's picture page are not covered** (render/LinkView.tsx:101 startLivePlayback,
render/live-playback.ts:59).
- The gap: a link's element plays muted with its sound track on the stand-in clock, the same as x86's videos, so on a
  busy Mac it can wander the same way.
- Fix: either hand LinkView's element to the page's picture clock (live-playback.ts asks the same provider; also
  update picture-clock-pages.test.ts's list), or write it down as a known gap. The proposed CHANGELOG line ("the
  stream's pictures keep in time") then needs "videos" instead.

**S3. The S6 red is not yet seen.** The new bounds' red rests on reading the kept x86 recording offline. The rule wants
it seen failing on CI's Mac for its reason (65782c5d7, the planned ask 1) before the green counts. See the CI section.

## nits
- cue-clock.ts:123: `splice(indexOf(holder), 1)` removes the LAST holder if indexOf were -1. It cannot be -1 today,
  but a guard (`if (i >= 0)`) costs nothing.
- cue-clock.ts:150, :156: `Math.max(0, ...)` silently hides a mis-count of `waking`. A count below zero is a bug worth
  seeing in a test, not clamping.
- cue-clock.ts:98-112: hold() reuses an existing route without checking that it is on the same graph. In production
  there is one graph per page; only tests inject several.
- The unit red only shows missing API ("not a constructor" / "not a function"). The shared-route promise (a cue's stop
  never unhooks the stream's hold) never failed against the base's real cueClock. Acceptable, but weak as evidence.
- Pre-existing, not this branch's file (stream-service.ts:1117-1118 with end() :1263, stopRecording() :1385): if the
  operator ends or stops in the 1 s while the worker restarts after a crash, `settleWorker()` returns early
  (`!this.worker`), so no contextChanged is sent. Both stream pages keep `capturing`/`soundInUse`, and so their output
  awake, until the next context change. This branch adds the picture page to that existing gap. A one-line
  `contextChanged()` when the worker is null would close it.

## What only CI (CI's Mac S6 runs) can judge
1. Red (ask 1, 65782c5d7 = the fade head + S6's bounds, os=macos repeat=1 keep=1): it must fail at "each flash a
   second after the one before" or "each beep within 83 ms of the half's median". A failure at the set-up proves
   nothing.
2. Green (ask 2, the head after M1, os=macos repeat=2 keep=1): both repeats must reach and pass every verdict with no
   retry (failOnFlakyTests), and the marker must read 'stream' while recording. a22-fade2 saw 3 of 4 phase1 tries fail
   at S6's set-up on the slow Mac VM (the precondition never held: 0.26-0.36 s apart for 20 s; too few flashes). The
   branch explains both (the constant; 8% on the sound page), but only these runs show whether the set-up now holds.
   If it fails before a verdict, run it again; it does not count as a proof.
3. Whether taking the picture mid-play at the recording's start steps it by tens of ms in the first half (the
   per-beep bound has about 20 ms of room over phase1's measured spread).
4. Windows two-core cost: while live, every stream picture's sound is pulled on the picture page's real-time audio
   thread. The Windows-only ask a22-x86sync-1125-004133-68652 (not read here) and, with the crossfade's combined ask,
   video-cue-cost.spec.ts.
5. Not CI at all (real halls; a soak only if the owner asks):
   - the default output device switching mid-stream (a Windows HDMI TV or projector switched off): the picture page
     now pauses with the sound page while the audio service moves the device;
   - many media element sources made on the stream page over a long service, and their release by garbage
     collection.

## Re-review: 18ef7b893 (red 47a10dddc, then the fix for M1 and S1), read-only

**Verdict: MERGE once CI's Mac S6 red and green are in. No MUST left.** The branch is still HELD under the owner's
QA23-FADE-8. Commits: Priyansh9121 noreply, no Co-Authored-By line. Only cue-clock.ts and cue-clock.test.ts changed,
so L8's files are still untouched.

**A correction to my M1.** The agent's local trial (N/logs/a22-x86sync/exp-replay/) shows the unpulled replay does not
stand still:
- unthrottled, 4.95 s of play in 5 s;
- throttled, 0.18 of real time (1.000 once pulled again).

That is about the pace of any muted picture on the stand-in, so at 95ac45329 the fault was off air (the preview, Video
out, Zoom), at that pace. I overrated it. The fix is still the right one.

**M1, fixed** (cue-clock.ts:318-330, :332-376, :382-392):
- **Re-played elements are routed whether or not the page captures.** `take()` engages an element with `capturing
  || sources.has(v)`, and `route()` checks the same thing.
- **Elements that wait across a stop stay waiting.** `rest()` keeps a picture with a source that is waiting for the
  graph, instead of letting it go.
- **The constant stays off when idle.** Not capturing, `awake = false`, and `addUser(silent, false)` runs before
  `wake()`. So `keepAwake` takes the constant off before the resume, and the output hears exact zeros until Chromium's
  30 s stand-in (lead 2's condition 2, QA22-CUE-2). A picture never taken is still not taken while not capturing
  (tested).
- **Nothing audible added.** The replay goes through the same `hold()` into the gain of nothing, and is unmuted only
  after the connect.
- **The DeckStep and SlideView cases are covered.** DeckStep's StepVideo (Previous then Next) and SlideView's
  retry/landing both replay through `startPlayback`, and so through `take()`; no per-component code is needed. The
  unit test plays one element three rounds while capturing and three more after the stop. Each round is pulled and
  let go, no new source is made, and the graph rests at the end. SlideView's retry takes the same path but has no test
  of its own (nit).

**S1, fixed** (cue-clock.ts:292-293, :303-315, :337-340):
- From its first picture while capturing, the clock holds one awake user, `kept`, which goes at `setCapturing(false)`.
  It goes after `rest()` has turned each picture's awake count off, so the graph rests once nothing else uses it.
- No graph is made during a slides-only live stream (none is made until a picture plays).
- Counts traced by hand (take, stop, replay, start again, let go): `users` and `waking` go back to 0.
- The clamps are gone, and the index guard is in.

**Tests:**
- Red 47a10dddc is test-only. unit-010357: 4 failed / 21 passed, each failure for its reason:
  - the graph suspended between pictures while capturing;
  - no resume for a replayed picture;
  - the deck clip left muted on its second round;
  - a suspend counted between pictures.
- One earlier expectation changed in the 40-cues test: the graph is now `running` while capturing, then `suspended`
  after `setCapturing(false)`. That is the new S1 rule, written in the red commit, and the check is stricter (both
  states asserted), not looser.
- The agent reports the whole suite whole2 on 18ef7b893 as ALL CLEAN (980 files / 8,020 tests). I did not run it.

**S2, left as a known gap: I agree, for this proof.** The reason given is not quite the real one: pulling a link's
sound changes its clock, not its speed. The real reasons to leave it:
- The stream's own sound never plays a link: neither program/sound.ts nor stream-sound has any link code. So the
  owner's QA23-FADE-8 question (the stream's picture against the stream's own sound) does not apply to links.
- A live player cannot seek or change speed. If a mid-play clock switch upsets it, its only way back is a re-join,
  which is a visible restart, so it would need its own red and Mac CI.
- live-playback.ts already limits drift: a link more than 0.5 s behind joins again.

Two asks:
- Record the gap in the report's open points (done in a22-x86sync.md) and keep links out of the CHANGELOG line. Say
  "videos", or keep "pictures" only if lead 2 reads it as covering background, slide and deck videos alone.
- Before x86's sound window ships, one Mac run of stream-link.spec.ts on this branch would show whether link pictures
  on the stream page now re-join on a busy Mac.

**Still only for CI:** the Mac red (a22-x86sync-1125-010934-5321, queued on 65782c5d7) and then the green, on
18ef7b893 now, both repeats with no retry. Everything else in the first section's list still applies.
