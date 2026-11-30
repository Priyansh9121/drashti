# alpha.25 motionpanels review-fix handover

Status: CODE AND LOCAL CHECKS COMPLETE. The release lead authorized the exact replacement pair at22:09; both requests were submitted at22:11 on the unchanged final head and are running. Final Windows/Mac acceptance awaits their actual job logs. Owner deadline: both platforms green by08:00 AEDT Tuesday1December; publication before19:00 that day.

- Branch: `s59-a22-motionpanels`
- Clean frozen source: `1088cbfd11b2efcc623a5cda98908346a03907b0`
- Source tree: `7ecdd78ba25744deb5b3cf122abe8f886ded0bd2`
- Latest phase1 included: `e327ffe93b1126af974ce294d71a1201181173b2` (final merge: already up to date)
- Reviewed baseline: `1a937841cb7ccb9906a9699f664b694b444a0079`
- Worktree: `N/wt/a22-motionpanels`; N is `${NOTES_ROOT}`.

## Review fixes

MUST-1: both new fixed sleeps are replaced by completion and fresh-frame conditions. `tests/e2e/motionpanels-rendering.ts` awaits all finite animations, including exit animations in shadow roots, and rescans after a rendering callback until inert drag/exit decorations are gone. The probe then toggles a test-only 12x12 checkerboard on the operator page and reads16 pixel cells from Electron's native compositor capture. It returns only when every cell contains the current, opaque pattern. A nonempty capture of the previous frame is rejected and the trace remains active through another rendering callback/readback. Black/white cells avoid colour-profile ambiguity. `contain:strict` and `will-change:transform` isolate the tiny marker from operator paint pipelines. The marker is inert, aria-hidden, pointer-transparent, outside controls/output pictures, and exists only in the test app. No wall-clock sleep or new timeout is used.

Electron44.4.5's [CapturePage implementation](https://raw.githubusercontent.com/electron/electron/v44.4.5/shell/browser/api/electron_api_web_contents.cc) copies an existing surface through CopyFromSurface. That did not by itself provide proof that the latest test drawing had reached the captured frame. The added pixel check makes freshness explicit; the stale-frame red is deterministic unit evidence, not a claim of a reproduced operating-system capture fault.

Both unfiltered empty-list assertions and all ten positive warm-kind assertions from the reviewed new spec are byte-for-byte unchanged. The held `tests/e2e/motionpanels.spec.ts` is byte-identical to the reviewed head/starting653666377, including its required line517 assertion. Held-spec cleanup remains for lead coordination. Existing timeouts, caps, retry policy and steady-frame constants are unchanged.

The final review delta is confined to four test files: the main policy test, renderer probe tests, new rendering helper, and new warm-pipeline spec. No application implementation change remains. All unsuccessful warm-up experiments were saved as patches/logs and removed. Incoming liverows2/flowscroll changes came only from the required clean phase1 merge in9a77f3390.

SHOULD-1: the alpha.25 board now claims all22 inherited pending implementation paths, plus the new helper (23 current pending paths). Exact footprint completeness was verified; no other piece's claimed file was manually edited.

## Red-first and final local evidence

| Committed red | Actual result before fix | Evidence |
| --- | --- | --- |
| fa4b0dc9b | 1 failed /6 passed: elapsed-time readiness in the new probe | unit-193421.log |
| e80649b0d | 1 failed /11 passed: completed stale-frame capture returned early | unit-204728.log |

The native-capture-only candidate dccca1305 passed836 local units and6 GPU cases, but was superseded after the freshness audit. The first fresh-marker candidate f95f4246d passed840 units but had a compact GPU first-attempt failure (5 passed/1 failed); a subsequent focused pass was NOT accepted as clearance. Final1088cbfd1 isolates the marker's paint layer and has clean repeat3 evidence.

`checks-a25-motionpanels-fresh-frame-repeat3.log`: **ALL CLEAN**, all three nonincremental typechecks (including e2e), eslint, Prettier, Unicode and build exit0; **108 unit files /840 passed**. Only the owned new spec ran locally, quietly through the heavy lock: **18 passed /0 failed /0 flaky /0 skipped /0 retries**, all six cases repeated3. Every complete scene retains the original unfiltered first-use[] and all ten positive warm-kind checks. The synthetic native corner/border case passes all three times with explicit fresh pixels. Selected platform unit manifest is11 files /144 tests per repetition (the original133 plus11 new tests).

An earlier Page.screenshot approach created measurement-only pipelines. Commit828cfbf98 added an incorrect eleventh positive diagnostic for one such kind; that diagnosis was rejected and the added diagnostic was removed while every reviewed-source assertion remained unchanged. It is NOT counted as an application-regression red. Raw failed runs and rejected prototype patches remain under a25-review-* for audit. Final production warm-up source is unchanged.

