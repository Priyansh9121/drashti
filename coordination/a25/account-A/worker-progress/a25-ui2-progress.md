# Reporting correction frozen; Windows requested, Mac slot pending — 2026-11-30 23:16:09 AEDT

2026-11-30 23:16:09 AEDT — Lead authorized exactly one MORE Windows1 +Mac3 full13spec/13unit pair for reporting correction, after concrete RED21246ed74 (2335124>262144bytes) and gzip fix0ddab81de. All local gates pass:3types/lint/format/Unicode/build,649 units,12 own cases +6 repeat3 HTML-report cases. Report has6 external binary references to2 deduplicated gzip files: Pro544 records2335124→29321bytes, Simple120 records393203→5532bytes, all values/verdicts exact gunzip roundtrip; generated HTML588855bytes, exit0. Application LayerBar blob identical to old tested cada795d5. Old Windows173/0/0 and Mac519/0/0 are old-source evidence only; old Mac final job FAILED at HTML JSON serialization. New clean frozen source 0ddab81dec2d5556a1b6d18956c98ef5be9f18d2, tree8836b68b148a19090a058ed70fd8c58150d440a7. Windows additional1/1 submitted a25-ui2-1130-231609-64316; Mac additional0/1 NOT SUBMITTED, awaits explicit lead slot confirmation behind caprealc diagnostic. Prior total asks3/OS preserved; now Windows4total/Mac3total. No further asks beyond this pair.

# Windows verified; Mac repeat3 pending — 2026-11-30 20:59:05 AEDT

2026-11-30 20:59:05 AEDT — Windows extra request a25-ui2-1130-200523-98189 SUCCESS: run46388772906/native job141752178291, attempt1, actual log E2E173/0/0/0, no Retry markers; selected13 files/649 passed/0 failed/skipped. All13 requested specs verified from173 passing case records; own106 includes96 unique matrix contexts and8 forced-colour cases exactly once, all diagnostic current/pre-B/A/B group/room/button/paint heights32 at1024/1280/1410. Exact dispatcher parent/tree matches frozen cada795d5. Both Ubuntu10422 passed/32 inherited skips and secret gates green. Mac repeat3 native job141756586680 still active; no overall DONE claim or new ask.

# Review fixes committed; native CI pending — 2026-11-30 20:05:23 AEDT

Current frozen head **cada795d52e31c1975220ff54c92852b84421f8a**, tree `b869bc4a75ac0d4062074b8a3f9f32f7bdd4c7ff`, branch `s59-a25-ui2`; contains phase1 `e327ffe93` through conflict-free merge `b2444ef99`. MUST-1 is corrected by `bb28296bc` after committed/demonstrated reds `5ef4c9bdd` and `0c3bb81dd` (8 failures,64 forced-colour target borders; geometry/square/focus checks pass). Compact target has no painted outer border; full target and inner system-coloured32px square/focus ring remain. SHOULD-1 reads actual compact paint, labels reconstructed historical pre-B separately, preserves clone grid area, and `cada795d5` asserts every group/room/button/frame height32.

Local gates: all3 required types, Prettier, ESLint, Unicode, diff, build green;13 selected unit files/649 passed;12 focused own-spec E2E passed,0 failed/skipped/retries; supplemental diagnostic-height1 passed. Product source unchanged after those checks. Exact manifests and evidence in `N/logs/a25-ui2/fixreview-*`; original CI manifest/results preserved as historical evidence.

Only newly authorized asks submitted: Windows `a25-ui2-1130-200523-98189` repeat1; Mac `a25-ui2-1130-200523-98201` repeat3. Each names the full13-spec/13-unit manifest including live-sections/operator-fit/a11y-keyboard. **Native verdicts pending; no further asks authorized.** Expected counts are labelled only as expectations in fixreview-manifest.json, never green counts. Source remains clean/frozen while these run.

**Correction to historical A/B height wording:** the saved original B prototype had64px rooms because its button lost its grid area. The old statement that all prototype heights were32px was inaccurate. Its horizontal measurements remain historical; current reconstructed pre-B/A/B copies preserve the grid area and independently pass32px group/room/button/frame assertions at1024/1280/1410. No earlier prototype is presented as full layout proof.

OPEN lead/current-owner integration: apply the six exact README/manual/guide/design sentences in the historical handoff; coordinate the eventual Depth-all fixture policy without weakening geometry/contrast; independently review/merge the current fixed head. No shared docs/CSS/other pieces edited, no merge into phase1 or push.

# Review remediation in progress — 2026-11-30 19:47:01 AEDT

2026-11-30 19:47:01 AEDT — Read full fixreview/common chain, all ui2 progress and review. Verified clean reviewed ca9e8ebeab0b370068a76c974e42ec94d74e4d81 and configured owner identity. Explicitly requested `git merge --no-edit phase1` joined current local e327ffe93 with no conflicts, only into s59-a25-ui2. MUST-1: compact full-room transparent border is painted by forced colours. SHOULD-1: diagnostic misses actual compact paint. Renewed two existing source/test claims; no other app files will be edited. Next: committed forced-colour RED, narrow border/diagnostic correction, locked checks, authorized one Windows + one Mac repeat3 full-manifest asks. Shared-document integration/Depth-all fixture coordination remain OPEN with lead/current owners.

# alpha.25 ui2 progress

## Current handoff — 2026-11-30 13:36:19 AEDT

**CODE/CHECKS GREEN; shared-document integration and lead review OPEN.** Branch `s59-a25-ui2`, frozen head `ca9e8ebeab0b370068a76c974e42ec94d74e4d81`, tree `f7ec7864e16a9205b7d3e6f4486266a34456012a`, contains phase1 `0be926329` through owner-approved merge `6e066cb3d`. No source change after the final CI requests. Only LayerBar.tsx and the own new spacing spec differ from that phase1 base. No merge into APP/phase1 or push by this builder.

