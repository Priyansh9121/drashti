# alpha.24 joined-tree full run 2, Fri 27 Nov 2026 from 18:48 AEDT

- **Tree:** local phase1 **9ad4a85ca95aa94a01665de9e52bf7b2276a6840** (9ad4a85ca, the bgblack merge), fast-forwarded into
  N/wt/lead-a24join (branch s59-lead-a24join, clean; 229 commits over run 1's 52a21fbfa; no new commit). Since run 1 it
  joins clearroom, uitop, uilook, uihelp, helpmenu, accessline, livesay, edsmall, oopsfix, qtargets, hunt3fix, signing
  (x2), hdrwrap and bgblack. With uilook in, the Depth look is the one the specs draw in.
- **Two trees (the lead's changes, ~19:5x and ~20:4x):** the **Windows part ran on 9ad4a85ca**; the **Mac part runs on
  a78d5197c** (a78d5197c8fbc091836fc5322e6fc515a6667b59 = 9ad4a85ca + 14d2a3122 the a24docs pass 0e0f96775,
  1581efc6f copylook de5fa26dc, dd6aa04c7 screensaid 595a952b6, a78d5197c goearly b02376d32: the cue's Go check
  scheduled up to 25 ms early, then waiting on the engine clock). First the lead said dd6aa04c7 (merge-checks ALL CLEAN),
  then a78d5197c so the Mac cue specs see goearly. N/wt/lead-a24join is fast-forwarded to it just before the Mac lines
  go in at 21:30.
  - Files that differ between the two trees (39; `git diff --name-status 9ad4a85ca a78d5197c`):
    - docs (15, M): README.md, docs/admin-guide.md, docs/api.md, docs/design.md, docs/folder-layout.md, docs/history.md,
      docs/manual/keys.md, docs/manual/live.md, docs/manual/playlists.md, docs/manual/screens.md, docs/manual/sharing.md,
      docs/operator-guide.md, docs/parallel-run.md, docs/running-a-show.md, docs/setup-day.md
    - app code (M): src/main/index.ts, src/renderer/src/operator/App.tsx, src/renderer/src/operator/StatusBar.tsx,
      src/renderer/src/operator/live-stand.ts, src/renderer/src/screens/ScreensSaid.tsx,
      src/renderer/src/simple/SimpleApp.tsx, src/renderer/src/styles/look-depth.css, src/renderer/src/ui/motion.ts,
      src/shared/panel-help.ts, src/shared/screens.ts, src/shared/window-keys.ts; goearly's
      src/renderer/src/render/playback.ts, src/renderer/src/render/schedule-go-check.ts
    - unit tests: A src/main/copy-look-styles.test.ts, A src/renderer/src/ui/copy-look.test.ts,
      A src/shared/screens-said.test.ts, M src/renderer/src/operator/live-stand.test.ts; goearly's
      M src/renderer/src/render/playback.test.ts, M src/renderer/src/render/schedule-go-check.test.ts
    - e2e: A tests/e2e/screens-said-still.spec.ts (new: 375 specs at a78d5197c), M tests/e2e/helpers.ts,
      M tests/e2e/motion.spec.ts, M tests/e2e/screens-set-themselves.spec.ts, M tests/e2e/stage-switch.spec.ts
  - So goearly's Go timing (under video-cue-crossfade :306, Windows' one flaky), screens-said-still and the changed motion, screens-set-themselves and stage-switch specs (and the helpers.ts
    change under every spec) run in this run on the Mac only; this run's Windows part did not see them.
- **What runs:** every spec in tests/e2e, repeat 1, through N/bin/ci-ask (who=lead): **374** at 9ad4a85ca on Windows,
  **375** at a78d5197c on the Mac (+ screens-said-still). Run 1 had 368.
  - New since run 1 (6): help-menu, help-switch, help-targets, live-once, look-depth, playlist-head. notices,
    sabha-flow-drop, keys-platform, simple-first-run and access-stop were already in run 1's 368; none were removed.
  - Windows: 6 asks of 62 specs (alphabetical, byte order), plus caption-ai-chain + caption-ai-real on their own ask (the
    fetch step and DRASHTI_E2E_REAL_CAPTIONS), plus the unit-only ask of the same 28 platform/FFmpeg files as run 1
    (the same grep gives the same 28 at 9ad4a85ca: no new self-skipping unit file).
  - Mac (on a78d5197c): 5 lines of 74-75 specs plus the caption pair as the 4th of 6 lines (it is short and frees a lane), appended to N/ci/macq-a24.txt from 21:30 AEDT, one
    line at a time and only when no other line is waiting and a lane stays free after it (N/logs/lead/a24-run2/mac-feed.sh, its log
    mac-feed.log), so lead 2's piece lines never queue behind them (a22-saidwords' line 105 went in at 21:36, taken at once).
  - The spec lists are in N/logs/lead/a24-run2/ (win-0..5, mac-0..4, all-specs.txt, first-units.txt).
