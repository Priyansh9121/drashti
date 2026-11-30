# alpha.25 ui1 progress

- 2026-11-30 11:52:08 AEDT: Started from newest local phase1 74c3b35346829dcfa42343b12e4c030321b359a4 in N/wt/a25-ui1, branch s59-a25-ui1. APP read-only. Read prompt/common chain, current board/status, depthall 03:03 findings and reviews. Owner git identity configured. No CI asks (Windows 0/2, Mac 0/2). Claimed only layout/splitter/new spec and existing geometry/corner acceptance files needed; CSS/source files claimed by livelooks/liverows2 remain read/run only.

OPEN gates and handoffs:
- 2/49: latest recorded decision is 28 Nov Follow-only deferral. Prepare all-palette proposal, including livelooks pure #FFFFFF ground; ask owner for explicit alpha.25 scope and record verbatim answer. No implementation before answer.
- 50: existing alpha <0.3 contract remains binding. Prepare dark/light composited before/after contrast, recommend >=1.5:1 dark with >=3:1 frame and >=4.5:1 words; ask explicit owner approval and record verbatim. No pin change before answer.
- 19/53: actual inner-room/layout plus painted-corner regressions; exact ::before/z-index:-1 CSS hunk goes to livelooks. Do not declare complete until matching CSS integrated and Mac GPU guards demonstrate pipelines/layers.
- liverows2: eventual integrated cue/zoom/time-bar case measurements must run read-only. No edits to LiveColumn/App/Simple/LivePreview/PlayingBars/live.md.
- Documentation: README/design/operator-guide/admin-guide/manual wording is an OPEN owner/lead integration dependency; exact sentences to follow here.

- 2026-11-30 11:56:20 AEDT: Owner answers received in this chat, recorded VERBATIM:
  - 2/49 question: "For items 2/49, do you approve this alpha.25 scope: Depth structure for Follow and all named/custom appearances, preserving each palette and pure #FFFFFF White? The ui1 brief requires your explicit answer because the latest recorded decision deferred this change on 28 Nov." Answer: "Approve the proposed alpha.25 scope".
  - 50 question: "For item 50, do you explicitly approve replacing the ring’s existing alpha <0.3 design pin with the proposed dark alpha 112/255, requiring measured dark ring contrast >=1.5:1, while retaining the light ring, frame >=3:1 and words >=4.5:1? The ui1 brief requires your approval before this design contract can change." Answer: "Approve the proposed ring contract".
  - Geometry question: "Do you approve replacing only the old 8 px/zero-layout-space splitter geometry contract with this 24 px target/20 px gap contract? All minima, pointer/keyboard/reset checks and row/scrollbar click checks remain required; the ui1 brief requires approval for a superseded geometry contract." Answer: "Approve the proposed splitter geometry contract".

Concrete approved 2/49 proposal: Follow plus all 64 named appearances and custom palettes receive Depth panel structure; retain each palette's ground (its ink), zone surfaces, header/band/decoration, state colours and motion choices. Black #09090B, Dhaja #4A2D30, Tiranga #D6E5D3 are examples, White remains livelooks' #FFFFFF throughout. Preview matches actual geometry/palette; no fixed light-Depth grey ground imposed on White. AppearanceNow.depth remains the existing field. Do not enable until matching reviewed CSS from livelooks is integrated. Palette/state contrast matrix remains required.

Concrete approved 50 comparison, srgb alpha composited and rounded to channels:
| Base/panel | Before #D42A314B composite / ratio | Proposed composite / ratio | Frame #D42A31 |
| --- | --- | --- | --- |
| Dark #1B1B1F | #511F24 / 1.285:1 | #6C2227 (#D42A3170) / 1.550:1 | 3.413:1 |
| Current light #ECEEF0 | #E5B4B8 / 1.563:1 | unchanged / 1.563:1 | 4.325:1 |
| Integrated White #FFFFFF | #F2C0C2 / 1.604:1 | unchanged / 1.604:1 | 5.030:1 |
All named/custom surface combinations still require measured verification; these Follow examples alone are not an all-palette pass. Keep item 10's 1.14:1 pill/4.5:1 words fix intact.

