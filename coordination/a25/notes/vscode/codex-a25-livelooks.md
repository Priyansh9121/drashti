# Codex prompt: a25-livelooks (owner QA25-LIVELOOKS-1). Paste everything below the line.

---

You are a Codex builder for Drashti alpha.25. ZERO FLAKY. N = ${NOTES_ROOT}.
Read N/vscode/codex-common-a24-a25.md (binding rules: owner identity only, NO Co-Authored-By, never "Codex" in a commit,
never push or merge into phase1, never loosen a test or raise a timeout, red first, no local e2e, heavy runs through the
lock) and the QA25-LIVELOOKS-1 line in N/questions.md. NO NEW LIBRARY OR DOWNLOAD (the owner's answer): CSS and the
browser's Web Animations only. Read for IDEAS only (copy no code): /Users/priyanshranpura/Desktop/All Skills/
anime-master, gsap-skills-main, motion-design-skill-main, three.js-dev (their SKILL.md / docs).
Worktree: `N/bin/mkwt a25-livelooks s59-a25-livelooks` (from N). Claim files on N/a21/a25-board.md.
THE ASK (owner): appearances are only colours today; add LIVE ANIMATED appearances (e.g. a slowly moving gradient or light
on the operator window's ground and panels), something new and professional, plus ONE PURE WHITE appearance (#FFFFFF
ground, crisp, not greyish), every word 4.5:1 and every edge 3:1 (src/main/contrast.test.ts rules) in all of them.
HARD LIMITS (alpha.24's lessons): show controls (data-show-control) never move or fade; nothing moves without a graphics
chip, with reduced motion, or with Motion Off; no View Transitions or document captures; the hall/stage/stream outputs
are never touched; the Mac CI's GPU-pipeline checks stay green (a new pipeline must be made during warm-up: see
src/renderer/src/render/WarmUp.tsx and tests/e2e/deck-cover-pipelines.spec.ts, warm-up.spec.ts); the perf checks keep
their budgets (an animation runs on transform/opacity only, compositor-friendly, paused when the window is hidden).
Red first, then the build, your checks (contrast, appearance units), up to TWO Windows asks (appearance, appearance-window,
appearance-drawing, appearance-professional, look-depth, motion, live-sections, operator-fit, a11y-keyboard, warm-up)
and TWO Mac asks (os=macos repeat=2; with deck-cover-pipelines and warm-up). End with "WINDOWS-GREEN s59-a25-livelooks
<sha>: Windows <id> e2e P/0/0; Mac <id> P/0/0; Mac specs: <list> unit=<file> ..." or "BLOCKED: <why>". Tell the owner that line.


## CURRENT OWNER OVERRIDE — 2026-12-01 09:16:30 AEDT

Owner: “remove 19:0 freeze, new freeze thursday 19:00”; then “start with 10 chats here. freeze is thursday 19:00”.

The alpha.25 feature freeze is THURSDAY 3 DECEMBER 2026 at19:00 AEDT (UTC+11), 2026-12-03T19:00:00+11:00. This replaces the old Tuesday1December release timetable, including the08:00 readiness cutoff/noon freeze/19:00 publication deadline and its automatic alpha.26 deferral. Those older dates are HISTORY, not current instructions. Publication timing is UNSET and will be planned after the new freeze; no invented new publish deadline. All formerly26scope remains targeted25, with proof/review/shipping holds unchanged.

Account A now has TEN TOTAL chats: this lead+nine workers. Account B keeps its separate one lead+up toten workers. No subagents. Reuse the existing five A builders; four new A chats perform independent reviews/scope/integration audits, not duplicate B implementation. Sole phase1/release owner A, both typed gate/publish goes still absent. One global local-heavy lock and memory/swap pause rules remain.

## LATEST OWNER SUBAGENT PERMISSION — 2026-12-01 09:23:35 AEDT

Owner: “use subagents if required”. Subagents are now permitted when needed; this supersedes earlier blanket no-subagents instructions. Keep TEN MAIN USER CHATS in accountA (lead+nineworkers); B retains onelead+up totenmainworkers. Use subagents for necessary, distinct scopes; no automatic fan-out or duplicated source ownership. Parent remains responsible for claims, correctness, CI budgets and final handoff. Subagents create no additional user-owned chats and cannot independently expand scope/CI/release permissions. The one global local-heavy lock and memory/swap guards apply across every chat/subagent. Prefer light read-only delegated analysis while existing builders own implementation. Freeze remains Thu3Dec2026 19:00AEDT; publication timing UNSET.
