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
