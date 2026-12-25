# Setting up and the commands

> Drashti is built independently for use at a BAPS mandir. It is not an official BAPS product.

This was part of the README, and moved here word for word. [Every page](../README.md).

## Build and test Drashti

This is for developers. [CONTRIBUTING.md](../../CONTRIBUTING.md) is the guide: a fresh clone on Mac or Windows, the tests, branches and pull requests to `phase1`, the project's rules, and the access needed to open a source build. Ask the maintainer before working on Drashti.

In short, with Git, **Node.js 22.12 or later** and **pnpm 12** (through corepack):

```bash
git clone --branch phase1 https://github.com/Priyansh9121/drashti.git
cd drashti
corepack enable pnpm        # or: npm install -g pnpm@12.6.0
pnpm install
pnpm hooks                  # once: the secret scan before every push
node scripts/fetch-ffmpeg.mjs  # the bundled FFmpeg, pinned and checked (some unit tests need it)
pnpm typecheck              # TypeScript
pnpm lint                   # ESLint and a Prettier check
pnpm test                   # the unit tests (Vitest)
pnpm test:smoke             # build, then one end-to-end test (Playwright): slide 1 on an output
```

CI (GitHub Actions) runs the typecheck, lint and unit tests on every push. Pushes to `phase1` and `main`, and pull requests, also run a small set of end-to-end tests on Windows, an Apple silicon Mac and an Intel Mac (`playwright.small.config.ts`). Heavy testing is on the owner's Mac since alpha.31; the full round of end-to-end tests and packaging runs on CI when it is started by hand. On a computer someone is using, run one spec at a time (CONTRIBUTING.md says how).

The details are further down: "[Setup](#setup)" (the bundled programs too), "[Commands](#commands)", "[End-to-end tests on a computer someone is using](testing.md#end-to-end-tests-on-a-computer-someone-is-using)" and "[Switches](switches.md#switches)".

## Setup

You need **Node.js 22.12 or later** and **pnpm 12**. Nothing else: better-sqlite3 ships prebuilt Node-API binaries, so no compiler is needed on either OS.

macOS (Terminal):

```bash
cd app                      # this repository's folder (drashti, in a fresh clone)
corepack enable pnpm        # or: npm install -g pnpm@12
pnpm install
```

Windows (PowerShell):

```powershell
cd app                      # this repository's folder (drashti, in a fresh clone)
corepack enable pnpm        # or: npm install -g pnpm@12
pnpm install
```

The Electron binary downloads the first time something needs it (for example `pnpm dev` or `pnpm test`).

Streaming and video recording need the bundled **FFmpeg**, and YouTube in Import from a Link needs **yt-dlp** and **Deno**; none of them is ever in git. Fetch the bundled programs once (each download is checked against a pinned SHA-256, kept in `~/.cache/drashti/`, and put in `vendor/`):

```bash
node scripts/fetch-ffmpeg.mjs            # this computer's (add --target darwin-x64 to package Intel Macs too)
node scripts/fetch-youtube-tools.mjs     # yt-dlp and Deno, likewise (--target darwin-x64 too)
node scripts/check-ffmpeg.mjs            # Drashti finds them: FFmpeg speaks RTMPS, which encoders work here,
                                         # yt-dlp and Deno run, and Deno is sandboxed as yt-dlp starts it
```

**Opening it from the source** (Session 54). Drashti opens only once this computer is let in (see "[Access by Gmail](access.md#access-by-gmail)"), and needs the internet for it. Built with the placeholders `src/shared/access/access-config.ts` holds until the owner's line is put in, it has no list to ask, and its lock window says "This copy of Drashti was made without its access list, so it cannot be let in."; with the owner's line in, a computer is let in as any other is (**Request Access**, then **I Have a Token**). The end-to-end tests let each Drashti in through a stand-in list of its own (`tests/e2e/helpers/access.ts`), and a self-test (`DRASHTI_SELFTEST`) opens at once with its controls locked, never asking, but for the performance check, which runs only on a computer let in (see "[Performance check](performance.md#performance-check)").

