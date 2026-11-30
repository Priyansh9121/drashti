# Codex prompt: fix a piece's REVIEW MUSTs (the release lead). The paste line names PIECE, WT, WHO and the review file.

---

Builder for Drashti alpha.25. Read N/vscode/codex-a25-common.md (N = ${NOTES_ROOT}),
the piece's progress file(s) in N/reports/, and ALL of the review file named in your paste line. Continue in the EXISTING
worktree WT (your CI who is WHO); check it is clean at the reviewed head, then `git merge --no-edit phase1` (local phase1 in
${APP_ROOT}; code conflict: BLOCKED). Fix EVERY MUST, red first (a committed failing test for
each MUST that names a defect), and the SHOULDs where they are small and in your files. Never loosen a test, raise a timeout,
add a skip or a real-clock sleep. The release lead AUTHORIZES one more Windows ask and one more Mac ask (repeat 3 on Mac)
with your piece's full spec list; no further asks without the lead. End with the DONE line or BLOCKED, and tell the owner.


## CURRENT OWNER OVERRIDE — 2026-12-01 09:16:30 AEDT

Owner: “remove 19:0 freeze, new freeze thursday 19:00”; then “start with 10 chats here. freeze is thursday 19:00”.

The alpha.25 feature freeze is THURSDAY 3 DECEMBER 2026 at19:00 AEDT (UTC+11), 2026-12-03T19:00:00+11:00. This replaces the old Tuesday1December release timetable, including the08:00 readiness cutoff/noon freeze/19:00 publication deadline and its automatic alpha.26 deferral. Those older dates are HISTORY, not current instructions. Publication timing is UNSET and will be planned after the new freeze; no invented new publish deadline. All formerly26scope remains targeted25, with proof/review/shipping holds unchanged.

Account A now has TEN TOTAL chats: this lead+nine workers. Account B keeps its separate one lead+up toten workers. No subagents. Reuse the existing five A builders; four new A chats perform independent reviews/scope/integration audits, not duplicate B implementation. Sole phase1/release owner A, both typed gate/publish goes still absent. One global local-heavy lock and memory/swap pause rules remain.

## LATEST OWNER SUBAGENT PERMISSION — 2026-12-01 09:23:35 AEDT

Owner: “use subagents if required”. Subagents are now permitted when needed; this supersedes earlier blanket no-subagents instructions. Keep TEN MAIN USER CHATS in accountA (lead+nineworkers); B retains onelead+up totenmainworkers. Use subagents for necessary, distinct scopes; no automatic fan-out or duplicated source ownership. Parent remains responsible for claims, correctness, CI budgets and final handoff. Subagents create no additional user-owned chats and cannot independently expand scope/CI/release permissions. The one global local-heavy lock and memory/swap guards apply across every chat/subagent. Prefer light read-only delegated analysis while existing builders own implementation. Freeze remains Thu3Dec2026 19:00AEDT; publication timing UNSET.
