# alpha.25 halldrop — refresh complete

Completed: 2026-11-30T20:20:29+1100

The existing piece is verified on current alpha.25 base `e327ffe93b1126af974ce294d71a1201181173b2`. Both requested fixes were already in the inherited alpha.23 base; this refresh needed no source edits or new fix commit. The original worktree/branch/CI identity is retained: `N/wt/a22-a25halldrop`, `s59-a22-a25halldrop`, `a22-a25halldrop`.

## Result and checks

| Proof | Windows | Mac |
|---|---|---|
| Request | `a22-a25halldrop-1130-194720-67884` | `a22-a25halldrop-1130-194720-67893` |
| Run | [46384793028](https://github.com/Priyansh9121/drashti/actions/runs/46384793028) | [46384833501](https://github.com/Priyansh9121/drashti/actions/runs/46384833501) |
| Platform job | 141740310730 | 141737888987 |
| E2E passed / failed / flaky | 58 / 0 / 0 | 58 / 0 / 0 |
| E2E skips / retries | 0 / 0 | 0 / 0 |
| Selected unit files / tests | 9 / 88 passed | 9 / 88 passed |
| Ubuntu whole unit suite | 10422 passed / 0 failed / 32 inherited skips | 10422 passed / 0 failed / 32 inherited skips |
| Exact frozen source tree | verified | verified |

Both requests succeeded overall, including the secret scans and Ubuntu checks. The unrelated full-matrix jobs were intentionally skipped by the existing quick-check workflow; none of the selected e2e or unit tests skipped. Repeat=1, requests used=1/2 per platform, no withdrawals or retries.

Local `a25halldrop-joined` through the shared lock: all three typechecks (including e2e), 32 unit files / 263 tests, and build passed. The initial `a25halldrop-refresh` also passed263/263. A separate locked explicit preflight passed eslint with zero warnings, Prettier on all21 relevant source/spec/unit files, Unicode and diff checks. Its checked files were byte-identical after the final phase1 update; Unicode/diff were verified again before CI. Final worktree is clean and HEAD/tree still match both remote proofs.

## Base refresh and ownership

- Started clean at the recorded LOCAL-READY `09d34203af87edeee7d1ea9d02050c64dd64dbee`.
- `git merge --no-edit phase1` fast-forwarded to `0be926329`; local checks passed.
- Pre-submit guard found that phase1 had advanced with liverows2 and flowscroll. No request had been sent. A second clean fast-forward reached `e327ffe93b1126af974ce294d71a1201181173b2`, then joined checks passed before both first requests. No merge conflict or unresolved file.
- Claims were made on `N/a21/a25-board.md` before work. The currently claimed shared index, LIVE component and guides were only read, with no new edits. Owned source/test claims are released at completion; reports remain the piece's handoff.
- No push, phase1 mutation, new library, download added to the project, local e2e, performance, picture or soak run. No test, timeout, skip, retry or verdict changed.

## Requested behavior retained

Hall failure words: `src/main/media/cannot-play.ts` `heardOutcome` maps cannot-play/no-first-frame to `cannotPlayNotice`, and slow start to `cannotStartInTimeNotice` (never damaged). Main forwards the notice to the operator and follows the engine's take-off; paused slide failures get the screen-specific LIVE line. Play on a failed video takes it off again. The first-frame wait gets Starting words, cleared when the screen draws. Existing failVideo and media-delay seams prove these paths. Actual platform execution counts: video-error-comes-off8 and first-frame-slow5 per OS.

Turned-page phone view: `DeviceViewer.tsx` opens with `viewForLive`, fed by `frameInCanvas`/`frameInSlide`; `live-zoom.ts` accounts for rotation, flips and crop. The unchanged unit file retains independent point assertions for 0/90/180/270 degrees, cropped and uncropped, in slide and canvas, with absolute and round-trip view assertions. All selected units passed on both systems, and phone-full-quality12 / pdf-crop6 actual e2e cases passed per OS. The phone remains view-only for zoom under QA23-PHONE-1.

Mandatory operator guards executed on both platforms: live-sections3, operator-fit16 and a11y-keyboard8, with no e2e skip/retry. These seven spec totals sum to58 successful execution rows per system.

## Settled decisions and red-first history

The owner's confirmed choice (questions.md, 26 Nov23:24 and 27 Nov09:02) keeps the words in the existing notice over the status bar. No second status-bar item is pending. QA23-HALLDROP-1(a) Words during the wait and(b) Take it off at Play remain in force.

Rewritten-history red/fix pairs were checked with git ancestry: `1a80e52b4` -> `9c9cf9ca6`; `1959074e7` -> `78426cd66`; `f32b47cff` -> `dde2d259a`. Each red precedes its fix, and every fix is in the tested frozen head. No new regression or production patch was needed.

## Evidence

`N/logs/a22-a25halldrop/a25-refresh-ci-manifest.json` records exact source SHA/tree, all requests, seven full specs and nine unit files. Raw job logs, per-platform audit JSON, combined final audit, history proof, preflight and local-check logs are beside it. Counts came from `gh api --allow-escape-sequences repos/Priyansh9121/drashti/actions/jobs/<id>/logs`, with platform-specific successful execution rows checked for every requested spec and unit file. The Windows reporter uses `ok`; Mac uses a check mark; both were counted independently. Dispatcher results are DONE success and the scratch branches were deleted by the dispatcher.

## Release-lead handoff

No new source diff needs merging. This is fresh two-platform proof for the already shipped piece on alpha.25's joined base. No owner question or blocker remains.

Suggested CHANGELOG wording, only if the lead wants a verification note: Hall video failures explain what happened to the operator and keep LIVE honest; a phone opens turned or cropped PDF pages at the part shown on the screens. These are already shipped behaviors; no new feature entry is required.

WINDOWS-GREEN s59-a22-a25halldrop e327ffe93b1126af974ce294d71a1201181173b2: Windows a22-a25halldrop-1130-194720-67884 e2e 58/0/0; Mac a22-a25halldrop-1130-194720-67893 58/0/0; Mac specs: tests/e2e/video-error-comes-off.spec.ts tests/e2e/first-frame-slow.spec.ts tests/e2e/phone-full-quality.spec.ts tests/e2e/pdf-crop.spec.ts tests/e2e/live-sections.spec.ts tests/e2e/operator-fit.spec.ts tests/e2e/a11y-keyboard.spec.ts unit=src/main/media/cannot-play.test.ts unit=src/main/media/not-on-screens.test.ts unit=src/main/media/not-on-screens-follow.test.ts unit=src/shared/no-picture-start.test.ts unit=src/renderer/src/web/viewer/live-zoom.test.ts unit=src/renderer/src/web/viewer/view-only.test.ts unit=src/renderer/src/web/viewer/pages.test.ts unit=src/shared/pdf-page-crop.test.ts unit=src/renderer/src/editor/pdf-page-ops.test.ts