## Commands

| Command            | What it does                                                                                                                                                |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm dev`         | Run the app with hot reload.                                                                                                                                |
| `pnpm build`       | Build main, preload and renderer into `out/`.                                                                                                               |
| `pnpm test`        | Unit tests (Vitest), run inside Electron's own Node so they use the exact Node, V8 and native-module ABI the app ships with.                                |
| `pnpm test:e2e`    | Build, then run every Playwright test against the real app.                                                                                                 |
| `pnpm test:perf`   | Build, then run the performance check (by hand only; see "[Performance check](performance.md#performance-check)").                                          |
| `pnpm test:smoke`  | Build, then run only the smoke test: launch, go live on slide 1, check the output window shows it.                                                          |
| `pnpm lint`        | ESLint (type-aware, with a 6 GB heap since Session 54: the whole app's typed lint needs more than Node's default) and a Prettier check.                     |
| `pnpm typecheck`   | TypeScript for the Node side, the web side and the end-to-end tests.                                                                                        |
| `pnpm format`      | Format everything with Prettier.                                                                                                                            |
| `pnpm test:audit`  | Tests for the audit kit in `tools/audit/`.                                                                                                                  |
| `pnpm secret-scan` | Scan the whole git history for secrets (gitleaks, findings redacted). Runs before every push and in CI.                                                     |
| `pnpm hooks`       | Turn on the git hooks in `.githooks/` for this clone (the secret scan before each push). Run once after cloning.                                            |
| `pnpm package`     | Build installers into `release/`: `.dmg` and `.zip` on macOS (Apple silicon and Intel), `.exe` on Windows, each with its FFmpeg. They are unsigned for now. |
| `pnpm icons`       | Make every icon file from Drashti's logo, `build/icon.svg` (on a Mac: Apple's `iconutil` makes the `.icns`). Commit what it makes.                          |

CI runs on GitHub Actions in the public `drashti` repository, where standard runners are free. `.github/workflows/ci.yml` runs the secret scan, typecheck, lint and unit tests on Ubuntu for every push. Every push to `phase1` or `main`, and every pull request, also runs the **small set** since alpha.31 (the owner, 22 Dec 2026: heavy testing on the owner's Mac, and here tests that pass, made for the new look): **Small set in the app** on `windows-latest`, `macos-latest` (Apple silicon) and `macos-15-intel`, the short shows `playwright.small.config.ts` names with what each guards. A release needs all five jobs green (`scripts/release-gate.mjs`). A manual run gets the **full round** instead: unit tests, the end-to-end tests (including the smoke test) and packaging on `macos-latest` and `windows-latest`, its installers kept for 7 days. CI's computers are set light, so those two run the suite in White (Follow the computer, drawn in B · Depth since alpha.24: `docs/design.md` §42); a third job, **End-to-end in Black (windows-latest)** (Session 41), runs it again on Windows with `DRASHTI_TEST_APPEARANCE=black`, with no unit tests or packaging, on the same runs (not a quick check or a Mac-only run). Since Session 58 each system's suite runs in parts side by side (`--shard=1/3` to `3/3`, whole spec files), the Mac's in ten since alpha.29, five in alpha.28, four in alpha.27 (`--shard=1/10` to `10/10`, each part's share set by measured time with Playwright's `PWTEST_SHARD_WEIGHTS`, so that, as CI's Mac slows from about 95 min into any job, the known late-failure specs and video-cue-still run in their parts' first hour; with the alpha.28 Layout tests, WebKit specs finish by 120 min and each cut falls inside a file of at least six tests; the predicted job ends are about 144, 127, 107, 107 and 77 min (rehearsal 2's measured times), so later tests remain exposed to the slow stretch; ci.yml's `E2E_PARTS`; since alpha.29 ten, so that no Mac job runs into that slow stretch, in two waves of five, GitHub's limit of Macs at once for this account, so a Release dry run or a Mac quick check started while they run waits for one to end): the Mac and Windows jobs above run part 1 with the unit tests and the installers, **End-to-end, part 2 of 3** and **part 3 of 3 (windows-latest)** and **End-to-end, part 2 of 10** to **part 10 of 10 (macos-latest)** the others, and Black runs as **End-to-end in Black, part 1 of 3** to **part 3 of 3 (windows-latest)**; before part 1 on each system `scripts/e2e-parts.mjs --check` lists the whole suite and each part, and fails unless every test is in exactly one part. Session 55 first split the Mac's suite in two halves side by side. In alpha.14's gate CI's Mac stalled on video from about 1 h 50 min into its job (every start 15 s slower, VideoToolbox's test encode hanging, pages' recorders and cameras stopping), and only the tests that late failed. A full run took 81 min (run 43547339870) against alpha.17's 2 h 10 min. A push cancels the run still going on the same branch, so the last push's run is the one that counts. A manual run can pick one OS:

```bash
gh workflow run CI --ref <branch> -f os=windows   # or os=macos, os=both
```

A manual run can also be a quick check: only the specs it names, with no unit tests on the Mac or Windows runner and no packaging. Each manual run has its own concurrency group, so pushes and manual runs never cancel each other.

```bash
gh workflow run CI --ref <branch> -f os=windows -f specs="tests/e2e/operator-window/operator-safety.spec.ts"
gh workflow run CI --ref <branch> -f os=macos -f specs="tests/e2e/phones/remote.spec.ts" -f repeat=5   # each test 5 times
gh workflow run CI --ref <branch> -f os=macos -f specs="tests/e2e/network/network.spec.ts" -f quiet=true
gh workflow run CI --ref <branch> -f os=macos -f screenshots=true   # kept as the screenshots-macOS artifact
gh workflow run CI --ref <branch> -f os=windows -f unit="src/main/stream/worker/pipeline.test.ts" -f repeat=40   # unit tests, 40 times (Session 16)
gh workflow run CI --ref <branch> -f os=both -f pixels_base=<full sha>   # the audience screens against an earlier commit (Session 26g)
```

- `pixels_base` (Session 26g) builds the earlier commit in a worktree and runs `tests/e2e/pictures/audience-pixels.spec.ts` on both builds: the hall's output, a stage screen, the stream's picture, the stage display on a tablet and the display numbers, through the seeded placeholder slides, a generated picture, a stage message and black-out. Every picture must match within 2 per channel (the stage clock is masked). Locally: `pnpm build && node scripts/audience-pixels.mjs <commit>`.

- `unit` (Session 16) runs only the unit test files it names, `repeat` times each, and says how many runs failed; with no specs it runs no end-to-end tests.
- **The two checks that failed now and then** (Session 16). The slow end of the output paint check (`tests/e2e/operator-window/operator.spec.ts`: the 12th of 15 slide changes painted within 34 ms) failed about 1 attempt in 25 on CI Macs. 26 attempts on CI Macs showed why: its first three measured changes were the output's first paints of those slides, 11 of 78 over 34 ms against 8 of 312 for the rest. The test now puts every slide up once, unmeasured, before it measures; the budgets are as they were. 26 attempts after: the first three changes 0 of 78 over 34 ms, all of them 3 of 390, the 12th of 15 at worst 28 ms. One attempt in each set of 26 failed the median instead (24 ms, then 18 ms, against 17): each time 8 of its 15 changes took over 17 ms (up to 39 and 67 ms) among fast ones (2 to 13 ms), a run of late frames on the virtual machine, which the test cannot tell from a slow Drashti. That part is left for the owner to decide (the session report has the numbers). The FFmpeg stream test (`src/main/stream/worker/pipeline.test.ts`), which failed once on Windows before `9561baa`, passed 40 runs of 40 on Windows after it (160 tests).
- `quiet=true` runs the specs in the quiet test mode on a macOS runner while `scripts/quiet-check.mjs` watches the front app. It then runs them once more as an operator would, where Drashti must be seen in front (see "[End-to-end tests on a computer someone is using](testing.md#end-to-end-tests-on-a-computer-someone-is-using)").

**No .only, no flaky tests** (Sessions 31–36, TST-3). On CI, `playwright.config.ts` sets `forbidOnly` (a `.only` left in fails the run) and `failOnFlakyTests` (a test that passes only on its retry makes the run red). For alpha.29 alone (the owner's decision of 18 Dec 2026) `failOnFlakyTests` is off: such a test is reported as flaky but does not make the run red, and one that fails both tries still does; alpha.30 turns it back on. Retries stay at 1, so a failure's first attempt keeps its trace and screenshots; a flaky test is then fixed, or, if the virtual machine stalled, its run is started once more and the report names it. Shown on scratch branches: a planted `.only` stopped the run before any test ran, and a planted test that passed only on its retry turned it red.

**The bar guard** (Sessions 31–36, TST-8). CI's checks job runs `scripts/bar-guard.mjs` against `main` and writes, in the job summary, every line of the change that lowers a bar the tests hold: a time limit raised, a budget loosened (the paint, key and fill, node and main-process budgets in `operator.spec.ts`, `keyfill.spec.ts`, `nodes-show.spec.ts`, `src/main/performance/perftest.ts` and the accessibility rule in `tests/e2e/helpers/a11y.ts` are watched by name), a test skipped, a lint rule turned off. It also counts the ratchets, which should only ever go down (lint rules turned off, skipped tests, raw waits in end-to-end tests, type checks turned off), against `main`. It reports; it does not fail CI yet.

**Races** (Sessions 31–36). Tests that pin what happens when two things meet: two remotes pressing Next at once move one slide (`tests/e2e/phones/remote.spec.ts`; a phone's or the API's Next carries the revision it saw, and one the show has moved past changes nothing; since Session 53 a phone's carries the run of the engine that revision counts in too, and one from another run, Drashti having restarted since, changes nothing whatever its number); a node whose link drops part-way through a dissolve, either way round, ends on Main's slide (`tests/e2e/nodes/nodes-show.spec.ts`, the node's link dropped through `drashtiNode.dropLink()`); after a crash the first action lands on what recovery put back, since recovery runs before the engine takes any command (`tests/e2e/start-and-quit/recovery.spec.ts`); and the slide editor saves only over what it opened, whichever change comes first and even within one millisecond (`src/main/library/slides/slides-ipc.test.ts`, with a content revision in its stamp).

**When a test fails on CI** (flake triage, Sessions 31–36, TST-9). A run is red when any test fails, or passes only on its retry (`failOnFlakyTests`; off for alpha.29 and alpha.30 alone). Then:

1. Read the first attempt: its error, trace and screenshots are kept (the retry is only there to tell a flake from a failure). The run's `playwright-report-<system>` artifact has them; delete it once read.
2. A real failure, or a flake that comes from Drashti or the test (a race, a wait for a while instead of a condition, a measurement taken at the wrong moment): fix it, red first, with the fix's own evidence. Never raise a time limit or a budget, add a retry, or skip the test to make it pass: the bar guard says so in the job summary.
3. A virtual machine that stalled (a frame held back for seconds, a decoder falling behind, an install that lost its connection), seen in the first attempt's figures: the run gets one re-run, and the report names it. A second failure of the same test is not a stall.
4. Each flake and what was done goes in the session's report; the named ones stay listed until fixed.

The named ones (Sessions 31–36):

- `sound.spec.ts` and `markers.spec.ts`, the sound coming into step: **fixed.** A loop went round by the element's own loop, which came round late (a sound 0.2 to 0.3 s), so a looping video's sound fell further behind its picture each time round; now a loop goes round by an aimed jump, and a file still out of step once it plays on is aimed again (`src/renderer/src/render/video/playback.ts`).
- `operator.spec.ts`' paint median (a slide change painted within 17 ms, the median of 15): **the cause is CI's Mac,** which misses frames. Each change's time splits, in the test's log, into its message and render (0 to 13 ms on CI's Mac) and its wait for the next frame. In ten runs and their two retries (run 39020856129) the Mac's frames came 16.7 ms apart at the median, but every run went 33 ms or more between two frames at least once (a frame missed; twice a stall of 94 and 144 ms), and a change that came just before a missed frame waited up to 32 ms for the next: a few such among the fifteen took the median to 18 in one run. Windows (run 39020858834, ten runs) drew its frames 15.6 ms apart, 15.8 at most, and no change waited more than 15 ms. The budget stays; a Mac run that fails it with the frames' log showing a missed frame is a stalled machine (3 above).
- `markers.spec.ts`, a file played once stopping at its end point: checked. In every run kept this session (84 copies' figures) the furthest a copy played was 2.158 s for an end point at 2.137 s, 21 ms past it, inside the two frames (33 ms) allowed.

Session 50's release gate (run 39794606286) met three more, each **fixed** in Session 51 by mending Drashti; the tests were right:

- `show-on.spec.ts:81` (now `:84`), on all three jobs, both tries. With an empty library the middle's Start here centred its three steps in a place that could neither shrink nor scroll, so in CI's window, about 1024 × 645 (its displays are 1024 wide), they ran under the layer bar and the status bar, and step 3's **Show on** could not be clicked (the status bar took the click). The middle's empty places (Start here, a playlist item's note, a video input item's view, a presentation with no slides yet, a presentation that could not be opened) are now centred while they fit and scroll from their top when they do not (`CentredPlace` in `ui/panels/States.tsx`), the open playlist's and the slides' "What is this?" cards open over the middle column, held between the top and bottom bars and scrolling inside the card in a short window, and the layer bar, which scrolled sideways at 1024 wide, fits (see the keymap's paragraph, `src/shared/controls/keymap.ts`, under "[Running a show](show.md#running-a-show)", now in [docs/running-a-show.md](../running-a-show.md)). The spec now sizes the window as CI's wherever it runs (`tests/e2e/helpers/seeing/window-size.ts`), and `tests/e2e/operator-window/small-window.spec.ts` checks Start here at 1024 × 645 and 1024 × 768 in an empty library, a video input item's view and those two cards at both sizes, the welcome and the practice show at 1024 × 645, the layer bar from 1008 to 1920 px wide in every state, and Simple Mode's big buttons with their keys.
- `lower-thirds.spec.ts:170` (a key and fill pair's moving lower third alike at every held moment), on the Mac both tries, and flaky on Windows. A lower third ended its in, change or out only in its window's next animation frame, and any other drawing painted the old phase; Session 50's picture in picture drew the whole Scene again at every clock jump, so at a moment held past a motion's end a window with no frame yet drew the lower third still coming in (or going, at no opacity) while the other, a frame ahead, drew it still: the key a step behind the fill. Now every drawing works out what to draw from the engine's time (`lowerThirdAt` and `nextLowerThirdRun` in `render/lower-third/lower-third-motion.ts`; the Lower Thirds panel's lower third by its own `runFor`, in `render/lower-third/LowerThirdView.tsx`, the same way), draws again at a clock jump by its own listener, and the frame in which a motion ends draws it still or gone at once; the picture-in-picture box is worked out the same way, and a clock jump draws the Scene again only when the box changed.
- `skips.spec.ts:193` (a sound's Back 15 s and Forward 15 s), flaky on Windows. CI pressed each skip about 0.45 s after the last, before the audio player had measured that landing; the check the skip set off measured it anyway, from the new place (15 or 30 s off), so the lead it learned went to its 0.5 s cap and Forward 15 s landed 0.4 s ahead, and with its re-aims used up just before, it was eased back at 2% a second, still out of step when the test's 15 s ran out. A sound the engine sends somewhere new now measures nothing from before the jump and has re-aims of its own (`render/video/playback.ts`; see "Sound" in [docs/running-a-show.md](../running-a-show.md)). Session 52 did the same for the screens' pictures, which after quick skips could land up to 0.45 s ahead, or a seek's time behind.

Session 52's release gate (run 39916992705) met one more, **fixed** in Session 53 in the tests; Drashti was right:

- `screen-languages.spec.ts:40`, flaky on Windows: at `:54` its `uncheck()` of Hindi said "Clicking the checkbox did not change its state", and its retry passed. A Look's ticks (a group's languages and layers) show the Look as the main process saved it, so a click shows only once the save comes back (`looks:set-group`); on CI's slow Windows it had not come back when `uncheck()` looked, once, straight after its click. Such boxes are now ticked with `setTicked(box, ticked)` (`tests/e2e/helpers/helpers.ts`), which clicks only when the box is not as wanted, then waits until it shows the saved state (`toBeChecked({ checked })`, which asks again): in `screen-languages`, `looks`, `events-out` (what an address gets) and `youtube-screen` (the stream's languages). `check()` and `uncheck()` stay for boxes that hold the page's own state until a Save, Finish, Add or Download. Since Session 54 a Look's boxes and an Events out address's show a tick at once and save one change at a time, the latest made while one is on its way waiting for it (`useSavedSetting` in `ui/dialogs/saved-setting.ts`), so a second tick made before the first is saved never undoes it, as one did when the main process was slow (`tests/e2e/buttons-and-movement/quick-ticks.spec.ts` holds their saves 1.5 s); `setTicked` still waits for the box to show the tick (the Kirtan dialog's style still shows only what was saved).

Session 57's release gate (run 43307101934) met one more, **fixed** in Session 57 in the test; it found an older fault in Drashti, named here until it is mended:

- `flash-pixels.spec.ts:328` (now `:348`, the held clock reaching the stream's picture), flaky on Windows in Black on both attempts (0.0762, then 0.0852, under 0.02 wanted), its retry passing. Its first screenshot of the stream's page, at the dissolve's first held moment, came back black or nearly (light 0.0000 where 0.0378 is right), and as every moment is measured from the first, each read about 0.085 off. The test now reads each held moment once its picture holds still, two reads two frames apart agreeing (`stillLightOf`), and a failure gives each page's light from start to end and the moments off. With a pretend black first read the old reading gave 0.0851 and the new one passes.
- **The fault, mended in 1.0.0-alpha.18 (Session 58, h-black):** the frames were never the dissolve's: the stream's page drew a slide before it could draw its pictures, black where a picture goes, then part of it, and the stream's own capture of its page (what the stream sends, `src/renderer/src/program/capture.ts`) took them. Session 57's check put the first slide up while the stream's page was still warming up (about 6 seconds in software on CI's two-core Windows) and began the dissolve as soon as the page said that slide was drawn: its first frames after the warm-up were still black or part-drawn (27 of 30 runs on alpha.17's code, 16 of 20 on alpha.16's, runs 43349931853 and 43355265689). And the stream's page loaded nothing ahead, as the hall's screens do, so a slide cut in on the stream was drawn before its pictures had loaded, on the Mac too with pictures of a show's size. Now the stream's page skips its warm-up where there is no graphics chip (WU-1), loads what Next shows ahead with the hall's own `Preloader` (one loader, C3's clips through it too), and draws a slide only once its pictures can be drawn, keeping what is on screen meanwhile (3 seconds at most: `picturesFirst` in `render/slide/SlideLayerView.tsx`, on the stream's Scene only, the hall's screens unchanged until alpha.19, which draws them so too: X19's `output/HallScene.tsx`); `tests/e2e/stream/stream-pictures.spec.ts` captures the stream's frames as the stream does (red first: run 43542312071). Session 57's check on the mended code: 30 of 30 runs clean on Windows and 30 of 30 on the Mac. A second fault, mended in alpha.19 (h-black2, X24), showed only where the stream's page was told after its warm-up began that it draws without a graphics chip (CI's Windows): its warm-up, drawn in software, had used up the page's tile memory, so the slide up came black, then in 256-px parts, for up to 3.3 s; such a warm-up now lets go of its drawing before the show, and the stream starts from the first frame that shows the show ("How it works" under "[Streaming and recording](stream.md#streaming-and-recording)"; `docs/design.md`, section 40): 30 of 30 runs clean on CI's Windows.

Session 57's second release gate (run 43361930288) met one more, **fixed** in Session 58 in the tests; Drashti was right:

- `editor.spec.ts:290` (now `:282`, View › Show Safe Areas), flaky on the Mac, its retry passing (the gate passed on its second attempt). The slide editor places its slide from the size its ResizeObserver measured, a frame behind the window's new size, and the test read the slide's box and then its scale in two steps: on CI's Mac, which can draw no frame for seconds, the editor caught up between the two reads and the click met nothing. The tests now read the box and its scale together, once the editor has placed its slide for the area it has (`readEditorSlide`, `onEditorSlide`, and `sizeSlideEditor` waiting for it, in `tests/e2e/helpers/helpers.ts`; five specs), shown red first by a scratch test that held the editor's resize notices until between the two reads (run 43533493278), then the 34 specs that size the editor on Mac and Windows (run 43532998042) and the test 20 times on the Mac (run 43540544848).

**Traces of Drashti's windows when a test fails** (TST-4) were tried and dropped (Sessions 31–36): kept, they must add under 10% to the end-to-end time, and no form of them came near. A Playwright trace of every window in every test, run beside the same commit without one, both systems at once (runs 39021815038 and 39021823995, then 39025957046 and 39025965406):

| Traces                         | Mac                          | Windows                      | What else they did                                                                                                                                            |
| ------------------------------ | ---------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Screenshots and page snapshots | 54.4 against 46.7 min (+16%) | 67.5 against 37.0 min (+82%) | three failures and two flaky tests where timing is tested (the warm-up, a reloaded screen, the setup wizard, the guides, the sound); 1.3 and 1.6 GB of traces |
| Page snapshots only            | 64.4 against 54.0 min (+19%) | 55.9 against 38.0 min (+47%) | a flaky test on each system; 320 MB of traces each                                                                                                            |

A failed test's first attempt keeps its error and a screenshot of each of its windows (Playwright takes them on a failure), as before.

A **secret scan** job runs on every push and pull request: `scripts/secret-scan.mjs` downloads one pinned gitleaks release (its sha256 is written in the script and checked before use), proves on throwaway repositories that each of eight planted secrets (a GitHub token, an events out secret, a Google client secret, a stream key in an address, a Facebook and a Twitch key, a hex secret and a `.p12` file) is found and printed redacted, then scans every commit of every branch with `--redact` and fails the run on any finding. The end-to-end jobs wait for it.

Each unit or end-to-end run keeps its temporary files in one folder, `drashti-run-<process id>-…` in the system's temporary folder (`scripts/temp-root.mjs`; TMPDIR, TEMP and TMP point into it for the tests and the apps they start), and removes it at the end. A run that crashed leaves its folder behind; the next run clears it, and any loose `drashti-*` folders over an hour old. In an end-to-end run, a test's data folders go as the next test starts, once the test has passed and every Drashti on them has quit (Session 54: about 10 MB each, which over a whole CI run slowed the Mac's starts from its 650th test on); a failed test's stay for its report, and one still held goes with the run's folder. CI says the disk's free space and the runs' folders' size before and after the end-to-end tests, and the run says its own folder's size at its end (`scripts/disk-note.mjs`).

`.github/workflows/release.yml` builds a release (Session 14; see "[Releases, signing and updates](releases.md#releases-signing-and-updates)"): started by hand, it publishes only from `main` with **publish** ticked; otherwise, and on a push to `release-dry-run`, it is a dry run that keeps the files as an artifact.

`.github/workflows/audit-kit.yml` tests the audit scripts on both OSes, including under Windows PowerShell 5.1, when they change on `main` or in a pull request, or when started by hand.
