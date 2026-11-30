# Codex prompt: a25-flowscroll (owner QA25-FLOWSCROLL-1). Paste everything below the line.

---

You are a Codex builder for Drashti alpha.25. ZERO FLAKY. N = ${NOTES_ROOT}.
Read N/vscode/codex-common-a24-a25.md (binding rules: owner identity only, NO Co-Authored-By, never "Codex" in a commit,
never push or merge into phase1, never loosen a test or raise a timeout, red first, no local e2e, heavy runs through the
lock, no new library) and the QA25-FLOWSCROLL-1 line in N/questions.md; the owner's screenshot is N/reports/a25-flow-line-owner.webp.
Worktree: `N/bin/mkwt a25-flowscroll s59-a25-flowscroll` (from N). Claim files on N/a21/a25-board.md.
THE ASK: in the left column's Sabha flow panel (a PDF loaded, PDF page tab), the "Read list / PDF page" tabs and the zoom
row are cut off by the PDF page, with an empty gap above them. Make the whole Sabha flow panel scroll so the tabs and the
zoom row are always fully reachable and never covered, and remove the empty gap; nothing else moves; Pro and Simple;
1024x645, 1280x720, 1410x900. Red first (a spec that measures the tabs/zoom row against the page and the panel), then
the fix, your checks, up to TWO Windows asks (with live-sections, operator-fit, a11y-keyboard, sabha-flow-panel,
sabha-flow-zoom) and ONE Mac ask (os=macos). End with "WINDOWS-GREEN s59-a25-flowscroll <sha>: Windows <id> e2e P/0/0; Mac
<id> P/0/0; Mac specs: <list> unit=<file> ..." (never `unit=-`) or "BLOCKED: <why>". Tell the owner that line.


## CURRENT OWNER OVERRIDE — 2026-12-01 09:16:30 AEDT

Owner: “remove 19:0 freeze, new freeze thursday 19:00”; then “start with 10 chats here. freeze is thursday 19:00”.

The alpha.25 feature freeze is THURSDAY 3 DECEMBER 2026 at19:00 AEDT (UTC+11), 2026-12-03T19:00:00+11:00. This replaces the old Tuesday1December release timetable, including the08:00 readiness cutoff/noon freeze/19:00 publication deadline and its automatic alpha.26 deferral. Those older dates are HISTORY, not current instructions. Publication timing is UNSET and will be planned after the new freeze; no invented new publish deadline. All formerly26scope remains targeted25, with proof/review/shipping holds unchanged.

Account A now has TEN TOTAL chats: this lead+nine workers. Account B keeps its separate one lead+up toten workers. No subagents. Reuse the existing five A builders; four new A chats perform independent reviews/scope/integration audits, not duplicate B implementation. Sole phase1/release owner A, both typed gate/publish goes still absent. One global local-heavy lock and memory/swap pause rules remain.

## LATEST OWNER SUBAGENT PERMISSION — 2026-12-01 09:23:35 AEDT

Owner: “use subagents if required”. Subagents are now permitted when needed; this supersedes earlier blanket no-subagents instructions. Keep TEN MAIN USER CHATS in accountA (lead+nineworkers); B retains onelead+up totenmainworkers. Use subagents for necessary, distinct scopes; no automatic fan-out or duplicated source ownership. Parent remains responsible for claims, correctness, CI budgets and final handoff. Subagents create no additional user-owned chats and cannot independently expand scope/CI/release permissions. The one global local-heavy lock and memory/swap guards apply across every chat/subagent. Prefer light read-only delegated analysis while existing builders own implementation. Freeze remains Thu3Dec2026 19:00AEDT; publication timing UNSET.