Approved splitter contract: two vertical 24px targets, margin-inline-start:-4px/margin-inline-end:0 (20px net gap each), preceding columns reserve 4px inside their box so no row or customized track/thumb lies under the target. Budget 40px in Layout clamping: 1024px yields left220/middle400/right364 at default desires; at 1280px, left220/middle400/right620 remains possible. Old 8px/zero-net-space checks alone are superseded; retain complete pointer edges, keyboard/reset, column minima, width620 sweep, no overflow, and explicit target/track/thumb nonoverlap.

- 2026-11-30 12:02:40 AEDT: Read lead's settled QA25-UI-GATES addendum (11:50 answers, posted11:59:59), verbatim: 2/49 "Yes, Depth for all"; 50 "Yes, stronger ring". Existing alpha<0.3 is explicitly REPLACED by measured contrast, with words4.5/frame3 preserved. These agree with the owner's three direct answers above. Palette count clarification:64 explicit entries PLUS4 professional =68 built-ins, all included in the approved scope.
- 2026-11-30 12:02:40 AEDT: RED target regression committed123033bea (product untouched). First static check found only new-fixture TS HTML narrowing and empty-pattern lint errors; corrected before execution. Baseline named units5files/49passed, node/web types and build0. Corrected checks ui1-target-red-typed awaiting shared lock. One local e2e invocation was refused by heavy before any test (exit4, own checks still pending); no test result/CI allowance consumed. It will be executed once checks finish.

## Exact proposed 19/53 CSS hunk for livelooks (OPEN; never applied by ui1)

Apply only together with ui1's pending Layout inner wrapper and corresponding owned test changes. Keep square outer clips; no rounded scrolling clip. Existing panel/background/isolation and pointer-free properties remain.

```diff
@@ column corner pseudo selector
-    :is([data-testid='column-left'], [data-testid='column-middle'], [data-testid='column-right'])::after {
+    :is([data-testid='column-left'], [data-testid='column-middle'], [data-testid='column-right'])::before {
@@
-    z-index: 100;
+    z-index: -1;
@@ after the corner rule, within the existing forced-colours exclusion
+  :root[data-window-look='depth'] [data-depth-column-content] {
+    margin: var(--depth-gap);
+    overflow: clip;
+  }
@@ LIVE picture compensation
-    margin-inline: calc(-1 * var(--depth-gap));
+    margin-inline: calc(-2 * var(--depth-gap));
@@ Back/Next/next-picture/Oops row compensation
-    padding-inline: calc(var(--spacing) * 3 - var(--depth-gap));
+    padding-inline: calc(var(--spacing) * 3 - 2 * var(--depth-gap));
```

The inner rectangle is4px inside the padding-box on BOTH axes, so square Library/Undo/slide-grid/coloured rows cannot reach any12px corner arc while they scroll past top/foot. Current picture356px at logical380px LIVE: existing372px column room-24px section padding+8px negative margins=356; proposed364-24+16=356. Back/Next/Oops: added4px inner inset and reduced4px own padding cancel exactly. Real joined liverows2 geometry and Mac traces still REQUIRED; arithmetic is not a runtime/pipeline verdict.

## Proposed 2/49/50 CSS follow-up for livelooks (OPEN)

- Root Depth tokens: add `--depth-ground: var(--color-ink);` in the root Depth rule; remove BOTH fixed `--depth-ground: #030304` / `#d6d9dd` base declarations. Root resolves against the palette's actual window ink, before zone overrides, so pure White is#FFFFFF.
- Dark ring: replace `--state-live-ring: #d42a314b;` with `--state-live-ring: color-mix(in srgb, var(--color-live-edge) 44%, transparent);`. Uses each named palette's existing measured LIVE frame hue; Black composited result#6C2227,1.55:1. Light ring remains#d42a314b. Exact contrast must pass ALL68 built-ins/custom palettes; the approved contract is measured >=1.5, not an arbitrary relaxed alpha cap.
- Preserve named header/band/zone palettes: remove Depth's `body` header-token override and its `[data-header]` border override, and remove the Depth bar-zone panel/edge override; keep actual native header/strip/band paints/word colours and existing forced-colours exclusions. Keep only root ground painting in gaps/footer where its words already have measured contrast. Retain current zone elevation/state rules only where ALL palette/state/frame checks pass; no fixed B/W colours imposed on named palettes.
- Pure White on White needs its existing crisp3:1 edge, rather than the obsolete1.04:1 tonal-step assertion. Proposed additional rule inside existing exclusion:
```css
:root[data-window-look='depth'][data-appearance='white']
  :is([data-testid='column-left'], [data-testid='column-middle'], [data-testid='column-right']) {
  box-shadow: inset 0 0 0 1px var(--color-line);
}
```
- No depth:true service/preview enablement before matching CSS is integrated. AppearanceNow.depth schema comment/Follow choice copy and shared acceptance specs still require owner/lead edits. Existing appearance-professional currently explicitly requires flat (lines66/96/118/230), so its specifically superseded flat/Depth expectations need owner integration; ui1 must not edit outside its allowlist. All previous contrast/target/pointer/output/pipeline verdicts must remain.

