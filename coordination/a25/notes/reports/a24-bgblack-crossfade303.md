# a24-bgblack: video-cue-crossfade.spec.ts:303 flaky on bgblack's Mac proof

Claude builder for alpha.24 (lead 2), Fri 27 Nov 2026 from 17:30 AEDT. N = ${NOTES_ROOT}.
Worktree N/wt/a22-bgblack, branch s59-a22-bgblack, head df2a0c6c7. Nothing committed for this question.

The failure: ask a22-bgblack-1127-154807-27530, run 45942076636, job 140322213979, the 5 cue specs at repeat 5 on
macos-latest: 38 passed, 2 flaky (:303 in repeat 1 and repeat 2), 5 skipped (the parked crossfade). Both at spec line
258, "starts within one 30 fps frame of Go", bound 33.3 ms. Both passed on their retry.

## Short answer

**Not bgblack's. A base flake, of two kinds already seen in the base's runs.**
- bgblack's changed code does not run in :303 (section 2). The reducer gives the same slots for every event of this test
  with or without bgblack, and the presented-frame wait (present-wait.ts) never starts for a private cue.
- Repeat 1 (176.1 ms, LIVE): the operator window's main thread was held from Go-21 to Go+298 (three long tasks of
  83, 152 and 67 ms), while the main process (Go-34 to +110, +130 to +203, +270 to +481) and the sound window were
  held too. LIVE's Go check (cuelive's priority task) could only run inside that: rate 1 at +138.
- Repeat 2 (36.3 ms, the hall): the hall's Go check ran at +22.5 ms (its 1.05 catch-up at +29.5). LIVE and the
  stream were on time.

## 1. Which page, and what held it (from the kept report)

Read from the kept report's embedded zip (`playwright-report/index.html`, `<template id="playwrightReportBase64">`;
`263805d9d4100a4d3b80.json` is video-cue-crossfade.spec.ts with every attempt's inline s5-motion-observers,
s5-main-lag and s5-decoder-0..3 = hall, LIVE, stream, sound window) and the two failing attempts' trace.zip
attachments. Times in ms from Go (`bg.seek.at`).

| attempt | hall start / rate 1 | LIVE start / warm-up / rate 1 | stream start | LIVE held (-150..+300) | main held |
|---|---|---|---|---|---|
| r0 pass | 2.5 / +7 | 3.4 / -97 / +2 | 20.0 | 231 | 0 |
| **r1 FAIL** | 9.9 / +7 | **176.1 / -45 / +138** | 20.1 | **430** | **307** |
| r1 retry | -0.1 / +3 | 0.2 / -85 / +4 | 20.0 | 78 | 55 |
| **r2 FAIL** | **36.3 / +23** (1.05 at +30) | 18.6 / -129 / +3 | 19.6 | 83 | 0 |
| r2 retry | 10.7 / +9 | 10.6 / -112 / +8 | 19.6 | 102 | 38 |
| r3 | 16.1 / +10 | 14.5 / -109 / +2 | 53.4 | 274 | 37 |
| r4 | -2.9 / +2 | -2.4 / -123 / +3 | 19.4 | 0 | 0 |

### Repeat 1: LIVE behind 300 ms of operator-window tasks across Go

- LIVE's own record (s5-decoder-1): a 111 ms block ending -20 (the Go state's work), then long tasks of 83, 152 and
  67 ms back to back (performance times 14323.1, 14411.3, 14563.7), delivered at +287, and a 20 ms-timer gap of
  319 ms ending +298. Put on Go: about -23 to +60, +65 to +217, +217 to +284.
