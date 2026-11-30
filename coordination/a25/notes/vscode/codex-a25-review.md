# Codex prompt: alpha.25 REVIEW of one piece (the release lead). The paste line names PIECE, WT (worktree) and HEAD.

---

You are a Codex REVIEWER for Drashti alpha.25. Change NO app code; make no commits; run no CI; DO write your report file.
N = ${NOTES_ROOT}. Read N/vscode/codex-a25-common.md, the piece's prompt
(N/vscode/codex-a25-PIECE.md, or the one its progress file names), its progress file(s) in N/reports/ (all of them), and the
QA25-* lines in N/questions.md. REVIEW `git -C WT diff phase1...HEAD` (phase1 = local phase1 in
${APP_ROOT}) and the code around it for: correctness against the owner's ask and answers;
edge cases; Pro and Simple; 1024x645, 1280x720, 1410x900; keyboard and screen readers; reduced motion; forced colours;
nothing on the hall/stage/phones/stream that should not be; no show control (data-show-control) moves; only the files the
piece claimed on N/a21/a25-board.md; red first really happened; no loosened test, raised timeout, skip or real-clock sleep;
its CI asks held the specs it changed (read the real job logs); owner identity only, no Co-Authored-By, no tool names in
commits. WRITE N/reports/a25-review-PIECE.md: MERGE, or MUSTs (blocking) and SHOULDs, each with file:line and a concrete
failure scenario. Last line: "REVIEW PIECE <HEAD>: MERGE" or "REVIEW PIECE <HEAD>: N MUSTs". Tell the owner that line.


## CURRENT OWNER OVERRIDE — 2026-12-01 09:16:30 AEDT

Owner: “remove 19:0 freeze, new freeze thursday 19:00”; then “start with 10 chats here. freeze is thursday 19:00”.

The alpha.25 feature freeze is THURSDAY 3 DECEMBER 2026 at19:00 AEDT (UTC+11), 2026-12-03T19:00:00+11:00. This replaces the old Tuesday1December release timetable, including the08:00 readiness cutoff/noon freeze/19:00 publication deadline and its automatic alpha.26 deferral. Those older dates are HISTORY, not current instructions. Publication timing is UNSET and will be planned after the new freeze; no invented new publish deadline. All formerly26scope remains targeted25, with proof/review/shipping holds unchanged.

Account A now has TEN TOTAL chats: this lead+nine workers. Account B keeps its separate one lead+up toten workers. No subagents. Reuse the existing five A builders; four new A chats perform independent reviews/scope/integration audits, not duplicate B implementation. Sole phase1/release owner A, both typed gate/publish goes still absent. One global local-heavy lock and memory/swap pause rules remain.

## LATEST OWNER SUBAGENT PERMISSION — 2026-12-01 09:23:35 AEDT

Owner: “use subagents if required”. Subagents are now permitted when needed; this supersedes earlier blanket no-subagents instructions. Keep TEN MAIN USER CHATS in accountA (lead+nineworkers); B retains onelead+up totenmainworkers. Use subagents for necessary, distinct scopes; no automatic fan-out or duplicated source ownership. Parent remains responsible for claims, correctness, CI budgets and final handoff. Subagents create no additional user-owned chats and cannot independently expand scope/CI/release permissions. The one global local-heavy lock and memory/swap guards apply across every chat/subagent. Prefer light read-only delegated analysis while existing builders own implementation. Freeze remains Thu3Dec2026 19:00AEDT; publication timing UNSET.