Approved B keeps each actual clear button’s held target fixed in every state while painting the original 32 × 32 px dimmed frame when empty. Lit layer clears omit decorative icons from 1280 px. At 1280/1410 the five held rooms save **105 px total (21 px each)**; compact edge gaps fall by 21 px, from 97.60–105.07 to 76.60–84.07 px in the measured local layout. 1024 room widths stay unchanged. Full measured A/B geometry and unrounded JSON references are in the dated history below. A was not implemented; the old delegate C was not treated as approval.

LayerBar’s unreachable help.card wrapper is removed and its obsolete flow comment corrected. The help hook/button/portal circuit, hover behavior, cover contrast, accessible names/shortcut metadata and show callbacks remain with their existing contracts. No shared help return-type, CSS, Layout, Kbd, Header, LIVE, engine, other caller or shared-doc source edits.

| Evidence | Windows | Mac |
| --- | --- | --- |
| Final request (2/2 each) | a25-ui2-1130-122837-86956 | a25-ui2-1130-122837-86934 |
| Run / native job | 46335167703 / 141577837631 | 46335139508 / 141577763819 |
| E2E passed / failed / flaky / skipped | 165 / 0 / 0 / 0 | 165 / 0 / 0 / 0 |
| Selected units | 13 files, 649 passed, 0 failed/skipped | 13 files, 649 passed, 0 failed/skipped |
| Own new spec | 98 passed, all 96 exact contexts | 98 passed, all 96 exact contexts |
| Combination records | 31,872 | 31,872 |
| Retry markers | 0 | 0 |
| Whole Ubuntu unit gate | 10,422 passed, 0 failed; 32 inherited skips | 10,422 passed, 0 failed; 32 inherited skips |

Both whole-history secret scans and all CI gates succeeded. Both dispatcher commits have the frozen source as sole parent and identical tree. Logs and per-spec counts: `N/logs/a25-ui2/ci-manifest.json`, `ci-windows-141577837631.log`, `ci-macos-141577763819.log`, and the two completed Ubuntu logs. Windows E2E took25.1m; Mac46.8m. First requests were explicitly withdrawn after owner approval to update the base and still count toward the two-request allowance; no third ask was sent.

Local joined checks: all three types (including tsc --noEmit --composite false -p tsconfig.e2e.json), ESLint, Prettier, build, Unicode and diff checks clean; 13 files / 649 units passed. Quiet own-new-spec sample8/0/0 covered1,992 combination records. Existing specs were run only through CI and left unchanged. No picture round or screenshots.spec run, new library/download, test loosening, timeout increase, skip or retry-into-green.

Owner answers verbatim: **B from 1280 px (Recommended)**; **Approve builder base update (Recommended)**. The latter resolved two automatic-review rejections of the base update; the guarded merge then succeeded. There is no remaining permission blocker.

Commits: valid exact-box red539c4e5f4 (Pro960/Simple144 violations); cleanupcbababc8f; focused B red93db42324 (lit icons still present at1280); product1899cee06; approved base join6e066cb3d; complete Clear-all-only matrix coverageca9e8ebea. The initial test-only2c2c866b1 and fixture setup correction are documented without mislabelling setup failures as valid geometry reds. Configured owner identity only.

OPEN documentation integration: current owners/lead must apply the six exact sentences in “OPEN documentation handoff” below (README, manual/live, operator-guide, admin-guide, design, manual/help). These are now approved-B proposals, not an unanswered design option. Item54 is complete only for LayerBar; other callers stay with ui3/current owners. The separately approved Depth-all join also needs appearance-owner coordination of the existing named-look fixture expectations, preserving every geometry/contrast verdict; UI2 does not enable or change appearance policy.

Operator check: keep a fixed window size; light/clear the layers, test Clear all while pressable (including a lower third alone), Put it back, both covers, Help off/on, Alt/Option hints and the open Help card/Escape return. Every show target stays fixed; empty frames stay32×32; the same names/keys remain available. Repeat at1008/1024/1280/1410 widths,645/720/900 heights, Pro/Simple, Depth light/dark and Black/White. These combinations are now automated in the two verified native CI jobs.

CHANGELOG: The bottom clears sit closer together from1280px without moving during a show; empty layers keep their dimmed icons.

## Dated progress history

2026-11-30 11:52:15 AEDT — Read the full common chain, current board/status, a24 bar review/progress and items 7/51/54. Created N/wt/a25-ui2 on s59-a25-ui2 from local phase1 74c3b3534. Owner identity verified; worktree clean. Claimed only LayerBar.tsx and own new spec before edits. APP remains read-only.

OPEN owner gate 7/51: measure current/A/B at 1024/1280/1410, recommend B, ask owner before changed show-control presentation, and record answer verbatim. No answer yet.

OPEN exact-box interpretation: current layer clear button shrinks to 32 px while its room is held. New regression will record both button and room geometry without rounding/tolerance; do not silently equate the two.

OPEN verification: all named acceptance specs, mandatory operator guards, meaningful layer-clears and Help/focus units; locked format/lint/three typechecks/Unicode/build; red committed before product fix. CI allowance Windows 0/2, Mac 0/2. No picture run.

OPEN documentation integration: exact proposed README/manual/design/guide sentences will be handed to existing owners in this progress file; no shared docs edited.

## Validation manifest and red checkpoint

2026-11-30 11:57:00 AEDT — Test-only red committed as 2c2c866b1 (configured owner). The new spec contains one A/B DOM measurement case and 96 exact-box matrix cases: Pro/Simple x Depth light/dark/Black/White x 1008/1024/1280/1410 x 645/720/900. For each context it exercises all 32 Pro or 8 Simple layer combinations, all four cover combinations, Put it back with each cover combination, and Help off/Alt-held/Help-on. Actual button AND held-room x/y/width/height are captured without rounding or tolerance; every state is attached as JSON. Snapshot fixtures enter only the operator renderer through its existing IPC feed, never the show engine or any output; no real or generated sound is played. Existing behavior specs remain read-only.

