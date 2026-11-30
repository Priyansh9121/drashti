# motionpanels, alpha.24

Branch: s59-a22-motionpanels. Head: f10760d3c39092eb4a947d46e10fa7059103bc95. Base: phase1 2dcb12ed1 (merged for review continuation); contains rewritten 09d34203a.

Structural motion now uses the existing durations and curves. The Library opens with a small Lively slide/fade or a Calm fade, closes immediately for focus and show keys, and leaves only an inert, clipped copy. Calm exits reuse the existing fade-only fold copy. Dragging the sheet aside consumes its entrance instead of replaying it.

Idle library rows use scroll-relative, keyed snapshots for additions/removals. Virtual rows mounting during a scroll and switches between views are not mistaken for membership changes. A show-control row, its ancestor or an output picture never becomes an animation target. Playlist opening still has its existing stagger, now on inert decorative edges; editing a show row or a list in use acknowledges the edit with a stationary edge. Its final data/hit boxes are installed immediately. The old 180 ms Up/Down feedback remains without translating a show button.

The JavaScript runner cancels before the next paint on Off, reduced motion, a show change, loss of the chip gate or entry into an animated list by pointer/keyboard/scroll/drag. A new move replaces a previous move on the same target. Fold callbacks recheck safety after React commits. Tab and fold markers are consumed on their actual finish/cancel. Drag lift, drop-target and settle feedback is inert decoration; the source's size/position and native drag semantics remain unchanged.

No new packages, downloads, GPU contexts, filters or output code. New effects use existing solid paint, transform and opacity. New first-use tracing checks every createGraphicsPipeline after the normal warm-up; the start must actually make pipelines on Mac. No local e2e/performance/picture run was made. No test was loosened, skipped, retried or given a raised existing timeout. Existing motion.spec.ts and all other pieces' claims remain untouched. No new UI words; shared guides/README are claimed by proappear and were not edited.

## Red-first evidence

- 47f2908ca: target/interaction/scroll/cancellation regressions committed first. unit-082717.log: 7 failed / 2 passed for the intended gaps.
- 6292f91d7: initial structural integration regressions committed before implementation, but NOT observed running red on the corresponding unfixed tree. Its Windows request was withdrawn before e2e.
- 0e152cf5e: overlapping moves and expanded cancellation coverage. unit-083754.log: 1 failed / 16 passed, because the previous transform was not cancelled.
- 2a6629447: implementation and completed integration coverage, including the pipeline case added with the implementation. This is NOT integration run-red evidence; no unfixed-tree run of that case is recorded.

## Local validation

- unit-083220.log: 4 files / 53 passed, 0 failed.
- checks-motionpanels-1.log: 61 files / 356 passed and build passed; new-code type/lint findings corrected.
- checks-motionpanels-2.log: 61 files / 364 passed, all 3 typechecks, format and build passed; one unnecessary assertion in the new test helper corrected.
- checks-motionpanels-final.log: ALL CLEAN, all 3 typechecks, zero-warning eslint, prettier, build; 61 files / 364 passed, 0 failed.
- node scripts/unicode-check.mjs: No hidden characters.
- git diff --check and staged diff check clean; worktree clean at the committed head; owner git identity only.

## Withdrawn Windows request

Ask a22-motionpanels-1128-084407-59869, on 2a66294476843446077f204e4154cd161f9c4dbb, os=windows repeat=1, run 46072270278: WITHDRAWN 08:58 after the candidate superseded its source. Ubuntu 140751772409 passed 9,901 tests, 32 existing skips, zero failures; type/lint and secret scan green. Windows 140755528124 was cancelled during native build, before any e2e verdict. No second ask has been sent.

tests/e2e/motion.spec.ts tests/e2e/live-sections.spec.ts tests/e2e/operator-fit.spec.ts tests/e2e/a11y-keyboard.spec.ts tests/e2e/small-window.spec.ts tests/e2e/library.spec.ts tests/e2e/playlists.spec.ts tests/e2e/playlist-rows.spec.ts tests/e2e/playlist-drag.spec.ts tests/e2e/library-and-tools.spec.ts tests/e2e/look-depth.spec.ts tests/e2e/warm-up.spec.ts tests/e2e/motionpanels.spec.ts unit=src/renderer/src/ui/structure-motion.test.ts unit=src/renderer/src/ui/fold.test.ts unit=src/renderer/src/ui/copy-look.test.ts unit=src/main/motion.test.ts unit=src/renderer/src/operator/PanelWarmUp.test.ts

The new spec now has 11 cases (including a first-frame-paused parent interaction regression): five Library preference/chip/focus/exit cases, show-row editing/arrival safety, idle versus active/scrolling library membership, native drag feedback, tab focus/no replay, and the first-use pipeline trace. The new renderer unit file has 17 tests; src/main/motionpanels-policy.test.ts adds three parent safety policy regressions.

## Operator checks for review

1. With Lively and a known chip, open/close the Library, switch its tabs, and fold a section; focus and show keys act immediately. Off and system reduced motion start no effect; returning to Lively does not replay an old arrival.
2. Add/remove/reorder items while the pointer or keyboard is in a list: the show targets never glide. While the library is idle its ordinary rows can settle into a new layout. Scrolling a virtual list starts no arrival.
3. Drag from the Library to an empty/full playlist and between playlist rows. The sheet stands aside, native row sizing stays stable, the target marks and the decoration settles, with no leftover overlays.
4. Review the new GPU trace on Mac together with warm-up.spec.ts; no post-warm-up pipeline is allowed.

