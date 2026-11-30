# Codex prompt: a25-ui2 (steady compact bottom-bar spacing). Paste everything below the ---.

---

Builder for Drashti alpha.25. Read N/vscode/codex-a25-common.md (N =
${NOTES_ROOT}), N/reports/a25-ui-list-status.md and the CURRENT
N/a21/a25-board.md. APP = ${APP_ROOT} (local phase1, READ ONLY).
Piece: ui2. Worktree: N/bin/mkwt a25-ui2 s59-a25-ui2 from N, based on newest local phase1.
Items: 7/51 and ONLY LayerBar.tsx's part of 54. Read N/reports/a24-review-bar.md, N/reports/a24-bar-progress.md
and N/reports/a25-ui-list.md items 7/51. Items 28/33/36 are DONE; preserve their hover, contrast and spoken-key fixes.

THE ASK: make the held bottom-bar rooms less gappy around 1280 px while every show control keeps EXACTLY the same box
through every live/clear/Put-it-back/covers/Help state at a fixed window width. Keep the clear's compact dimmed icon
when nothing of its layer is up, the owner's confirmed rule. Keep words/key in its tooltip and a correct accessible
name/shortcut once. Never solve the spacing by moving controls as a layer lights or shrinks.

OWNER GATE: first produce measured before/after layouts for 1024, 1280 and 1410 widths in your progress file, with
concrete A/B geometry: A a dimmed full-room compact control (reverses the compact-icon rule); B narrower permanently
held rooms by dropping the lit clears' decorative icon at the chosen breakpoint, words/keys still accessible.
Recommend B because it retains the owner's compact rule; show whether its actual gap reduction is worthwhile.
Ask the owner to choose before implementing changed show-control presentation. Neither the old delegate's C nor the
planner authorizes A/B. Record the answer verbatim. While waiting, add/commit the geometry regressions and do the
authorized null-slot cleanup. Do not label the spacing DONE while the decision is pending.

For 54, remove only LayerBar.tsx's unreachable help.card wrapper and correct its obsolete 'in the flow' comment.
The portalled help button must stay mounted in its existing room with its current keyboard circuit. ui3 removes other
UNCLAIMED caller slots; do not touch those files or change the shared help-hook return type. The picture is already
refreshed in alpha.24; no screenshot run. No app.css, look-depth.css, Layout, Kbd, Header, LIVE, engine or shared-doc edits.

RED/ACCEPTANCE: capture each control's box in every combination, including Clear all as it can be pressed, Put it back,
all compact/lit layer clears, both covers, Help and keys shown/hidden. Zero movement is still zero, not a larger
tolerance. Pro/Simple, 1008/1024/1280/1410 widths, 645/720/900 heights, Depth light/dark and Black/White; ensure no
new overflow or clipped rings. Units layer-clears; e2e your new a25-ui2-bar-spacing, bottom-bar, bar-looks,
simple-mode, simple-features, help-switch, focus-keeper, remote-mirror, look-depth + the three mandatory
operator specs. Verify the exact current spec names before asking; keep all matching existing checks read-only unless
listed below. Shared documentation copy goes to the current owners, not into their claimed files.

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
- `src/renderer/src/operator/LayerBar.tsx`
- `src/renderer/src/operator/layer-clears.ts`
- `src/renderer/src/operator/layer-clears.test.ts`
- `tests/e2e/bottom-bar.spec.ts`
- `tests/e2e/bar-looks.spec.ts`
- `tests/e2e/a25-ui2-bar-spacing.spec.ts`

## Settled owner decisions: QA25-UI-GATES, 30 Nov 11:50

The owner has ALREADY chosen "B: narrower rooms" for items 7/51 (also confirmed in the alpha.25 lead chat). Lit clears omit decorative icons at the chosen breakpoint so their permanently held rooms narrow; words/keys remain in tooltips and accessible names, and empty layers keep the dimmed compact icon. No show control moves between states at a fixed width, and button/room hit-box invariants still need the measured proof. This supersedes the earlier unanswered A/B gate wording above. Do not re-ask A/B; continue the approved B after red evidence. Preserve the shared-file boundaries and all geometry/a11y/contrast checks.

Lead recorded 2026-11-30 11:59:59 AEDT; source: N/questions.md QA25-UI-GATES and owner hand-in in lead chat.


## CURRENT OWNER OVERRIDE — 2026-12-01 09:16:30 AEDT

Owner: “remove 19:0 freeze, new freeze thursday 19:00”; then “start with 10 chats here. freeze is thursday 19:00”.

The alpha.25 feature freeze is THURSDAY 3 DECEMBER 2026 at19:00 AEDT (UTC+11), 2026-12-03T19:00:00+11:00. This replaces the old Tuesday1December release timetable, including the08:00 readiness cutoff/noon freeze/19:00 publication deadline and its automatic alpha.26 deferral. Those older dates are HISTORY, not current instructions. Publication timing is UNSET and will be planned after the new freeze; no invented new publish deadline. All formerly26scope remains targeted25, with proof/review/shipping holds unchanged.

Account A now has TEN TOTAL chats: this lead+nine workers. Account B keeps its separate one lead+up toten workers. No subagents. Reuse the existing five A builders; four new A chats perform independent reviews/scope/integration audits, not duplicate B implementation. Sole phase1/release owner A, both typed gate/publish goes still absent. One global local-heavy lock and memory/swap pause rules remain.

## LATEST OWNER SUBAGENT PERMISSION — 2026-12-01 09:23:35 AEDT

Owner: “use subagents if required”. Subagents are now permitted when needed; this supersedes earlier blanket no-subagents instructions. Keep TEN MAIN USER CHATS in accountA (lead+nineworkers); B retains onelead+up totenmainworkers. Use subagents for necessary, distinct scopes; no automatic fan-out or duplicated source ownership. Parent remains responsible for claims, correctness, CI budgets and final handoff. Subagents create no additional user-owned chats and cannot independently expand scope/CI/release permissions. The one global local-heavy lock and memory/swap guards apply across every chat/subagent. Prefer light read-only delegated analysis while existing builders own implementation. Freeze remains Thu3Dec2026 19:00AEDT; publication timing UNSET.