2026-11-30 11:57:00 AEDT — checks red1: node/web/e2e types 0, eslint 0, 13 unit files / 649 passed / 0 failed, build 0; Prettier reported a non-idempotent first formatting pass on test.info().attach call chains. Second format and locked red-spec static gate: Prettier, eslint and required e2e typecheck all exit 0. Unicode and diff check clean. First local e2e invocation ran NO tests because Playwright refused --screenshot=off; corrected command removes the unsupported option and is queued through the lock as e2e-red2.log. This is not a test retry or evidence of red yet. No screenshots.spec or picture run.

Verified exact current final E2E filenames (all exist; new spec now committed):
- tests/e2e/a25-ui2-bar-spacing.spec.ts
- tests/e2e/bottom-bar.spec.ts
- tests/e2e/bar-looks.spec.ts
- tests/e2e/simple-mode.spec.ts
- tests/e2e/simple-features.spec.ts
- tests/e2e/help-switch.spec.ts
- tests/e2e/focus-keeper.spec.ts
- tests/e2e/remote-mirror.spec.ts
- tests/e2e/look-depth.spec.ts
- tests/e2e/live-sections.spec.ts
- tests/e2e/operator-fit.spec.ts
- tests/e2e/a11y-keyboard.spec.ts

Verified named unit manifest: src/renderer/src/operator/layer-clears.test.ts; src/renderer/src/help/what-is-this.test.ts; src/renderer/src/help/what-is-this-interaction.test.ts; src/renderer/src/help/what-is-this-target.test.ts; src/renderer/src/help/card-place.test.ts; src/renderer/src/help/help-store.test.ts; src/renderer/src/ui/focus-keeper.test.ts; src/main/motion.test.ts; src/main/strings.test.ts; src/main/words.test.ts; src/main/contrast.test.ts; src/shared/appearance/rules.test.ts; src/main/look-depth.test.ts. Real selected local count is 649/649, never unit=-. CI asks remain Windows 0/2, Mac 0/2; no final green claim while presentation gate is open.

## OPEN documentation handoff (conditional exact B copy; not applied)

Shared-doc integration is a lead/owner dependency. If B is approved, supply these exact sentences to the current owners; ui2 does not edit any shared doc.
- README.md (lead after folderlist release): “The clears along the bottom keep their places in every state; from 1280 px wide, lit clears use their words and keys without a decorative icon, while an empty layer keeps its dimmed icon.”
- docs/manual/live.md (liverows2): “From 1280 px wide, the lit clears show their words and keys without a decorative icon, leaving less space between the compact clears; an empty layer still shows its dimmed icon, with its name and key in its tooltip.”
- docs/operator-guide.md (liverows2): “At a fixed window size, every bottom show control keeps the same target through Clear all, Put it back, the layer clears, both covers and Help; a compact clear keeps its name and shortcut for a screen reader.”
- docs/admin-guide.md (lead): “The bottom bar needs no setting: its held rooms adapt to the window width, while Help and the key hints leave the show controls in place.”
- docs/design.md (liverows2/lead): “From 1280 px, each layer clear reserves the width of its words and key without the decorative lit icon; its button fills that held target in every state, with only the 32 px dimmed icon frame painted while empty, so the button and room boxes do not change.”
- docs/manual/help.md (lead/current owner): “Help and a look at the keys with Alt (Option on a Mac) keep each bottom show control in the same place; a clear’s tooltip and spoken shortcut remain available when its key is hidden.”

OPEN: These sentences describe proposed B, not an implemented or approved change. If the owner chooses A, revise the proposals to the approved design before handoff. Item 54’s null-slot deletion alone changes no user behavior and requires no new screenshot; the alpha.24 picture is already refreshed.

## Measured owner decision: 7/51 (OPEN)

2026-11-30 11:59:28 AEDT — Measured before/after A/B in the real built operator renderer using isolated DOM copies with no handlers; clones are removed immediately. No product presentation changed. B uses an actual nested 32 px painted square inside its full held target. Both proposal targets fill the same permanent room in compact/lit states; A paints that whole target, B paints only the compact square. Proposed breakpoint: min-width 1280 px, retained above it. Pro five-clear geometry follows; all heights 32 px. Raw unrounded boxes: N/logs/a25-ui2/measured-options.json and the new-spec JSON attachment.

Rooms are ordered Slide / Background / Audio / Messages / Ticker. Gaps are painted edge to painted edge between adjacent compact frames; the final whitespace before the right-hand cover cluster is a separate flexible room, not eliminated by B.

| Window width | Layout | Held group width | Room widths | Room lefts | Painted compact widths | Painted gaps |
| --- | --- | ---: | --- | --- | --- | --- |
| 1024 | current | 524.773 | 82.078 / 131.078 / 89.070 / 116.133 / 90.414 | 123.492 / 209.570 / 344.648 / 437.719 / 557.852 | 32.000 / 32.000 / 32.000 / 32.000 / 32.000 | 78.578 / 82.074 / 74.602 / 75.273 |
| 1024 | A | 524.773 | 82.078 / 131.078 / 89.070 / 116.133 / 90.414 | 123.492 / 209.570 / 344.648 / 437.719 / 557.852 | 82.078 / 131.078 / 89.070 / 116.133 / 90.414 | 4.000 / 4.000 / 4.000 / 4.000 |
| 1024 | B | 524.773 | 82.078 / 131.078 / 89.070 / 116.133 / 90.414 | 123.492 / 209.570 / 344.648 / 437.719 / 557.852 | 32.000 / 32.000 / 32.000 / 32.000 / 32.000 | 78.578 / 82.074 / 74.602 / 75.273 |
| 1280 | current | 637.773 | 103.078 / 152.078 / 110.070 / 137.133 / 111.414 | 145.641 / 254.719 / 412.797 / 528.867 / 672.000 | 32.000 / 32.000 / 32.000 / 32.000 / 32.000 | 101.578 / 105.074 / 97.602 / 98.273 |
| 1280 | A | 637.773 | 103.078 / 152.078 / 110.070 / 137.133 / 111.414 | 145.641 / 254.719 / 412.797 / 528.867 / 672.000 | 103.078 / 152.078 / 110.070 / 137.133 / 111.414 | 6.000 / 6.000 / 6.000 / 6.000 |
| 1280 | B | 532.773 | 82.078 / 131.078 / 89.070 / 116.133 / 90.414 | 145.641 / 233.719 / 370.797 / 465.867 / 588.000 | 32.000 / 32.000 / 32.000 / 32.000 / 32.000 | 80.578 / 84.074 / 76.602 / 77.273 |
| 1410 | current | 637.773 | 103.078 / 152.078 / 110.070 / 137.133 / 111.414 | 145.641 / 254.719 / 412.797 / 528.867 / 672.000 | 32.000 / 32.000 / 32.000 / 32.000 / 32.000 | 101.578 / 105.074 / 97.602 / 98.273 |
| 1410 | A | 637.773 | 103.078 / 152.078 / 110.070 / 137.133 / 111.414 | 145.641 / 254.719 / 412.797 / 528.867 / 672.000 | 103.078 / 152.078 / 110.070 / 137.133 / 111.414 | 6.000 / 6.000 / 6.000 / 6.000 |
| 1410 | B | 532.773 | 82.078 / 131.078 / 89.070 / 116.133 / 90.414 | 145.641 / 233.719 / 370.797 / 465.867 / 588.000 | 32.000 / 32.000 / 32.000 / 32.000 / 32.000 | 80.578 / 84.074 / 76.602 / 77.273 |

