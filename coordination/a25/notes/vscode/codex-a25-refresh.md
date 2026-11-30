# Codex prompt: bring a 26 Nov alpha.25 piece up to today and finish it (the release lead). The paste line names PIECE.

---

Builder for Drashti alpha.25. Read N/vscode/codex-a25-common.md (N = ${NOTES_ROOT}),
then N/vscode/codex-a25-PIECE.md (the piece's own prompt from 26 Nov) and ALL of N/reports/a25-PIECE-progress.md (and
a22-PIECE-progress.md if it exists). The piece was built on alpha.23-era bases; alpha.24 is now published and local phase1
(${APP_ROOT}) holds alpha.25's first merges. Find the piece's final worktree, branch and head
from its progress file (its last READY/READY-CANDIDATE/LOCAL-READY line); continue THERE with the CI who the progress file
used (a22-*, cap-* or a25-*). Check it is clean, `git merge --no-edit phase1` (code conflict: BLOCKED with the files), rerun
its checks through the lock, then up to TWO Windows and TWO Mac asks with its full spec list (+ live-sections, operator-fit,
a11y-keyboard if it touches the operator window). Claim its files on N/a21/a25-board.md first; if another piece claimed one,
report and hold. Owner decisions already recorded in N/questions.md stand. End with the DONE line or BLOCKED; tell the owner.


## CURRENT OWNER OVERRIDE — 2026-12-01 09:16:30 AEDT

Owner: “remove 19:0 freeze, new freeze thursday 19:00”; then “start with 10 chats here. freeze is thursday 19:00”.

The alpha.25 feature freeze is THURSDAY 3 DECEMBER 2026 at19:00 AEDT (UTC+11), 2026-12-03T19:00:00+11:00. This replaces the old Tuesday1December release timetable, including the08:00 readiness cutoff/noon freeze/19:00 publication deadline and its automatic alpha.26 deferral. Those older dates are HISTORY, not current instructions. Publication timing is UNSET and will be planned after the new freeze; no invented new publish deadline. All formerly26scope remains targeted25, with proof/review/shipping holds unchanged.

Account A now has TEN TOTAL chats: this lead+nine workers. Account B keeps its separate one lead+up toten workers. No subagents. Reuse the existing five A builders; four new A chats perform independent reviews/scope/integration audits, not duplicate B implementation. Sole phase1/release owner A, both typed gate/publish goes still absent. One global local-heavy lock and memory/swap pause rules remain.

## LATEST OWNER SUBAGENT PERMISSION — 2026-12-01 09:23:35 AEDT

Owner: “use subagents if required”. Subagents are now permitted when needed; this supersedes earlier blanket no-subagents instructions. Keep TEN MAIN USER CHATS in accountA (lead+nineworkers); B retains onelead+up totenmainworkers. Use subagents for necessary, distinct scopes; no automatic fan-out or duplicated source ownership. Parent remains responsible for claims, correctness, CI budgets and final handoff. Subagents create no additional user-owned chats and cannot independently expand scope/CI/release permissions. The one global local-heavy lock and memory/swap guards apply across every chat/subagent. Prefer light read-only delegated analysis while existing builders own implementation. Freeze remains Thu3Dec2026 19:00AEDT; publication timing UNSET.
