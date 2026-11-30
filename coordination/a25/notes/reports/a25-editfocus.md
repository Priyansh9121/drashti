# alpha.25 editfocus

Branch: `s59-a25-editfocus`; worktree: `wt/a25-editfocus`; base: `b27ef6de2` (published alpha.24).

## Cause and fix

`Editor` set `focusAfter.current` in Add/Remove, then consumed it in an unbounded passive effect. A preview time-update render can leave that effect pending. React flushes the previous commit's passive effects before starting new synchronous work (`performSyncWorkOnRoot`, the installed React DOM source). If Add has already put the new field name in the ref, the older effect clears that request against the old DOM. The part renders later with no request remaining, so focus stays on Add. This is a product race, not an assertion race.

The original gate run `46223824996`, attempt 1, job `141226727550`, confirms the reported exact failure: Part 9 start expected, Add a part received; 504 passed / 0 failed / 1 flaky. The saved text log is `logs/a25-editfocus/gate3-original-windows-black-part1.log`. The latest job attempt is successful and is not the original failure.

Restore focus in a layout effect depending on `parts`, after those fields and refs commit. An unrelated preview's passive effect no longer consumes the request. This also restores focus before a mutation observer/keeper can react when the tenth part disables Add. No keeper change, new library, UI words, existing e2e assertion, timeout, retry or skip was changed.

## Red evidence

- `b2e229c85`: initial Red test commit, using the actual EditVideoDialog / LoadEditor / Editor component functions with isolated hook commit/layout/passive phases and a minimal focus target stand-in.
- `34d995a4e`: isolate browser-only visual shell imports; no product change. The first fixture-only run needed this isolation (`document` absent in Node).
- Valid red: locked `unit-101506.log`, 5 failed / 0 passed for the expected focus assertions. Add for parts 2, 9 and 10 stays on Add after an older preview effect runs before the new field commits; removing part 10 attempts the still-disabled Add and loses focus; the tenth Add has not restored focus at layout completion.
- Normal add steps remain setup assertions in every applicable case, so the fixture also proves the ordinary path works before inducing the race.
- Chromium keyboard/focus-keeper behavior is covered by the unchanged repeated e2e suites on Windows and Mac; the deterministic test controls scheduling, not a real browser.

## Validation

Fix commit: `6f64111078635518bda1889d7b657a5f8305e781`.

`checks-editfocus-clean` ALL CLEAN: node/web/e2e typechecks exit 0; ESLint 0; Prettier 0; 14 unit files / 91 tests passed; build exit 0. All five new regression cases pass. Unicode and `git diff --check` are clean. No local e2e has run. Earlier checks had the same green unit/type/build counts with harness-only lint errors, all corrected before CI.

CI requested on the identical clean committed head (one of two allowed asks per OS):
- Windows `a25-editfocus-1130-102403-23789`, repeat 5.
- Mac `a25-editfocus-1130-102406-23814`, repeat 3.
- Exact first-request specs/units in `logs/a25-editfocus/ci-manifest.json`.
- Both Ubuntu prerequisites passed: 1,194 files / 10,402 tests, 2 files / 32 existing tests skipped; new regression 5/5. Saved actual logs `windows-ubuntu.log` and `mac-ubuntu.log`.
- Mac platform job `141539328771` stopped before selected units/e2e: its workflow accepts only `src/*.test.ts`, while I named the no-JSX fixture `.test.tsx`. `mac-platform-first.log` preserves the exact selector rejection. The superseded Windows first request was withdrawn immediately.
- `1aeef1e2c` corrects this with a 100% filename-only rename to `src/renderer/src/library/edit-video-focus.test.ts`; no assertions or product code changed.
- Current phase1 `74c3b3534` merged into this branch as `ee21ca6f4dd3a131b9a6812f028e3ca70a1c5b38` (incoming manual phone-picture test updates only). Locked checks rerunning before final replacement asks.