## Superseded CI and authorized replacement proof

| Platform | Request /run | Exact source | Final status |
| --- | --- | --- | --- |
| Windows | a22-motionpanels-1130-203728-7577 /46392319866 | dccca1305 /treef966cfa924dacb3ca073a39c3c3a6d417b4b552d | withdrawn/cancelled as superseded; no platform verdict |
| Mac repeat3 | a22-motionpanels-1130-203728-7587 /46392362208 | same tree | withdrawn/cancelled as superseded; no platform verdict |

Both wrapper trees were independently verified equal to their requested source; both secret scans passed. Windows Ubuntu passed before withdrawal. These runs do not test the final1088cbfd1 source. Their request manifests, run snapshots, tree proofs, available logs and dispatcher cancellation results are retained. No retry or replacement was submitted before the22:09 authorization.

**AUTHORIZED22:09 30November:** Exactly ONE replacement Windows repeat1 and ONE replacement Mac repeat3 on clean `1088cbfd11b2efcc623a5cda98908346a03907b0`, both using the full16 specs/all11 unit files in the unchanged proposal. Both were submitted and their exact request contents verified at22:11:

| Platform | Request /run | Current proof |
| --- | --- | --- |
| Windows repeat1 | a22-motionpanels-1130-221154-18769 /46407120233 /job141816808278 | VERIFIED118/0/0/0; no Retry; all16 specs and individual case identities;11 unit files144/144 |
| Mac repeat3 | a22-motionpanels-1130-221154-18781 /46407175830 | exact source tree verified; final logs pending |

The replacement allowance is consumed1/1 on each platform. No additional ask or Mac queue append is authorized. Active request manifest: `N/logs/a22-motionpanels/a25-continue-manifest.json`; read-only run/tree/log evidence: `N/logs/a22-motionpanels/a25-continue-evidence.json`. The original proposal is preserved as the pre-authorization snapshot.

Full specs on BOTH platforms:

```
tests/e2e/motion.spec.ts
tests/e2e/live-sections.spec.ts
tests/e2e/operator-fit.spec.ts
tests/e2e/a11y-keyboard.spec.ts
tests/e2e/small-window.spec.ts
tests/e2e/library.spec.ts
tests/e2e/playlists.spec.ts
tests/e2e/playlist-rows.spec.ts
tests/e2e/playlist-drag.spec.ts
tests/e2e/library-and-tools.spec.ts
tests/e2e/look-depth.spec.ts
tests/e2e/warm-up.spec.ts
tests/e2e/motionpanels.spec.ts
tests/e2e/deck-cover-pipelines.spec.ts
tests/e2e/stream-panel-warm.spec.ts
tests/e2e/motionpanels-warm-pipelines.spec.ts
```

Units on BOTH platforms (144 expected per repetition):

```
unit=src/renderer/src/ui/structure-motion.test.ts
unit=src/renderer/src/ui/fold.test.ts
unit=src/renderer/src/ui/copy-look.test.ts
unit=src/main/motion.test.ts
unit=src/renderer/src/operator/PanelWarmUp.test.ts
unit=src/main/motionpanels-policy.test.ts
unit=src/renderer/src/ui/structure-probe.test.ts
unit=src/renderer/src/render/warm-up.test.ts
unit=src/renderer/src/render/warm-up-deck.test.ts
unit=src/renderer/src/render/warm-up-boundary.test.ts
unit=src/renderer/src/ui/structure-warm-up.test.ts
```

## Integration

The original structural implementation still warms selected-row borders, native input/drag drawing, all ten formerly missing kinds and compact operator windows in the covered LIVE rectangle. The lead must preserve its structural import, native portal and two bounded preframes when joining the separately authorized livelooks hook. This worker did not merge into phase1, push, add a library/download, or alter an original test verdict/timeout/skip/retry.

Historical accepted1a937841c evidence remains in the progress files and a25-ci2 audit (Windows118/0/0, Mac231/0/0 across nine specs repeated3); it is not acceptance for this final head.

CHANGELOG: Warm playlist selection, Library controls and drag drawing before their first use, including compact operator windows.

CI-IN-PROGRESS: s59-a22-motionpanels 1088cbfd11b2efcc623a5cda98908346a03907b0: authorized Windows a22-motionpanels-1130-221154-18769 and Mac a22-motionpanels-1130-221154-18781 are testing the exact frozen source; actual final job-log acceptance pending, no additional ask authorized.