- LIVE's warm-up (rate 0 + play) was late (-45; usually -85 to -130), and its `play` event only came at +284, after
  the tasks. Its rate-1 set (the spec's setter record) was at +138, inside the second task.
- LIVE's frame ticks stop from -17 to +265 (no animation frame), and its first frame callback came at +303
  (media 1.133). Start = 309.1 - 133 = 176.1.
- The whole machine was busy then, not only LIVE:
  - main process (s5-main-lag): held -158..-90, **-34..+110**, +130..+203, +166..+203, +270..+481. 307 ms in the
    window, the most of all 22 kept :303 attempts (next: 207 in the control run's r0, which passed).
  - sound window: held +7..+113, +146..+250. Hall: blocks of 37 and 55 ms at +15 and +70.
- What the three tasks were is not in the evidence (no CPU profile; holdMs 0 records no media trace).

### Repeat 2: the hall's Go check at +22.5

- No block over 35 ms on the hall, LIVE or main around Go; the hall's rate 1 came at +22.5 and its own late check
  saw it behind (1.05 at +29.5). A task of 20-35 ms on the hall's page at Go fits; it is not in the evidence.

## 2. Why bgblack's change is not on :303's path

bgblack changes three things (git diff fc59a839a...df2a0c6c7): present-wait.ts (new), BackgroundMedia.tsx's
presented-frame effect, and background-slots.ts `arrive()`'s `leaving`.

- **present-wait.ts runs only for a slot in state 'loaded'** (BackgroundMedia.tsx:220
  `presenting = slot.state === 'loaded' && visible`). A cued video never reaches 'loaded':
  - `cue` makes it `incoming {state: 'loading', cued: true}` (background-slots.ts:183).
  - VideoSlot's `ready()` dispatches `'ready'` while `privateCue.current` (BackgroundMedia.tsx:117), 'loaded' only
    for a slot that is not a private cue (the only 'loaded' dispatch in the code).
  - At Go, `layer` (same key) keeps the incoming slot's state and drops `cued` (background-slots.ts:209-211); `cue`
    null then finds nothing cued; `activate` calls `arrive()` with the 'ready' slot.
  - Every page in this test shows the cue through Scene → BackgroundMedia with `cue={state.videoCue}`
    (Scene.tsx:687): the hall, LIVE, the Screens previews (ScreenCards), the stream page. The spec also checks that
    each page's element is the one it prepared (`data-prepared`, line 238), so no page loaded the Go video afresh.
- **`arrive()`** differs only when the slot shown is failed-and-drawn (isDrawn); here nothing is shown (the background
  before Go is a colour, not a slot), so `leaving` is null with or without bgblack.
- So the slots, timers, listeners and IPC of every page in :303 are the same as on phase1. Nothing of bgblack's runs
  there (no `untilPresented`, no `quietEndOfWait`/`watchStart`, no media:served ask).

## 3. The same kinds in the base

- LIVE behind an operator-window task across Go: N/reports/a24-cue306-diagnosis.md, :306 repeat 3 on cuelive
  e419e259d (LIVE's Go check at +46.5 behind a 63 ms task, "no JavaScript scheduling can cure while a task is
  running"), and the base control run lead-1126-232511-57512 (LIVE held -28..+94, -10..+106, -32..+129 in its
  failures). Not cured by cuelive; it moved its Go check to a priority task, which cannot preempt a running task.
- A page's Go check 20-26 ms late on a busy Go: N/reports/a24-cuelive-mac5-diagnosis.md, :306 r3 on cbd996e7a
  (hall +26.1, LIVE +25.1, "the machine was busy at that Go").
- Kept :303 attempts since cuelive's fix (line 303): cuelive 1126-203258 3/3, 1126-221014 5/5, 1127-024127 5/5,
  control lead-1126-232511 5/5; acb602778's run 45885237408 passed (report not kept); the early full run on 52a21fbfa
  (bgblack's base fc59a839a is in it) passed once. So 0 of 18 kept, then 2 of 7 here: rare in the base, and this run
  was the busiest Go of all of them (main 307 ms held).

## 4. Control

- Worktree N/wt/a22-bgctl, branch s59-a22-bgctl at phase1 32cea1a9b (made with N/bin/mkwt, then set to 32cea1a9b;
  nothing of its own). Mac line 96 in N/ci/macq-a24.txt: the same 5 cue specs at repeat 5.
- Line 97: bgblack's line 84 again on df2a0c6c7 (the 15 background specs at repeat 2 + the 2 units; NOT RUN at 16:07,
  the network drop), as lead 2 asked for the not-the-cause case.

### Control result (18:20): a22-bgctl-1127-174414-94594, run 45953869179, phase1 32cea1a9b (no bgblack)

**Failure: 39 passed, 1 flaky, 5 skipped.** :306 ("A cue held over half a minute…") failed in repeat 1 with the same
message, "starts within one 30 fps frame of Go", and passed on its retry. :303 passed 5 of 5. So the late Go start is
the base's (lead 2: bgblack merges once line 97 passes).

## 5. All three failing attempts, read together (lead 2's ask 2)

| run, attempt | page late | its rate-1 set | what held that page at Go | main process |
|---|---|---|---|---|
| bgblack :303 r1 | LIVE 176.1 | +138 | operator window held -131..-20, then long tasks 83 + 152 + 67 ms (about -23..+284); warm-up only at -45 | held -34..+110, +130..+203, +270..+481 (307 ms) |
| bgblack :303 r2 | hall 36.3 | +22.5 | no block over 35 ms: a 20-35 ms task at Go fits | none over 35 ms |
| control :306 r1 | LIVE 66.3 | +37.6 | operator window held -131..-59 and **-12..+39** (51 ms), then +39..+114 | 106 ms |

Read from the control's kept media trace (s5-held-media-trace, 83 MB; pids by their 1.05 rate sets: 18788 LIVE,
18825 hall, 19061 stream, 18791 sound; Go = trace 1024363.3 ms):
- LIVE `RendererImpl::SetPlaybackRate {rate: 1}` at **+37.6** (the page's setter +38). No `RendererImpl::Initialize`
  anywhere: no decoder rebuild (cuelive's keep-awake held; its rate-0 wakes are every ~10 s).
- The media side was quick once asked: LIVE's 1.033 frame was set at +64.0 for display at +80.4. The real start is
  about 80.4 - 33.3 = 47 ms; the spec read 66.3 because LIVE's main thread was held again +39..+114 and its frame
  callback for 1.033 never came (the first was 1.067, shown at +133.5 after a missed compositor frame). Either way,
  late because the rate came at +38.
- So in every case the page's own main thread was busy at Go, and its Go check (cuelive's user-blocking postTask) ran
  only when the task in hand ended. The main process was busy in the worst one too, but the start does not wait on
  it: the Go moment and the warm-up are set ~120 ms ahead, and the rate set is the page's alone.
- What the operator window's tasks were is not in the evidence: these traces keep the media and audio categories only,
  and :303 (no hold) keeps no trace. The cuelive report's suspects 1-2 (Go timer behind IPC and React work; Main's
  patch redrawing the window) are the likely ones, but unproven here.

## 6. Proposal for lead 2 (not built; waiting for "go")

### Recommended: hold the page for its cue's Go (schedule-go-check.ts)

Every page's cue Go check today is one user-blocking task due at Go. A task that starts a few ms before Go (an
operator-window React commit, a rendering step, IPC) runs to its end first, and the start is as late as that task is
long (+22.5, +37.6, +138 above). The change: for a cue's Go only, ask for the check `HOLD_MS` = 25 ms early and, in
that task, wait on the shared clock until Go (`engineNow() >= at`, the same rule playback.ts's `later()` uses, never
early), then run the check at once. Nothing else can start on that page in those last 25 ms, so the rate is set at
Go whenever the page was free at any moment of them.
- Against the three: control r1 LIVE free -59..-12, so its check holds from -25 and sets the rate at 0 (the 51 ms
  task follows it). bgblack r2 hall: free, rate at 0. bgblack r1 LIVE: busy until -20; the check is then due and
  user-blocking, so it runs next (it beats an ordinary task; a starved rendering step could still go first) and sets
  the rate at 0.