CHANGELOG: Panels and the Library settle smoothly, with drag and row-edit feedback that keeps show controls still and respects motion settings.



## Parent interaction correction, current candidate

Review after the first request exposed a remaining case: the rows were guarded, but a CSS arrival on their TabPanel/Library parent could continue when the pointer or keyboard entered the list. ef939f60f committed three policy regressions first; unit-085614.log proved 3 failed / 17 passed. d5685bc4b relocated those filesystem-based policy checks beside the existing main motion audit, preserving all assertions and the renderer Node-API boundary.

1b2605c1c9a6302d0b6d6e84e6f4081ecf038959 settles those parent animations with CSS on hover/focus, including Library search hits. Existing whenArrived consumes the cancelled marker immediately, so leaving the list cannot replay it. A new integration case pauses each arrival on its first frame before moving the pointer/focus into the list, making the regression independent of CI input latency.

checks-motionpanels-parent-clean.log: ALL CLEAN, all three typechecks, zero-warning lint, formatting and build; 62 files / 367 passed / 0 failed. Unicode and git diff checks clean. The candidate is committed and clean.

Recommended next step: authorize exactly ONE replacement Windows request on the current head. Same 13 specs, now six unit files including the new parent policy file; os=windows repeat=1. Exact candidate manifest: logs/a22-motionpanels/windows-replacement-manifest.json. No replacement request or Mac queue line has been sent.

tests/e2e/motion.spec.ts tests/e2e/live-sections.spec.ts tests/e2e/operator-fit.spec.ts tests/e2e/a11y-keyboard.spec.ts tests/e2e/small-window.spec.ts tests/e2e/library.spec.ts tests/e2e/playlists.spec.ts tests/e2e/playlist-rows.spec.ts tests/e2e/playlist-drag.spec.ts tests/e2e/library-and-tools.spec.ts tests/e2e/look-depth.spec.ts tests/e2e/warm-up.spec.ts tests/e2e/motionpanels.spec.ts unit=src/renderer/src/ui/structure-motion.test.ts unit=src/renderer/src/ui/fold.test.ts unit=src/renderer/src/ui/copy-look.test.ts unit=src/main/motion.test.ts unit=src/renderer/src/operator/PanelWarmUp.test.ts unit=src/main/motionpanels-policy.test.ts

BLOCKED: one replacement Windows authorization is required by the user's ONE Windows ask limit; the original request is WITHDRAWN and the corrected head has no Windows verdict. Recommend one replacement on 1b2605c1c9a6302d0b6d6e84e6f4081ecf038959.


## Authorized replacement Windows result and checked correction

The release lead authorized one replacement at 09:25 on 28 Nov, and the owner explicitly requested it in the continuation. Request a22-motionpanels-1128-092913-71171 sent exactly the same 13 specs plus all six named unit files, on 1b2605c1c9a6302d0b6d6e84e6f4081ecf038959, Windows repeat=1. Run 46076966220 tested wrapper 8798780ff52904349f3af168d5ef7a9cf1d9a675; its tree exactly matches the source.

Windows job 140770952727 failed: 108 passed / 1 failed / 0 flaky / 0 skipped; one configured retry repeated the same strict-mode error. Its six unit files passed 75/75. Ubuntu job 140766870429 passed 9,904 tests in 1,164 files, with 32 existing test skips and zero failures; type/lint and secret scan 140766870033 passed. All 13 specs ran; motionpanels passed 10/11, including the parent-interaction and pipeline-reuse cases. Verified per-spec counts and failure details: logs/a22-motionpanels/windows-replacement-evidence.json.

The tab-switch test at tests/e2e/motionpanels.spec.ts:255 failed at :279: its unscoped getByRole(tabpanel) resolved to both playlist-view-panel-playlists and library-panel-media. This is the committed regression demonstrated red by the Windows request. Commit 4689717ed changes that assertion to require zero [role="tabpanel"][data-lively] nodes, checking every panel under Off; subsequent no-replay, focus and unsafe-target assertions remain. No timeouts, retries or test verdicts were weakened.

checks-motionpanels-tab-guard.log is ALL CLEAN: three typechecks, zero-warning lint, formatting, six unit files / 75 passed / zero failed, and build. Unicode, staged diff and clean-worktree checks passed. No local e2e was run. This correction has no Windows verdict; the one authorized replacement has been used. Recommend one further request on the clean current head, with the exact unchanged 13-spec/six-unit list in logs/a22-motionpanels/windows-followup-manifest.json. That request has not been sent; no Mac queue line has been added.

BLOCKED: s59-a22-motionpanels 4689717ed6c83f4bbee4166f3da433ec6acf09eb: Windows a22-motionpanels-1128-092913-71171 / run 46076966220 on 1b2605c1c e2e 108/1/0, units 75/75; ambiguous tabpanel assertion fixed and locally checked at 4689717ed. Recommend authorizing ONE further Windows ask, same 13 specs + six units; corrected head has no Windows verdict.


