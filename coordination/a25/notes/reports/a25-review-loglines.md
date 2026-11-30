# alpha.25 review: loglines

MERGE. 0 MUSTs; 0 SHOULDs.

Reviewed 30 Nov 2026, 22:13 AEDT. Worktree: N/wt/a22-a25loglines, branch s59-a22-a25loglines. Requested head: 43e848cc531120850d4701825c78903a1d14cbf3. Local app/phase1 and the merge base are both e327ffe93b1126af974ce294d71a1201181173b2. Reviewed git diff phase1...43e848cc5 and the surrounding code. The worktree is clean; diff --check is clean.

Read the reviewer prompt, alpha.25/common rules and their common-rule references; the original loglines prompt; all a25-loglines and a22-loglines progress/report files; the earlier loglines review; flaky-startup report/progress and its historical fix diff (read only); alpha23-plan's next-release tests entry; the QA25 entries in questions.md; file claims; and the recorded local and actual remote job logs.

## Scope and correctness

The original midnight-safe log-reader work is already in phase1. The current merge adds exactly three test files/changes: tests/e2e/access-stop.spec.ts, tests/e2e/visible-overlap.ts, and src/main/e2e-visible-overlap.test.ts. It adds no application implementation. The three files were claimed before editing (a21/a25-board.md:213, :272, :273).

The original prompt permits log-read changes only. The narrow geometry-reader expansion is explicitly authorized by the owner's recorded answer, “Authorize geometry-check fix (Recommended)” (reports/a25-loglines-progress.md:41), with the proposed scope immediately above it. This diff stays within that approval.

- tests/e2e/access-stop.spec.ts:208 retains the existing control selectors and notice exclusions. It gathers numeric viewport/ancestor bounds inside the page, then checks them outside page.evaluate at :233; the imported helper is not referenced from the browser closure. At :220, absolute/fixed controls and their descendants retain the conservative rectangle check rather than assuming their ancestors clip them.
- tests/e2e/visible-overlap.ts:18 intersects each control with the viewport and the applicable axis of every clipping ancestor. Fully clipped controls cannot cover the footer; a visible portion that crosses the notice still fails. Nested clips, independent axes, touching edges and empty rectangles behave as the nine explicit cases require (src/main/e2e-visible-overlap.test.ts:22).
- I compared the entire access-stop file after the geometry helper against phase1: the remaining helpers and all existing test bodies are byte-identical. All notice-word, tooltip, status-region, dimensions, layout, data-show-control, show-continuation, accessibility, poll and timeout checks are preserved. No skip, added retry, longer timeout or real-clock sleep appears in the diff. The newly introduced geometry helper's red-to-fix test changes are formatting only.
- The earlier failure was the expected false positive: the original native job logs consistently report “it is over ‘Music steps aside for a video’”. The failed Mac test-failed-1.png shows the footer notice unobstructed; the control is below Audio's clipped viewport. The relevant clipping is present in src/renderer/src/operator/LiveColumn.tsx:86, :95 and :105. This change corrects that reader while retaining failures for visible and partially visible overlaps.
- The inherited log-lines.ts:46 still reads every dated file plus drashti.log, rechecks the listing after each read and rejects a persistently moving snapshot. Its separate instanceLines at :76 selects the last application start marker. I confirmed 44 e2e specs import the shared reader and no spec reads drashti.log alone; secrets.spec.ts scans all files, and access.ts:389 is the recorded console-diagnostic exception. No whole-history negative check is narrowed by this merge.

## UI, accessibility and show safety

There are no renderer, stylesheet, main-process implementation, audience-output or show-control changes. The new code measures existing controls only. No words or other content can newly reach the hall, stage, phones or stream, and no data-show-control moves.

The changed guard remains in the Pro and Simple access-notice tests at 1024×645. The unchanged access-stop matrix covers Pro/Simple at 1024×645 and 1410×900; operator-fit covers both modes at 1024×645, 1280×720 and 1410×900; the keyboard suite covers both modes, and the existing notice status-region, whole spoken words, tooltip and axe checks remain. All three required operator safety specs ran in both final requests. This test-only diff changes no colour, forced-colour rule, animation or reduced-motion behavior. No additional forced-colours/reduced-motion run is claimed.

