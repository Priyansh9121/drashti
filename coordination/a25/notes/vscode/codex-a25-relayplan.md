# Codex prompt: a25-relayplan (PLAN ONLY: phones on other Wi-Fi networks, the owner's "Yes, plan it"). Paste everything below the line.

---

You are a Codex planner for Drashti alpha.25. You write ONE plan file and change no code, no branch, no worktree. No
downloads, no accounts, no sign-ups, no paid services (the owner's rule: nothing paid anywhere).

FIRST read ${NOTES_ROOT}/vscode/codex-common-a24-a25.md (the rules).
N = ${NOTES_ROOT}. APP = ${APP_ROOT}
(read only).

THE ASK: phones join Drashti today only on the hall's own Wi-Fi. The owner wants phones on OTHER networks (mobile data,
another Wi-Fi) to join too. The lead's recommendation, which the owner said "Yes, plan it" to (26 Nov 19:5x): an
END-TO-END ENCRYPTED relay on Cloudflare's FREE plan (Workers + Durable Objects), plus a "Join the Wi-Fi" QR for the
easy case. The design notes are in N/lead-plan.md (26 Nov 19:4x-19:5x lines). He has NOT decided to build it.

WRITE N/reports/a25-relay-plan.md:
1. How phones join today (read APP's phone server, pairing, QR, the phone pages and docs/design.md's phone sections):
   what a relay must carry, at what rates (slides, PDFs, chat, controls), and what must never leave the hall.
2. The relay design: E2E encryption (keys from the pairing QR, never on the relay), what the relay can see (only
   sizes and times), rooms, expiry, abuse limits, what happens when it is down (the hall's Wi-Fi keeps working).
3. Free-plan limits (Workers requests and CPU, Durable Objects, WebSocket hibernation) against a sabha's load, with the
   source of each number (Cloudflare's docs pages); say clearly if a limit could be hit. Alternatives considered (a
   phone's own hotspot, a TURN/WebRTC route, a self-hosted relay on the hall's Mac with a free tunnel), each with
   its cost and risk.
4. The "Join the Wi-Fi" QR (WIFI: URI) as a quick win that needs no relay.
5. Security review: threats (a stranger joining, a replayed control, a leaked QR), and the answers.
6. Work breakdown with sizes, the tests, and what needs the owner's hands (a Cloudflare account is HIS to create).
7. The OPEN QUESTIONS for the owner, each with the options and a recommendation first.

Last line in N/reports/a25-relayplan-progress.md: "DONE: N/reports/a25-relay-plan.md (N open questions)". Tell the
owner the same line. The lead brings the questions to him after alpha.24 is published.


## CURRENT OWNER OVERRIDE — 2026-12-01 09:16:30 AEDT

Owner: “remove 19:0 freeze, new freeze thursday 19:00”; then “start with 10 chats here. freeze is thursday 19:00”.

The alpha.25 feature freeze is THURSDAY 3 DECEMBER 2026 at19:00 AEDT (UTC+11), 2026-12-03T19:00:00+11:00. This replaces the old Tuesday1December release timetable, including the08:00 readiness cutoff/noon freeze/19:00 publication deadline and its automatic alpha.26 deferral. Those older dates are HISTORY, not current instructions. Publication timing is UNSET and will be planned after the new freeze; no invented new publish deadline. All formerly26scope remains targeted25, with proof/review/shipping holds unchanged.

Account A now has TEN TOTAL chats: this lead+nine workers. Account B keeps its separate one lead+up toten workers. No subagents. Reuse the existing five A builders; four new A chats perform independent reviews/scope/integration audits, not duplicate B implementation. Sole phase1/release owner A, both typed gate/publish goes still absent. One global local-heavy lock and memory/swap pause rules remain.

## LATEST OWNER SUBAGENT PERMISSION — 2026-12-01 09:23:35 AEDT

Owner: “use subagents if required”. Subagents are now permitted when needed; this supersedes earlier blanket no-subagents instructions. Keep TEN MAIN USER CHATS in accountA (lead+nineworkers); B retains onelead+up totenmainworkers. Use subagents for necessary, distinct scopes; no automatic fan-out or duplicated source ownership. Parent remains responsible for claims, correctness, CI budgets and final handoff. Subagents create no additional user-owned chats and cannot independently expand scope/CI/release permissions. The one global local-heavy lock and memory/swap guards apply across every chat/subagent. Prefer light read-only delegated analysis while existing builders own implementation. Freeze remains Thu3Dec2026 19:00AEDT; publication timing UNSET.