At 1024, B keeps every room width and visible gap unchanged. At 1280 and 1410, B removes exactly 21 px per held room (15 px decorative SVG + 6 px gap): 105 px total, 637.7734375 -> 532.7734375 px (16.5% less). Each adjacent compact gap is exactly 21 px smaller: 97.6015625–105.07421875 -> 76.6015625–84.07421875 px (about 21% less on average). This is worthwhile but modest; it remains visibly spacious. A instead paints the full 103–152 px held frames, reducing the visible gaps to 6 px, but reverses the owner’s compact-icon rule. Neither prototype overflows at the three measured widths. This is a proposal measurement, not final implementation or complete matrix acceptance.

The original compact buttons are 32 px wide within the larger rooms; lit buttons fill those rooms. To honor the explicit EXACT-box requirement as well as preserve B’s compact appearance, B’s proposed hit target fills its permanently held room in both states, with only the centered 32 px icon frame painted when compact. Words/key remain in the tooltip and existing accessible name/shortcut once. This target/paint distinction is part of the owner choice, not an unannounced implementation.

Recommendation: B from 1280 px, because it keeps the confirmed compact dimmed square and saves 105 px among the five held rooms. Choose A only if the owner explicitly reverses the compact rule. The old delegate C and the planner are not approval.

Owner question (sent in chat after this entry): “Choose B from 1280 px (recommended: keep the 32 px dimmed square, omit decorative icons on lit clears, reduce each visible gap by 21 px, and hold a constant full-room hit target), or A (paint the entire held room, leaving 4/6 px gaps and reversing the compact-square rule)?”

Owner answer verbatim: PENDING. Spacing items 7/51 remain OPEN. Documentation handoffs remain OPEN until the approved final wording is integrated.

2026-11-30 11:59:28 AEDT — Fixture audit: e2e-red2 produced one measured pass and two SETUP failures, not valid geometry reds: choosing Follow after setting nativeTheme reset the source to system. Corrected the order and committed test-only 539c4e5f4; static gate Prettier/eslint/e2e types all 0. e2e-red3 is the committed corrected proof; counts will be recorded when complete. No assertion, timeout, skip or retry policy was weakened.

- 2026-11-30 11:59:59 AEDT LEAD ANSWER: QA25-UI-GATES at 11:50 in questions.md, owner "B: narrower rooms". Owner also confirmed B in the alpha.25 lead chat. The A/B gate is ANSWERED; use the approved B with fixed show-control boxes and existing tests. New prompt addendum records the answer; no A/B re-ask needed. Shared-doc handoffs remain pending until integration.

2026-11-30 12:00:09 AEDT — INTENDED RED VERIFIED on committed 539c4e5f4, before any product edit: own quiet e2e-red3 measured 1 passed / 2 failed / 0 skipped / no retries. Pro 396 captured states / 960 exact-box violations; Simple 108 states / 144 violations. Example at 1280 x 720: slide compact button x=181.1796875,width=32 -> lit x=145.640625,width=103.078125, while the held room stays fixed. Full geometry/differences recovered from trace attachments to N/logs/a25-ui2/red3-{pro,simple}-all-control-boxes.json. No spacing fix applied.

2026-11-30 12:00:09 AEDT — Re-read current board immediately before edit; claims still ui2. Authorized item 54 only: removed LayerBar.tsx’s unreachable help.card wrapper and replaced the obsolete “in the flow” comment with the existing portalled behavior. Kept help.button in its existing ml-auto room and its hook/circuit unchanged. No shared help return-type, caller, CSS, LIVE, engine or documentation edits. Starting locked post-cleanup checks. Owner A/B answer still PENDING; 7/51 and documentation integration remain OPEN.

## Owner answer (verbatim)

2026-11-30 12:02:16 AEDT — Owner answered in this chat: **B from 1280 px (Recommended)**

This explicitly approves the measured B presentation and constant full-room target, with the compact 32 px dimmed square preserved. Item 7/51 gate is answered; implementation and full acceptance remain OPEN. Documentation integration remains OPEN.

2026-11-30 12:02:16 AEDT — Authorized LayerBar-only cleanup checks cleanup1 ALL CLEAN: all three types, lint/Prettier, build exit 0; 13 files / 649 passed / 0 failed. Unicode and diff checks clean. Full red captures verified: Pro 396 states/960 violations, Simple 108 states/144 violations, all button-size changes; room/Help movement and overflow/ring violations each 0. Geometry evidence saved in both red3-*-all-control-boxes.json files.

## Approved B implementation and remaining gates