OPEN integration request: livelooks/lead to apply/review matching19/2/50 CSS (with ui1 Layout/tests), preserve pure-white state distinctions/item10; lead to arrange latest liverows2 boundary correction82b233786 joined read-only checks. ui1 continues34 independently. No layer/perf improvement is claimed from the pseudo rename or layout arithmetic.

- 2026-11-30 12:05:06 AEDT: Integration conflict found read-only in s59-a25-livelooks907197b9d: live-surfaces.css currently owns column-left/column-middle::before with gradient, z-index:-1 and animated transform. Proposed Depth::before ring MUST NOT share that pseudo or move with it. Recommend livelooks move column surface light onto the new [data-depth-column-content] host (and update its owned LiveSurfaces host inventory/drawing tests) while reserving the OUTER column::before exclusively for the static ring; retain strict first-use zero-pipeline guard and motion/property/target assertions. ui1 will add the structural wrapper only; no edit to claimed surface files or CSS. This is an OPEN19/53/Depth-all dependency, not a waived verdict.
- 2026-11-30 12:05:06 AEDT: ui1-target-red-typed ALL CLEAN:3types,lint/format/build0,5unitfiles/49passed. Anchored Playwright grep selected NO TESTS (not product red); corrected selection to the exact own new case. Source remains red123033bea, no product fix yet.

- 2026-11-30 12:08:24 AEDT: Read-only68-palette ring arithmetic for the proposed native-live-edge44% dark ring and unchanged light75/255 ring: no built-in below1.5. Worst dark Black1.549866, next Neelam1.570480; worst light Kesar1.523079, next Annakut1.525335. This uses existing zone panel-2 surfaces, plus future pure White#FFFFFF. Frame Black3.413242; named frame/word checks remain required. This is numeric proposal evidence only, not painted CSS/pipeline verification.

## Exact documentation sentences for current owners/lead (all OPEN until integrated)

- README, Appearance section (after2/19/50 land): "Every appearance uses rounded column panels in its own colours. White keeps a pure white ground. The dividers have a wider grab strip, and the panels keep their corners clear while lists scroll."
- docs/manual/settings.md: "Follow the computer, the named appearances and your own appearances share the same rounded column layout; choosing an appearance keeps its colours, including White’s pure white ground. LIVE keeps its red frame and a clearer ring."
- docs/operator-guide.md, window layout: "Drag the wider strip between columns to resize them. You can also focus a divider and use the arrow keys, Shift with an arrow for a larger step, Home or End for the limits, and Enter or a double-click to restore its starting size. Lists and their scrollbars remain separate from the grab strip."
- docs/admin-guide.md, Appearance: "Depth’s column layout applies to every appearance on this computer, with each palette retained and White’s ground pure white. These choices affect the operator interface and do not change the hall, stage, phones or stream pictures."
- docs/design.md, target geometry: "The two vertical column splitters are real24px targets in20px layout gaps, reaching4px into protected space inside the preceding column. Layout includes both gaps when clamping220px playlists,400px middle and300px LIVE minima;620px LIVE remains available at1280px. Explicit row/control and customized scrollbar track/thumb nonoverlap replaces the superseded8px/zero-space geometry contract; pointer edges, drag and keyboard/reset remain required."
- docs/design.md, Depth: "A static ground-colour::before ring sits at z-index:-1 under column content. A square viewport inset4px from every padding-box edge protects Library, Undo and scrolling rows at both ends; no rounded scrolling clip is added. Picture and Back/Next/Oops offsets compensate the inner inset. Moving surface light uses a separate host. All68 named palettes and custom palettes keep their ground/zone/header/band colours; pure White uses its crisp measured edge. Dark LIVE ring contrast is at least1.5:1, with3:1 frames and4.5:1 words retained. GPU and layer results are recorded from tests, not inferred from the pseudo-element name."
- docs/manual/live.md (liverows2 owner; after joined geometry is verified): "The live picture, Back, Next, next picture and Oops stay aligned inside the rounded column, and the column’s top and foot remain clear as its rows scroll."
- Lead CHANGELOG proposal, split-only can land independently: "The column dividers are easier to grab without covering list rows or scrollbars." Depth sentence only after matching CSS/tests land: "Depth now keeps every appearance’s own colours and clears the column corners while scrolling, with a clearer LIVE ring."

