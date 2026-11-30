# Sabha flow scrolling — QA25-FLOWSCROLL-1

Updated 2026-11-30 13:03:25 AEDT. Branch s59-a25-flowscroll; unchanged clean head e4a75cef92958dd12a61cbd778e6a821ea3613d3; source tree d5dd3bf48dcece501bb5828a225a5c312d662358. **Windows and Mac are GREEN on the corrected head: 45/0/0 end-to-end per platform, all six new mode/size cases passed, no e2e skips or retries. Both selected-unit checks passed 10 files / 88 tests. Lead review/merge next.**

## Current behavior and correction

The PDF view uses the current Now/Next lines’ natural height, removing the empty gap above Read list / PDF page. Its whole body can scroll the file, current lines, tabs and zoom row, with a non-shrinking PDF frame and stable scrollbar gutter. The list retains its steady room; PDF view retains the established panel allocation.

The earlier 2c7df20f3 CI runs exposed a late allocation update after the controls were already ready: the measurement chain used the ResizeObserver’s previous frame and passive effects. The correction propagates readiness and allocation in layout effects, reading the current header and pinned DOM boxes before paint. This addresses the observed 22 px move (and the Windows 1280x720 transient 78 px move) without sleeps or larger timeouts.

The test also centred only the zoom row after scrolling, which could leave reachable tabs just above the shortest body’s viewport. Its setup now scrolls both rows into view together. Every geometry, gap, hit-test, keyboard and outside-layout assertion and threshold is byte-for-byte unchanged from the preceding 2c7df20f3 CI revision. The earlier corner probes were corrected to points inside Depth’s circular buttons; five pointer hits and full-box containment are retained.

## Commits

- 09aaaa3a4 — red six-case geometry spec, committed before production changes.
- 4dc02b858 — compact PDF text, stable panel allocation and whole-body scroll frame.
- 2c7df20f3 — first current-phase1 merge; tested in the preceding failed CI pair before the correction.
- 4ab668d4b — CI-failure correction: settle allocation before ready controls are usable; scroll both control rows in the fixture.
- e4a75cef9 — merged current phase1 (reviewed folderlist and editfocus changes); no code conflict.

Actual changed files relative to phase1: src/renderer/src/sabha-flow/SabhaFlowPanel.tsx, src/renderer/src/sabha-flow/FlowNowNext.tsx, tests/e2e/sabha-flow-scroll.spec.ts. Initial unused claims on FlowPage.tsx and sabha-flow-panel.spec.ts released.

Review locations on the frozen head: SabhaFlowPanel.tsx:73 measures the current header before paint; :175 owns the shared body scroller; :248 settles the list allocation before usable controls. FlowNowNext.tsx:199 and :214 propagate readiness before paint. sabha-flow-scroll.spec.ts:87 scrolls both control rows together; :133 starts the six-case regression matrix. The 4ab668d4b correction changes setup and measurement timing only; its geometry, pointer, keyboard, gap and outside-layout assertions retain their earlier thresholds.

## Validation

Local ci-correction checks on e4a75cef9: **ALL CLEAN** — all three typechecks, eslint with zero warnings, Prettier, build, 10 relevant unit files / **88 passed**, zero failed or skipped. Unicode: no hidden characters. git diff --check and worktree clean. Configured owner identity verified on every worker commit/merge, no co-author or agent name in messages. No local e2e, new dependency/asset download, push or protected-branch merge.

| Ask | Tested head | Result (passed/failed/flaky) |
|---|---|---|
| Windows red a25-flowscroll-1130-101455-9390 / run 46322341339 | 09aaaa3a4 | 39/6/0: all six new cases red, actual unused gap 137–225 px; view allocation also moved at 1410x900 |
| Windows final allowance a25-flowscroll-1130-114951-47013 / run 46331298440 / job 141566947329 | 2c7df20f3 | **43/1/1**: Pro 1024 row-scroll setup failure; Pro 1280 late-allocation flake |
| Mac only allowance a25-flowscroll-1130-114951-47022 / run 46331385044 / job 141565756947 | 2c7df20f3 | **44/1/0**: Pro 1024 late-allocation + row-scroll setup failure |

All 39 existing selected end-to-end tests passed on both 2c7df20f3 runs. Five of the six new Mac cases passed; all new gap assertions passed on the fixed 2c7df20f3 head. Both platform unit jobs passed 10 files / 88 tests. Both 2c7df20f3 Ubuntu jobs passed 1193 files / 10397 tests, with 2 files / 32 pre-existing skips and zero failures. Secret scans passed.