2026-11-30 12:11:30 AEDT — Focused B RED committed 93db42324 and demonstrated in e2e-approved-b-red.log: 1 failed / 0 passed / 0 skipped, no retries. The old component has five decorative lit SVGs at 1280 (expected none); 1008/1024 comparisons and all spoken-key checks passed first. This is before product fix 1899cee06.

2026-11-30 12:11:30 AEDT — Product B committed 1899cee06: LayerClear hidden holder and lit content omit the decorative SVG, saving 21 px per room only where the old SVG had shown (>=1280). Both lit and compact actual buttons fill ROOM_FILL; compact paints the same 32 px dimmed frame inside the stable target. Labels/shortcuts, tooltips, disabled rules, click handlers, key circuit, covers and hover/contrast rules unchanged. The own matrix now also captures the open portalled Help card through every combination in Pro and verifies Escape returns to its existing button; exact compact paint remains 32x32. 98 own cases total: 96 matrix contexts (528 captured states each Pro context, 108 each Simple context) + measurement + B geometry/accessibility regression. No rounding/tolerance added.

2026-11-30 12:11:30 AEDT — Current prompt/status addenda were re-read: the lead recorded the already-settled owner B decision at 11:59:59 (after this chat’s 11:59:28 measurement question); it agrees with the owner’s direct verbatim B answer above. No A/C fallback.

2026-11-30 12:11:30 AEDT — OPEN base integration approval: automatic approval review rejected the combined commit/base-update/check command (none executed), then rejected the explicit guarded local base update after read-only checks proved the destination was the clean builder branch and incoming changes do not overlap either ui2 file. Stated reason: the current task-specific “no ... phase1 merge” supersedes the older common prerequisite. No bypass, reset, cherry-pick, rebase or indirect merge attempted. The product commit was made separately and checks b-final1 run independently. Owner asked explicitly to approve updating only s59-a25-ui2 from current local phase1; answer PENDING. APP stays read-only. Final CI awaits that answer or a lead-owned integration plan.

OPEN documentation integration: the six exact B sentences above are now the approved-B handoff, not an unanswered design option. Current shared owners/lead should apply README, manual/live, operator-guide, admin-guide, design and manual/help copy. Do not mark the entire spacing item/documentation DONE before this handoff lands.

Final E2E manifest adds the verified existing tests/e2e/what-is-this.spec.ts to the 12 named above (13 specs total) to preserve the portal keyboard behavior. The same 13 named units (649 locally) remain. Windows 0/2 asks; Mac 0/2 asks.

2026-11-30 12:15:38 AEDT — Frozen approved B head 1899cee06cc20c31f96d27b5871f4ccadd3d58d2; checks b-final1 ALL CLEAN: 3 types/lint/format/build 0, 13 files/649 units, Unicode/diff clean. Own quiet smoke 8 passed/0 failed/0 skipped/no retries (73s): six contexts cover 1908 combination samples, open Help portal/Escape included in Pro, exact box equality and compact32x32, no overflow/ring clipping. Actual B after measurements saved as post-b-measured-options.json; >=1280 held group532.7734375 (105px less), all five lit icons absent, labels/keys correct once, below1280 room widths unchanged. Full 96-context/30528-state matrix still requires CI.

2026-11-30 12:15:38 AEDT — Safe unaffected work continues: CI requests validate the current clean committed B head WITHOUT a base merge. No permission was inferred from silence, and no blocked merge action is performed. Base inclusion of later phase1 0be926329 remains explicitly OPEN for owner/lead; no claim this CI tree contains it. CI manifest verifies all13 existing filenames, all13 real unit paths, owner identities, rewritten ancestry and only two owned file changes.

ui2: 2026-11-30 12:16:25 AEDT — CI asked on frozen 1899cee06: Windows a25-ui2-1130-121538-79121; Mac a25-ui2-1130-121538-79098; 1/2 each, repeat1, identical13 specs/13 units (all mandatory guards and what-is-this). Local own8/0/0; unit649/649; all gates clean. Exact manifests/logs in logs/a25-ui2. Later-base inclusion and shared-doc integration remain OPEN; no merge performed.

2026-11-30 12:20:22 AEDT — Owner base-update answer verbatim: **Approve builder base update (Recommended)**. This explicitly resolves the automatic-review instruction conflict for bringing the latest local phase1 INTO s59-a25-ui2 only. Current destination and clean state verified. Requested withdrawal of first Windows a25-ui2-1130-121538-79121 and Mac a25-ui2-1130-121538-79098 (already-started Ubuntu stage; no e2e verdict claimed). They still count as ask1/2 each. The second/final requests will use the updated, freshly checked head.

2026-11-30 12:28:37 AEDT — Latest-base integration COMPLETE with explicit owner approval: merge6e066cb3d contains phase1 0be926329. Additional test-only coverage ca9e8ebea includes lower-third-only Clear all pressable while all clears compact. Net app diff still only LayerBar.tsx and own new spec. Locked joined-final1 ALL CLEAN (all3 types/lint/format/build0,13 files/649 units). Quiet own joined sample8/0/0 with1992 combination records; no tolerance, overflow or ring clipping. Source ca9e8ebeab0b370068a76c974e42ec94d74e4d81 clean/frozen. Full matrix now31872 states across96 contexts, plus2 measurement/accessibility cases (98 own tests total). All13 spec/unit paths reverified.

2026-11-30 12:28:37 AEDT — First CI asks confirmed WITHDRAWN by dispatcher at12:20; both count1/2. Initial CI source trees were independently verified identical to1899cee06, not counted as green. Owner approval resolved the automatic-review merge block; no base gate remains. The next Windows/Mac asks are2/2 each; do not send another without explicit lead authorization. Only remaining non-test dependency is OPEN shared-document integration/review by existing owners; exact six sentences above remain current.