## Authorized further Windows request

The newest release-lead authorization (09:58 28 Nov), confirmed by the owner continuation, authorizes ONE further Windows ask on 4689717ed. Request a22-motionpanels-1128-100026-95755 sent the exact unchanged 13 specs plus six named unit files, os=windows repeat=1. Run 46080045718 tests wrapper 9f931cedf4cad9dff1f112b85a9de3b170b131b9; its source tree exactly matches 4689717ed6c83f4bbee4166f3da433ec6acf09eb. The worktree is clean and frozen; awaiting actual Windows job-log counts.


## Further Windows result before the 10:47 review: reviewed head 4689717ed was WINDOWS-GREEN

Authorized request a22-motionpanels-1128-100026-95755 / run 46080045718 / Windows job 140781428086 succeeded on the exact source tree of 4689717ed6c83f4bbee4166f3da433ec6acf09eb. The completed job log verifies every requested spec: 109 passed, zero failed, zero flaky, zero skipped and zero Retry. All 11 motionpanels cases passed, including the corrected tab-switch case at :255, the paused parent-interaction regression and first-use pipeline reuse.

The six selected Windows unit files passed 75/75 (structure-motion 17, fold 20, copy-look 12, motion 12, PanelWarmUp 11, motionpanels-policy 3). Ubuntu job 140776673452 passed 1,164 unit files and 9,904 tests, with the 32 existing skips and zero failures; type/lint and secret scan 140776673962 passed. Per-spec/file evidence and same-tree proof: logs/a22-motionpanels/windows-followup-evidence.json.

The worktree remains clean and frozen at the authorized head. The exact same 13-spec/six-unit manifest was appended once to the lead Mac queue, as required by common rules. No direct Mac request or further Windows request was sent. Release lead Mac/review is next; the operator checks above remain the review steps.

WINDOWS-GREEN s59-a22-motionpanels 4689717ed6c83f4bbee4166f3da433ec6acf09eb: Windows a22-motionpanels-1128-100026-95755 e2e 109/0/0; Mac specs: tests/e2e/motion.spec.ts tests/e2e/live-sections.spec.ts tests/e2e/operator-fit.spec.ts tests/e2e/a11y-keyboard.spec.ts tests/e2e/small-window.spec.ts tests/e2e/library.spec.ts tests/e2e/playlists.spec.ts tests/e2e/playlist-rows.spec.ts tests/e2e/playlist-drag.spec.ts tests/e2e/library-and-tools.spec.ts tests/e2e/look-depth.spec.ts tests/e2e/warm-up.spec.ts tests/e2e/motionpanels.spec.ts unit=src/renderer/src/ui/structure-motion.test.ts unit=src/renderer/src/ui/fold.test.ts unit=src/renderer/src/ui/copy-look.test.ts unit=src/main/motion.test.ts unit=src/renderer/src/operator/PanelWarmUp.test.ts unit=src/main/motionpanels-policy.test.ts


## 10:47 review continuation: both MUSTs and SHOULD-1 fixed; review Windows is green

Current head f10760d3c39092eb4a947d46e10fa7059103bc95; local phase1 2dcb12ed1 merged by 8f52f6706, with no conflict or hand edit to a forbidden file. The review's older Windows green belongs to 4689717ed, not this candidate. The lead's old-head Mac ask a22-motionpanels-1128-105106-21022 also belongs to 4689717ed; it cannot validate these changes.

- MUST-1: the whole sheet stops on hover, not just its list/search hits. The layout effect consumes arrivals on pointer entry and checks its stationary existing container before the new section acquires hover. Close, tabs, search and tools are covered, including a pointer already there at mount. The first-frame-paused integration case now exercises each of those controls and reopens under the stationary pointer before checking no replay.
- MUST-2: membership checks newMotionNow before slideRows, and its stationary feedback no longer receives the legacy exemption. Start and active-animation guards retain opening/chip/quiet-show checks. Only the explicit playlist Up/Down handler can request old chipless 180 ms stationary acknowledgement, when the new gate is closed. New unit assertions inspect the appended feedback spans as well as the row, including cancellation for show, chip loss and unknown chip.
- SHOULD-1: all seven readiness sleeps were replaced. The test helper observes actual received engine revisions, makes/restores two placeholder blackout changes as an applied-state barrier (superseding a late initial snapshot), confirms the rendered badge state, and waits for the page's opening marker and a full quiet interval after the last received update. It restarts on later messages. A new integration regression delays engine messages by 700 ms and requires more than 800 ms since the final received update before a positive sheet arrival. Remaining elapsed waits test click acceptance, no replay, scroll behavior and completion over time.
- SHOULD-2: the original Red-first evidence bullets now explicitly distinguish committed-first integration coverage from actual run-red evidence. The pipeline case was added with implementation; no unfixed-tree integration run is recorded.

Observed review reds: 36853095a / unit-105317.log and final unfixed abd7f9d2e / unit-105449.log each record 12 failed / 23 passed in two files. These are 2 hover/entry source-policy failures, 1 readiness-sleep source-policy failure, 6 closed-gate child-span start failures and 3 active child-span cancellation failures. Opening-gate cases already passed; they are not claimed as newly observed failures. The extended integration and delayed-update cases are committed-first, NOT run-red: no local e2e was launched and no unfixed-tree CI ask was spent.