The two CI wrappers were independently verified to have parent 2c7df20f3 and exactly its tree 98c6539a239da285f4a80a1b3ea2397ed0ddae90. That proof applies to the **previous** head, not the current correction. Raw logs and source proof: logs/a25-flowscroll/*-final-*.log and final-source-proof.json. No failure or flake was rerun unchanged into green.

## Authorized correction verification

The release lead authorized ONE additional Windows ask and ONE Mac ask (repeat 1) at 12:34 on 30 Nov, on the corrected e4a75cef9 head, using logs/a25-flowscroll/ci-correction-proposed.json. The resumed owner prompt directed those exact asks and forbids further asks without the lead. Exactly the two authorized requests were submitted; both completed successfully. The proposal remains the reviewed authorization snapshot; ci-correction-submitted.json records the submitted requests and final results.

| Platform | Ask | Run / platform job | Actual e2e passed/failed/flaky | Selected units |
|---|---|---|---|---|
| Windows | a25-flowscroll-1130-123717-89513 | 46336016322 / 141580516120 | **45/0/0** | **10 files / 88 passed**, zero failed/skipped |
| Mac | a25-flowscroll-1130-123717-89527 | 46336040513 / 141579773412 | **45/0/0** | **10 files / 88 passed**, zero failed/skipped |

Both platform job logs contain exactly 45 successful case indices (1 through 45), all seven requested specs, all ten named unit files, all six new Pro/Simple viewport cases, and zero e2e skipped/flaky/failed/retry lines. Windows actual summary at 2026-11-30T01:59:00.5513669Z: 45 passed (4.1m). Mac at 2026-11-30T02:01:08.5530870Z: 45 passed (9.8m). Platform unit summaries are 88 passed (88) in 10 files on each OS.

Both Ubuntu jobs are SUCCESS: Windows 141576408532 and Mac 141576488871, each **1198 files / 10422 tests passed**, 2 files / 32 pre-existing skips, zero failures. Both secret scans and typecheck/lint gates passed. The local ci-correction checks from the unchanged head remain ALL CLEAN (three types, lint, Prettier, build, 10 files/88 units); the resumed run added no source/test change or local e2e run.

CI source proof: Windows wrapper 8ff5f098ff7922e2a8aba2591349a5249e2bac01 and Mac wrapper ac4191f4462687696fbae00177c734fc9c8ee1d3 each have sole parent e4a75cef92958dd12a61cbd778e6a821ea3613d3 and exact tree d5dd3bf48dcece501bb5828a225a5c312d662358. Final worktree, branch, head/tree and request-count checks all pass; exactly one correction Windows and one correction Mac ask exist on this head, repeat 1.

Raw logs: logs/a25-flowscroll/correction-windows-e2e-141580516120.log, correction-macos-e2e-141579773412.log, correction-windows-ubuntu-141576408532.log and correction-macos-ubuntu-141576488871.log. Exact requests, run metadata, per-platform evidence and source proof are alongside them in ci-correction-submitted.json, correction-*-request.txt, correction-*-run.json, correction-*-evidence.json and correction-source-proof.json. No additional ask, source commit, push or protected-branch merge was made during this continuation.

Both authorized asks use the same scope:

tests/e2e/sabha-flow-scroll.spec.ts tests/e2e/live-sections.spec.ts tests/e2e/operator-fit.spec.ts tests/e2e/a11y-keyboard.spec.ts tests/e2e/sabha-flow-panel.spec.ts tests/e2e/sabha-flow-zoom.spec.ts tests/e2e/sabha-flow-now-next.spec.ts

unit=src/renderer/src/sabha-flow/flow-views.test.ts unit=src/renderer/src/sabha-flow/steady-reserve.test.ts unit=src/renderer/src/sabha-flow/flow-store.test.ts unit=src/renderer/src/sabha-flow/flow-store-drop.test.ts unit=src/renderer/src/sabha-flow/flow-store-now.test.ts unit=src/renderer/src/sabha-flow/flow-zoom.test.ts unit=src/renderer/src/sabha-flow/flow-page.test.ts unit=src/renderer/src/sabha-flow/keep-in-sight.test.ts unit=src/renderer/src/sabha-flow/flow-now-next.test.ts unit=src/renderer/src/operator/flow-area.test.ts

CHANGELOG proposal: The Sabha flow’s PDF view scrolls within its panel, with its tabs and zoom controls reachable and the empty space above them removed.

WINDOWS-GREEN s59-a25-flowscroll e4a75cef92958dd12a61cbd778e6a821ea3613d3: Windows a25-flowscroll-1130-123717-89513 e2e 45/0/0; Mac a25-flowscroll-1130-123717-89527 45/0/0; Mac specs: tests/e2e/sabha-flow-scroll.spec.ts tests/e2e/live-sections.spec.ts tests/e2e/operator-fit.spec.ts tests/e2e/a11y-keyboard.spec.ts tests/e2e/sabha-flow-panel.spec.ts tests/e2e/sabha-flow-zoom.spec.ts tests/e2e/sabha-flow-now-next.spec.ts unit=src/renderer/src/sabha-flow/flow-views.test.ts unit=src/renderer/src/sabha-flow/steady-reserve.test.ts unit=src/renderer/src/sabha-flow/flow-store.test.ts unit=src/renderer/src/sabha-flow/flow-store-drop.test.ts unit=src/renderer/src/sabha-flow/flow-store-now.test.ts unit=src/renderer/src/sabha-flow/flow-zoom.test.ts unit=src/renderer/src/sabha-flow/flow-page.test.ts unit=src/renderer/src/sabha-flow/keep-in-sight.test.ts unit=src/renderer/src/sabha-flow/flow-now-next.test.ts unit=src/renderer/src/operator/flow-area.test.ts; repeat=1 both; units 88/88 each; Ubuntu 10422 passed/32 existing skips each; zero e2e skips/retries; exact source frozen; lead review needed.