OPEN: These are proposed final-behaviour sentences; do not publish the Depth wording before its matching CSS, previews, service flag and joined guards are integrated. ui1 did not edit any shared docs.

- 2026-11-30 12:09:04 AEDT: VALID local quiet/locked RED on committed123033bea: own new Pro test0passed/1failed/0retry (own-target-red-selected.log); BOTH splitters measured8x528, gap0; actual overflowing lists1142px and2379px, column widths244/400/380. Failure is exactly target>=24/protected20px-gap verdict, not setup. Mac overlay scrollbar widths0, so this does not establish the required customized-Windows-track red; a single Windows red ask follows the locked Unicode check. Product source still untouched.

- 2026-11-30 12:15:11 AEDT: Visible-scrollbar chronology correction: c632a97a0's Pro failure was a FIXTURE failure (Mac inherited scrollbar-color kept legacy custom scrollbars overlaid), not valid visible-track proof; its23.5px pointer-edge failure IS valid (220 instead of236). A briefly written, uncommitted/unbuilt Splitter/Layout candidate was saved to the continuation work/ files and restored to the unfixed HEAD before correction. No product fix was committed/built during that diagnostic.
- 2026-11-30 12:15:11 AEDT: Corrected fixture committed86308836e: reset BOTH scrollbar-width and scrollbar-color to auto on Mac fixture lists and use11px author pseudo scrollbars; Windows retains actual product styles. VALID locked/quiet0passed/1failed/0retry in visible-scrollbar-red-corrected.log: playlist-tree overflow1142/bar11, slide-list overflow2379/bar11; both splitters8x528/netgap0, failing >=24/protected20px geometry. Old right splitter centre644 is4px from slide-list track ending640, the exact omitted spacing scenario. Test styling touches no ring/product stylesheet. Product candidates applied only after this valid visible-scrollbar proof.
- 2026-11-30 12:15:11 AEDT: Applied owned24px/20px geometry, budget40px in Layout with existing220/400/300 minima and620max retained at1280. Protected preceding4px, no reach into following column. Added inert structural [data-depth-column-content] wrappers ONLY; proposed Depth4px inner margin/clip, ring order and palette/ring activation remain OPEN for matching livelooks CSS. Added9 real resize-handler regressions and4 additional positive/negative corner fixtures; all original pointer-free/sliver fixtures retained. checks ui1-target-fixed underway. No CI ask yet (0/2 Windows,0/2 Mac).

- 2026-11-30 12:24:23 AEDT: Source/wrapper handoff committed56d591bfd909fc2f90bce80f47a220e25aada993. checks ui1-target-ready ALL CLEAN:3types,eslint/Prettier/build0,6files/62units. Own full media/mode run0/3 (not green): Pro passes first24px/target/track bounds then native track click sees0scroll; Simple fixture opened empty default playlist rather than48slide fixture; keyboard fixture read stale max after native/virtual resize. Correct fixtures using populated Simple playlist, rendered scrollbar reset and settled resize snapshot; retain ALL resize/click/overflow assertions and existing timeouts. Source is NOT READY/complete.

- 2026-11-30 12:34:28 AEDT: Base question verbatim: "The ui1 brief says “no … phase1 merge,” while its common rules require the latest base before final checks. Do you authorize merging current local phase1 0be926329 into only the clean s59-a25-ui1 builder branch at 56d591bfd? The APP checkout and phase1 branch would remain unchanged; the incoming files do not overlap ui1’s changes." Answer VERBATIM: "Approve the isolated builder base update". Executed exact guarded update in own clean worktree only, merge87ed6895e690a23c260b5e1f6b82cab9aac4492a. phase1 ref remains0be926329aac64a56f65faed5e1e099b20efa546; no APP tracked edit.
- 2026-11-30 12:34:28 AEDT: Claimed owned preview/test files to prepare all-palette rendering behind explicit inactive props. Service/UI activation remains OPEN until matching CSS and shared acceptance integration. No new field or stylesheet/ring override. Joined62-unit/static gate plus own new fixture run underway.