## Red-first and local evidence

Red commit 6bfa091c590474b5e8b1dc83c98b614834e6f82c precedes fix 43e848cc531120850d4701825c78903a1d14cbf3. I read the red helper, its diff to the fix and N/logs/a22-a25loglines/unit-204529.log: four clipping cases fail for true-versus-false overlap, while five safety/boundary cases pass. N/logs/a22-a25loglines/a25-visible-overlap-fix.log then records 9/9 passed. The earlier abandoned afb168dcc lock wait is not being counted as a red run; the inherited implementation's actual red is separately recorded at ced3295c6 in unit-230744.log.

N/logs/a22-a25loglines/checks-a25loglines-geometry-final.log records all three typechecks, eslint, Prettier and build at exit 0, plus 43 unit files / 298 tests passed. N/bin/checks:16 supplies --noEmit --composite false for tsconfig.e2e.json. The recorded Unicode check is clean. No additional local test or CI run was started by this review.

## Actual CI verification

I fetched the job logs directly with gh api --allow-escape-sequences and independently checked run metadata and dispatched commit trees/parents. Both final runs completed successfully on attempt 1. Each scratch commit has tree 91f522e5b97106f30ba6373310d9ff40983b20e8, exactly the reviewed head's tree, and first parent 43e848cc531120850d4701825c78903a1d14cbf3.

| Platform | Request | Run / native job | E2E passed/failed/flaky/skipped | Selected units |
| --- | --- | --- | --- | --- |
| Windows | a22-a25loglines-1130-205017-10254 | 46394374715 / 141773131039 | 69/0/0/0 | 5 files, 34/34 |
| Mac | a22-a25loglines-1130-205017-10269 | 46394412815 / 141773320270 | 69/0/0/0 | 5 files, 34/34 |

Each final native log has 69 passing case records, zero Retry # markers and repeat=1. The repaired Simple access-stop case at :638 passes on each platform. The complete requested spec manifest is present in both the runtime SPECS value and the actual passing case records:

| Spec | Passing cases on each platform |
| --- | ---: |
| a11y-keyboard.spec.ts | 8 |
| access-lock.spec.ts | 5 |
| access-stop.spec.ts | 18 |
| live-sections.spec.ts | 3 |
| no-sound.spec.ts | 1 |
| operator-fit.spec.ts | 16 |
| recovery.spec.ts | 8 |
| stream-live.spec.ts | 10 |

The five requested units actually ran on each platform: e2e-log-instance (3), e2e-log-lines-move (3), e2e-log-lines (4), log (15), and e2e-visible-overlap (9). Both logs say 0 of 1 runs failed.

Final Ubuntu jobs 141764534899 and 141764660798 each report 1,199 passed files / 2 inherited skipped files, 10,431 passed tests / 32 inherited skipped tests. Both secret-scan jobs succeeded. The other skipped matrix jobs are the quick-check workflow's unselected jobs, not skipped requested specs.

I also fetched the first-pair native logs: Windows job 141740539853 reports 204 passed / 3 failed, and Mac job 141741440973 reports 68 passed / 1 failed. Every failure and automatic retry reports the same clipped Music-steps-aside rectangle. Those failed attempts are not treated as readiness evidence; the final pair tests the committed correction. Two asks per platform were used; this review made none.

Final run links: [Windows](https://github.com/Priyansh9121/drashti/actions/runs/46394374715), [Mac](https://github.com/Priyansh9121/drashti/actions/runs/46394412815). Builder evidence remains in N/logs/a22-a25loglines/; independently fetched review logs and source/case summaries are in [local-evidence-on-A]

Both new commits' author and committer match the worktree's configured owner, Priyansh9121 with the configured noreply email. Neither commit contains Co-Authored-By, assistant/tool names or a skip-CI marker. No dependency was added. This reviewer changed no app/test code, made no commit and started no CI.

REVIEW loglines 43e848cc5: MERGE
