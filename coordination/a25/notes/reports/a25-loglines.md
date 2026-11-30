# alpha.25 loglines refresh

Status: WINDOWS-GREEN; final Windows and Mac verified. Updated 2026-11-30 21:26:23 AEDT.

Worktree: `N/wt/a22-a25loglines`; branch `s59-a22-a25loglines`; head `43e848cc531120850d4701825c78903a1d14cbf3`.
CI identity: `a22-a25loglines`. Current local phase1 `e327ffe93` is contained. No push or merge into phase1 by this builder.

## Result and scope

The midnight-safe log readers and the original four spec migrations were already integrated into phase1. The refresh fast-forwarded the recorded `19e0d0fe3` head, audited the readers (44 e2e specs import log-lines; none reads drashti.log alone), and preserved whole-history logLines/logText plus separate current-start instanceLines. No log-reader implementation changes were needed.

Fresh CI exposed a deterministic geometry-reader fault in `access-stop.spec.ts:614`: the status-bar notice was compared with the full rectangle of the Music steps aside control below Audio's clipped viewport. The failed screenshot shows the footer notice unobstructed. The independent fit guards pass because they already account for clipping.

The original piece prompt restricts edits to log reads. The owner explicitly approved expanding scope in this chat, word for word: **“Authorize geometry-check fix (Recommended)”**. That approval and the question's exact proposed scope are retained in `reports/a25-loglines-progress.md`.

The repair is test-only. The guard measures numeric control/ancestor bounds and checks the intersection left visible by the viewport and each clipping axis. Out-of-flow controls retain the original full-rectangle check. Visible overlaps and partially clipped controls whose visible parts overlap still produce findings. All notice words, dimensions, position checks, test bodies, polls and timeouts are unchanged; the existing test bodies were compared byte-for-byte with the base. No app changes or added dependencies/assets; no skips or timeout changes.

## Commits and local proof

- Red `6bfa091c590474b5e8b1dc83c98b614834e6f82c`: extract the original raw-rectangle comparison into `tests/e2e/visible-overlap.ts`, wire it into the existing guard, add `src/main/e2e-visible-overlap.test.ts`. Locked `unit-204529.log`: **4 failed / 5 passed**, for the intended clipping reasons.
- Fix `43e848cc531120850d4701825c78903a1d14cbf3`: intersect with valid ancestor clipping bounds. The nine cases cover full clipping, visible and partially visible overlaps, overlap confined to a clipped part, horizontal clipping, per-axis overflow, nested clips, touching edges and zero-area rectangles. Locked green proof: **9/9**.
- `checks a25loglines-geometry-final`: **ALL CLEAN**, 43 files / **298 tests passed**, all three typechecks (including e2e with `--noEmit --composite false`), eslint zero warnings, Prettier and build exit 0. Fresh Unicode and diff checks clean. No local e2e.
- Worktree owner identity retained; no co-author line. Source clean and frozen for the final pair.

## CI evidence

First pair on `e327ffe93`, fully reviewed before the final pair:

- Windows `a22-a25loglines-1130-195028-77008`, [run 46385172685](https://github.com/Priyansh9121/drashti/actions/runs/46385172685), job `141740539853`: **204 passed / 3 failed / 0 flaky / 0 skipped**, repeat 3. The same geometry guard fails all three runs and each automatic retry; no other cause. Selected units **25/25 x3**, zero failed runs.
- Mac `a22-a25loglines-1130-195028-77023`, [run 46385206842](https://github.com/Priyansh9121/drashti/actions/runs/46385206842), job `141741440973`: **68 passed / 1 failed / 0 flaky / 0 skipped**. The same guard fails first attempt and retry. Selected units **25/25**.
- Both first Ubuntu gates: **10,422 passed / 32 inherited skips**, 1,198 passed files / 2 skipped files; secret scans green. Retry attempts are rejected as readiness evidence.
- Actual job logs, cleaned logs and failed reports are preserved in `N/logs/a22-a25loglines/` and the request-specific `N/ci/results/*-report/` folders.

Final pair on corrected `43e848cc531120850d4701825c78903a1d14cbf3` (requests **2/2 per platform**, no further asks authorized):

- Windows `a22-a25loglines-1130-205017-10254`, [run 46394374715](https://github.com/Priyansh9121/drashti/actions/runs/46394374715), job `141773131039`, repeat 1: **69 passed / 0 failed / 0 flaky / 0 skipped**, zero retries; all 8 requested specs verified from actual case lines; **5 selected unit files / 34 passed**, 0 of 1 runs failed.
- Mac `a22-a25loglines-1130-205017-10269`, [run 46394412815](https://github.com/Priyansh9121/drashti/actions/runs/46394412815), job `141773320270`, repeat 1: **69 passed / 0 failed / 0 flaky / 0 skipped**, zero retries; all 8 requested specs verified from actual case lines; **5 selected unit files / 34 passed**, 0 of 1 runs failed. The repaired Simple Mode case at `access-stop.spec.ts:638` passes on both platforms.
- Both final Ubuntu gates: **10,431 passed / 32 inherited skips**, 1,199 passed files / 2 skipped files; secret scans green. Actual platform/Ubuntu logs and machine-readable summaries are retained with the `final-` prefix in `N/logs/a22-a25loglines/`.
- Both dispatched scratch trees and first parents were verified against the corrected committed source with GitHub's commit API; proofs `final-windows-source.json` / `final-macos-source.json`. Manifest `a25-final-ci-manifest.json`. Source remains frozen.

Full specs on both final requests:

- `tests/e2e/access-lock.spec.ts`
- `tests/e2e/access-stop.spec.ts`
- `tests/e2e/no-sound.spec.ts`
- `tests/e2e/stream-live.spec.ts`
- `tests/e2e/recovery.spec.ts`
- `tests/e2e/live-sections.spec.ts`
- `tests/e2e/operator-fit.spec.ts`
- `tests/e2e/a11y-keyboard.spec.ts`

Selected units on both final requests:

- `src/main/e2e-log-instance.test.ts`
- `src/main/e2e-log-lines-move.test.ts`
- `src/main/e2e-log-lines.test.ts`
- `src/main/log.test.ts`
- `src/main/e2e-visible-overlap.test.ts`

## Handoff

CHANGELOG: no operator-facing line (tests only).

READY for the release lead’s review/merge of the two new test commits; the original log-reader work was already integrated. All original test bodies remain unchanged, and the owner-approved geometry guard still rejects visible overlaps. The branch is clean and frozen at the exact tested source. All application/test file claims are released to the lead. No questions remain for this piece. Both 2/2 request allowances are used; no further asks. Full dated history: `reports/a25-loglines-progress.md`.

WINDOWS-GREEN s59-a22-a25loglines 43e848cc531120850d4701825c78903a1d14cbf3: Windows a22-a25loglines-1130-205017-10254 e2e 69/0/0; Mac a22-a25loglines-1130-205017-10269 69/0/0; Mac specs: tests/e2e/access-lock.spec.ts tests/e2e/access-stop.spec.ts tests/e2e/no-sound.spec.ts tests/e2e/stream-live.spec.ts tests/e2e/recovery.spec.ts tests/e2e/live-sections.spec.ts tests/e2e/operator-fit.spec.ts tests/e2e/a11y-keyboard.spec.ts unit=src/main/e2e-log-instance.test.ts unit=src/main/e2e-log-lines-move.test.ts unit=src/main/e2e-log-lines.test.ts unit=src/main/log.test.ts unit=src/main/e2e-visible-overlap.test.ts; repeat=1 both; selected units 34/34 each; zero e2e skips/retries; exact source trees verified.