Required requests: edit-video-parts, focus-keeper, focus-review plus live-sections, operator-fit and a11y-keyboard, Windows repeat 5 and Mac repeat 3. Units include the new regression and the focus-keeper tests.

## Changelog line

Edit Video keeps the keyboard on a new part's start while its preview updates, and returns it to Add a part after removal.

## Final requests

Head: `ee21ca6f4dd3a131b9a6812f028e3ca70a1c5b38`, including current phase1 `74c3b3534`. `checks-editfocus-ci-name` ALL CLEAN: all three types, ESLint, Prettier, 14 unit files/91 tests and build passed; Unicode/whitespace clean. Exact workflow .test.ts selector validated. Source frozen.

Second and final asks per OS:
- Windows `a25-editfocus-1130-104127-40967`, repeat 5.
- Mac `a25-editfocus-1130-104132-41083`, repeat 3.
- Six specs and three selected units listed in `logs/a25-editfocus/ci-final-manifest.json`.

## Verified final results

- Windows request `a25-editfocus-1130-104127-40967`, run `46324838765`, platform job `141544292867`: **205 passed / 0 failed / 0 flaky / 0 skipped**, repeat 5, zero Retry markers. Selected units: 3 files / 26 passed in each of 5 runs (130 total).
- Mac request `a25-editfocus-1130-104132-41083`, run `46324857593`, platform job `141545709476`: **123 passed / 0 failed / 0 flaky / 0 skipped**, repeat 3, zero Retry markers. Selected units: 3 files / 26 passed in each of 3 runs (78 total).
- Both final Ubuntu jobs: 1,194 files / 10,402 tests passed, 2 files / 32 existing tests skipped, 0 failed. Full lint/typechecking and secret scans green.
- Exact tested tree `84229c1c6491b6232c00fee2572f466015cb10e1` matches local HEAD. Both dispatcher wrappers have `ee21ca6f4dd3a131b9a6812f028e3ca70a1c5b38` as their parent; local worktree is clean. Full logs and structured per-spec counts are saved under `logs/a25-editfocus/` and `ci-final-manifest.json`.
- The requested original specs passed exactly: edit-video-parts 5/5 Windows, 3/3 Mac; focus-keeper 30/30 Windows, 18/18 Mac; focus-review 35/35 Windows, 21/21 Mac. Required live-sections/operator-fit/a11y-keyboard neighbors also passed in every repeat.

## Commits and review locations

- `b2e229c85`, `34d995a4e`: committed deterministic RED before any product fix; 5 expected focus failures after browser-only fixture isolation.
- `6f6411107`: product fix at `src/renderer/src/library/EditVideoDialog.tsx:176`; deterministic regression cases now at `src/renderer/src/library/edit-video-focus.test.ts:172`.
- `1aeef1e2c`: identical no-JSX test renamed to `.test.ts` for the workflow's existing selector.
- `ee21ca6f4`: current phase1 integration, final checked and CI-tested head.

Builder handover complete; lead review and merge are the lead's next steps. No push, phase1 checkout edit, local e2e, assertion loosening, timeout/retry change, library or software download was performed. Two requests per platform used; no more requests pending.


WINDOWS-GREEN s59-a25-editfocus ee21ca6f4dd3a131b9a6812f028e3ca70a1c5b38: Windows a25-editfocus-1130-104127-40967 e2e 205/0/0; Mac a25-editfocus-1130-104132-41083 123/0/0; Mac specs: tests/e2e/edit-video-parts.spec.ts tests/e2e/focus-keeper.spec.ts tests/e2e/focus-review.spec.ts tests/e2e/live-sections.spec.ts tests/e2e/operator-fit.spec.ts tests/e2e/a11y-keyboard.spec.ts unit=src/renderer/src/library/edit-video-focus.test.ts unit=src/renderer/src/ui/focus-keeper.test.ts unit=src/renderer/src/library/edit-video.test.ts