Focused fix verification unit-105500.log: 2 files / 35 passed. Final checks-motionpanels-review-final.log: ALL CLEAN, three typechecks, zero-warning lint, formatting, relevant ui/playlists unit folders plus named motion/warm-up files: 29 files / 195 passed / zero failures, and build. Unicode and git diff checks clean; owner identity throughout. Source fixes e19ecaaf3 and f10760d3c, integration red abd7f9d2e, safety red 36853095a.

Exact authorized review Windows manifest: logs/a22-motionpanels/review-windows-manifest.json. Same 13 specs and six named units, Windows repeat=1; 12 motionpanels cases and 90 selected unit tests expected. Prepared, not yet submitted at 2026-11-28T10:58:06+1100. No new Mac line yet. After Windows green, the lead must obtain the accelerated Mac first-use pipeline verdict before release acceptance.

Review Windows request submitted: a22-motionpanels-1128-105809-23964 at 2026-11-28T10:58:25+1100; exact manifest verified against dispatcher request. Current source remains frozen and clean; awaiting verdict.


## Review Windows verified: current frozen candidate is WINDOWS-GREEN

Authorized review ask a22-motionpanels-1128-105809-23964 / run 46085386035 / Windows job 140797095615 succeeded on the exact tree of f10760d3c39092eb4a947d46e10fa7059103bc95. Actual completed logs verify every requested spec: 110 passed, zero failed, zero flaky, zero skipped, zero Retry markers. All 12 motionpanels cases passed, including the delayed-update readiness regression at tests/e2e/motionpanels.spec.ts:346 and the expanded first-frame-paused control/mount-hover regression at :495. Windows selected units: six files / 90 passed / zero failed (structure-motion 29, fold 20, copy-look 12, motion 12, PanelWarmUp 11, motionpanels-policy 6).

Ubuntu 140793648442 succeeded with 1,174 unit files / 10,065 tests passed, 32 existing skips in two files, zero failures; type/lint/Unicode checks passed. Secret scan 140793648694 succeeded. Per-spec/file counts, raw log paths and exact-source proof are preserved in logs/a22-motionpanels/review-windows-evidence.json and review-windows-manifest.json.

Reviewer anchors: f10760d3c, src/renderer/src/ui/structure-motion.ts:30 and structure-motion.css:40 (all controls and mount hover); e19ecaaf3, structure-motion.ts:84 and motion.ts:820 (membership gate), playlists/OpenPlaylist.tsx:1409 (explicit Up/Down-only legacy fallback); tests/e2e/motionpanels.spec.ts:91 (actual readiness) and src/renderer/src/ui/structure-motion.test.ts:218 (child-span start/cancellation). Red commits 36853095a and abd7f9d2e preceded the fixes; observed unit red remains 12 failed/23 passed, while integration was committed-first and only observed running green on the fixed tree. No unfixed-tree integration failure is claimed.

The worktree is clean and frozen at f10760d3c39092eb4a947d46e10fa7059103bc95; identity, rewritten ancestor and no-source-difference checks passed again after CI. The identical 13-spec/six-unit manifest was appended ONCE for this review to the lead Mac queue (line 161). No direct Mac ask or further Windows request was sent. The lead must inspect the accelerated Mac first-use pipeline result on this source before release acceptance; this hand-in is WINDOWS-GREEN, not Mac-green or review MERGE.

WINDOWS-GREEN s59-a22-motionpanels f10760d3c39092eb4a947d46e10fa7059103bc95: Windows a22-motionpanels-1128-105809-23964 e2e 110/0/0; Mac specs: tests/e2e/motion.spec.ts tests/e2e/live-sections.spec.ts tests/e2e/operator-fit.spec.ts tests/e2e/a11y-keyboard.spec.ts tests/e2e/small-window.spec.ts tests/e2e/library.spec.ts tests/e2e/playlists.spec.ts tests/e2e/playlist-rows.spec.ts tests/e2e/playlist-drag.spec.ts tests/e2e/library-and-tools.spec.ts tests/e2e/look-depth.spec.ts tests/e2e/warm-up.spec.ts tests/e2e/motionpanels.spec.ts unit=src/renderer/src/ui/structure-motion.test.ts unit=src/renderer/src/ui/fold.test.ts unit=src/renderer/src/ui/copy-look.test.ts unit=src/main/motion.test.ts unit=src/renderer/src/operator/PanelWarmUp.test.ts unit=src/main/motionpanels-policy.test.ts


## 12:11 delta continuation: locally checked flake fixes; GPU cause BLOCKED

Current head `9f9fa5646028981be074f3a2f07ed160aa1ef631`, source tree `85986757a31de06ff1a7936721528be2def812db`. The old f10760d3c Windows-green line is superseded for this head: there is no new Windows or Mac verdict. This is not a merge-ready candidate.

The exact-source Mac red is ask a22-motionpanels-1128-112908-30226 / run 46088157067 / job 140806109438: e2e **106 passed / 1 failed / 3 flaky**. Both GPU attempts and all three first-attempt flaky traces, their error contexts, and warm/first-use GPU traces are copied to logs/a22-motionpanels/delta-mac-red/. The manifest preserves their SHA-256 hashes. No retry-only pass is accepted.

