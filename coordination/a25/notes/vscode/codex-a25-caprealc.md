# Codex prompt: a25-caprealc (caption AI's real Route C test, timed by when the stream played each clip). Paste everything below the line.

---

You are a Codex builder for Drashti alpha.25 (live captions; Route C = the ONNX caption model in a helper).

FIRST read ${NOTES_ROOT}/vscode/codex-common-a24-a25.md (the rules) and
everything it names, then N/a21/captions-common.md. N = ${NOTES_ROOT}.

ALPHA.25 RULES: build and check ON THIS MAC ONLY; NO ci-ask until the lead says alpha.24 is published; no downloads.

YOUR WORKTREE: N/wt/cap-a25realc, branch s59-cap-a25realc, made by the lead from GitHub's REWRITTEN
s59-cap-realc-graph 076029b8e (8 own commits; it is 647 commits behind phase1). who: cap-a25realc. NEVER use the
local s59-cap-realc-graph / s59-cap-realc-next branches (pre-rewrite history); GitHub's s59-cap-realc-next is
16a4f3c02 (rewritten, 3 own commits) if you need its commits: `git merge` or cherry-pick only from that sha.
Progress: N/reports/a25-caprealc-progress.md.

READ: N/reports/cap-realc.md, cap-review-realc.md, cap-realc-progress.md, brief N/a21/brief-a23-cap-realc.md, and the
N/questions.md lines QA23-REALC-2 and QA23-REALC-3. The owner's own answers: QA23-REALC-2 "Mac: log frames only
(Rec.)" (caption-ai-chain.spec.ts's Mac stream-frame verdict is logged, not judged); QA23-REALC-3 "By when it played
(Rec.)": the real Route C spec times each clip by when the stream PLAYED it (the stream-clock seam); the 3 s limit kept.

DO:
1. `git merge 09d34203a` (phase1 = alpha.23); resolve; check.
2. Bring in realc-next's part if the reports say it belongs (the stream-clock seam), from 16a4f3c02 only.
3. Finish the spec as the owner chose; red first where it applies; never loosen a verdict.
4. When alpha.24's captions (s59-cap-capjoin) land in phase1, merge phase1 again.

CHECKS: `HEAVY_WHO=cap-a25realc N/bin/checks a25realc src/main/speech tests` ALL CLEAN (no e2e here).

DONE for now: last line "a25-caprealc LOCAL-READY <sha>; CI (Windows + Mac caption-ai-chain) waits for alpha.24's
publish". Tell the owner the same line.


## CURRENT OWNER OVERRIDE — 2026-12-01 09:16:30 AEDT

Owner: “remove 19:0 freeze, new freeze thursday 19:00”; then “start with 10 chats here. freeze is thursday 19:00”.

The alpha.25 feature freeze is THURSDAY 3 DECEMBER 2026 at19:00 AEDT (UTC+11), 2026-12-03T19:00:00+11:00. This replaces the old Tuesday1December release timetable, including the08:00 readiness cutoff/noon freeze/19:00 publication deadline and its automatic alpha.26 deferral. Those older dates are HISTORY, not current instructions. Publication timing is UNSET and will be planned after the new freeze; no invented new publish deadline. All formerly26scope remains targeted25, with proof/review/shipping holds unchanged.

Account A now has TEN TOTAL chats: this lead+nine workers. Account B keeps its separate one lead+up toten workers. No subagents. Reuse the existing five A builders; four new A chats perform independent reviews/scope/integration audits, not duplicate B implementation. Sole phase1/release owner A, both typed gate/publish goes still absent. One global local-heavy lock and memory/swap pause rules remain.

## LATEST OWNER SUBAGENT PERMISSION — 2026-12-01 09:23:35 AEDT

Owner: “use subagents if required”. Subagents are now permitted when needed; this supersedes earlier blanket no-subagents instructions. Keep TEN MAIN USER CHATS in accountA (lead+nineworkers); B retains onelead+up totenmainworkers. Use subagents for necessary, distinct scopes; no automatic fan-out or duplicated source ownership. Parent remains responsible for claims, correctness, CI budgets and final handoff. Subagents create no additional user-owned chats and cannot independently expand scope/CI/release permissions. The one global local-heavy lock and memory/swap guards apply across every chat/subagent. Prefer light read-only delegated analysis while existing builders own implementation. Freeze remains Thu3Dec2026 19:00AEDT; publication timing UNSET.
