# Codex prompt: a25-phonepics (stale picture steps). Paste the line below the ---.

---

Builder for Drashti alpha.25. Read N/vscode/codex-a25-common.md (N = ${NOTES_ROOT}).
tests/e2e/screenshots.spec.ts (the manual's pictures; it runs only loud with DRASHTI_SCREENSHOTS=1, never on CI) has two tests
whose steps are older than alpha.23's phone rule (phones show, they no longer change things or get row menus): :701 "the
local network: the Phones panel, announcements, the ticker…" (timed out) and :3068 "alpha.14's phone playlist rows…"
(longPress expects remote-row-menu). Read alpha.23's phone rule in docs/manual and the phone specs, then make both tests take
the pictures the manual now shows. Do NOT run it (a loud run needs the owner's hands off the Mac: the lead runs it at the
picture round). Typecheck/lint/prettier only; no CI. End with "READY s59-a25-phonepics <sha>" or "BLOCKED: <why>".


## CURRENT OWNER OVERRIDE — 2026-12-01 09:16:30 AEDT

Owner: “remove 19:0 freeze, new freeze thursday 19:00”; then “start with 10 chats here. freeze is thursday 19:00”.

The alpha.25 feature freeze is THURSDAY 3 DECEMBER 2026 at19:00 AEDT (UTC+11), 2026-12-03T19:00:00+11:00. This replaces the old Tuesday1December release timetable, including the08:00 readiness cutoff/noon freeze/19:00 publication deadline and its automatic alpha.26 deferral. Those older dates are HISTORY, not current instructions. Publication timing is UNSET and will be planned after the new freeze; no invented new publish deadline. All formerly26scope remains targeted25, with proof/review/shipping holds unchanged.

Account A now has TEN TOTAL chats: this lead+nine workers. Account B keeps its separate one lead+up toten workers. No subagents. Reuse the existing five A builders; four new A chats perform independent reviews/scope/integration audits, not duplicate B implementation. Sole phase1/release owner A, both typed gate/publish goes still absent. One global local-heavy lock and memory/swap pause rules remain.

## LATEST OWNER SUBAGENT PERMISSION — 2026-12-01 09:23:35 AEDT

Owner: “use subagents if required”. Subagents are now permitted when needed; this supersedes earlier blanket no-subagents instructions. Keep TEN MAIN USER CHATS in accountA (lead+nineworkers); B retains onelead+up totenmainworkers. Use subagents for necessary, distinct scopes; no automatic fan-out or duplicated source ownership. Parent remains responsible for claims, correctness, CI budgets and final handoff. Subagents create no additional user-owned chats and cannot independently expand scope/CI/release permissions. The one global local-heavy lock and memory/swap guards apply across every chat/subagent. Prefer light read-only delegated analysis while existing builders own implementation. Freeze remains Thu3Dec2026 19:00AEDT; publication timing UNSET.