- 2026-11-30 19:21:14 AEDT: Local target/preparation validation GREEN: checks ui1-final-local ALL CLEAN (3 typechecks, eslint/Prettier/build0; 6 files/136 units). Own new quiet/locked spec ui1-local-final3/0/0: Pro108 +Simple108 geometry/media states, native track clicks and thumb drags, row border-edge clicks and all keyboard/drag/reset cases. All assertions, original timeouts, pointer-free/sliver fixtures and item10 remain. Preview REDb873b765b verified74failed/4passed before inactive prop fix. Source all-Depth/ring/inner-room activation is STILL OPEN pending matching owned CSS and service/AppearanceDialog/schema/shared-acceptance join; no override or ring stylesheet edit.

- 2026-11-30 19:30:54 AEDT: Frozen head14603494c42b7fbdcd7f77074f0917287dfdb840. Windows1/2 a25-ui1-1130-192114-13122 run46380998412; Mac1/2 a25-ui1-1130-192114-13132 run46381032581. Identical21spec/6unit manifests/repeat1 include all mandatory operator/GPU guards, current video-cue-still and library-folder-playlist. Clean source, configured owner only, Unicode/diff clean.
Local final3/0/0 with216 mode/look/size/preference/end geometry states and actual track/thumb/row/edge/key actions. Static ALL CLEAN,6files/136units. Preview REDb873b765b74failed/4passed ->78/78 prepared preview tests. Optional depth/palette props remain inactive until matching CSS/UI integration.
Owner standing authorization verbatim: “you have access, approve all for me.” and “Can you not ask me for approval all times? You have full access.” Routine approvals continue within this task; ownership/verdict fences remain.
Later claim conflict: livelooks claimed appearance-service.ts and its test13:17:32. ui1 has made NO edit to either. Service depth-all activation and matching tests are now an explicit owner/lead handoff.
OPEN: matching19/2/50 CSS, schema/Follow-choice/shared acceptance/docs integration and eventual joined liverows2/GPU proof. live-appearances.spec.ts and latest liverows2 boundary cases are not in current phase1; do not misrepresent published-base checks as that future join.

- 2026-11-30 19:44:03 AEDT: First CI pair14603494c FAILED at Ubuntu whole units, before either platform e2e. Actual Windows-parent job141719813070 and Mac-parent141719918823 each:1failed /10508passed /32existing skips,1198passed files+1failed+2existing skipped. Sole failure is unchanged operator/pop-place.test.ts:29, requiring middle content then pop-place as DIRECT last child. Raw job logs saved windows-first-ubuntu-141719813070.log and macos-first-ubuntu-141719918823.log. Platform units/e2e NOT RUN; do not call these platform0/0 or green. Both exact wrappers retain14603494c parent/tree075e1716aa8ef1b98173ddf5aa0edbe73509f9ac.
- 2026-11-30 19:44:03 AEDT: Existing pop-place unit reproduced locally on committed14603494c:1failed/1passed (unit-193652.log). Correct source only, never edit/loosen the outside-allowlist test. Layout now leaves middle content and pop-place direct, as before; left/right prepared wrappers remain. Expanded validation reads/runs entire operator+appearance folders and all required units through the lock. One aborted format chain followed a scratch-path error before any source edit/check; own queued worker was stopped and the corrected guarded command reissued. No unchanged test rerun accepted as green.

SUPERSEDING19/53 STRUCTURE HANDOFF (preserve the popup contract): keep the existing DIRECT middle main as the square inner viewport; keep pop-place outside it, still the column's direct zero-height last child. Replace the earlier all-wrapper margin selector with the following EXACT rule, under the existing forced-colours exclusion. It applies the SAME4px room/clip to all3 actual content hosts, without a rounded scrolling clip:
```css
:root[data-window-look='depth']
  :is([data-depth-column-content], [data-testid='column-middle'] > main) {
  margin: var(--depth-gap);
  overflow: clip;
}
```
The19 CSS ::before/-1 and LIVE -2*gap/row-padding-2*gap hunks above otherwise stand. Livelooks' moving-light host inventory/selector must include the DIRECT middle main alongside left/right wrappers; keep it separate from outer column::before. The zero-height popup anchor paints nothing in the corner and keeps its old place above the bars. No pop-place verdict removed or altered; this supersedes only the proposed middle wrapper, not a user contract.

