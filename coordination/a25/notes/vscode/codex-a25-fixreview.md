# Codex prompt: fix a piece's REVIEW MUSTs (the release lead). The paste line names PIECE, WT, WHO and the review file.

---

Builder for Drashti alpha.25. Read N/vscode/codex-a25-common.md (N = ${NOTES_ROOT}),
the piece's progress file(s) in N/reports/, and ALL of the review file named in your paste line. Continue in the EXISTING
worktree WT (your CI who is WHO); check it is clean at the reviewed head, then `git merge --no-edit phase1` (local phase1 in
${APP_ROOT}; code conflict: BLOCKED). Fix EVERY MUST, red first (a committed failing test for
each MUST that names a defect), and the SHOULDs where they are small and in your files. Never loosen a test, raise a timeout,
add a skip or a real-clock sleep. The release lead AUTHORIZES one more Windows ask and one more Mac ask (repeat 3 on Mac)
with your piece's full spec list; no further asks without the lead. End with the DONE line or BLOCKED, and tell the owner.
