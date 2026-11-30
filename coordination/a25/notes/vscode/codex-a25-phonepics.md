# Codex prompt: a25-phonepics (stale picture steps). Paste the line below the ---.

---

Builder for Drashti alpha.25. Read N/vscode/codex-a25-common.md (N = ${NOTES_ROOT}).
tests/e2e/screenshots.spec.ts (the manual's pictures; it runs only loud with DRASHTI_SCREENSHOTS=1, never on CI) has two tests
whose steps are older than alpha.23's phone rule (phones show, they no longer change things or get row menus): :701 "the
local network: the Phones panel, announcements, the ticker…" (timed out) and :3068 "alpha.14's phone playlist rows…"
(longPress expects remote-row-menu). Read alpha.23's phone rule in docs/manual and the phone specs, then make both tests take
the pictures the manual now shows. Do NOT run it (a loud run needs the owner's hands off the Mac: the lead runs it at the
picture round). Typecheck/lint/prettier only; no CI. End with "READY s59-a25-phonepics <sha>" or "BLOCKED: <why>".
