# a22-review-fadecopies: review of candidate 1 (page copies), s59-a22-fadecopies 52dd8728c over b11a95268

Reviewer: a22-review-fadecopies (read-only; git log/show/diff and file reads only; nothing run, built or sent).
Range: `git log b11a95268..52dd8728c` (13 commits: cf4dcc8e4 … 52dd8728c), `git diff b11a95268 52dd8728c`
(21 files, +1039/-3). Paths below are in app/ at 52dd8728c.

## Verdict: MERGE AFTER FIX (4 MUST items)

The design holds up. Deletion is narrow and safe, there is no DB change, and with no copy every page plays the original
as before. The hall never takes a copy. The paired-run gain is real. Four things still need fixing before merge:
- a broken copy can take a healthy video off the hall;
- rotated phone videos come out squashed;
- the timeline test does not pin start time or duration (the brief's own words: "must match exactly");
- errors can escape into Main's crash journal, every 2 s while idle.

All four are small.

---

## MUST

**M1. If a page copy fails to load on LIVE or the stream page, the video is taken off the hall too, and the original is never tried.**
- Where:
  - src/renderer/src/render/BackgroundMedia.tsx:158-163 (onError, then `tellCannotPlay`);
  - src/main/index.ts:9015-9046 (the cannotPlay handler: the sender is `'live'` or `'stream'`, then `engine.cannotPlay(mediaId, startedAt)` after 1 s, src/main/media/cannot-play.ts:86-111);
  - src/renderer/src/render/playback.ts:513-514 (one URL for the playback's life);
  - src/renderer/src/render/background-slots.ts:121-125 (a failed slot is tried again only after a file landing or a GPU restart).
- A media element error on LIVE or the stream page (anything except no-first-frame or slow-start) takes the video off **every** page: the background and its sound, the slide paused, the box off. It also tells the operator "could not play". Before this branch, LIVE and the stream played the same file as the hall, so such an error meant the file itself was bad. Now they can play a different file. If the copy fails for its own reasons, the hall's good original comes off mid-service, and that page never falls back to the original.
- Ways it can happen:
  - a stale ready map after a missing video is relinked to other bytes (media-store.ts:686-699 changes the sha, but the pages' ready map keyed by media id is not sent again), which gives a 404;
  - a copy file removed or locked on disk;
  - a copy Chromium cannot decode. It is never checked after FFmpeg exits 0: no `validate` is passed at page-copies.ts:223-228.
- These are rare, but the result is the worst one this feature can have, and it breaks "with no copy, the page plays the original".
- Fix (red first):
  - when a playback whose src is a page-copy URL errors before its first frame, load the original on that page and tell Main nothing;
  - only an error on the original goes to `tellCannotPlay`;
  - unit test in playback.test.ts / a BackgroundMedia test: a copy that errors leads to `mediaUrl(id)` and no `tellCannotPlay`; an original that errors still reports.
  - Optional: give saveCopy a `validate` (probe the finished file) so a bad copy is never published.

**M2. A rotated video (most phone videos: coded 1920×1080 with a 90° display matrix) gets a squashed copy.**
- Where: src/main/media/page-copies.ts:33-43 (the plan uses the coded width and height; `MediaInfo` has no rotation, src/main/convert/plan.ts:40-59) and :80-81 (`-vf scale=1280:720`).
- FFmpeg's CLI auto-rotates by default: it puts the turn before `-vf`, so `scale=1280:720` stretches a 1080×1920 upright picture to 16:9. It also drops the rotation from the output. The "landscape only" guard (:37) sees 1920×1080 and lets it through.
- Result: the hall shows the portrait original pillarboxed, while LIVE and the stream show it squashed full-frame. H.264/MP4 phone videos are imported as they are (PLAYER plays them), so they are in the library.
- The other planners already guard this: proxy-plan.ts:46-56 scales relative to `iw/ih` with `rotate=0`; combine-plan.ts:54 reads `rotation of … degrees`.
- Fix:
  - no plan for a video whose FFmpeg words carry a rotation other than 0. saveCopy's existing `inspect` hook gets FFmpeg's words and can return `false` (convert-service.ts:247-251, 1383-1388);
  - red test on a rotated placeholder (`-display_rotation 90` as an input option, or `-metadata:s:v:0 rotate=90` into MP4): no plan, or a copy that is not made.

**M3. The timeline test does not pin start time or duration, and its sources are not like real files.**
- Where: src/main/media/page-copies.test.ts:81-105 (`timeline()`) and :107-178.
- `timeline()` reads each file through `ffmpeg -i … showinfo` and `framemd5` **without `-copyts`**. FFmpeg's CLI subtracts each file's own start time, so a copy shifted as a whole against its source still passes.
- The container's duration is never compared. playback.ts places each element at `elapsed mod its own v.duration`. A copy even one frame longer or shorter would drift from the stream's sound by that amount on every loop of a looping background. The stream's sound plays the original on its own page; its picture plays the copy.
- Not covered:
  - the MP4 source is `-preset ultrafast`, which has no B-frames. Real camera H.264 has B-frames and an AAC priming edit list, the case where a start offset appears;
  - VP9 (libvpx-vp9 has its own defaults);
  - the 540p plan (only 720 runs, :159).
- Fix (test-only unless it goes red):
  - compare the exact `Duration: …, start: …` line of `ffmpeg -i` (or read both timelines with `-copyts`) between source and copy;
  - add an H.264 source with B-frames (`-preset veryfast` or `-bf 2`) and AAC, a VP9/Opus WebM, and both heights;
  - recommended: a source with a non-zero start (`-output_ts_offset 1.5`).
- Nothing in the current check is loosened.

**M4. Errors in PageCopies escape. Unlike its siblings, a failed delete aborts the purge.**
- Where:
  - src/main/media/page-copies.ts:137 and :146: `await rm(…, { force: true })` with no catch. Every sibling catches: display-copies.ts:575, sharpened.ts:538, blurred.ts:257.
  - removeDerived (src/main/library/media-removal.ts:62-70) is awaited inside `MediaRemoval.purge`'s loop (:690-695). One copy Windows refuses to delete (EBUSY or EPERM, for example from an antivirus scan) stops the purge of every later row in that start. The caller only warns (index.ts:3785-3790).
  - `void copies.start()` (index.ts:5572): if the start sweep's rm throws, the rejection is unhandled. Main's handler (index.ts:642-646) writes the crash journal and, if the owner turned it on, sends an automatic error report.
  - `step()` (page-copies.ts:204-247) has try/finally but no catch, and runs from `setInterval` with `void` (:198-200). Any throw (`mkdir` at :222 on an unwritable Media folder, a DB read in `candidates()`) becomes an unhandled rejection **every 2 s while idle**, each one a journal entry and a report.
- Fix:
  - add `.catch(() => undefined)` on both rm calls, as the siblings do;
  - wrap start's sweep and step's body in try/catch and log once; a step that failed marks that video as not to be tried again this run;
  - unit tests: a delete that fails (an injected rm, or a read-only folder on POSIX) is logged and the sweep goes on; a step whose mkdir fails rejects nothing.

---

## SHOULD

**S1. Copies are made that are never used: over-1080p sources and Edit Video renditions.**
- Where: index.ts:5541-5547 (candidates are the playlist rows' media ids); src/main/convert/proxy-showing.ts:50-60 and index.ts:2161 (the engine swaps the background's media id to the lighter playing copy's id, or to Edit Video's rendition).
- On a slow computer, a 4K video in a crossfading playlist always plays as its lighter copy. `mapped()` refuses to show the original while the copy is preparing. Yet page copies are made from the **4K original**, the heaviest decode Drashti does, and keyed to the original's id, so `pageCopyFor(proxyId)` never finds them.
- Result: idle CPU and disk spent for nothing, and no gain for those videos. The design asked for copies of "the resolved showing copy".
- Fix: map each candidate through what the engine plays (`proxyReadyFor`, `editedPlaying.renditionOf`), or at least skip sources that have a lighter copy.

**S2. "One thread" is not what the arguments do.**
- Where: page-copies.ts:93-94.
- `-threads 1` comes after the input, so it limits only the encoders. The decoder (frame threads) and the filters use every core.
- proxy-plan.ts:42 puts `-threads 1 -filter_threads 1` before `-i`; do the same.
- The commit message and a22-fadeprep.md ("one at a time in the background at one thread") should be corrected, or the arguments made to match them.

**S3. Backups carry the page copies.**
- Where: src/main/library/backup.ts:175-182 (`LEFT_OUT` has SHARPENED, BLURRED and DISPLAY, but not `page-copies`).
- Each crossfading video adds about 0.7× its size to every backup, and a half-written `.<id>.mp4` may be copied too.
- Fix: add `PAGE_COPIES_DIR`. They are made again after a restore.

**S4. The stream page preloads the original while its playback takes the copy.**
- Where: src/renderer/src/output/Preloader.tsx:74-90 (`PreloadVideo` uses `mediaUrl`). The Preloader is used by program/main.tsx:265.
- Cost: a 1080p decoder up to its first frame on the stream page, and the copy gets no warm start.
- Fix: on a page that set a height, preload `pageCopyFor(id) ?? mediaUrl(id)`.

**S5. Words: none yet.**
- No Media information… line, no guide text. The design promised "the copies' ipc and status for Media information…; the guides' lighter-copies words".
- These need a sentence each:
  - docs/admin-guide.md §33 (:826-830);
  - docs/operator-guide.md:606 (the freeze sentence, true now only until copies exist);
  - docs/manual/library.md (next to "Lighter playing copies", :239-250);
  - Media information… for a video.
- Plain draft: "On a computer with two cores, or without a graphics chip, Drashti makes smaller copies of the videos in playlists that crossfade, while it is idle: 720p for the stream and 540p for LIVE. The hall's screens always play the original. A showing uses a copy only if it is ready when the video starts. The copies use about two thirds of the video's size again on disk and are deleted with the video."

**S6. The sweep treats purged rows as still in the library.**
- Where: index.ts:5548-5553 (`SELECT sha256 FROM media WHERE sha256 IS NOT NULL`).
- `purge` sets `path = ''` **before** it deletes the files (media-removal.ts:690-695). After a crash between the two, or after a stay on an older version that deletes no page copies, that row's copies are never swept: the sha stays in the table forever as a missing row.
- Fix: count a sha as live only while some row with it has a file, `… AND path <> ''`. A deleted row that can still be undone keeps its path, so it keeps its copies.
- Move the query into a repo function with unit tests: an undoable deleted row keeps its copies, a purged row loses them, a missing (not purged) row keeps them.

**S7. Two sweep cases lack tests.**
- `MediaRemoval.purge` removes a purged video's page copies and only those: another video's copies and other files stay (media-removal.test.ts).
- The Trim cleanup's `derivativesIn` now lists `page-copies` (media-removal.ts:74), and a gone cut with only a page copy is cleaned.
- The unit tests in page-copies.test.ts:181-259 cover each name case well. These are the two integrations.

**S8. Quality on the weak stream (the owner's call).**
- Where: page-copies.ts:54-64.
- VP8 at 1500k with `-deadline realtime -cpu-used 8` is libvpx's fastest and lowest quality. The weak preset streams at 3000k (src/shared/stream.ts:62-73), so the stream now re-encodes a copy of lower quality than its own output.
- H.264 copies (crf 21, veryfast) are fine.
- Recommend a measured comparison on a moving placeholder, for example SSIM of the copy against the original scaled to 720p, or constrained quality (`-crf` with `-b:v` as the cap), before the owner decides.

**S9. Stopping at a show's start, on a Mac.**
- Where: convert-service.ts:741-742 (plain `kill()` unless `strictPriority`).
- SIGTERM makes FFmpeg finish its file. For an MP4 copy, `+faststart` rewrites the whole partial file just as the show starts, and then the file is deleted.
- Fix: stop page copies with SIGKILL (as strict jobs are), or drop `+faststart`. Windows (TerminateProcess) is unaffected.

**S10. A background page copy holds the one file worker.**
- Where: convert-service.ts:1158-1170 (user jobs go first only when the worker is free).
- An operator's Trim save, Combine videos… or an import's fit waits behind a long copy. On a two-core computer that can be many minutes.
- Fix: stop and requeue a background page copy when a non-background file job arrives.

**S11. "Idle" ignores an armed cue.**
- Where: index.ts:5540.
- A cue waiting for Go is not a layer, so copies are made while every page is warming its decoder for the cue. Add `&& !engine.current.videoCue`.

**S12. End to end, show which file each page plays.**
- Where: tests/e2e/video-cue-cost.spec.ts:281-305.
- In the cost spec, assert that the hall's videos play `drashti-media://media/…` and that the stream page's and LIVE's play `drashti-media://page/…/720` and `/540`. Then "the hall never gets a copy" is pinned on real windows, and the spec proves the setup it claims.
- Note, not a loosening: the cost spec now measures only the case with copies ready. The first show after an import, with no copies yet, still behaves like the control.

**S13. Variable frame rate, and no duration.**
- Unverified (nothing run): with `-fps_mode passthrough`, FFmpeg may give the encoder a time base taken from the guessed frame rate, which could round a variable-frame-rate source's times. Sources at risk: MediaRecorder WebM, phone videos. Add a VFR placeholder to M3's test, and consider `-enc_time_base demux`.
- A source FFmpeg gives no duration has `lengthMs: 0` (page-copies.ts:225), so its time limit is 5 minutes (convert-service.ts:80) and a long copy is always killed. Skip such sources: their duration cannot be checked anyway.

---

## nit

- page-copies.ts:188-195: start() reads the folder again for each sha. Read it once.
- page-copies.ts:220-221: the copy's name is built from the DB's sha without checking it. The siblings check (display-copies.ts:569). Filter candidates with `/^[a-f0-9]{64}$/`. No path is ever outside the folder then, and every copy made is one the sweep can read.
- page-copies.ts:229-239 with convert-service.ts:1597: if the copy's name is ever taken, the file is saved under a free name. That file is never read, never swept and never removed. Delete it there, or refuse to publish.
- The convert service logs a page copy as "A video's part was saved as an MP4" (and "…paused for the show"), WebM included. The log words are wrong.
- operator/main.tsx:23: LIVE is fixed at 540. On a HiDPI operator window LIVE can draw more than 540 device pixels; the design said its drawn size × device pixel ratio.
- operator/main.tsx:24 and program/main.tsx:285: `void …pageCopies().then(…)` has no catch.
- A unit test that a copy coming ready after a playback started leaves its src unchanged (no switch mid-showing). Obvious from playback.ts:513-523, but pinned is better.
- "Keyframes … nowhere else" is shown only on testsrc2, which has no scene cuts. libvpx may add keyframes at real cuts. That is harmless, but the claim should say so.
- The 2 s look runs `crossfadeMediaIds()` (a JSON read of every playlist item's settings) and `media.about` for each candidate, forever while idle, even when everything is made. It is cheap but constant on a two-core computer. Look again only after a playlist or library change.

---

## What was checked and holds

1. **Data safety.**
   - What can be deleted:
     - the sweep and `removePageCopiesOf` touch only regular files named exactly `^[a-f0-9]{64}-(720|540)p\.(webm|mp4)$` (page-copies.ts:101) inside `Media/page-copies`;
     - symbolic links and folders are not `isFile()`;
     - no original, no other derived file, nothing outside the folder;
     - the unit tests cover strangers, `.part`, other heights and containers, upper-case or short hashes, a folder, and a same-named file outside.
   - Names are the source bytes' sha256 plus a height. No media id is used, so ids cannot collide, and a source whose bytes change is never served an old copy: the protocol looks up the row's current sha (media-protocol.ts:338-357).
   - Races and half files:
     - the sweep runs once at start, before the 2 s timer;
     - a copy is published by rename only after FFmpeg ends 0;
     - a crash leaves only `.<uuid>.mp4`, which leftovers removes at the next start (convert-service.ts:1419, index.ts:5408-5413);
     - quitting removes it (convert-service.ts:1640-1646).
   - **There is no DB change and no migration.** An older Drashti ignores the folder (but see S3 and S6).
2. **Timeline and sound.**
   - `-copyts`, `-fps_mode passthrough`, `-force_key_frames source` with the encoder's own keyframes off (`-g`/`-keyint_min` 100000, `-sc_threshold 0` for x264), and `-c:a copy` of every sound track: the right recipe.
   - The test pins, relative to each file's start: frame times 90/90, keyframe times and sound packet hashes, for VP8 WebM and B-frame-less H.264 MP4 at 720p (gaps in M3, S13).
   - FFmpeg 9.0.2 has every option used.
3. **No copy, no change. No switch mid-showing.**
   - `pageCopyFor` returns null unless the page set a height, the copy is ready, and it is a first try. Then playback.ts:513-514 is exactly `mediaUrl(mediaId, attempt)` as before.
   - The URL is chosen once per playback.
   - A copy cannot become ready mid-showing: it is made only with nothing up, and published in the same turn as the last activity check (convert-service.ts:1600-1603).
   - SlideView, DeckStep, MediaPicker, Edit Video, the markers dialog and the Preloader still build `mediaUrl` (see S4).
   - **The hall never gets a copy:**
     - only operator/main.tsx:23 and program/main.tsx:73 set a height, and every other page keeps null: output (HallScene), node (ControllerView), stage display, the web remote and the viewer;
     - the stream page sets one only below 1080p, so the good and several-platforms presets play originals;
     - video out and the window for Zoom take the stream page's own frames at its size.
4. **Cost.**
   - Made only on a slow computer (index.ts:5520-5530), only while idle (nothing up, not on air or recording, plus ConvertService's show gate), one job at a time, at the lowest priority.
   - Killed as a show starts (index.ts:5611-5620) and started again from the beginning afterwards.
   - Free space: the source's size plus 2 GB is checked before; under 2 GB while it runs stops it, and it is not tried again this run.
   - Gaps: S1, S2, S9, S10, S11.
5. **Words.** None were added, so none are wrong. Every guide sentence still holds as written. The missing ones are in S5.
6. **Tests.**
   - Each red commit has no-op bodies and failed for its reason: cf4dcc8e4 7 failed, 088082a25 4, 5073356cb/2d7098d84 1, 136828252 4, aed22a520 1.
   - Between each red and the final head the tests changed only by lint-driven constants (VIDEO_1080 / TALL_VIDEO). **Nothing is loosened.**
   - The cost spec's checks are untouched: only a precondition was added.
   - Every sweep case has a unit test, except the two integrations in S7.

---

# Round 2: s59-a22-fadecopies c4e552c15 (15c6ae092 + option B's test switch), over 52dd8728c

Read-only, as before. I read `git diff 52dd8728c 15c6ae092` (19 commits) and `git diff 15c6ae092 c4e552c15` (3 commits).
I also read a22-fadeprep.md's "a22-review-fadecopies … answered" and "S8 measured" sections.

## Verdict (round 2): MERGE AFTER FIX, 1 MUST (words, or the code that makes them true)

M1-M4 are fixed, and lead 2's four hardest points hold except one: a page copy can still run while a cue is armed.
The new admin-guide paragraph promises four things the code does not do in every case. That is the one MUST.

The Windows ask a22-fadeprep-1125-162314-66474 is judged in its own part below.

## Lead 2's hardest points

**M1: a failing copy never reaches Main's cannot-play. HOLDS.**
- The background video's path:
  - render/playback.ts:286-300: an `error` while `onCopy` loads `mediaUrl(mediaId, attempt)` on the same element, re-arms `loadedmetadata`, and returns before `onError`.
  - render/page-copy.ts:25-36: `pageCopyFailed`; that page then plays that video's original for the rest of the run.
  - Only an error on the original reaches `onError` and then `tellCannotPlay`. The red (f604a38f2) pins all three: the copy failing is not said, the original is loaded, and the original failing is said.
- The other routes from BackgroundMedia to Main, checked:
  - `cuePresentation` fails only on a VideoFrame read, never on an element error (render/cue-presentation.ts:25-41);
  - `watchStart`'s stalled or slow verdicts from LIVE or the stream are log-only in Main (index.ts:9033-9038);
  - `tellNoPicture` is for a 0×0 picture, and a copy is always VP8 or H.264, so it decodes wherever its source did.
- A failed preload of a copy (Preloader.tsx `PreloadVideo`) only marks itself failed; then the playback falls back.
- Extra: every copy is now read back before it is published (`validate`: its size, its source's length within 50 ms, its sound), so a bad copy rarely exists at all.

**M4 and the sweep: still only copies deleted; the catches hide one fault.**
- Deletion is unchanged in kind:
  - `sweepPageCopies` and `removePageCopiesOf` still take only `NAME`-matched regular files in `Media/page-copies`;
  - the new `remove` is `rm(force)` by default, injectable only for tests (page-copies.ts:204, 245-272);
  - the convert service deletes only the page copy's own temporary file (a stop to give way, a failed check);
  - `inspect` returning false happens before any file is made.
- S6 (`MediaRepo.liveSha256s`, `path <> ''`) is safe:
  - the only writers of `path = ''` are the purge, which deletes the file next, and TM-7's mark, which runs after the start sweep. media-store.ts:614's placeholder row never has copies;
  - a row that is deleted but can still be undone, or missing, keeps its path, so it keeps its copies.
- A copy the purge could not delete is now swept at the next start, consistently.
- The fault the catches hide (R2-S1):
  - if `start()` fails (only `liveShas()` can throw now), the catch says "none are used until then" (page-copies.ts:334-338) but still starts the 2 s timer (:340);
  - each step then makes again the copies already on disk. Because the name is taken, the publish uses a free name (`<sha>-720p (2).webm`, convert-service.ts:1597, trim.ts:170-182);
  - such a file matches `NAME` never: it is never read, never swept, never removed with its source. A disk leak inside the copies' own folder.
  - Fix: when the start's look fails, make nothing this run. Better still, a page copy whose name is taken at publish is discarded, not given a free name (a `beforePublish` that throws when `dest !== job.dest`).
- Not a hidden fault, but a silent one (nit): a copy the sweep could not delete is left without a log line, so a permanent failure stays silent for ever.

**S1: copies come from the played version. HOLDS, and the cache key follows the bytes copied.**
- `pageCopySource` (page-copies.ts:192-202) applies `videoEdits.read(listed).readyMediaId`, then `proxyReadyFor(that).mediaId`. That is the order the engine uses:
  - Edit Video's version first: engine/video-edit-ready.ts:58-80;
  - then its lighter copy: convert/proxy-showing.ts:50-60;
  - none while either is preparing, as the engine refuses then.
- The candidate is `{ mediaId: shown, sha256: row(shown).sha256, path: row(shown).path }` (index.ts:5551-5566):
  - the copy is made from the shown row's file and named by the shown row's own sha;
  - Edit Video copies and lighter copies are media rows of their own, registered by hashing their bytes (proxy-service.ts:306-309);
  - the protocol looks up the shown id's current sha (media-protocol.ts:338-357), and BackgroundMedia's `layer.mediaId` is that shown id, so the ready list, the file name and the served bytes agree.
- nit: `read()` can give a `readyMediaId` while its state is `failed`. The engine refuses that showing, but a copy is still made of it.

**S9-S11: no copying during a show, an armed cue or an operator's save.**
- **During a show: HOLDS.**
  - Copies start only while idle;
  - a running one is killed outright as anything goes up: index.ts:5635, then `activityChanged`, then SIGKILL by `stopAtOnce` (convert-service.ts:746-748);
  - a stopped one waits in the queue on the show gate.
  - The red (3d2de0eb0) shows the MP4 index is no longer written at the stop.
- **During an operator's save or an import's file: HOLDS** for file jobs. `giveWayTo` (convert-service.ts:1160-1168) runs from `saveCopy` and `fit`, and a waiting page copy loses to any non-background file in `nextFile`.
  - **Not** for an import's conversion: a file Drashti cannot play, queued in `jobs`. While a file job runs, `watch()` starts no conversion (convert-service.ts:762-777), so such an import waits behind a page copy, which can take minutes. The guide says "an import goes first" (R2-M1 b).
- **During an armed cue: does NOT hold.** `pageCopiesMayWork` (index.ts:5548) is read only when PageCopies' step **starts** a copy. After that, the convert service's gate is `busy()` (stream, recording) and `showBusy()`, which is `!nothingUp(layers)` (index.ts:5428). Arming a cue sets `state.videoCue` only (engine/reducer.ts:60-61), not a layer.
  1. A copy running when the operator arms a cue with nothing up runs on through the whole wait. index.ts:5635 calls `activityChanged` only when layers are up.
  2. A copy stopped by a show and waiting in the queue starts again as soon as the show ends, even if a cue is already armed: `nextFile`'s `waitFor(true)` does not know cues.
  - Either way it is SIGKILLed at Go, so this is one low-priority FFmpeg thread beside every page's warm decoders, not a broken Go. But the item was reported done, and the guide promises it.
  - Fix: add the armed cue to the page copy's gate in the convert service (a `CopyOptions` field read by `waitFor`, or `showBusy` with `|| !!engine.current.videoCue` for jobs that wait for the show), and call `conversions.activityChanged()` when a cue is armed. Red first, with a running copy and a queued one.

## MUST (round 2)

**R2-M1. The admin guide's new paragraph (docs/admin-guide.md:832) promises four things that are not true in every case.** Make each one true, or say it truly. Code fixes are recommended for (a) and (b).
- **(a) "while … no cue waits".** A running or requeued copy runs through an armed cue (above). Fix the gate as above, or write "and starts none while a cue waits".
- **(b) "An operator's Trim save or an import goes first".** An import's conversion waits behind a running page copy. Either let a running page copy give way to a conversion that is ready to run (as `giveWayTo` does for files), or write "an operator's Trim save or an import's resizing".
- **(c) "at twice that preset's bitrate so the stream's picture stays as good".** a22-fadeprep's own measure shows the weak stream from a copy 0.8 dB (VP8) to 1.1 dB (H.264) lower, SSIM 0.003 lower. That is "nearly as good", and the owner has not decided yet. Say what was measured, or leave quality out until he decides.
- **(d) "Media information… says which copies a video has".** For an Edit Video version or a lighter copy it says nothing: the dialog asks the ready list by the library's id (MediaInfoDialog.tsx:69), but since S1 the list is keyed by the id the engine plays. Look the copies up by the played id (pageCopySource) for the dialog, or say "for a video without edits or a lighter copy".
- Smaller, same paragraph: "a 720p copy for the stream when its preset is below 1080p" reads as if the copy is made only then. It is made whatever the preset (page-copies.ts heights) and used only then. About 47 MB a minute go to a copy that a 1080p stream never takes. Say so, or make the 720p copy only while a preset below 1080p is chosen.

## SHOULD (round 2)

- **R2-S1:** a failed start leaks free-named copies (above).
- **R2-S2: still open from round 1, marked "not taken":**
  - **S7:** MediaRemoval.purge's own test with page copies, and the Trim cleanup's `derivativesIn` with a page copy;
  - **S13:** a source with no duration gets `lengthMs: 0`, so a 5-minute limit kills every long copy each run. Its length cannot be checked either, since `pageCopyCheck` skips the length when the source has none. Skip such sources. Variable frame rate is still untested.
  - Both are cheap.

## nit (round 2)

- **Option B** (`pageCopyHeightsFor`): with `live-only`, a 720p copy already on disk from an earlier run in the same data folder is still read at start and offered to the stream page, since `ready()` and `relativePath` are not limited to the heights. The cost spec's fresh data folders hide this; filter both by `heights` so the switch measures what it says.
- **S10's test** (convert.test.ts, new case) asserts the operator's save finishes within 4,000 ms of being asked, beside a `-re` FFmpeg. That is a timing bound on whichever runner runs it; watch it on Windows.
- **S9:** stops for low disk space (`'space'`), `cancelFile` and quitting still send a plain SIGTERM. On a Mac an MP4 copy then still rewrites its index, on a nearly full disk too. Use `stopAtOnce` for those as well.
- **S8's table** measures VP8 copies of a VP8 source and a VP9 copy of a VP9 source, not the VP8 copy of a VP9 source that is now made. Probably the same; one row would show it.

## Option B's switch (15c6ae092..c4e552c15)

- **A packaged Drashti ignores it.**
  - It is read by `sw('DRASHTI_TEST_PAGE_COPIES')` (index.ts, the `heights` line), from switches.ts;
  - `switchesFor(packaged)` returns undefined for any name outside `ADMIN_SWITCHES`, and `DRASHTI_TEST_*` is in neither that list nor the performance check's (switches.ts:17-27, 31-34, 56-64);
  - so packaged it is always `pageCopyHeightsFor(undefined)`, which is `[720, 540]`.
- **Without the switch nothing changes.** `pageCopyHeightsFor` gives `PAGE_COPY_HEIGHTS` for undefined, '' and anything but `live-only`, and the step's loop over `this.deps.heights ?? PAGE_COPY_HEIGHTS` is the same loop. The unit test pins undefined, '', 'live-only' and another value.
- The cost spec chooses the switch by a constant (`PAGE_COPIES = 'both'`). In option B's mode it waits only for 540p copies and pins the stream page to originals. Nothing is loosened in 'both'.
- The README row is plain and true. See the nit above for a leftover 720p copy.

## Checked and fixed (round 2)

- **M2:** `pageCopyInspect` refuses any rotation other than 0 from the worker's own read of the source. The red uses a real `-display_rotation 90` placeholder, and the upright one still gets its copy.
- **M3:** timelines read with `-copyts`, plus FFmpeg's exact `Duration:` and `start:`, for VP8, VP9, H.264 without and with B-frames (AAC), and H.264 and VP8 starting 1.5 s in, each at 720p and 540p (12 cases, within the 20 s test limit). Nothing in the old checks is loosened.
- **S2:** `-threads 1 -filter_threads 1` before `-i`, and `0:V:0`.
- **S3:** backups leave out `page-copies`.
- **S4:** the Preloader warms the copy the background playback will take; the hall and slide videos keep the original.
- **S6:** as above.
- **S12:** the cost spec pins the hall to originals, LIVE to a 540p copy and the stream page to 720p copies.
- **S5:** the operator-guide and manual sentences are true.
- **Tests:** each red came before its fix, and the earlier tests are unchanged apart from added cases.

## Windows ask a22-fadeprep-1125-162314-66474 (15c6ae092; run 45553277175)

**Result: GREEN (in at 17:03).**
- Every job passed:
  - Ubuntu typecheck, lint and units;
  - the secret scan;
  - Windows "End-to-end and installers", 05:36 to 06:02 UTC.
- The ask ran `REPEAT: 2`:
  - the 11 unit files passed 123/123 in both runs;
  - Playwright passed **102/102** (51 tests × 2) with **no retry and no flaky**: every line is `ok`, and both cost-spec runs passed on their first try (1.8 m each).
- No crash files.
- The runner was **AMD EPYC 9V74**, 4 logical processors, software drawing. That is neither the fast 9V45 nor the slow 7763 of the paired runs.

**What it shows**, from the two S5_COST records (log saved in my scratchpad; crossfade rounds only):

| | try 1 | try 2 | candidate 1 at 1.5 Mbps, 9V45 (paired, 14847) | control, 9V45 (14866) |
|---|---|---|---|---|
| picture freezes in a fade | 0 | 0 | 0 | 0 |
| stream's blended frames | 85 | 133 | 126 | 0 |
| black frames | 0 | 0 | | |
| stream page p95 (ms) per round | 33 / 33 / 33 | 33 / 33 / 33 | 33 / 33 / 33 | 67 / 67 / 100 |
| hall / LIVE p95 (ms) | 31 / 31 | 31 / 31 | 31 / 31 | 31 / 31 |
| encoder drops per crossfade round | 103 / 54 / 75 | 142 / 114 / 117 | 9 / 0 / 7 | 111 / 139 / 103 |
| sound page gains per fade (S7, at least 10) | 41 / 40 / 37 (largest gap 176 ms) | 41 / 39 / 41 | 40 / 38 / 39 | 28 / 16 / 20 |
| copies made (S5_COPIES, 2 videos of 8 s) | 14.2 s | 14.1 s | | |

- The new checks held on real windows. S12 is the cost spec's own assertion, and it passed in both tries: the hall plays every original, LIVE a 540p copy, and the stream page the 720p copies.
- These specs passed beside the copies, both times: M1's neighbours (`video-error-comes-off`, `video-no-picture`, `background-handover`), the cue specs (`video-cue-crossfade` including "a cue held over half a minute still starts within one frame of Go"), Edit Video, Combine videos, backup, Media information, and the stream specs.
- The units ran on Windows too, not skipped:
  - all 12 M3 timeline cases. The slowest was `vp9.webm at 540p` at 10.2 s, then 6.3 s, against vitest's 20 s limit (vitest.config.ts:19);
  - the S9/S10 case, at 14.8 s in both runs.

**What it does not show (not a reason to hold the merge, but it is the owner's evidence):**
- **Encoder drops.** Through a crossfade the stream's encoder dropped 54-142 frames a round here, against 9 / 0 / 7 for the 1.5 Mbps copies on the paired fast runner. There is no control on this 9V74 runner, so this run cannot say whether the 6 Mbps copy costs the stream page more decoding or this processor is simply slower. What it does say:
  - pictures, blend and S7 all pass;
  - try 1's encoder drops are below the 9V45 control's in every round; try 2's are about level with it (142 / 114 / 117 against 111 / 139 / 103).
- **The slow 7763 at 6 Mbps** (where the freezes were) has not been run.
- Before the owner chooses between 6 Mbps, option B and 1.5 Mbps, recommend one paired ask on each runner kind: the cost spec alone, c4e552c15 as built against `PAGE_COPIES = 'live-only'`.
- nit: give the timeline tests an explicit time limit (as convert.test.ts gives its FFmpeg cases, 120 s), since `vp9.webm at 540p` used half of the 20 s default on this runner.

## Round 2, in one line
MERGE AFTER FIX: one MUST. R2-M1: the admin guide's crossfade-copies paragraph must say only what is true (an armed cue, an import's conversion, the measured quality, Media information for edited or lighter-copied videos). Making (a) and (b) true in code is recommended. M1-M4, S1-S6, S9 (at a show's start), S10 (file jobs) and S12 hold; S11 holds only for starting a copy. Option B's switch is ignored by a packaged Drashti, and without it nothing changes. Windows CI is green: 102/102 with no retry, 123/123 units twice.
