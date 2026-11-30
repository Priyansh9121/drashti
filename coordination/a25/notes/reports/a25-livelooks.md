# a25-livelooks: QA25-LIVELOOKS-1

Updated 2026-11-30 21:09:20 AEDT. **BLOCKED — not ready to merge.**

Frozen branch `s59-a25-livelooks`, head `21789995726b7104339373b2e7f632fdc7dec2c3`, tree `26fa6abb4b6d11fdb773450fc22f79d156038ff1`. Worktree: `${NOTES_ROOT}/wt/a25-livelooks`. Source stayed clean and unchanged throughout this continuation. Exactly one Windows repeat1 and one Mac repeat2 request were submitted, at 19:38:21 AEDT, using the exact 13 specs and 16 units from the prior report. No source change, extra request, push, merge, dependency download or local E2E run was performed by this continuation.

## Release lead authorization and outcome

The 19:36 release lead authorization, read as the last progress line before continuing:

> 19:36 30 Nov (the Claude release lead): ONE more Windows ask (repeat 1) and ONE more Mac ask (repeat 2) are AUTHORIZED on the frozen candidate 217899957 with the 13 specs + 16 units in this report's 'Unsubmitted verification scope'. Then end with the DONE line or BLOCKED; no further asks without the lead.

This pair is fully consumed. The older `ci-next-proposed.json` proposal is superseded by the submitted manifest `logs/a25-livelooks/ci-lead-authorized-217899957.json`. No further ask is authorized or submitted.

## Current exact-source platform evidence

