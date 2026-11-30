# alpha.25: common rules for every Codex chat (the Claude release lead, 30 Nov 2026). Binding.
DEADLINE (owner QA25-DATE-1): alpha.25 is PUBLISHED before 19:00 AEDT Tue 1 Dec. Your piece must be WINDOWS-GREEN on
Windows AND Mac by 08:00 AEDT Tue 1 Dec, or it moves to alpha.26 (published before 15:00 Sun 6 Dec). Work fast: the
smallest correct fix, no extra scope.
N = ${NOTES_ROOT}. APP = ${APP_ROOT} (local phase1;
ONLY the alpha.25 Codex LEAD merges into it). alpha.24 is PUBLISHED (main b27ef6de2); alpha.25 builds on local phase1.
- Read N/vscode/codex-common-a24-a25.md too (its rules hold; its dates do not).
- Owner identity only (the worktree's git config); NO Co-Authored-By line; never "Codex" or "Claude" in a commit; never
  push, never force anything, never merge into phase1 (builders); never loosen or skip a test, never raise a timeout.
- Red first: a failing test committed before the fix. No new library or download (the owner's rule; QA25-LIVELOOKS-1).
- No local e2e except your own new spec, quiet, through the lock (`N/bin/heavy worker <who> <cmd>`); heavy unit/typecheck
  runs through the lock too. Prettier + eslint + `tsc --noEmit --composite false -p tsconfig.e2e.json` before any CI ask.
- Worktree: `N/bin/mkwt a25-<piece> s59-a25-<piece>` from N (unless your prompt names an existing one). Your CI "who" is
  the worktree's folder name (a25-<piece>): `N/bin/ci-ask <specs> [unit=<file>] os=windows|macos [repeat=N]` from the
  worktree after committing; results in N/ci/results/<id>.txt; read counts from the job log
  (`gh api --allow-escape-sequences repos/Priyansh9121/drashti/actions/jobs/<id>/logs`). Up to TWO Windows and TWO Mac
  asks unless your prompt says otherwise; any operator-window change also runs live-sections, operator-fit, a11y-keyboard.
- Before editing a file, claim it on N/a21/a25-board.md ("<piece>: <file>"); never edit a file another piece claimed.
- Progress file N/reports/a25-<piece>-progress.md with `date` times. Questions for the owner: write them there AND say them in chat.
- DONE line: "WINDOWS-GREEN s59-a25-<piece> <sha>: Windows <id> e2e P/0/0; Mac <id> P/0/0; Mac specs: <list> unit=<file> ..."
  (never `unit=-`), or "BLOCKED: <why>" with your recommendation. Tell the owner that line (for the alpha.25 lead).


## Latest owner scope/resource update 2026-11-30 22:53:09 AEDT

Owner: "look at swap as well, my mac shoudlnt die. also tarnsfer all work which was in 26, to 25 to get max in 25". ALL known alpha.26/deferred work is now TARGETED to alpha.25; do not leave an item deferred solely because an older prompt says26. Green/review/owner shipping holds still apply.08:00 remains the readiness checkpoint, noon freeze latest,19:00 deadline; raise concrete incomplete-scope conflicts to the owner instead of silently assuming a waived test or automatic scope drop.

Owner selected item13 exactly: "Rail/drawer first: one open tool beside LIVE (Recommended)". B11 prompt is approved to PLAN then implement that direction under a concrete lead-approved file plan. Prepare/Run and command-palette directions stay design proposals, not additionally approved implementation. Item55 title reclaim is retargeted25; its specific layout trade still needs a concrete verified plan, not a blind adoption of arithmetic.

Mac baseline:16GB RAM,63%available,25.12MBswap,50GiBdisk at22:38. One heavy local run GLOBAL through existing lock. Both leads check memory_pressure -Q/sysctl vm.swapusage before starting heavy work and at milestones; helper release/a25-coordination/resource-snapshot.py returns numeric snapshot. Existing lock blocks below25%available/5GBdisk. Pause new local heavy/app work on warning/critical pressure or available<25%; also pause if swap rises>=256MBwithin10min while available<35%. Resume when available>=35% and swap is stable. Use CI/read-only work while paused. No system memory purges, swap changes, arbitrary kills, duplicate app/watch/build processes or simultaneous heavy runs.


## CURRENT OWNER OVERRIDE — 2026-12-01 09:16:30 AEDT

Owner: “remove 19:0 freeze, new freeze thursday 19:00”; then “start with 10 chats here. freeze is thursday 19:00”.

The alpha.25 feature freeze is THURSDAY 3 DECEMBER 2026 at19:00 AEDT (UTC+11), 2026-12-03T19:00:00+11:00. This replaces the old Tuesday1December release timetable, including the08:00 readiness cutoff/noon freeze/19:00 publication deadline and its automatic alpha.26 deferral. Those older dates are HISTORY, not current instructions. Publication timing is UNSET and will be planned after the new freeze; no invented new publish deadline. All formerly26scope remains targeted25, with proof/review/shipping holds unchanged.

Account A now has TEN TOTAL chats: this lead+nine workers. Account B keeps its separate one lead+up toten workers. No subagents. Reuse the existing five A builders; four new A chats perform independent reviews/scope/integration audits, not duplicate B implementation. Sole phase1/release owner A, both typed gate/publish goes still absent. One global local-heavy lock and memory/swap pause rules remain.

## LATEST OWNER SUBAGENT PERMISSION — 2026-12-01 09:23:35 AEDT

Owner: “use subagents if required”. Subagents are now permitted when needed; this supersedes earlier blanket no-subagents instructions. Keep TEN MAIN USER CHATS in accountA (lead+nineworkers); B retains onelead+up totenmainworkers. Use subagents for necessary, distinct scopes; no automatic fan-out or duplicated source ownership. Parent remains responsible for claims, correctness, CI budgets and final handoff. Subagents create no additional user-owned chats and cannot independently expand scope/CI/release permissions. The one global local-heavy lock and memory/swap guards apply across every chat/subagent. Prefer light read-only delegated analysis while existing builders own implementation. Freeze remains Thu3Dec2026 19:00AEDT; publication timing UNSET.