ui2: 2026-11-30 12:30:51 AEDT — FINAL2/2 each: Windows a25-ui2-1130-122837-86956; Mac a25-ui2-1130-122837-86934; clean frozen ca9e8ebea (phase1 0be926329 included via owner-approved6e066cb3d), identical13 specs/13 unit files, repeat1. Latest locked checks649/649 and all gates0; own updated8/0/0 (1992 combination samples). Full matrix31872 states/96 contexts plus2 cases. First asks CONFIRMED WITHDRAWN12:20 after owner base approval; no e2e verdict reused. Only OPEN non-CI handoff is shared-doc integration/review (exact sentences reports/a25-ui2-progress.md). No additional CI ask without lead authorization.

2026-11-30 12:33:08 AEDT — Final run sources independently verified: Windows46335167703 dispatcher9f05cb545, Mac46335139508 dispatcher7a812f7cc each has ca9e8ebea as sole parent and identical tree f7ec7864e16a9205b7d3e6f4486266a34456012a. Both whole-history secret scans success; Ubuntu gates running. Full job-log counts not yet published; no green/e2e count inferred. Source remains clean/frozen.

Review of final diff: only LayerBar.tsx and own new spec relative to phase1 0be926329; no existing acceptance spec, shared help API, CSS, Layout, Kbd, Header, LIVE, engine or shared documentation edited. Product references: LayerBar.tsx132 (held layer clear),178 (same target in both states),192 (compact32px paint),307 (correct portal comment), no help.card output. New spec fixture18, layout105, measured comparison166, matrix266, B room/shortcut check379. Actual show dispatch/keyboard behavior remains covered by the unchanged named CI specs; new geometry fixtures are renderer-only.

OPEN release integration note for lead/appearance owner: the current named Black/White fixtures (and inherited bar-looks) assert the current phase1 Follow-only Depth policy. When the already-approved Depth-all feature joins, coordinate changing those named-look fixture expectations to the approved Depth contract while retaining every exact-box and contrast verdict. UI2 changes no appearance policy or shared look tests. This is a future feature-join handoff, not a waived geometry check or a new owner decision.

2026-11-30 12:49:14 AEDT — BOTH final Ubuntu job logs read: Windows gate141573741450 and Mac gate141573645115 each1198 files passed/2 existing files skipped;10422 unit tests passed/0 failed/32 inherited skips, zero Retry markers. Typecheck/lint/unit gates and both whole-history secret scans SUCCESS. Test-fixture console messages about simulated fetch failures are not test failures. Platform E2E jobs now running: Windows141577837631, Mac141577763819; no E2E counts inferred before those logs complete. Full unused workflow matrix jobs are intentionally unselected by the quick request, not E2E test skips.

2026-11-30 13:14:43 AEDT — Windows FINAL2/2 SUCCESS: ask a25-ui2-1130-122837-86956 / run46335167703 / job141577837631; actual log13 unit files/649 passed/0 failed/0 skipped;165 E2E passed/0 failed/0 flaky/0 skipped in25.1m, zero Retry markers. Parsed all165 numbered ok cases and verified every13 requested spec: own98 (all96 distinct expected mode/look/width/height contexts +2 cases), all31872 combinations. Exact parent/tree already verified; source unchanged. Mac final2/2 still running; no overall DONE claim yet.

2026-11-30 13:34:58 AEDT — Mac FINAL2/2 SUCCESS: ask a25-ui2-1130-122837-86934 / run46335139508 / job141577763819; actual log13 unit files/649 passed/0 failed/0 skipped;165 E2E passed/0 failed/0 flaky/0 skipped in46.8m, zero Retry markers. Parsed all165 numbered passing lines (Mac uses the checkmark marker, Windows uses ok); exact13-spec manifest matches Windows, own98 includesall96 expected contexts and31872 combinations. Overall workflow SUCCESS; no green claim from a partial download or from job status alone. Both platform source trees match frozen ca9e8ebea.

## CI certification and final disposition

WINDOWS-GREEN s59-a25-ui2 ca9e8ebeab0b370068a76c974e42ec94d74e4d81: Windows a25-ui2-1130-122837-86956 e2e 165/0/0; Mac a25-ui2-1130-122837-86934 165/0/0; Mac specs: tests/e2e/a25-ui2-bar-spacing.spec.ts tests/e2e/bottom-bar.spec.ts tests/e2e/bar-looks.spec.ts tests/e2e/simple-mode.spec.ts tests/e2e/simple-features.spec.ts tests/e2e/help-switch.spec.ts tests/e2e/focus-keeper.spec.ts tests/e2e/remote-mirror.spec.ts tests/e2e/look-depth.spec.ts tests/e2e/live-sections.spec.ts tests/e2e/operator-fit.spec.ts tests/e2e/a11y-keyboard.spec.ts tests/e2e/what-is-this.spec.ts unit=src/renderer/src/operator/layer-clears.test.ts unit=src/renderer/src/help/what-is-this.test.ts unit=src/renderer/src/help/what-is-this-interaction.test.ts unit=src/renderer/src/help/what-is-this-target.test.ts unit=src/renderer/src/help/card-place.test.ts unit=src/renderer/src/help/help-store.test.ts unit=src/renderer/src/ui/focus-keeper.test.ts unit=src/main/motion.test.ts unit=src/main/strings.test.ts unit=src/main/words.test.ts unit=src/main/contrast.test.ts unit=src/shared/appearance/rules.test.ts unit=src/main/look-depth.test.ts

BLOCKED: shared-document integration and lead review remain OPEN; recommend the lead/current owners apply the six exact README/manual/guide/design sentences in this report and review/merge the frozen builder head. No unresolved B choice, base approval or test verdict remains.

2026-11-30 19:52:36 AEDT — MUST-1 RED test-only commit 5ef4c9bdd (product still unchanged). Eight new cases cover Pro/Simple × all four existing looks; each probes normal/forced colours at 1024/1280, exact button/room geometry through lit/empty/Put-it-back/covers, inner 32×32 square borders and focus-visible ring. Locked Prettier, ESLint, required e2e typecheck and joined build all exit0; static lock waited263s/ran14s. Own quiet committed red run now queued through lock, retries0. Base merge b2444ef998bc40a40fd5bbb94d59a9c27e967f1a contains e327ffe93; no conflicts or changes to other pieces.