Observed reds precede the fixes: `2c82ec54b` / unit-121622.log ran **7 failed / 22 passed**; `2ef32a511` / unit-121731.log ran **9 failed / 22 passed**. They exercise delayed frame versus delayed React commit, CSS creation before animationstart delivery (including replay as a second object), preference/chip cancellation with a pending CSS finished promise, batched away-and-back preferences, and observer cleanup. These are actual unit reds. No unfixed-tree integration run is claimed beyond the supplied old Mac failures. The browser-only probe tests were then relocated from src/main/motionpanels-arrival.test.ts to src/renderer/src/ui/structure-probe.test.ts to preserve the Node/DOM type boundary; assertions are unchanged.

Candidate corrections in `9f9fa5646028981be074f3a2f07ed160aa1ef631`:

- tests/e2e/motionpanels-arrival.ts:2 captures and pauses at the React commit, before rendering. The failed Mac pause call took about 720 ms, longer than the 240 ms sheet entrance and its bounded fallback, so a first-frame sample could see zero even when an entrance had existed. The new regressions exercise both orderings and retain zero under a stationary pointer.
- tests/e2e/motionpanels-arrival.ts:32 observes CSSAnimation object creation during commit instead of relying on animationstart event delivery before the bounded marker cleanup. A WeakSet counts a given object once and a replay on the same element as a second arrival. The tab case now establishes the pointer/focus outside the pane and requires **exactly one** lively-arrive, retaining the original focus, Off and no-replay assertions. Whole-sheet hover and mount guards remain intact.
- src/renderer/src/ui/fold.ts:126 consumes trigger attributes synchronously and observes the appearance/chip changes, including oldValue for batched away-and-back changes. Pending CSS finished promises and a batched React state update can no longer leave a trigger available for reactivation. This addresses the production cancellation gap behind the held motion.spec.ts single-arrival failure; **the motionui-owned spec itself was not edited**. Its owner/lead still must coordinate and verify the held case on Mac.

Focused unit-121815.log was **31/31 green**. Initial locked delta-causes and delta-final checks each passed all 206 units and build but found new test DOM-boundary/mock typing/lint issues; those were corrected without weakening assertions. Final **checks-motionpanels-delta-clean.log ALL CLEAN**: all 3 typechecks, zero-warning lint, formatting, **30 files / 206 passed / zero failed**, build. Unicode, staged diff, clean-worktree and rewritten-ancestor checks passed. Owner identity only. No dependency, protected warm-up/render file, timeout, retry or skip setting changed.

### Remaining GPU blocker and concrete next step

Both preserved first-use traces contain the same five new createGraphicsPipeline descriptions: InverseCover/SolidColor; PerEdgeAAQuad with alpha image composition; AnalyticRRect with an image under MSAA load; TessellateStrokes with AnalyticClip under MSAA load; TessellateWedges/EvenOdd under MSAA load. Approximate trace-start correlation places the first two around Library open/focus and the latter three around drag/drop. **That is an inference, not a proven assignment to an operation or paint. It does not prove unrelated test work and does not justify changing isolation or accepting the pipelines.** The old traces do not carry operation clock markers.

The current held GPU case now marks every original first operation with begin/end performance marks in the same trace clock (`blink.user_timing`): playlist, Library-open-and-focus, each tab, drag-and-drop, Library-close, fold-open, fold-close, membership-addition. This is diagnostic instrumentation only, not a GPU fix. No surface/operation is pre-exercised and the existing `expect(pipelines(first)).toEqual([])` is retained exactly. This head has no accelerated result; the GPU MUST is not closed and none of the three flakes is claimed integration-clean.

Recommendation: release lead authorizes/runs the marked accelerated Mac diagnostic, coordinates the paint/warm-up owner (PanelWarmUp.tsx / protected render warm-up as attribution requires), then permits the proven paint fix in its proper ownership area. The delta review explicitly holds warm-up ownership changes for the lead; the common rules prohibit local e2e and a direct Mac ask. I did not bypass those boundaries or replace the missing accelerated verdict with software-rendered Windows green. Lead should also coordinate motionui's held motion.spec.ts case; its assertion is unchanged.

No Windows ask has been sent in this continuation (**0 of 2 used**), and no new Mac queue line was appended. The unsent same-13-spec proposal plus all seven units (including structure-probe.test.ts), expected selected units 101, is logs/a22-motionpanels/delta-windows-proposed.json. The two Windows asks are reserved for after the GPU cause is fixed, as ordered. Evidence summary: logs/a22-motionpanels/delta-evidence.json. No local e2e, direct Mac ask, push or merge was performed.

BLOCKED: s59-a22-motionpanels 9f9fa5646028981be074f3a2f07ed160aa1ef631: five new accelerated Mac GPU pipelines remain unresolved; recommend lead-authorized marked Mac diagnostic and warm-up-owner coordination. Red-first flake-cause fixes locally checked: 30 files/206 passed; Windows asks 0/2, no new Mac queue line.


## 13:08 removal decision: stop with BLOCKED; recommend alpha.25

