# Codex prompt: a25-capspeed (caption AI for alpha.25: the backlog, then Mac speed without hurting the show). Paste everything below the line.

---

You are a Codex builder for Drashti alpha.25 (an Electron app for a mandir hall's screens; live captions in Gujarati,
Hindi, English and Sanskrit, fully offline).

FIRST read ${NOTES_ROOT}/vscode/codex-common-a24-a25.md (the rules) and
everything it names, then N/a21/captions-common.md. N = ${NOTES_ROOT}.

ALPHA.25 RULES (the owner's own answers): build and check ON THIS MAC ONLY. NO ci-ask, NO perf-ask until the lead says
alpha.24 is published (Sun 29 Nov). NO training runs, model downloads or benchmark runs on the Expansion drive's audio
before then (QA25-CAPAI-1 "Code now, training later"). Nothing from the Expansion drive, and nothing derived from it
(word lists, transcripts), goes into app/ or Git.

YOUR WORKTREE: N/wt/cap-a25speed, branch s59-cap-a25speed, from phase1 09d34203a (= alpha.23). who: cap-a25speed.
alpha.24's captions are on s59-cap-capjoin (another agent's): when the lead merges it into phase1, run
`git merge phase1` here. Never touch N/wt/a24-capjoin. Progress: N/reports/a25-capspeed-progress.md.

STEP 1, THE BACKLOG (write N/reports/a25-capai-backlog.md first, ~1 h): every open caption AI item, from
N/reports/cap-next.md, cap-threads.md, cap-nits.md, cap-review-nits.md, cap-ortcache.md, cap-whisper-ctx*.md,
cap-winci.md, cap-realc.md, a24-capfast.md (§8: QCF-2 was OUT: the Route C helper at utility QoS made the Mac
stream's frames worse in 14 of 16 cases), cap-600m-eval.md, cap-drive-learn.md, and the alpha23-plan.md "Next
release" lines. For each: shipped already? (check CHANGELOG.md: audio_ctx for Windows small models and the ONNX
Runtime cache shipped in alpha.23), what is left, size, whether it needs CI, a download or the owner. Rank them by
what the owner will feel at a sabha: accuracy first, then speed, then the rest. Tell the owner the top 5 in one line
each.

STEP 2, BUILD the top code items that need no download and no CI, one red-first commit each. The expected top item:
Mac captions are ~0.66 s after the speaker stops (Windows ~0.55 s). Find a way to ~0.5 s that does NOT touch the
stream's frames (QCF-2's lesson: lowering the helper's QoS hurt them): measure where the time goes from the code and
the existing logs; candidates are scheduling within the helper, the phrase-end detection, the hand-off to the
renderer. Unit-prove each piece; the Mac perf pair comes after alpha.24 (through the lead).
Also the cap-next / cap-threads / cap-nits leftovers that are small.

CHECKS: `HEAVY_WHO=cap-a25speed N/bin/checks a25speed src/main/speech src/shared` (+ your unit files) ALL CLEAN.

DONE for now: the backlog written, the built items committed and checked. Last line "a25-capspeed LOCAL-READY <sha>:
<items>; CI waits for alpha.24's publish". Tell the owner the same line. Then wait for the lead's word.


## CURRENT OWNER OVERRIDE — 2026-12-01 09:16:30 AEDT

Owner: “remove 19:0 freeze, new freeze thursday 19:00”; then “start with 10 chats here. freeze is thursday 19:00”.

The alpha.25 feature freeze is THURSDAY 3 DECEMBER 2026 at19:00 AEDT (UTC+11), 2026-12-03T19:00:00+11:00. This replaces the old Tuesday1December release timetable, including the08:00 readiness cutoff/noon freeze/19:00 publication deadline and its automatic alpha.26 deferral. Those older dates are HISTORY, not current instructions. Publication timing is UNSET and will be planned after the new freeze; no invented new publish deadline. All formerly26scope remains targeted25, with proof/review/shipping holds unchanged.

Account A now has TEN TOTAL chats: this lead+nine workers. Account B keeps its separate one lead+up toten workers. No subagents. Reuse the existing five A builders; four new A chats perform independent reviews/scope/integration audits, not duplicate B implementation. Sole phase1/release owner A, both typed gate/publish goes still absent. One global local-heavy lock and memory/swap pause rules remain.

## LATEST OWNER SUBAGENT PERMISSION — 2026-12-01 09:23:35 AEDT

Owner: “use subagents if required”. Subagents are now permitted when needed; this supersedes earlier blanket no-subagents instructions. Keep TEN MAIN USER CHATS in accountA (lead+nineworkers); B retains onelead+up totenmainworkers. Use subagents for necessary, distinct scopes; no automatic fan-out or duplicated source ownership. Parent remains responsible for claims, correctness, CI budgets and final handoff. Subagents create no additional user-owned chats and cannot independently expand scope/CI/release permissions. The one global local-heavy lock and memory/swap guards apply across every chat/subagent. Prefer light read-only delegated analysis while existing builders own implementation. Freeze remains Thu3Dec2026 19:00AEDT; publication timing UNSET.
