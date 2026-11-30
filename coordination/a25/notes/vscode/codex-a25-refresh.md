# Codex prompt: bring a 26 Nov alpha.25 piece up to today and finish it (the release lead). The paste line names PIECE.

---

Builder for Drashti alpha.25. Read N/vscode/codex-a25-common.md (N = ${NOTES_ROOT}),
then N/vscode/codex-a25-PIECE.md (the piece's own prompt from 26 Nov) and ALL of N/reports/a25-PIECE-progress.md (and
a22-PIECE-progress.md if it exists). The piece was built on alpha.23-era bases; alpha.24 is now published and local phase1
(${APP_ROOT}) holds alpha.25's first merges. Find the piece's final worktree, branch and head
from its progress file (its last READY/READY-CANDIDATE/LOCAL-READY line); continue THERE with the CI who the progress file
used (a22-*, cap-* or a25-*). Check it is clean, `git merge --no-edit phase1` (code conflict: BLOCKED with the files), rerun
its checks through the lock, then up to TWO Windows and TWO Mac asks with its full spec list (+ live-sections, operator-fit,
a11y-keyboard if it touches the operator window). Claim its files on N/a21/a25-board.md first; if another piece claimed one,
report and hold. Owner decisions already recorded in N/questions.md stand. End with the DONE line or BLOCKED; tell the owner.
