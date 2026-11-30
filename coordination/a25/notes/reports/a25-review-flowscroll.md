# alpha.25 flowscroll review

Reviewed 2026-11-30 19:37 AEDT against QA25-FLOWSCROLL-1 and the owner's screenshot.

- Worktree: `${NOTES_ROOT}/wt/a25-flowscroll`
- Branch/head: `s59-a25-flowscroll`, `e4a75cef92958dd12a61cbd778e6a821ea3613d3`
- Local app `phase1` and merge base: `0be926329aac64a56f65faed5e1e099b20efa546`
- Reviewed `git diff phase1...e4a75cef9`, surrounding components, both flowscroll progress/report files, original and continuation prompts, binding common rules, file claims, and QA25 questions/answers.

## Verdict: MERGE

**0 MUSTs.** No blocking correctness or scope defect found. One non-blocking test-coverage SHOULD follows.

## SHOULDs

1. **Check the focused control's visibility before repairing scroll position.** `tests/e2e/sabha-flow-scroll.spec.ts:216`. After focusing the PDF tab and tabbing to Zoom out and Zoom, the test calls `showControls()` before checking containment/hits. A future regression that leaves keyboard focus outside the visible scroller could therefore pass: focus assertions succeed, then the helper scrolls the controls back into view. Add visibility/containment assertions for each focused control before this helper; retain the helper for the separate check that both rows can be displayed together. This is a coverage gap, not an observed defect in the reviewed implementation.

## Implementation and edge-case review

- `src/renderer/src/sabha-flow/FlowNowNext.tsx:245` drops the reserved minimum height only when the operator's PDF view requests `compact`. This removes the reported blank space above the tabs while retaining the read list's steady reserve. The phone callers do not request compact layout and retain their existing words, language attributes, read-only behavior and live announcements.
- `src/renderer/src/sabha-flow/SabhaFlowPanel.tsx:174` keeps the panel body as the shared native scroller and reserves its scrollbar gutter. At `:366` and `:376`, the PDF container cannot shrink below its minimum frame, so the tabs and zoom toolbar scroll with the file/current lines instead of being squeezed under the PDF. The PDF's existing inner pan/zoom viewport remains intact.
- `SabhaFlowPanel.tsx:248` establishes the list's allocation from the current DOM box and retains that allocation in PDF view. Together with the layout effects at `SabhaFlowPanel.tsx:73` and `FlowNowNext.tsx:214`, this addresses the previously recorded late allocation movement before ready controls can be used. No sleep or larger timeout was introduced.
- The new six-case matrix covers Pro and Simple at **1024x645, 1280x720 and 1410x900**. It checks gap/order, whole-control containment and real hit targets, 400% zoom, a deliberately shortened panel, shared scroll displacement, keyboard order, longer Next up text and unchanged surrounding geometry. Existing panel/zoom/Now-and-Next specs also cover scan-only PDFs, replacement/removal, restart, Gujarati, typed zoom, pan, read-list stability and paired-phone behavior.
- Accessibility source review retained the tab/tabpanel relationships, control labels, focus order, live-region behavior and hidden measurement copies. Existing CI includes the panel's accessibility checks and keyboard suite. Reduced motion and forced colours were source-reviewed: no new animation or colour rule is added, and the existing reduced-motion suppression and forced-colour selected-tab underline remain applicable. The new geometry matrix does not explicitly emulate those media preferences; no new local UI run was performed during review.
- No hall, stage or stream rendering path changes; no new phone content; no `data-show-control` attribute or show-control handler changes. The measured surrounding layout remains fixed in the new regression cases. Imports and callers were checked to confirm the panel-specific compact layout stays in the operator window.

## Red-first and test integrity

`09aaaa3a4` contains only the new failing spec, committed at 10:13:55 AEDT. Freshly retrieved GitHub run `46322341339`, Windows job `141536534726`, confirms **39 passed / 6 failed / 0 flaky**: every new mode/size case failed, including the actual **137–225 px** gap against the unchanged **16 px** limit. Its CI wrapper `3debc8c1b7d1ec315a7fd1e8eba631835e289528` has sole parent `09aaaa3a4` and exactly that commit's tree. The first production fix `4dc02b858` was committed at 10:42:21 AEDT, after the red job finished at 10:38:42 AEDT.

Compared the initial red spec with the final spec. All geometry assertions and numeric thresholds remain. The hit probes moved from corners that can lie outside Depth's circular buttons to five points on their painted surfaces; full-box containment remains checked. The scroll setup now brings both control rows into view together. No existing test was modified, no assertion was removed, and no timeout increase, skip, added retry, real-clock sleep or CI-config relaxation appears in the piece's diff. The keyboard coverage limitation is recorded above. Earlier failed/flaky CI was followed by the actual sizing correction `4ab668d4b`, not an unchanged rerun.

## Independently verified CI

Retrieved the actual job logs with read-only `gh api` calls during this review; did not rely on the progress report's totals.

| Proof | Run / job | E2E passed/failed/flaky | Selected units |
|---|---|---|---|
| Windows red, `09aaaa3a4` | `46322341339` / `141536534726` | **39/6/0** | **88 passed**, 10 files |
| Windows correction | `46336016322` / `141580516120` | **45/0/0** | **88 passed**, 10 files |
| Mac correction | `46336040513` / `141579773412` | **45/0/0** | **88 passed**, 10 files |

Both correction runs are completed/successful. Each platform log contains all seven requested specs, all six new mode/size cases and **zero e2e skips or retry lines**: `sabha-flow-scroll`, `live-sections`, `operator-fit`, `a11y-keyboard`, `sabha-flow-panel`, `sabha-flow-zoom` and `sabha-flow-now-next`.

The GitHub commit API independently confirms Windows wrapper `8ff5f098ff7922e2a8aba2591349a5249e2bac01` and Mac wrapper `ac4191f4462687696fbae00177c734fc9c8ee1d3` each have sole parent `e4a75cef92958dd12a61cbd778e6a821ea3613d3` and exactly its tree, `d5dd3bf48dcece501bb5828a225a5c312d662358`.

Fresh Ubuntu job logs `141576408532` and `141576488871` each confirm **1198 files / 10422 tests passed**, with **2 files / 32 pre-existing skips**. The recorded locked local `checks-ci-correction.log` has all three typechecks, eslint, Prettier, build and 10 files / 88 units passing. The progress file's 12:34 release-lead authorization covers the additional one Windows and one Mac correction ask, repeat 1; the submitted request snapshots hold the required scope and reviewed head.

## Scope and identity

The only changed files are `src/renderer/src/sabha-flow/SabhaFlowPanel.tsx`, `src/renderer/src/sabha-flow/FlowNowNext.tsx` and `tests/e2e/sabha-flow-scroll.spec.ts`, all claimed by flowscroll on `a21/a25-board.md:1` and `:65`. The two unused claims were released. No dependency, shared style, output or workflow file changed. All five piece commits/merges use the configured owner identity for author and committer; no Co-Authored-By trailer or tool name appears in their messages.

Review made no app-code changes, commits, merges, test runs or CI asks. The worktree remained clean at the requested head, and `git diff --check phase1...e4a75cef9` passed.

REVIEW flowscroll e4a75cef9: MERGE