Exact remaining service/UI/schema handoff (all OPEN; service/test files now livelooks-owned):
- appearance-service.ts now(): replace only `depth: this.settings.choice === FOLLOW` with `depth: true` AFTER matching CSS/acceptances are integrated; retain all of livelooks native-visibility work. Existing depth field only, no new IPC/schema field.
- appearance-service.test.ts: keep Follow/native-change/window-notification/start-in/persistence assertions, and require depth:true for all68 built-ins, a created custom dark/light appearance and restart. Existing professional still-look/look:[] assertions remain. Do not delete its old behavior coverage.
- AppearanceDialog.tsx: pass `depth` to every named/custom AppearancePreview and `palette` to both Follow DepthPreview instances only in that matching join. Source props/defaults prepared by ui1 remain inactive today. Follow note exact proposed copy: `Black or White, as this computer is set` plus existing now-name suffix; delete only the stale comment claiming named appearances draw plain.
- AppearanceNow.depth comment exact proposed replacement: "Whether Drashti's operator window uses Depth's column structure. Every appearance keeps its own palette; outputs keep their fixed drawing."
- appearance-professional.spec.ts and other outside-fence named-flat expectations: owner/lead must replace only specifically superseded flat/ground/pseudo checks with actual palette/shape/frame/words/target contracts; retain every output, accessibility, motion, pixel/fit and native palette verdict. UI1 does not edit these files.

- 2026-11-30 19:59:30 AEDT: Frozen FINAL2/2 each on 80adaeffc7df1b6fc8856d12e7d033666bba880a (phase1 e327ffe93b1126af974ce294d71a1201181173b2 included): Windows a25-ui1-1130-195930-94253; Mac a25-ui1-1130-195930-94270; identical21spec/7unit files/repeat1, including unchanged pop-place unit and latest joined video-cue-still20. Local ALL CLEAN31files/287units +3types/lint/format/build/Unicode0; own quiet locked3/0/0 (107s), Pro108+Simple108 geometry states and all track/thumb/row/edge/key/reset actions. No additional CI requests within this piece's allowance. Remaining matching DepthCSS/service/UI/schema/shared acceptance/docs and actual joined GPU/layer proof remain OPEN; approved design choices need no repeated question.

- 2026-11-30 20:02:36 AEDT: Final wrapper proof: Windows e739b0ff00b24bc026fc2604e33fef1e7ca0c6ba, Mac989220cf94550ec6797c035445296e38c3e5b0c6, both exact80adaeffc parent/treebb826f92f5c7bcbba789285d73429f1e2146fa1b. Runs46386433898/46386471306 are in Ubuntu lint; source frozen. Own report reports/a25-ui1.md created with completed local evidence, all approved decisions, proposed-only CSS and exact remaining owner handoffs. No whole-list readiness claim.

- 2026-11-30 20:12:56 AEDT: Windows final Ubuntu141737854965 PASSED, rawfinal-windows-141737854965.log:1199 files passed +2 existing skipped;10509 tests passed/0failed/32 existing skipped. Prior popup failure now green in full CI. Windows platform141743993291 setting up; Mac Ubuntu unit gate still running. Matrix jobs skipped by selected single-platform workflow are not e2e test skips. No platform pass claimed yet.

- 2026-11-30 20:15:22 AEDT: Mac final Ubuntu141737983515 PASSED:1199 files passed +2 existing skipped;10509 tests passed/0failed/32 existing skipped, same as Windows. Raw final-macos-141737983515.log saved. Windows141743993291 now runs21 selected e2e specs; Mac141744989211 sets up. Selected platform units/e2e verdicts remain pending.

- 2026-11-30 20:26:15 AEDT: Proposed-only19/53 patch +notes copied to N/logs/a25-ui1/depth-css-proposal.patch/.txt for current CSS owner/lead, dry-run applies cleanly to current owner217899957 stylesheet (identical CSS to c1c81e4e7). Shared handoff report now includes exact palette/ring/service/schema/Follow/docs proposals; not active CSS, rendered proof or GPU improvement. Both platform e2e jobs still running on frozen80adaeffc.

