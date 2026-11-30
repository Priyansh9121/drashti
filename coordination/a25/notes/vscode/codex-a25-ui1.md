# Codex prompt: a25-ui1 (Depth layout and remaining splitter targets). Paste everything below the ---.

---

Builder for Drashti alpha.25. Read N/vscode/codex-a25-common.md (N =
${NOTES_ROOT}), N/reports/a25-ui-list-status.md and the CURRENT
N/a21/a25-board.md. APP = ${APP_ROOT} (local phase1, READ ONLY).
Piece: ui1. Worktree: N/bin/mkwt a25-ui1 s59-a25-ui1 from N, based on newest local phase1.
Items: 2/49, 19/53, 34 (splitters only), 50. Read N/reports/a24-depthall-progress.md (03:03 findings),
N/reports/a24-review-depthall.md, N/reports/a24-review-targets.md MUST-1, and N/reports/a24-review-liverows.md.

THE ASK: finish the coupled column/Depth layout work and the splitters' remaining target defect. Item 34 is actionable
now: make splitter targets >=24 px OR prove a valid spacing exception that also includes the CUSTOMIZED Windows
scrollbar tracks/thumbs. Start red with overflowing lists and visible scrollbars, both separators, pointer edges and
keyboard resize/reset. An invisible wider handle that steals scrollbar/row clicks is not a fix. Retain column minima
and usable content at 1024x645; keep all existing target/drag/fit guarantees. If the planned geometry changes, update
only the specifically superseded geometry contract with an equally strong approved check, never remove a verdict.

For 19/53, prepare the layout/tests and an exact proposed CSS hunk for the current CSS owner, livelooks: draw the column
ring UNDER content (::before, z-index -1) only after protecting every corner. Do not edit look-depth.css. Cover Library
sheet + Undo, slide-grid rows, coloured LIVE rows, top/foot while the whole column scrolls and rows crossing either
edge. Use your unclaimed Layout/stand files for actual inner room/structure, with any required CSS handed to livelooks,
rather than a rounded scrolling clip that adds a full-column compositor layer. Do not add an override stylesheet or
inline ring styling to bypass its ownership; splitter-targets.css is for splitter geometry only.
The known starting point is about 4 px top/foot room in Depth. Keep LIVE picture/Next/Back/Oops alignment, the minimum
300 px LIVE column, fixed show-control hit boxes, no sideways overflow, and live-stand hysteresis. Run painted-geometry
overCorners (item 15 is already DONE); retain pointer-free and 3 px sliver fixtures. A layer/pipeline improvement must
be demonstrated, never inferred from a CSS rename. Use the existing Mac GPU guards; no separate perf/picture run.

OWNER GATES, independent of the actionable work above: for 2/49, show a concrete all-appearance proposal first and ask
the owner to confirm the alpha.25 scope; the 28 Nov deferral is still the latest recorded decision. Recommend Depth
structure with each named palette preserved, including livelooks' pure #FFFFFF ground. Do not force the current fixed
light-Depth grey ground onto pure white. For 50, show before/after dark/light composited ring contrast and recommend
>=1.5:1 dark while preserving the >=3:1 frame and 4.5:1 words. Changing the existing <0.3 alpha pin needs explicit owner
approval of that design contract; never simply relax it. Record the answers verbatim. Do not implement either gated
change without the answer; continue 19/34 meanwhile. Keep 10's already-approved pill fix intact.

CLAIMED DEPENDENCIES: liverows2 exclusively owns item 43, LIVE/App/Simple/PlayingBars and live.md; do not edit them.
Coordinate the top/foot/stand measurements against liverows2's eventual joined result. livelooks owns appearances.ts,
AppearanceDialog.tsx, app.css, look-depth.css, Header.tsx, contrast.test.ts and the pure-white work; do not edit them.
Use the existing AppearanceNow.depth field and your own service/preview/layout/test files; hand exact Depth CSS hunks,
schema comments, Follow-choice copy and shared docs to livelooks/the lead. Do not enable Depth for all or report ring
work complete before the approved matching CSS is integrated. Finish item 34 independently if CSS work must wait.
Motionpanels owns both WarmUp files; if a GPU guard exposes missing warm-up, report the exact
pipeline/trace location to that owner and hold readiness. This prompt authorizes no exception to another file claim.

CHECKS: appearance-service, look-depth, look-depth-corners, follow-preview, live-stand and your splitter units;
e2e look-depth, targets-24, your new a25-ui1-depth-targets, appearance, appearance-window, appearance-drawing,
appearance-professional, live-column, live-column-widths, narrow-columns, fit-sweep, focus-keeper, bottom-bar,
live-appearances (once present), deck-cover-pipelines, stream-panel-warm, warm-up + the three mandatory operator specs.
Test Pro/Simple at 1024x645, 1280x720 and 1410x900, Follow light/dark and named dark/light/white, forced colours,
reduced motion/Motion Off, library open/Undo and both scrolled ends. Run the latest integrated liverows2 cue/zoom cases
read-only before calling the layout complete. Do not edit any shared acceptance spec outside the allowlist.