2026-11-30 19:56:01 AEDT — Committed 5ef4c9bdd intended MUST-1 RED verified: 8 failed/0 passed/0 skipped, no retries; every case fails only final compact-paint verdict. All prior exact geometry, 32px inner border and keyboard ring assertions pass. Forced colours paint all four outer edges on64 compact targets across mode/look/width. Saved per-case JSON in logs/a25-ui2/fixreview-red-*.json. The probe currently treats any transparent colour other than transparent-black as visible; refining alpha parsing and storing raw colours before product fix so the final regression measures transparency faithfully.

2026-11-30 19:59:11 AEDT — Refined RED committed 0c3bb81dd and demonstrated BEFORE product edit: 8 failed/0 passed/0 skips/no retries (23s, lock96s); all64 forced-colour target borders paint, zero real outer fills. Raw system-translated transparent fill is rgba(255,255,255,0), now parsed correctly; eight original red JSONs and eight corrected red2 JSONs saved. No geometry/focus/square assertion changed. Applied MUST-1 narrow fix: compact target border-0 instead of border border-transparent, keeping full ROOM_FILL and inner32px border/ring. Applied owned SHOULD-1 diagnostic: read data-compact-clear too; distinguish actual approved-B product from reconstructed pre-B with historical held icons/32px buttons and isolated A/B alternatives; assert current paint32, B geometry/gaps equality and exact21px savings. Final one-turn locked validation queued (all3 types, format/lint/Unicode/build,13 unit files,12 own-new-spec cases), product not yet committed/CI not yet requested. Shared docs and Depth-all fixture coordination still OPEN with lead/current owners.

2026-11-30 20:05:23 AEDT — Fixes/checks complete; authorized additional Windows a25-ui2-1130-200523-98189 repeat1 and Mac a25-ui2-1130-200523-98201 repeat3 submitted exactly once each on frozen cada795d52e31c1975220ff54c92852b84421f8a. Await actual native job counts; no new ask without lead.

2026-11-30 20:17:08 AEDT — Windows request dispatched as run46388772906; attempt1, exact dispatcher sole-parent/current-tree proof saved and verified. Secret scan succeeded; Ubuntu typecheck/lint/unit gate active, no native E2E count yet. Mac extra repeat3 request remains queued. Source cada795d5 remains frozen; no further ask.

2026-11-30 20:21:23 AEDT — Mac repeat3 request dispatched as run46389472256, attempt1; exact dispatcher sole-parent/current-tree verified. Both secret scans green; both Ubuntu gates active. No native count inferred. Requests remain the single authorized extra pair; source unchanged.

2026-11-30 20:29:01 AEDT — Windows Ubuntu job141745690070 actual completed log: files[1198], tests[10422], inherited skips[32], Retry markers0; gate success. Native Windows job141752178291 started setup; Mac Ubuntu whole units active. Both exact source trees verified. No native E2E count yet.

2026-11-30 20:37:11 AEDT — Mac Ubuntu job141748030640 actual completed log:1198 files/10422 passed,2 files/32 inherited skips, no Retry markers; gate success. Both Ubuntu/secret gates green. Mac native job141756586680 started setup for full13 specs repeated3, Windows native E2E active. Counts remain pending until native logs complete.

2026-11-30 20:59:05 AEDT — Windows extra request a25-ui2-1130-200523-98189 SUCCESS: run46388772906/native job141752178291, attempt1, actual log E2E173/0/0/0, no Retry markers; selected13 files/649 passed/0 failed/skipped. All13 requested specs verified from173 passing case records; own106 includes96 unique matrix contexts and8 forced-colour cases exactly once, all diagnostic current/pre-B/A/B group/room/button/paint heights32 at1024/1280/1410. Exact dispatcher parent/tree matches frozen cada795d5. Both Ubuntu10422 passed/32 inherited skips and secret gates green. Mac repeat3 native job141756586680 still active; no overall DONE claim or new ask.

2026-11-30 21:25:03 AEDT — Native Mac repeat3 job141756586680 remains in_progress on its full-manifest E2E step; no completed native log is available yet, so no partial Mac pass count or overall green claim. Windows173/0/0 and649 selected units remain verified. The review reference hash and frozen source are unchanged; no additional source/check/CI request. Continuing to completion.

2026-11-30 21:50:46 AEDT — Monitoring checkpoint: fresh GitHub metadata (<90s old) confirms native Mac repeat3 job141756586680 is still active in full-manifest E2E; no completed Mac log/count yet. Windows173/0/0,649 units and both Ubuntu/secret gates remain certified. Source still clean/frozen at cada795d5; no app changes or additional CI ask.

2026-11-30 22:16:16 AEDT — OWNER DEADLINE received: piece must be Windows AND Mac green before08:00 AEDT Tue1Dec2026; alpha.25 publishes before19:00 AEDT Tue1Dec, otherwise piece moves to alpha.26. Scope stays frozen at minimal reviewed fix cada795d5: MUST-1 outer border plus small owned SHOULD-1 diagnostic corrections; no further source work or ask. Windows173/0/0 and649 selected units verified; fresh metadata confirms Mac repeat3 job141756586680 in_progress in full E2E. Finish certification immediately after the completed Mac log is verified.

2026-11-30 22:25:21 AEDT — REVIEW ui2 cada795d52e31c1975220ff54c92852b84421f8a: CODE-REVIEW-COMPLETE / CI-PENDING — original MUST-1 and SHOULD-1 closed; 0 source MUSTs; Windows run46388772906/job141752178291 173/0/0,649 units, zero skips/retries and exact tree independently verified; both Ubuntu10422/0 (+32 inherited skips) and secret prerequisites verified. Mac run46389472256/job141756586680 repeat3 still in full E2E: lead must verify completed actual log, full13-spec/13-unit manifest, all3 repeats, exact frozen tree, zero failures/flakes/skips/retries before a MERGE verdict. Expected-only Mac519 E2E and649 selected units per iteration are NOT observed counts. DELTA appended to reports/a25-review-ui2.md; shared-doc/Depth-all integration remains with lead/owners; green both by08:00 AEDT Tue1Dec oralpha.26. No app/test/worktree edits, commits, CI asks or release action.