| Platform | Request / job | Final outcome | Named units |
| --- | --- | --- | --- |
| Windows repeat1 | `a25-livelooks-1130-193821-26990` / [job141734712170](https://github.com/Priyansh9121/drashti/actions/runs/46383504727/job/141734712170) | SUCCESS; E2E178/0/0, zero skips/retries; all13 spec paths verified |16 files /690 passed |
| Mac repeat2 | `a25-livelooks-1130-193821-27010` / [job141735648141](https://github.com/Priyansh9121/drashti/actions/runs/46383536498/job/141735648141) | FAILURE; runner shutdown interrupted E2E; no final P/F/K summary |16 files /690 passed in each repeat |

Both dispatcher commits have the exact candidate as their sole parent and identical tree `26fa6abb4b6d11fdb773450fc22f79d156038ff1`: Windows `f9f08ee0c08c25d29f96e7bd785a30ee1911eec7`, Mac `ac12d8b603a02c5080c7597a27a44326291ad71e`. Both Ubuntu gates passed1204 files/10473 tests, with2 existing skipped files/32 existing skipped tests. Both secret scans passed.

Mac was scheduled for356 cases. Its raw log contains325 completed attempts:320 pass lines and5 fail lines, including3 retries (2 failed,1 passed). **These are attempt counts, not a complete E2E pass/fail/flaky summary.** The derived case outcomes in `lead-217899957-macos-evidence.json` are319 unretried passes,2 reproduced pipeline-spec failures,1 native-hide retry-pass flake, and34 scheduled cases without a completed primary result. The flake is rejected under ZERO FLAKY.

Observed failing/retry lines:

| Attempt | Case | Outcome |
| --- | --- | --- |
|123 |`deck-cover-pipelines.spec.ts:144`, first repeat |fail |
|124 |same case, retry1 |fail |
|302 |`deck-cover-pipelines.spec.ts:144`, second repeat |fail |
|303 |same case, retry1 |fail |
|307 |`live-appearances.spec.ts:148`, native hide, second repeat |fail |
|308 |same case, retry1 |pass — flake, not accepted |

At21:06:18 AEDT the runner reported a shutdown signal; at21:06:19 it reported the operation was canceled. The final Actions run/job conclusion is FAILURE, with the E2E step marked canceled. No withdrawal record exists for this request. The API does not establish who or what initiated the shutdown; this report does not attribute it to a person or a timeout. No artifact was uploaded. The interrupted log has no final failure-stack summary, so the exact failing assertion or cold pipeline descriptor cannot be established from this run. The historical descriptor below belongs only to the earlier c1 source.

Current raw logs: `lead-217899957-windows-141734712170.log`, `lead-217899957-macos-141735648141.log`. Source proofs, full run metadata, check-run/annotations and parsed attempt details are in matching `lead-217899957-*` evidence files. Aggregate evidence: `logs/a25-livelooks/lead-217899957-final-summary.json`.

Keep this candidate blocked. Recommend lead review of the reproduced pipeline-spec failures, native-hide flake and runner shutdown, with red-first corrections and separately authorized fresh platform proof. No test verdict, timeout, retry or scope was changed.

## Implemented behavior

The28 existing live appearances add slow light to the operator ground and panel headings. Decorative CSS pseudo-elements use transform alone, with measured ink/panel colours. Header/band touches now use browser Web Animations with whole transform/opacity properties, fill and cancellation. Show controls and ancestors retain their baseline transforms/opacities.

White uses exact #FFFFFF ground, header, strips and zone panels, with crisp>=3:1 boundaries. Tests sample every live palette at101 alpha points over ink, panel and both strip endpoints: words>=4.5:1 and control edges>=3:1. The original stronger10–13:1 White word rules remain. Follow light control states stay distinct.

GPU-known, Moving On, Motion On, reduced-motion, forced-colour, opening and slow-core streaming/recording holds remain. Native own-window show/hide/minimize/restore now travel through the existing appearance channel, alongside document visibility. No bridge/channel, audience/stage/stream drawing or View Transition/capture API was added.

The outer column::before stays available for ui1's static ring. Live light uses::after and supports the planned inner data-depth-column-content wrapper. No peer Layout, splitter or look-depth test was edited; Depth-all is not activated.

## Historical platform evidence on c1c81e4e7

All entries in this table tested `c1c81e4e70bd88dd4deaf1316c0f5d6dcd340ed2` /tree `df8eaa146586cc04a1e785789ccac86c2462359c`.

| Platform | Request / run | E2E pass/fail/flaky | Named units | Retries |
| --- | --- | --- | --- | --- |
| Windows | `a25-livelooks-1130-174258-6166` / [run46368370573](https://github.com/Priyansh9121/drashti/actions/runs/46368370573) |178/0/0,0 skips |690/690 |0 |
| Mac repeat2 | `a25-livelooks-1130-174258-6184` / [run46368398237](https://github.com/Priyansh9121/drashti/actions/runs/46368398237) |332/24/0,0 skips |690/690 in both repeats |24 rejected retries; no retry pass accepted |

Both Ubuntu gates passed10473 tests, with32 existing skips (1204 files passed/2 existing skipped). Both secret scans passed. Raw job logs, source proofs and parsed summaries are in `logs/a25-livelooks/correction-*-evidence.json` and matching logs.

Mac failures:18 drawing-inventory cases saw the native warm-up's generated drawing while startup was still active;2 Depth cases saw the same drawing;2 native-hide cases reached the paused root flag but CSS timelines remained running;2 first-live traces still created one image/clip program. Three previously cold gradient programs were no longer cold. The remaining observed program was:

```
RP((BGRA8+D24_S8 x4->1).rgba) + CoverBoundsRenderStep[NonAAFill] + LocalMatrix[CoordNormalize[HardwareImage(0)]+PreAlpha] SrcOver AnalyticClip
```

## Candidate changes after the historical c1 evidence

The hidden pause declaration now has priority over the more specific animation shorthand. The native warm-up owns a private shadow tree and explicitly removes its host and ResizeObserver when it retires. The first-use trace now requires that native host to be absent BEFORE tracing, so ongoing priming cannot produce a false zero-new result. The32 static samples still fit160x96, keep the two black covers, and add partial-opacity composite variants for the remaining image/clip program. No new timer, frame loop, cap, timeout, retry or pipeline allowance was introduced.

These are candidate corrections, **not a proven GPU fix**. The current source needs new Mac zero-pipeline/hidden-pause/lifetime proof and matching Windows proof. The modal inventory still requires exactly one transform-only timeline per host; it enumerates the document by exact effect target and waits for finite entrance paint plus the same empty-violation verdict.

Final locked `checks livelooks-blocked-final`:88 files/1234 tests passed,3 typechecks0, ESLint0 warnings, Prettier0, build0. Unicode and diff-whitespace checks passed. Worktree is clean. The final delta from the last CI-tested source is included in the task output patch.

The new paired run above is now the current platform evidence. It does not establish a green Mac verdict; both a reproduced failure and a flake were observed before interruption.

## Red history and permission limits

Initial red `c0608c7b7` observed7 failures/583 passes. Source-hook red `7f200f782` observed1 failure before integration. Native visibility red `659d4e675` observed3/22; authorized-sender red `e02cee5c9` observed1/6. Native placement red `4c2deb003` observed2/1. Final alpha-composite red `5afc0f017` observed1/2 before candidate `217899957`. The corresponding unit logs are preserved.

The owner authorized the narrow WarmUp hook with “Apply the narrow hook (Recommended)”. Its file diff remains ONLY the import and page===live render inside covered data-warm-drawing; all other motionpanels hunks remain theirs. The owner then authorized “Authorize one extra pair (Recommended)”, after the prior Mac result was reviewed. That single extra pair is the table above and is fully used.

The original allowances and the owner's extra pair consumed3 requests per platform. The 19:36 release lead pair added exactly one per platform, now consumed:4 total requests per platform (including the initial withdrawn Windows ask). No further requests are authorized. The frozen source was not edited during this continuation.

## Integration and words

Manual Settings and appearance is updated. README/admin edits remain assigned to the lead under the shared-file coordination already recorded; they were not dropped or edited through another owner's claim. Proposed README text: Live appearances add slow light to the operator ground and panel headings, using browser animation. Moving and Interface motion can stop them; they pause in a hidden window. White uses a pure #FFFFFF ground and panels with crisp edges. See the Manual's Settings and appearance chapter.

Proposed admin-guide section19 text: Live appearances also light the operator ground and panel headings, pause in hidden windows, and obey Moving off and Interface motion off. White has a pure #FFFFFF ground and panels; these choices stay on this computer.

The four requested local animation/three.js references supplied ideas only; no code was copied or dependency introduced. Lead must preserve the separately owned motionpanels WarmUp changes and UI1 wrapper/ring integration when joining branches.

CHANGELOG proposal: Live appearances add slow light across the operator ground and panel headings, pause in hidden windows, and keep show controls still; White has a pure white ground and panels with crisp edges.

## Authorized verification scope (submitted once per platform)

This is the prior report's “Unsubmitted verification scope”, unchanged:13 specs and16 units. Windows repeat1; Mac repeat2. Windows completed the full scope; Mac's requested scope was interrupted before every second-repeat case completed.

- `tests/e2e/appearance.spec.ts`
- `tests/e2e/appearance-window.spec.ts`
- `tests/e2e/appearance-drawing.spec.ts`
- `tests/e2e/appearance-professional.spec.ts`
- `tests/e2e/appearance-moving.spec.ts`
- `tests/e2e/live-appearances.spec.ts`
- `tests/e2e/look-depth.spec.ts`
- `tests/e2e/motion.spec.ts`
- `tests/e2e/live-sections.spec.ts`
- `tests/e2e/operator-fit.spec.ts`
- `tests/e2e/a11y-keyboard.spec.ts`
- `tests/e2e/deck-cover-pipelines.spec.ts`
- `tests/e2e/warm-up.spec.ts`

- `unit=src/main/contrast.test.ts`
- `unit=src/shared/appearance/live-surfaces.test.ts`
- `unit=src/shared/appearance/moving.test.ts`
- `unit=src/shared/appearance/professional.test.ts`
- `unit=src/renderer/src/appearance/live-surface-motion.test.ts`
- `unit=src/renderer/src/appearance/native-touch.test.ts`
- `unit=src/main/live-surfaces.test.ts`
- `unit=src/main/motion.test.ts`
- `unit=src/main/motionlooks-safety.test.ts`
- `unit=src/main/look-depth.test.ts`
- `unit=src/main/copy-look-styles.test.ts`
- `unit=src/main/live-appearance-warm-up.test.ts`
- `unit=src/renderer/src/render/live-appearance-warm-up.test.ts`
- `unit=src/main/appearance/appearance-service.test.ts`
- `unit=src/shared/appearance/draw.test.ts`
- `unit=src/main/ipc/handle.test.ts`

BLOCKED: s59-a25-livelooks 21789995726b7104339373b2e7f632fdc7dec2c3: Windows a25-livelooks-1130-193821-26990 e2e178/0/0 +690 units; Mac a25-livelooks-1130-193821-27010 job failure after runner shutdown, no final P/F/K summary; 325 logged attempts (320 pass/5 fail), pipeline-spec failures in both repeats and one native-hide retry-pass flake, units690x2. Authorized pair consumed; recommend lead review of failures/flake and shutdown before separately authorized fresh proof.


## 22:09 lead-decision continuation: saved-log diagnosis

Updated 2026-11-30 22:12:47 AEDT. The lead's next authorized sequence is to merge `phase1` **once motionpanels is merged there**, keep its WarmUp/PanelWarmUp changes, fix the pipeline/native-hide defects red first, then submit exactly ONE Windows repeat1 and ONE Mac repeat2 request using the same 13 specs/16 units above. No request from this new allowance has been submitted.

At this checkpoint, `phase1` is `e327ffe93b1126af974ce294d71a1201181173b2` and does not contain motionpanels `1088cbfd11b2efcc623a5cda98908346a03907b0`. The livelooks worktree remains clean at `21789995726b7104339373b2e7f632fdc7dec2c3`. No merge, source/test edit, local E2E or CI request has been performed. Motionpanels posted replacement requests `a22-motionpanels-1130-221154-18769` (Windows repeat1) and `a22-motionpanels-1130-221154-18781` (Mac repeat3) in the shared Workers board; their submission does not satisfy the lead's merge prerequisite.

Saved-log findings:

- The interrupted exact-217899957 Mac log contains four failed pipeline attempts and a native-hide fail followed by a retry pass, but has no final assertion stack or pipeline descriptor. The shutdown is GitHub runner infrastructure, as the lead specifies; it does not turn the logged failures/flake into passes. Do not claim the earlier descriptor is established for this latest run.
- The earlier **completed c1c81e4e7** Mac log reports `RP((BGRA8+D24_S8 x4->1).rgba) + CoverBoundsRenderStep[NonAAFill] + LocalMatrix[CoordNormalize[HardwareImage(0)]+PreAlpha] SrcOver AnalyticClip ` at the strict first-live empty-list assertion. Existing gradient warm-up already eliminated the other three observed gradient programs. Alpha/composite tiles in 217899957 remain unproven for the current failure.
- Motionpanels' `tests/e2e/motionpanels-rendering.ts` distinguishes a current compositor frame from a completed stale readback using a toggled isolated black/white pixel pattern. Its spec uses `webContents.capturePage(undefined, { stayHidden: true })`, checks actual marker pixels, and initializes readback during the warm trace. The deck test currently waits renderer frames/time without this native-current-frame barrier. After the base merge, preserve the zero-new-pipeline assertion and add equivalent current-frame evidence plus immediate descriptor logging before assertions, so an interrupted run cannot again lose its diagnostic result. No screenshot/viewport substitution or accepted retry is justified.
- The older native-hide stack checks `animation.playState` once immediately after the root's `data-live-surfaces=paused` flag. Root mutation and completion of a CSS pending pause are different conditions; the following frozen-currentTime hold can also race the pending pause. After the merge, add a deterministic red for that pending-state case and wait for the actual nonempty surface timelines to be paused with pending=false before recording the frozen times. Keep real native hide/show, forced document-visible hard case, chip/no-chip branches, exact frozen times, default assertion bound and every existing verdict. This is a proposed diagnosis until observed red/green; the latest interrupted run provides no assertion stack proving its exact failure site.

Recommendation: the release lead should finish motionpanels' review/merge into phase1, then continue this same livelooks worktree for the required merge, actual red-first corrections/checks and the still-unused authorized Windows/Mac pair. Do not merge the peer branch directly or spend that pair on the obsolete base.

BLOCKED: s59-a25-livelooks 21789995726b7104339373b2e7f632fdc7dec2c3: required motionpanels base 1088cbfd1 is not merged into phase1 e327ffe93. Saved-log diagnosis recorded in reports/a25-livelooks.md; recommend lead finish motionpanels review/merge, then continue this worktree for the required merge and red-first fixes. The newly authorized Windows repeat1/Mac repeat2 pair remains unused (0/1 each); no source edits or CI asks.