- **Watched:** appearance-drawing.spec.ts:279 "Nature" (a known 22-minute main-process hang, base flake candidate).

## Every ask (e2e counts from the job logs: passed / failed / flaky / skipped)

| # | ask id | run | specs | result | p / f / fl / s |
|---|---|---|---|---|---|
| W1 | lead-1127-184817-49947 | 45961008761 | 62: a11y-display .. deck-split-edge | success (19:45) | 240 / 0 / 0 / 1 (audience-pixels) |
| W2 | lead-1127-184818-49958 | 45961035365 | 62: deck-static-no-converter .. kirtan-bundles | success (19:38) | 210 / 0 / 0 / 0 |
| W3 | lead-1127-184819-50046 | 45961060692 | 62: kirtans .. parity | success (19:27) | 199 / 0 / 0 / 0 |
| W4 | lead-1127-184820-50088 | 45961172492 | 62: pdf-clip-mask .. repeat-slides | success (19:32) | 242 / 0 / 0 / 0 |
| W5 | lead-1127-184821-50111 | 45961199634 | 62: report-problem .. stage-message | success (19:29) | 201 / 0 / 0 / 44 (screenshots 43, screens-set-themselves 1) |
| W6 | lead-1127-184822-50133 | 45961227516 | 62: stage-preview-live .. zoom-window | **failure** (19:34) | 196 / 0 / **1** / 1 (video-cue-crossfade :311, parked) |
| W7 | lead-1127-184823-50154 | 45961256644 | caption-ai-chain, caption-ai-real | success (19:1x) | 3 / 0 / 0 / 0 (Gujarati and Hindi first try) |
| WU | lead-1127-184824-50171 | 45961286428 | unit only: 28 platform/FFmpeg files | success (19:1x) | unit files 27 passed / 1 skipped; tests 228 passed / 0 failed / 13 skipped |
| M1 | lead-1127-213123-69450 | 45982884221 | 75: a11y-display .. editor-design-motion (a78d5197c) | **failure** (22:55) | 270 / **1** / 0 / 1 (audience-pixels) |
| M2 | lead-1127-213323-70353 | 45983142664 | 75: editor-disk-and-menu .. media (a78d5197c) | success (22:38) | 256 / 0 / 0 / 0 |
| M3 | lead-1127-213524-70760 | 45983428742 | 75: menus .. playlist-rows (a78d5197c) | success (22:58) | 281 / 0 / 0 / 0 |
| M4 | lead-1127-221626-81068 | 45989189157 | caption-ai-chain, caption-ai-real (a78d5197c) | **failure** (22:37) | 2 / **1** / 0 / 0 (Gujarati failed both tries; chain and Hindi passed) |
| M5 | lead-1127-225028-87915 | 45993762123 | 74: playlist-shuffle .. sound-everything (a78d5197c) | success (00:1x Sat) | 262 / 0 / 0 / 45 (screenshots 43, priority 1, screens-set-themselves 1) |
| M6 | lead-1127-225628-89968 | 45994656841 | 74: sound-levels .. zoom-window (a78d5197c) | **failure** (00:2x Sat) | 224 / 0 / **2** / 1 (video-cue-crossfade :311) |

- **Windows totals (done 19:45): 1291 passed / 0 failed / 1 flaky** (46 skipped: screenshots 43, screens-set-themselves 1,
  audience-pixels 1, crossfade :311 1, the same kinds as run 1). Run 1 on 52a21fbfa: 1266 / 0 / 0 (46 skipped).
  Every Windows ask's job log lists all its asked spec files. Unit-only: 228 passed / 0 failed / 13 skipped.
- **Watched test:** appearance-drawing.spec.ts:279 "Nature" passed first try on Windows (W1, 20.2 s); no hang.
- **Mac totals (done 00:2x Sat, a78d5197c): 1295 passed / 2 failed / 2 flaky** (47 skipped, the same kinds as run 1).
  Run 1 on 52a21fbfa: 1263 / 0 / 2. Every Mac job log lists all its asked spec files.
  - Failed: deck-cover-pipelines.spec.ts:144 (M1, deterministic, new since run 1) and caption-ai-real.spec.ts:83
    Gujarati (M4, flaky in run 1).
  - Flaky: video-cue-crossfade.spec.ts:306 and source-preparation-responsiveness.spec.ts:101 (both M6).
