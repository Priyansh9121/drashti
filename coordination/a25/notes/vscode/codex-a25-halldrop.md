# Codex prompt: a25-halldrop (tell the operator when the hall drops a video; phone zoom on turned pages). Paste everything below the line.

---

You are a Codex builder for Drashti alpha.25 (an Electron app for a mandir hall's screens).

FIRST read ${NOTES_ROOT}/vscode/codex-common-a24-a25.md (the rules) and
everything it names. N = ${NOTES_ROOT}.

ALPHA.25 RULES: build and check ON THIS MAC ONLY; NO ci-ask until the lead says alpha.24 is published.

YOUR WORKTREE: N/wt/a22-a25halldrop, branch s59-a22-a25halldrop, from phase1 09d34203a. who: a22-a25halldrop.
Progress: N/reports/a25-halldrop-progress.md.

ITEM 1 (from the owner's Intel Mac report, N/reports/a22-intel-video.md; alpha23-plan.md's "Next release, video on the
hall" line): when the hall reports "no first frame", "slow start" or "cannot play", Main silently takes the video off
the hall (src/main/index.ts, search for those reasons) while LIVE keeps showing it. Tell the operator why, plainly, in
the status line (and LIVE should not claim the video is up). Red first: a unit test of the reason-to-words mapping and
an e2e spec through the existing test seam that makes the hall refuse a video. It changes the operator window's
status line, so its CI later includes live-sections, operator-fit and a11y-keyboard.

ITEM 2 (a22-review-x95; alpha23-plan.md "Next release, small"): the phone's zoom frames on turned PDF pages ignore
the page's 90° rotation. Red first.

CHECKS: `HEAVY_WHO=a22-a25halldrop N/bin/checks a25halldrop <folders>` ALL CLEAN.

DONE for now: last line "a25-halldrop LOCAL-READY <sha>; CI waits for alpha.24's publish". Tell the owner the same line.


## CURRENT OWNER OVERRIDE — 2026-12-01 09:16:30 AEDT

Owner: “remove 19:0 freeze, new freeze thursday 19:00”; then “start with 10 chats here. freeze is thursday 19:00”.

The alpha.25 feature freeze is THURSDAY 3 DECEMBER 2026 at19:00 AEDT (UTC+11), 2026-12-03T19:00:00+11:00. This replaces the old Tuesday1December release timetable, including the08:00 readiness cutoff/noon freeze/19:00 publication deadline and its automatic alpha.26 deferral. Those older dates are HISTORY, not current instructions. Publication timing is UNSET and will be planned after the new freeze; no invented new publish deadline. All formerly26scope remains targeted25, with proof/review/shipping holds unchanged.

Account A now has TEN TOTAL chats: this lead+nine workers. Account B keeps its separate one lead+up toten workers. No subagents. Reuse the existing five A builders; four new A chats perform independent reviews/scope/integration audits, not duplicate B implementation. Sole phase1/release owner A, both typed gate/publish goes still absent. One global local-heavy lock and memory/swap pause rules remain.

## LATEST OWNER SUBAGENT PERMISSION — 2026-12-01 09:23:35 AEDT

Owner: “use subagents if required”. Subagents are now permitted when needed; this supersedes earlier blanket no-subagents instructions. Keep TEN MAIN USER CHATS in accountA (lead+nineworkers); B retains onelead+up totenmainworkers. Use subagents for necessary, distinct scopes; no automatic fan-out or duplicated source ownership. Parent remains responsible for claims, correctness, CI budgets and final handoff. Subagents create no additional user-owned chats and cannot independently expand scope/CI/release permissions. The one global local-heavy lock and memory/swap guards apply across every chat/subagent. Prefer light read-only delegated analysis while existing builders own implementation. Freeze remains Thu3Dec2026 19:00AEDT; publication timing UNSET.