- Guards: never with a held or paused clock (`clockHeld()`: the warm-up's pause and tests' holds would never reach Go),
  and a real-time cap (performance.now: 25 ms plus a few) after which it falls back to today's re-asked check; only a
  cue's Go (`prioritizeScheduledStart || prepareScheduledStart`); a deck's later start keeps its timer.
- Size: schedule-go-check.ts about +25 lines (an `until` time and the hold), playback.ts 2 lines (pass `at`), no
  change to any test's bound or measurement. No user-visible words (the docs do not describe the Go check).
- Red first:
  1. schedule-go-check.test.ts: a fake scheduler and clock with a 51 ms task starting at Go-12; today the check runs
     at +39 (red), with the change at 0; a held clock never holds the page; the cap ends a hold whose clock stops.
  2. playback.test.ts: a cued Go on a page busy from Go-12 starts at Go (rate 1 at Go, not after the task).
  3. A deterministic e2e red is hard without a new test seam (the busy task must start inside the last 25 ms before
     Go on CI's slow VM); I would not add one. The proof is the Mac line: the 5 cue specs at repeat 5, 0 failed and
     0 flaky, plus Windows at repeat 3.
- Risk: medium-low. Each page's main thread is held up to 25 ms once per cue Go (about 1.5 hall frames): a JS-driven
  fade on that page would hitch by a frame then; playing videos, CSS animations and the stream's capture run off the
  main thread and are not held. On a 3-core CI Mac, four pages hold a core each for up to 25 ms at the same moment,
  which could slow the GPU process or the main process briefly at Go: video-cue-cost.spec.ts:104 (no black frames) and
  held-decoder must stay green in the Mac proof. It does not help when the whole renderer process is descheduled.
- Timeline: build and local checks ~2 h, Windows (5 cue specs + 3 units, repeat 3) ~1 h, Mac line ~45 min plus the
  queue: READY Sat morning, well before 16:00.

### Alternative (larger, not recommended now)

Keep the operator window's own React work off Go: publish the Go revision to every operator panel except LIVE's scene
only after LIVE's cued start (or Go+250), as cuelive already does for the Screens previews and the videoStart:null
patch. It cures LIVE only (not the hall's +22.5), touches engine-store publication that every panel reads (needs
live-sections, operator-fit, a11y-keyboard and the wider operator specs), and the tasks are not yet named. Before it,
a Go-only Mac run with the devtools.timeline and v8 trace categories on the operator window would name them.

### The gate risk, in numbers

First attempts of :303 and :306 on the Mac in these two runs: 3 failed of 20 (15% each). The release gate runs both
once with failOnFlakyTests, so on this evidence about a 1-in-4 chance of a red gate from these two tests alone (the
earlier kept runs were kinder: :303 0 of 18).

## 7. Line 97 (line 84 again on df2a0c6c7)

a22-bgblack-1127-174414-94624, run 45953840475, job 140359959499, log read with `gh api --allow-escape-sequences`:
**e2e 96 passed, 0 failed, 0 flaky, 0 skipped, no retry (38.1 min)**: the 15 background specs at repeat 2. Units
present-wait.test.ts + background-slots.test.ts 43/43 in each of 2 runs ("0 of 2 runs failed"). Ubuntu and gitleaks
success. With Windows 120/0/0 (45928489453) and the base control above, bgblack df2a0c6c7 has nothing left of its own.

## 8. goearly: the trace check before building (lead 2's rule 3)

For each of the three late cases: when did the task that held the page at Go begin? From the page's own 20 ms timer
(s5-decoder-N lag records: when it last ran) and the spec's animation-frame ticks (s5-motion-observers `ticks`).

| case | last free point before the hold | so the holding task began | covered by a check due at Go-25? |
|---|---|---|---|
| bgblack :303 r1, LIVE +138 | its timer ran at **-20**, a rendering step (rAF) at **-17.6** | after -17.6 (the 83/152/67 ms tasks) | yes: a user-blocking task ready since -25 runs before an ordinary timer, so at -20 at the latest |
| bgblack :303 r2, hall +22.5 | rAF at **-12.4**; no timer gap over 35 ms | after -12.4 | yes |
| control :306 r1, LIVE +37.6 | its timer ran at **-12**, rAF at **-1.9** | after -12 (the 51 ms block -12..+39) | yes |

All three began after Go-25. Caveat for case 1: LIVE was also busy from -131 to -20 with tasks under 50 ms (no long
task reported there; the timer could not run). It was free at -20 and -17.6, which is enough for the early check.