FILE FENCE: the exact app-relative edit allowlist below is exhaustive. Claim only the files you need, before editing.
Re-read the board at start and before every edit: a later claim wins over this plan; stop that subtask and report the
conflict. Do not edit any file claimed by another piece, even a different region of it. Other ui prompts' files and
all existing claims are read/run only. Tests named as acceptance checks are NOT permission to edit them. Never edit
APP, N/bin, questions.md, lead-plan.md or the uiplan-owned status report. Write your own
N/reports/a25-<piece>-progress.md with date times; report every remaining owner gate/handoff as OPEN there.
Do not silently drop one or claim the whole list is done.
README.md, docs/design.md, docs/operator-guide.md, docs/admin-guide.md and relevant manual pages are already claimed:
put exact proposed documentation sentences in your progress file for their owners, including every required README,
manual and guide change; do not edit those shared files. Document integration remains a lead/owner dependency.

Red first: commit and demonstrate the failing regression BEFORE its product fix. No new library/download, test
loosening, timeout increase, skip, retry-into-green, push or phase1 merge. Use the configured owner's identity only.
Heavy checks use N/bin/heavy worker / N/bin/checks / N/bin/unit. Local e2e is allowed only for your OWN NEW spec,
quietly through the lock; existing specs run via ci-ask. Run Prettier, eslint, all required typechecks including
tsc --noEmit --composite false -p tsconfig.e2e.json through the lock, Unicode check and meaningful named units before
CI. At most TWO Windows and TWO Mac asks total, including red asks, unless the lead authorizes more. Both final asks
include live-sections, operator-fit and a11y-keyboard, and the checks listed below. Read real job-log counts; no unit=-.
Do not write a test solely for deletion of a null slot; preserve and run the existing behavior regressions.
End with the common DONE line (WINDOWS-GREEN s59-a25-<piece> <sha>: Windows <id> e2e P/0/0; Mac <id> P/0/0;
Mac specs: <list> unit=<real file> ...), or BLOCKED with the exact unresolved gate and recommendation. Tell the owner.

EDIT ALLOWLIST (app-relative; create a listed missing file only if the implementation needs it):
- `src/main/appearance/appearance-service.ts`
- `src/main/appearance/appearance-service.test.ts`
- `src/main/look-depth.test.ts`
- `src/main/look-depth-corners.test.ts`
- `src/renderer/src/appearance/AppearancePreview.tsx`
- `src/renderer/src/appearance/DepthPreview.tsx`
- `src/renderer/src/appearance/follow-preview.test.ts`
- `src/renderer/src/operator/Layout.tsx`
- `src/renderer/src/operator/live-stand.ts`
- `src/renderer/src/operator/live-stand.test.ts`
- `src/renderer/src/ui/Splitter.tsx`
- `src/renderer/src/ui/splitter-targets.css`
- `src/renderer/src/ui/splitter-targets.test.ts`
- `tests/e2e/look-depth.spec.ts`
- `tests/e2e/targets-24.spec.ts`
- `tests/e2e/a25-ui1-depth-targets.spec.ts`

## Settled owner decisions: QA25-UI-GATES, 30 Nov 11:50

The owner has ALREADY approved items 2/49: "Yes, Depth for all", each palette retained, pure White #FFFFFF. Item 50: "Yes, stronger ring", dark column ring >=1.5:1, words >=4.5:1 and frames >=3:1. The old alpha<0.3 design pin is explicitly replaced by the measured contrast contract. This supersedes the earlier unanswered-gate wording above; do not ask these choices again. Your own 11:56 owner answers in a25-ui1-progress.md confirm them too. Keep all file claims/CSS handoffs, geometry/paint/GPU evidence and remaining item-13/title-trade limits. This authorizes the named design changes, not weaker checks.

Lead recorded 2026-11-30 11:59:59 AEDT; source: N/questions.md QA25-UI-GATES and owner hand-in in lead chat.


## CURRENT OWNER OVERRIDE — 2026-12-01 09:16:30 AEDT

Owner: “remove 19:0 freeze, new freeze thursday 19:00”; then “start with 10 chats here. freeze is thursday 19:00”.

The alpha.25 feature freeze is THURSDAY 3 DECEMBER 2026 at19:00 AEDT (UTC+11), 2026-12-03T19:00:00+11:00. This replaces the old Tuesday1December release timetable, including the08:00 readiness cutoff/noon freeze/19:00 publication deadline and its automatic alpha.26 deferral. Those older dates are HISTORY, not current instructions. Publication timing is UNSET and will be planned after the new freeze; no invented new publish deadline. All formerly26scope remains targeted25, with proof/review/shipping holds unchanged.

Account A now has TEN TOTAL chats: this lead+nine workers. Account B keeps its separate one lead+up toten workers. No subagents. Reuse the existing five A builders; four new A chats perform independent reviews/scope/integration audits, not duplicate B implementation. Sole phase1/release owner A, both typed gate/publish goes still absent. One global local-heavy lock and memory/swap pause rules remain.

## LATEST OWNER SUBAGENT PERMISSION — 2026-12-01 09:23:35 AEDT

Owner: “use subagents if required”. Subagents are now permitted when needed; this supersedes earlier blanket no-subagents instructions. Keep TEN MAIN USER CHATS in accountA (lead+nineworkers); B retains onelead+up totenmainworkers. Use subagents for necessary, distinct scopes; no automatic fan-out or duplicated source ownership. Parent remains responsible for claims, correctness, CI budgets and final handoff. Subagents create no additional user-owned chats and cannot independently expand scope/CI/release permissions. The one global local-heavy lock and memory/swap guards apply across every chat/subagent. Prefer light read-only delegated analysis while existing builders own implementation. Freeze remains Thu3Dec2026 19:00AEDT; publication timing UNSET.