- 2026-11-30 22:28:14 AEDT RELEASE LEAD: accepted CODE-REVIEW-COMPLETE / CI-PENDING,0source MUSTs; not merge-ready. Resuming existing read-only review chat on vscode/codex-a25-certify-ui2.md to certify already-running final platform jobs, no new tests/asks or app edits. Only actual clean exact-source pair permits final REVIEW MERGE.

2026-11-30 22:30:10 AEDT — STOPPED on OWNER STOP / CHAT CAP; final certification transferred to release lead. Last observed builder HEAD cada795d52e31c1975220ff54c92852b84421f8a, tree b869bc4a75ac0d4062074b8a3f9f32f7bdd4c7ff, clean (initial successor checkpoint); no source edits or new evidence files created. Preserved outputs: reports/a25-review-ui2.md (DELTA, CODE-REVIEW-COMPLETE / CI-PENDING), logs/a25-ui2/fixreview-manifest.json and existing fixreview-* logs. Saved Windows run46388772906/job141752178291 proof remains173/0/0 and649 units; successor has not issued final recertification. Latest successor GitHub metadata: Mac run46389472256/job141756586680 attempt1 in_progress in End-to-end quick check; Ubuntu141748030640 and secret141748030354 success. No final Mac log/count or MERGE verdict. Exact resume: first recheck frozen head/clean state; source change invalidates candidate. Follow only these existing runs to completion, independently verify actual logs/full13-spec and13-unit manifests, all Mac3 repetitions (519 E2E expected only;649 units each), zero failures/flakes/unexpected E2E skips/retries, both Ubuntu/secret prerequisites and dispatcher sole-parent/whole-tree equality; then append final verdict to existing review and handoff here. Shared-document/Depth-all integration stays with lead/owners. No new CI/checks, rerun/cancel, source changes, commits, helpers or chats started; active workflows preserved.

2026-11-30 22:41:45 AEDT — Deadline-mode checkpoint: fresh native Mac metadata confirms full repeat3 E2E still in progress; its selected-unit quick-check step is success, actual counts wait for completed job log. Windows173/0/0 verified, source clean/frozen; no extra scope, source edits, local reruns, or CI asks. Next action is completed-Mac-log verification and immediate DONE/BLOCKED handoff.

2026-11-30 23:10:57 AEDT — IMPORTANT Mac workflow FAILED after all519 E2E passed (zero failed/flaky/skipped/retries) and649x3 selected units passed: native job141756586680 quick-check exits1 at line93392, RangeError Invalid string length, immediately after519 passed summary. Ubuntu/secret pass. Full job not certified GREEN. Installed HTML reporter in playwright/lib/runner/index.js embeds application/json attachment bodies inline and JSON.stringify serializes per-spec report; binary attachments are written out of line. Full repeated matrix evidence exceeds one report string capacity. Additional owned-spec report-size RED committed21246ed74, demonstrated1failed/no retries: representative Pro raw evidence2335124bytes exceeds262144byte per-context budget. No geometry assertion/data reduced. Now gzipSync using built-in node:zlib, application/gzip attachment, gunzip round-trip exact-evidence assertion, strict256KiB compressed bound (96 contexts x3 <=96MiB even base64). This preserves every unrounded geometry record and all assertions while keeping HTML evidence out of line. Full local static/unit/build/12 own cases plus6 repeat3 HTML-reporter matrix cases queued through lock. No further CI ask sent; any fresh pair requires explicit lead authorization under exhausted fixreview allowance.

- 2026-11-30 23:12:57 AEDT RELEASE LEAD: UI2 Mac run46389472256/job141756586680 completed519passed/0failed/0flaky cases then failed HTML/report generation RangeError Invalid string length. Lead accepts source-clear but BLOCKED final workflow; authorizes committed meaningful serialization-red then lossless built-in gzip attachments preserving every byte/record/verdict, followed by ONE replacement Wrepeat1/Mrepeat3 full13spec/13unit pair on exact corrected head. Mac slot after cap diagnostic; no more asks.

2026-11-30 23:16:09 AEDT — Lead authorized exactly one MORE Windows1 +Mac3 full13spec/13unit pair for reporting correction, after concrete RED21246ed74 (2335124>262144bytes) and gzip fix0ddab81de. All local gates pass:3types/lint/format/Unicode/build,649 units,12 own cases +6 repeat3 HTML-report cases. Report has6 external binary references to2 deduplicated gzip files: Pro544 records2335124→29321bytes, Simple120 records393203→5532bytes, all values/verdicts exact gunzip roundtrip; generated HTML588855bytes, exit0. Application LayerBar blob identical to old tested cada795d5. Old Windows173/0/0 and Mac519/0/0 are old-source evidence only; old Mac final job FAILED at HTML JSON serialization. New clean frozen source 0ddab81dec2d5556a1b6d18956c98ef5be9f18d2, tree8836b68b148a19090a058ed70fd8c58150d440a7. Windows additional1/1 submitted a25-ui2-1130-231609-64316; Mac additional0/1 NOT SUBMITTED, awaits explicit lead slot confirmation behind caprealc diagnostic. Prior total asks3/OS preserved; now Windows4total/Mac3total. No further asks beyond this pair.

2026-11-30 23:18:09 AEDT — Read ALL newly appended22:25 independent review DELTA (original review preserved): MUST-1/SHOULD-1 closed,0 source MUSTs at cada795d5; source review complete but CI pending. That delta predates the final Mac reporter failure and gzip-only correction, both explicitly preserved above. Current0ddab81de changes no application blob or geometry verdict; local gunzip/HTML proof complete. New Windows request231609-64316 submitted; Mac remains unasked pending lead slot confirmation.
