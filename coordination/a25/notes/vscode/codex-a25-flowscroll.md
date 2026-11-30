# Codex prompt: a25-flowscroll (owner QA25-FLOWSCROLL-1). Paste everything below the line.

---

You are a Codex builder for Drashti alpha.25. ZERO FLAKY. N = ${NOTES_ROOT}.
Read N/vscode/codex-common-a24-a25.md (binding rules: owner identity only, NO Co-Authored-By, never "Codex" in a commit,
never push or merge into phase1, never loosen a test or raise a timeout, red first, no local e2e, heavy runs through the
lock, no new library) and the QA25-FLOWSCROLL-1 line in N/questions.md; the owner's screenshot is N/reports/a25-flow-line-owner.webp.
Worktree: `N/bin/mkwt a25-flowscroll s59-a25-flowscroll` (from N). Claim files on N/a21/a25-board.md.
THE ASK: in the left column's Sabha flow panel (a PDF loaded, PDF page tab), the "Read list / PDF page" tabs and the zoom
row are cut off by the PDF page, with an empty gap above them. Make the whole Sabha flow panel scroll so the tabs and the
zoom row are always fully reachable and never covered, and remove the empty gap; nothing else moves; Pro and Simple;
1024x645, 1280x720, 1410x900. Red first (a spec that measures the tabs/zoom row against the page and the panel), then
the fix, your checks, up to TWO Windows asks (with live-sections, operator-fit, a11y-keyboard, sabha-flow-panel,
sabha-flow-zoom) and ONE Mac ask (os=macos). End with "WINDOWS-GREEN s59-a25-flowscroll <sha>: Windows <id> e2e P/0/0; Mac
<id> P/0/0; Mac specs: <list> unit=<file> ..." (never `unit=-`) or "BLOCKED: <why>". Tell the owner that line.