Decision recorded 2026-11-28T13:16:36+1100, before the 15:08 AEDT maximum. The release lead explicitly authorized removing/replacing pipeline-producing effects, retaining only effects proven to create no new Mac pipeline, and stopping if the remaining set is too small. This continuation takes that stop condition. The entire branch remains HELD: no new motionpanels looks are recommended for alpha.24, and this is not a merge candidate. No production or test source was changed during this continuation; the old implementation remains on the held branch for alpha.25 investigation. No unverified replacement effect was installed.

### What was actually verified

A read-only, offline audit parsed all four available accelerated first-use traces: both exact-f10760d3c attempts in Mac run 46088157067 and both older-4689717ed attempts. All four create the same five descriptions. The two exact-source warm traces each contain 102 distinct created-pipeline descriptions; all five new descriptions are absent. Fourteen preserved evidence files match every recorded SHA-256 hash. The reproducible parser and full raw timestamps, pipeline use counts/areas, action intervals and coverage matrix are saved as logs/a22-motionpanels/removal-audit.py and removal-audit.json.

The five descriptions remain: InverseCover/SolidColor; PerEdgeAAQuad with image alpha composition; AnalyticRRect/image with MSAA load; TessellateStrokes/AnalyticClip with MSAA load; TessellateWedges/EvenOdd with MSAA load. Relative to each exact-source trace's first recorded event, the creation times are 181.853, 245.885, 1551.327, 1553.324, 1555.739 ms on attempt one, and 170.571, 218.176, 856.243, 860.100, 862.407 ms on the configured retry. These offsets are not claimed as the Playwright action clock.

The first two remain correlated with Library open/focus, and the final three with dragging onto the destination. This does NOT prove that a particular added effect makes each pipeline. The saved GPU traces use MAC_MACH_ABSOLUTE_TIME, have no motionpanels operation marks and contain no common clock sample with the Playwright actions. Their shader descriptions expose render steps and areas, not the originating DOM node. Library open also focuses a normal search control and can suppress the entrance via its pointer guard; dragging also draws normal source/target content. It would be dishonest to label those ordinary interactions unrelated or to claim that removing a rounded edge alone removes these compilations. No such isolation or assertion change was made.

### Why no worthwhile subset can be retained under the decision

- Library entrance: no isolated accelerated evidence separates its whole-sheet animation from normal Library/focus paint and hover cancellation. It cannot be retained as proven safe.
- Drag lift/drop/settle outlines: the three-creation cluster overlaps native drag work and the new decoration. No individual outline has a proven zero-new result.
- Library cloned exit: runs after all five pipelines have already been created. Seeing no later compilation is not proof that this effect only needs the normal warm-up set.
- Idle Library membership arrivals/reorders: the GPU sequence imports before the measured first-use sequence, then opens/switches/drags. It never exercises these idle membership changes, so it supplies no accelerated zero-new proof for them.
- Playlist stagger on decorative edges: the first opened playlist is empty. This sequence therefore never exercises a populated first stagger. Its apparent no-new interval is not validation of the added effect.
- Playlist membership feedback: tested after the drag has already populated the pipeline cache. Its lack of a further creation cannot establish warm-up-only reuse.
- Tab/fold cleanup, trigger consumption and active cancellation: useful safety corrections to existing motion, not a worthwhile remaining set of new motion looks. Their earlier 30-file/206-unit local result remains prior evidence only; it is not a fresh Mac verdict.

The viable Mac-proven new-effect set is therefore empty on the available evidence. Recommend moving the full motionpanels feature to alpha.25, preserving the genuine earlier red evidence and candidate safety fixes. A later effort should measure each new effect in a fresh process after normal warm-up, record renderer and GPU marks on the same clock, and retain the exact zero-new-pipeline requirement. This is an alpha.25 recommendation, not a new alpha.24 diagnostic request. Do not merge the held head.

### Boundaries and handoff

No warm-up, output/render, other-piece file, dependency, timeout, retry, skip or assertion changed. No local app/e2e, heavy run, push, merge, GitHub mutation, Windows request or Mac queue append was performed. The audit only read existing artifacts. No code-change test run was needed or claimed. Current source head remains clean at 9f9fa5646028981be074f3a2f07ed160aa1ef631; the old exact-source Mac result stays 106 passed / 1 failed / 3 flaky on f10760d3c, and no new Windows/Mac verdict is claimed. Windows authorization remains unused (0/2); software Windows could not provide the missing accelerated proof, and the user-authorized too-little-remains exit precedes those asks. The release lead owns any future Mac line.

BLOCKED: s59-a22-motionpanels 9f9fa5646028981be074f3a2f07ed160aa1ef631: no viable new-effect subset is proven to make zero new Mac GPU pipelines; recommend deferring motionpanels to alpha.25. Warm-up files untouched; Windows asks 0/2.


## QA24-BIG-3 finish under owner warm-up permission (2026-11-28T16:39:17+11:00)

The owner reinstated alpha.24 with Windows and Mac green due Sun 29 Nov 02:00 AEDT (publish by 14:00), explicitly allowed WarmUp.tsx and PanelWarmUp.tsx, and authorized up to two direct Mac repeat=3 and two full Windows requests. This replaces the earlier removal decision and queue-only Mac restriction. Current local phase1 bb0994c07 merged cleanly in c350282e0; no conflicts or edits to other forbidden files.

