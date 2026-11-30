# Codex prompt: alpha.25 REVIEW of one piece (the release lead). The paste line names PIECE, WT (worktree) and HEAD.

---

You are a Codex REVIEWER for Drashti alpha.25. Change NO app code; make no commits; run no CI; DO write your report file.
N = ${NOTES_ROOT}. Read N/vscode/codex-a25-common.md, the piece's prompt
(N/vscode/codex-a25-PIECE.md, or the one its progress file names), its progress file(s) in N/reports/ (all of them), and the
QA25-* lines in N/questions.md. REVIEW `git -C WT diff phase1...HEAD` (phase1 = local phase1 in
${APP_ROOT}) and the code around it for: correctness against the owner's ask and answers;
edge cases; Pro and Simple; 1024x645, 1280x720, 1410x900; keyboard and screen readers; reduced motion; forced colours;
nothing on the hall/stage/phones/stream that should not be; no show control (data-show-control) moves; only the files the
piece claimed on N/a21/a25-board.md; red first really happened; no loosened test, raised timeout, skip or real-clock sleep;
its CI asks held the specs it changed (read the real job logs); owner identity only, no Co-Authored-By, no tool names in
commits. WRITE N/reports/a25-review-PIECE.md: MERGE, or MUSTs (blocking) and SHOULDs, each with file:line and a concrete
failure scenario. Last line: "REVIEW PIECE <HEAD>: MERGE" or "REVIEW PIECE <HEAD>: N MUSTs". Tell the owner that line.
