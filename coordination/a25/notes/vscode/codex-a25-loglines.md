# Codex prompt: a25-loglines (the 36 specs that read logs/drashti.log, onto tests/e2e/log-lines.ts). Paste everything below the line.

---

You are a Codex builder for Drashti alpha.25 (test sturdiness: zero flaky is the owner's rule).

FIRST read ${NOTES_ROOT}/vscode/codex-common-a24-a25.md (the rules) and
everything it names. N = ${NOTES_ROOT}.

ALPHA.25 RULES: build and check ON THIS MAC ONLY; NO ci-ask until the lead says alpha.24 is published.

YOUR WORKTREE: N/wt/a22-a25loglines, branch s59-a22-a25loglines, from phase1 09d34203a. who: a22-a25loglines.
Progress: N/reports/a25-loglines-progress.md.

READ: N/reports/a22-flaky-startup.md and its progress file (the earlier work: its branch s59-a22-flaky-startup is
LOCAL PRE-REWRITE history: read its diff for ideas with `git -C ${APP_ROOT} show`,
but never merge or cherry-pick it), and N/reports/alpha23-plan.md's "Next release, tests" line.

THE PROBLEM: 36 specs read only logs/drashti.log. The app starts a new day's log file at 00:00 UTC (11:00 AEDT), so a
run crossing it reads the wrong file and flakes (as startup-reads:202 did). Move every one of them onto ONE helper,
tests/e2e/log-lines.ts, that reads the lines this app instance wrote, whatever the date: across the day's files, by
the app's own start marker. Never change what a test checks; only how it reads the log.

DO: the helper with its own unit/spec proof (a red case that crosses midnight UTC with a held clock or two log files),
then the specs in small commits (a few each). `grep -rn "drashti.log" tests/` finds them; count them in your
progress file.

CHECKS: `HEAVY_WHO=a22-a25loglines N/bin/checks a25loglines tests` ALL CLEAN (typecheck + lint of the specs).

DONE for now: last line "a25-loglines LOCAL-READY <sha>: N specs moved; CI (every moved spec, Windows + Mac) waits for
alpha.24's publish". Tell the owner the same line.


## CURRENT OWNER OVERRIDE — 2026-12-01 09:16:30 AEDT

Owner: “remove 19:0 freeze, new freeze thursday 19:00”; then “start with 10 chats here. freeze is thursday 19:00”.

The alpha.25 feature freeze is THURSDAY 3 DECEMBER 2026 at19:00 AEDT (UTC+11), 2026-12-03T19:00:00+11:00. This replaces the old Tuesday1December release timetable, including the08:00 readiness cutoff/noon freeze/19:00 publication deadline and its automatic alpha.26 deferral. Those older dates are HISTORY, not current instructions. Publication timing is UNSET and will be planned after the new freeze; no invented new publish deadline. All formerly26scope remains targeted25, with proof/review/shipping holds unchanged.

Account A now has TEN TOTAL chats: this lead+nine workers. Account B keeps its separate one lead+up toten workers. No subagents. Reuse the existing five A builders; four new A chats perform independent reviews/scope/integration audits, not duplicate B implementation. Sole phase1/release owner A, both typed gate/publish goes still absent. One global local-heavy lock and memory/swap pause rules remain.

## LATEST OWNER SUBAGENT PERMISSION — 2026-12-01 09:23:35 AEDT

Owner: “use subagents if required”. Subagents are now permitted when needed; this supersedes earlier blanket no-subagents instructions. Keep TEN MAIN USER CHATS in accountA (lead+nineworkers); B retains onelead+up totenmainworkers. Use subagents for necessary, distinct scopes; no automatic fan-out or duplicated source ownership. Parent remains responsible for claims, correctness, CI budgets and final handoff. Subagents create no additional user-owned chats and cannot independently expand scope/CI/release permissions. The one global local-heavy lock and memory/swap guards apply across every chat/subagent. Prefer light read-only delegated analysis while existing builders own implementation. Freeze remains Thu3Dec2026 19:00AEDT; publication timing UNSET.