Red 607ef75ff / unit-163546.log actually ran 1 failed/11 passed before the drawing existed. The new shared UI drawing reproduces the sheet background/shadow, search focus outline, native SVG icons, canvas preview and rounded translucent drag border, both on a plain tile and an opacity surface, with a rounded clip and a half-pixel transform. It is painted in the same native portal as the Cover copies under the warm-up's existing black covers. It uses no hidden/opacity-zero drawing, new frame loop, state subscription or IPC, and goes away with the during phase. No whitelist or probe exclusion was added. The existing entire first-use assertion remains unchanged at motionpanels.spec.ts:517. Accelerated verification is still pending; a source/unit result is not a GPU verdict.

The three Mac flake causes remain covered by the prior genuine 9-failure red and production/probe fix 9f9fa5646: observe actual CSSAnimation objects at commit instead of animationstart delivery; pause the committed entrance before the first delayed rendering frame; consume fold markers at cancellation before React batching or a pending finished promise can re-enable them. Hover/focus guards, exactly-one, zero-on-stationary-hover, Off and no-replay assertions are preserved. The neighboring motion.spec.ts remains unchanged by this piece and is included in repeat=3.

Local checks-motionpanels-finish-clean: ALL CLEAN, 3 typechecks, zero-warning lint, format, 83 files/672 units, build. The first check's operator import boundary finding was fixed by locating the shared drawing in ui/. Whole unit run unit-163824.log pending; no CI request consumed yet.


### First Windows finish result and actual mount race (2026-11-28T17:23:14+11:00)

Windows a22-motionpanels-1128-164515-99443 / run 46113546240 / job 140885873267 is RED on ea177def5: 111 passed, 1 failed, zero flaky; ten selected unit files/120 passed. Both attempts fail the original zero-at-stationary-reopen assertion at :554. Their traces show the same point (186, 70.5), after hovering Close and pressing Escape, and the 19–20 ms commit probe records one arrival. This is distinct from the old 720 ms first-frame sampling defect: the probe now exposes the real pre-paint mount gap. All 15 specs ran; the three warm-up checks passed on Windows, which is still not accelerated GPU acceptance. First/retry trace and error-context hashes are retained in finish-windows1-red-hashes.json; the dispatcher had already preserved their artifact before deleting it from GitHub.

Layout.tsx inserts LibraryButton above the sheet container only while closed. Reopening removes the button and raises that container into the stationary pointer's position. A :hover read can still name the old hit-test layout until rendering. The fix tracks the physical pointer (passive events, no timer/frame loop), checks the final container rectangle in the layout effect, and consumes data-structure synchronously. Pointerout from a removed child is not a window exit; pointerleave/blur clears the tracked point. Touch is not treated as hover. No Layout/App/forbidden file or integration assertion is changed.

Genuine reds: 502eea921, unit-172021.log 3 failed/29 passed; geometry candidate 2093d55df gives 43/43 focused; 8ea99d3d5, unit-172217.log 1 failed/32 passed for child-removal lifetime. Final checks pending. Mac first request still runs on ea177def5, and any result belongs to that source, not these newer corrections. Windows asks 1/2; Mac asks 1/2.

Pointer correction completed at b6b16b93e: checks-motionpanels-pointer-final ALL CLEAN (3 types, lint/format, 21 files/183 units, build), Unicode/diff clean. The current candidate differs from first-ask ea177def5 only in the pointer module and its red-first tests. No second request has been sent; waiting for the first accelerated result.


## Final correction candidate and second requests (2026-11-28T18:16:47+11:00)

Current frozen head 653666377c36f5690212eec3bf8d6a9d822eabe6, tree 81ae1b6a0ad3b2f707b11aa76fb75ee0b02fe6d5. Latest phase1 1a628c7a7 merged cleanly in 60db216c9; no conflicting or manual forbidden-file edits.

First Mac request a22-motionpanels-1128-164135-99083 / run 46113295263 / job 140883977196 on ea177def5 is RED: 208 passed / 5 failed / 0 flaky; all 10 units passed 120/120 in each of three runs. All three warm-up specs passed all repetitions (39 cases); motion.spec.ts passed 57/57, and the old tab/initial-arrival flakes did not recur. Five failures comprise three pipeline checks (same five creations on both attempts every time), and stationary reopen in repetitions 1 and 2 (expected 0, got 1). No retry is accepted as green.

Six preserved warm traces still have 102 distinct creation descriptions; all five first-use descriptions remain absent. Shared-clock marks place AlphaOnly image composition in Library open/focus and the final three in drag/drop in every attempt. InverseCover is in Library's interval in five attempts, but falls between playlist completion and Library begin in one: it cannot honestly be assigned exclusively to Library. The native empty-playlist dashed rounded border and compact lamp are now included too. Raw shared-clock analysis finish-mac1-traces.json and 32 artifact hashes finish-mac1-red-hashes.json preserve this distinction.

