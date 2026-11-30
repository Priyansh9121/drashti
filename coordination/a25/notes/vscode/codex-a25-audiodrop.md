# Codex prompt: a25-audiodrop (alpha.25's FIRST task; the owner QA25-AUDIODROP-1..3, 29 Nov 2026). Paste everything below the line.

---

You are a Codex builder for Drashti alpha.25. ZERO FLAKY is a rule. N = ${NOTES_ROOT}.

FIRST read N/vscode/codex-common-a24-a25.md (the rules: owner identity only, NO Co-Authored-By, never "Codex" in a
commit, never push or merge into phase1, never loosen a test or raise a timeout, red first, no local e2e, heavy runs
through the lock, no new library), then N/reports/a25-audiodrop-diagnosis.md and the QA25-AUDIODROP lines in N/questions.md.

THE BUG (owner, alpha.23 on a Mac): while a background video plays on the hall TV (HDMI), the hall speakers / TV go
silent at random for a while and come back by themselves; the picture keeps playing. The file came from Import from a
Link… (YouTube).

DO:
1. Continue in the EXISTING worktree N/wt/a25-audiodrop (branch s59-a25-audiodrop, head e57729e22): its red spec
   tests/e2e/sound-audiodrop.spec.ts is written (N/reports/a25-audiodrop-progress.md); CI now accepts who a25-audiodrop.
   Claim your files on N/a21/a25-board.md (create it if missing).
2. RED first: a new e2e spec that plays a long generated tone video (no download; FFmpeg as the other sound specs do),
   samples the audio window's body[data-level] (and data-gain, the AudioContext state, data-sinkId, the element's
   currentTime/paused) every ~50 ms, and fails on any silent run while the engine plays. Fire the triggers the
   diagnosis names: a fake devicechange, an enumerateDevices that briefly omits the chosen output, a slowed audio page.
   Prove which trigger makes the gap (commit the red, record its Windows/Mac evidence).
3. FIX the proven cause in the audio window (src/renderer/src/audio/main.ts and its own modules): e.g. never leave the
   chosen output on a single failed probe or a short absence (keep it, re-check after a short hold), never rebuild the
   output while it is still the same device, and recover a context that says 'running' on a stopped device. Keep the
   existing "missing output" fallback for a really gone device (sound.spec.ts:313).
4. Checks, then up to TWO Windows asks and up to TWO Mac asks (`N/bin/ci-ask <specs> os=macos repeat=3`), with your spec,
   sound.spec.ts, sound-levels.spec.ts, sound-everything.spec.ts, no-sound.spec.ts, sound-player-keeps-failing.spec.ts.

End with "WINDOWS-GREEN s59-a25-audiodrop <sha>: Windows <id> e2e P/0/0; Mac <id> P/0/0 (repeat 3); Mac specs: <list>
unit=<file> ..." (never `unit=-`) or "BLOCKED: <why>" with your recommendation. Tell the owner that line.


## CURRENT OWNER OVERRIDE — 2026-12-01 09:16:30 AEDT

Owner: “remove 19:0 freeze, new freeze thursday 19:00”; then “start with 10 chats here. freeze is thursday 19:00”.

The alpha.25 feature freeze is THURSDAY 3 DECEMBER 2026 at19:00 AEDT (UTC+11), 2026-12-03T19:00:00+11:00. This replaces the old Tuesday1December release timetable, including the08:00 readiness cutoff/noon freeze/19:00 publication deadline and its automatic alpha.26 deferral. Those older dates are HISTORY, not current instructions. Publication timing is UNSET and will be planned after the new freeze; no invented new publish deadline. All formerly26scope remains targeted25, with proof/review/shipping holds unchanged.

Account A now has TEN TOTAL chats: this lead+nine workers. Account B keeps its separate one lead+up toten workers. No subagents. Reuse the existing five A builders; four new A chats perform independent reviews/scope/integration audits, not duplicate B implementation. Sole phase1/release owner A, both typed gate/publish goes still absent. One global local-heavy lock and memory/swap pause rules remain.

## LATEST OWNER SUBAGENT PERMISSION — 2026-12-01 09:23:35 AEDT

Owner: “use subagents if required”. Subagents are now permitted when needed; this supersedes earlier blanket no-subagents instructions. Keep TEN MAIN USER CHATS in accountA (lead+nineworkers); B retains onelead+up totenmainworkers. Use subagents for necessary, distinct scopes; no automatic fan-out or duplicated source ownership. Parent remains responsible for claims, correctness, CI budgets and final handoff. Subagents create no additional user-owned chats and cannot independently expand scope/CI/release permissions. The one global local-heavy lock and memory/swap guards apply across every chat/subagent. Prefer light read-only delegated analysis while existing builders own implementation. Freeze remains Thu3Dec2026 19:00AEDT; publication timing UNSET.