- **Watched test:** appearance-drawing.spec.ts:279 "Nature" passed on the Mac too (M1, first try, 26.7 s); no hang in either system.
- Ubuntu job (every ask): Windows asks 1157 unit files (1155 passed, 2 skipped), 9,840 tests (9,808 passed, 32 skipped);
  Mac asks (a78d5197c) 1160 files (1158 passed, 2 skipped), 9,868 tests (9,836 passed, 32 skipped).

## Triage (every failed or flaky test)

| spec:line | os | kind | error | on run 1's tree (52a21fbfa)? | reading of the logs |
|---|---|---|---|---|---|
| video-cue-crossfade.spec.ts:306 ("A cue held over half a minute still starts within one frame of Go") | Windows (W6, job 140384601267) | flaky (retry #1 passed, 43.9 s) | `starts within one 30 fps frame of Go`: `expect(start - bg.seek.at).toBeLessThanOrEqual(33.33)`, received **38.83** (spec :258). From the kept report's s5-motion-observers: the failing page is **LIVE** (start +38.83 ms: first moving frame displayed +71.8 at media 1.033); the hall +23.73 and the stream +52.83 (limit 66.7) were inside. | Passed there (run 1 W6 and Mac M5). Seen before in the base: Windows a22-cue-1124-144129-21154 (592d6ad3, 24 Nov, 1 flaky); Mac lead-1126-232511-57512 (7c79af67, 26 Nov, before uilook: 3 failures), a22-cuelive runs, and the control a22-bgctl-1127-174414-94594 on phase1 32cea1a9b (1 flaky). The bgblack board line (18:41) names it the BASE's late Go (goearly's job); report a24-bgblack-crossfade303.md. | Not the bgblack kind with a held operator window: here LIVE's catch-up rate (1.033) was set at Go+17 ms, the hall's rate 1 at +15, no block over 36 ms on LIVE near Go (36 ms lag at -108), main-lag empty. LIVE showed the same media frame (1.033) one 60 Hz display frame (15 ms) after the hall (+71.8 vs +56.7; frame callbacks +73.5 vs +67.5), so LIVE missed one compositor frame. That one missed frame plus the +17 ms Go check puts it 5.5 ms over. No joined piece is indicated by the logs (the same flake predates uilook and bgblack); whether the Depth look's operator-window drawing makes a missed frame likelier on CI's Windows is not shown by one sighting. |
| caption-ai-real.spec.ts:83 (Gujarati) | Mac (M4, run 45989189157, job 140477085111; a78d5197c) | **failed** (both tries; Hindi and caption-ai-chain passed in the same job) | Try 1: `listening a second before the first sound`: `expect(listeningAt + 1000).toBeLessThan(soundAskedAt + first.speechStartMs)`, received 1795779129674, expected < 1795779127023 (route-c-in-app.ts:377): Route C said Listening **16,791 ms** after the sound began, 1.65 s after the first speech (at 15.1 s). Retry #1: `gu-01-f on the hall: within the live limit`: **3839** > 3000 (route-c-in-app.ts:549), listening after 11,384 ms; app log "Speech: 6 phrases, 2.8 s behind." | Run 1 (52a21fbfa, M6): **flaky** there (try 1 3008 > 3000 at :549, retry passed); its listening came after 4,146 and 4,785 ms. Windows passed it on both trees (run 1 W7, run 2 W7, first try). Hand-asked only, never in the gate. | Nothing on its path changed between the trees: src/main/speech, src/main/video-captions, src/main/stream, src/main/sound, route-c-in-app.ts and the spec are the same at 52a21fbfa and a78d5197c (helpers.ts changed only openSection and the editor slide read). In the same job Hindi listened after 4,927 ms and the chain after 4,421 ms, so Gujarati, the first real pack of the job (197 MB, imported anew on each try), was the slow one. The VM was slow at start: output "Apple Virtual" warm-up 10.5 s and 10.0 s (run 1: 7.0 s). Most likely the same cold-start kind as run 1's flaky, worse on a slower VM. No joined piece is indicated. Caption lane (caprealc's owner): the cold first load of the Gujarati model before Listening (recommendation: warm the recogniser before Listening, then a repeat-3 Mac run of caption-ai-real alone on the joined tree). Never raise the 3000 ms limit or the listening check. |
| deck-cover-pipelines.spec.ts:144 ("the first wide and 4:3 native Covers make no new shaded GPU pipelines after warm-up") | Mac (M1, run 45982884221, job 140457140875; a78d5197c) | **failed, both tries alike** (19.2 s, 25.1 s): deterministic, not a timing flake | `1920 native Cover made shaded pipelines after warm-up (1 new in all)`: `expect(shaded).toEqual([])` (spec :214) received `["RP((BGRA8+D24_S8 x4->1).rgba) + PerEdgeAAQuadRenderStep + LocalMatrix[CoordNormalize[HardwareImage(0)]+PreAlpha]+MatrixColorFilter SrcOver AnalyticClip "]`. | **Passed on run 1's tree** (52a21fbfa, M1 255/0/0). No piece's own Mac run between the two trees included this spec (N/ci/results: only run 1 and run 2), so the logs cannot bisect it. Windows has no graphics chip and makes no pipelines there (the spec asserts the start's pipelines only on darwin), so the Windows pass says nothing about it. | From the kept traces (ci/results/lead-1127-213123-69450-report/.../warm-up-pipelines.json, cover-1920-pipelines.json), both tries: the warm-up made 122-124 pipelines, 9 with MatrixColorFilter (the Cover's shade, brightness() per warm-up.test.ts:116-167), among them this exact draw in the plain pass with AnalyticClip (`BGRA8+D16 x1 ... AnalyticClip`) and in the multisampled pass without a clip (`BGRA8+D24_S8 x4->1 ... SrcOver`), but **never multisampled AND under an analytic clip**. The 1920 Cover on air then drew its shaded full-slide picture exactly that way, once, in the GPU process (the trace's categories cannot say which window). The hall never takes an appearance (body.output, app.css), so the new multisampled clipped draw is most likely in the operator window's LIVE picture or a preview, whose surroundings changed since run 1. **Likely culprit: uilook.** Depth is the operator window's default look (Follow the computer; only the operator window loads look-depth.css). There, since 3ffa81a4d, the middle and right columns get `overflow: clip`, a square clip that would make an analytic clip. An `::after` at z-index 100 lies over each column's corners: a rounded ring drawn as `box-shadow: 0 0 0 var(--radius-panel)`. LIVE also gets a light red ring round its picture. A rounded ring shape in the same render pass would make the pass multisampled, while LIVE's shaded Cover picture is drawn under the column's square clip. That matches the new pipeline exactly (look-depth.css:140-160). Next most likely, uitop (LIVE's red frame, LiveDot) or copylook (leaving copies in the window's look). Not shown by the logs; a Mac run of this spec on 71b1058b8 (uitop) and cc16df1c9 (uilook) would bisect. Fix owner: the uilook/warm-up side (prime this variant in the warm-up, or keep LIVE's pass as it was), never loosening the spec. |
| video-cue-crossfade.spec.ts:306 (the same test, now with goearly in) | Mac (M6, run 45994656841, job 140498072073; a78d5197c) | flaky (retry passed) | `starts within one 30 fps frame of Go`: received **36.80** > 33.33 (spec :258). From the kept s5-motion-observers: the failing page is **LIVE** again: start +36.8 ms (first moving frame displayed at +136.8 with media 1.100, frame callback at +130.5); the hall +4.0 and the stream +19.7 were well inside. | Passed on run 1's tree (M5). On Windows (9ad4a85ca, without goearly) flaky in W6 the same way (LIVE). The base's flake (see the Windows row). | goearly is in this tree: the hall's start (+4.0) is now near exact, but LIVE's first moving frame came at media 1.100, about 100 ms of video late, held back and then caught up. So the operator window's LIVE still starts late now and then, and goearly does not cure it on the Mac. The page's diagnostics are in ci/results/lead-1127-225628-89968-report/. For goearly's owner or the cue lane; never loosen the one-frame bound. |
| source-preparation-responsiveness.spec.ts:101 ("preparing a complex generated source leaves Main responsive to live commands and its own heartbeat") | Mac (M6, run 45994656841) | flaky (retry passed) | `live Next/Back response 1 during source preparation`: received **300.40** > 250 (spec :244, MAIN_BUDGET_MS). | Passed on run 1's tree (M5) and on Windows (W5 here). A known CI Mac flake of 22-23 Nov (306 ms > 250: N/reports/a21-small-sp101.md; cause then: the Lower Thirds studio's 26 fonts asked for at once just after the first show, fixed on s59-a21-small-sp101). | The same shape as that flake (only the first response slow), so either that cause is back, or a new operator-window task runs just after the first show. The Depth look's first drawing or uitop's top bar are candidates; that is not shown by the logs. Kept report: ci/results/lead-1127-225628-89968-report/ (trace.zip). The sp101 owner's probe (the operator page's beat and trace from the import on) would show which task held it. Never raise the 250 ms budget. |

JOINED RUN 2: Windows 9ad4a85ca 1291/0/1; Mac a78d5197c 1295/2/2