The generic first warm copy did not address the promised GPU property. Its replacement counter-scales the 1920x1080 paper to native operator pixels, snaps its origin to whole device pixels, draws whole/half-device-pixel surfaces, and uses the actual search input, the empty playlist's dashed border/shared MARK bowl path, a compositor-sized RGBA canvas, and the rounded source/target feedback. Independent real-paint turns prevent native Cover copies from occluding these copies. The existing three steady passes keep a continuous counter: 2 frames wide Cover, 2 four-three, 8 painted wide (all four whole/half places), then 2 each of four structural copies, a 20-frame cycle within the existing minimum 21 callbacks. No timeout, steady-frame threshold, new timer or frame loop changed. Grid clipping keeps coloured paint inside the existing black covers. No pipeline whitelist, ignored event or assertion change exists.

Genuine native-paint reds: 1134595cf/unit-175721.log 3 failed/12 passed; 5923c2536/unit-180124.log 2 failed/14 passed; f0bf18ce2/unit-180937.log 1 failed/16 passed. Native implementation b1f802da8, pixel/pulse completion 11b06ba06, final drawing 653666377. Pointer reds/fixes remain 502eea921, 2093d55df, 8ea99d3d5, b6b16b93e. All integration assertions are unchanged. Source/unit correctness is not accelerated acceptance.

Final checks-motionpanels-final-candidate ALL CLEAN: three typechecks, zero-warning lint, format, 86 files/694 units, build; Unicode/diff clean. Whole current-source unit-181107.log: 1197 passed files, 1 existing skipped file; 10467 passed, 18 existing skips, 0 failed. Repeated checks followed real source/base changes, never an unchanged retry into green.

SECOND AND FINAL requests on this exact source: Mac a22-motionpanels-1128-181441-20358 (8 required specs, 10 units, repeat=3), Windows a22-motionpanels-1128-181441-20367 (full 15 specs, 10 units, repeat=1). Exact source, tree and manifest verified. NO requests remain. Results pending: do not claim WINDOWS-GREEN or Mac-green until actual completed logs and identical wrapper trees are verified. If any failure/flake remains, hand in BLOCKED and recommend alpha.25; do not request a third ask. Deadline Sun 29 Nov 02:00 AEDT, publish by 14:00.

- 2026-11-28T18:46:51+11:00: FINAL Windows a22-motionpanels-1128-181441-20367 / run 46120357358 / job 140906264602 SUCCESS on frozen 653666377, exact wrapper/tree verified. Raw log + parser confirm all 15 specs: 112 passed/0 failed/0 flaky/0 skipped/0 Retry; 10 units/129 passed. All 12 motionpanels cases including stationary reopen and all three warm-up specs pass. Ubuntu 10453 passed/32 existing skips/0 failed, secret scan green. Mac final run 46120337048/job 140906032997 still running repeat=3; no verdict or CI allowance remains. Usage3%; handover updated.

- 2026-11-28T18:56:04+11:00: FINAL Mac a22-motionpanels-1128-181441-20358 / run 46120337048 / job 140906032997 FAILURE on frozen 653666377c36f5690212eec3bf8d6a9d822eabe6, exact wrapper/tree verified. Actual job log: 210 passed/3 failed/0 flaky/0 skipped, three configured retries all rejected (no retry pass accepted). All eight requested specs executed: motion 57/57; motionpanels 33/36 first attempts; all three warm-up specs 39/39, all stationary-reopen/tab/arrival checks pass. All ten selected unit files 129/129 on each of three runs. Ubuntu 10453 passed/32 existing skips/0 failed; type/lint and secret scan green.
- Final GPU artifacts: each of three FIRST attempts creates exactly one new `RP((BGRA8+D24_S8 x4->1).rgba) + CoverBoundsRenderStep[InverseCover] + SolidColor SrcOver` during shared-clock `library-open-and-focus`, absent from each warm set (106 or 108 creations). All three configured retries fail too: one creates one, two create four; the additional three at `drag-and-drop` are `AnalyticRRectRenderStep + LocalMatrix[CoordNormalize[HardwareImage(0)]+PreAlpha] SrcOver`, `TessellateStrokesRenderStep + SolidColor SrcOver AnalyticClip`, and `TessellateWedgesRenderStep[EvenOdd] + (empty)`, all with `rgba w/ msaa load`. Thus native warm copies improved first-use coverage but do not prove zero new pipelines. Marks attribute intervals, not the individual paint producing InverseCover. Delta MUST-1 remains unresolved; Delta MUST-2 former flakes pass this final repeat-3.
- Preserved 84 artifact files (SHA256 manifest finish-mac2-red-hashes.json), raw actual log, counts/evidence/traces under logs/a22-motionpanels/finish-mac2-*. Source unchanged and clean; final local whole units10467/0 plus694 focused checks passed. Windows final112/0/0 (all15 specs/129 units) remains exact-source green. Both allowed Mac and Windows asks have been used; no third ask, workflow rerun or queue append. Recommendation: alpha.25; owner publish by Sun29Nov14:00 AEDT. Handover saved; monitor exited, no CI left running.

BLOCKED: s59-a22-motionpanels 653666377c36f5690212eec3bf8d6a9d822eabe6: Windows a22-motionpanels-1128-181441-20367 e2e 112/0/0; Mac a22-motionpanels-1128-181441-20358 210/3/0 (repeat 3), zero-new-pipeline gate fails in all three repetitions; two asks per platform exhausted; recommend motionpanels for alpha.25.