- 2026-11-30 20:35:40 AEDT: Windows FINAL GREEN a25-ui1-1130-195930-94253 /run46386433898 /job141743993291 on80adaeffc: e2e203/0/0,0 test skips/0 Retry markers; selected7 unit files138/138. All21 complete requested specs accounted in raw log; new splitter3/3 and latest video-cue-still20/20. Actual product customized Windows scrollbar tracks/thumbs +row clicks/target edges/key/reset passed, not only Mac author fixture. Raw final-windows-141743993291.log; passed-per-spec counts in task output verification JSON. Mac141744989211 still running; whole2/19/49/50/53 CSS/service/UI/docs/GPU integration remains OPEN, no whole-list readiness claim.

- 2026-11-30 21:09:29 AEDT: FINAL Mac GREEN a25-ui1-1130-195930-94270 /run46386471306 /job141744989211: e2e203/0/0,0 test skips/0 Retry markers; selected7 files138/138. All21 specs accounted, new3/3 and joined video-cue20/20. Windows same203/0/0 +138 units; both attempts1, exact wrapper parents/trees verified, branch clean at80adaeffc, phase1 still e327ffe93. Actual Mac original corner/Library+Undo, deck-cover/Stream/warm-up guards all passed; no claim for future CSS join or unmerged motionpanels fresh-frame candidate. Final handoff and per-spec manifest saved. No further CI asks.

BLOCKED: s59-a25-ui1 80adaeffc7df1b6fc8856d12e7d033666bba880a; item 34 verified — Windows a25-ui1-1130-195930-94253 e2e 203/0/0; Mac a25-ui1-1130-195930-94270 e2e 203/0/0; 7 selected unit files/138 tests each, zero test skips/retries. Items 2/19/49/50/53 require matching livelooks/lead CSS, service/preview/schema/Follow/shared-acceptance and documentation integration, followed by actual joined corner/palette/ring/alignment and Mac GPU/layer proof. Recommend lead review of the independent splitter fix and coordinated Depth integration using the exact prepared handoff. All design answers are settled; no further approval question is pending.

- 2026-11-30 22:22:28 AEDT RELEASE LEAD: received REVIEW ui1 80adaeffc MERGE (0 MUST/SHOULD); verified scope and source/proof handoff,203/0/0each. ACCEPTED item34 splitter+inactive Depth preparation for no-ff integration after current loglines merge checks. Depth2/19/49/50/53 remains OPEN pending coordinated livelooks CSS/service/UI/acceptance/docs; no activation or GPU improvement claimed. Lead will integrate split-only documentation then full merge-checks.

- 2026-11-30 22:23:13 AEDT RELEASE LEAD: UI1 reviewed frozen80adaeffc7df1b6fc8856d12e7d033666bba880a merged --no-ff asbedea9730f3b94f65d35b928f856f212e55f1758, first parent9c1ba6dd00ad8dc3f495da789c302c11ed60a990, no conflict; 203/0/0each exact source accepted and identity/messages checked. Integrating ONLY proven splitter README/operator/design wording, then owner-identity docs commit and full merge-checks a25-ui1 against9c1ba6dd00ad8dc3f495da789c302c11ed60a990. Inactive Depth prep retained;2/19/49/50/53 remain open. No push/publish.

- 2026-11-30 22:28:36 AEDT RELEASE LEAD: ui1 split-only README/operator/design wording formatted under heavy lock and committed asdd92a0e6f61ec4852a77fae8feae80f08596c13f (owner identity). Source merge bedea9730; first parent9c1ba6dd00ad8dc3f495da789c302c11ed60a990. APP clean. REQUIRED NEXT: merge-checks a25-ui1 against that first parent, including all source+docs. No Depth activation or push/publish.

- 2026-11-30 22:36:49 AEDT RELEASE LEAD: UI1 integration COMPLETE, current clean phase1dd92a0e6f61ec4852a77fae8feae80f08596c13f; source merge bedea9730+split-only docs dd92a0e6f. merge-checks a25-ui1 vs9c1ba6dd0 ALL CLEAN:3types/eslint/Prettier/build0,1202files/10553tests passed/18inherited skips. Future Depth2/19/49/50/53 still OPEN. No push/publish.
