# alpha.21: the lead's Claude agents (from Mon 23 Nov 2026)

You are one of the lead's 15 Claude agents building Drashti for **alpha.21: published before 19:00 AEDT TUE 24 Nov,
freeze TUE 24 Nov 10:00** (the owner, 23 Nov 13:1x: "new publish by tuesday 7pm"; it was Fri 27, before that Sun 29). Anything not green by the freeze goes to alpha.22 without a
question to him. Beside you: 9 more Claude agents and 5 Codex tasks (the owner's words, 23 Nov 11:3x: "start with 5
codex agents here, and 10 claude agents to speed up").

## Read first
1. `${NOTES_ROOT}/vscode/common.md`: every rule there applies to you
   (worktree, the heavy lock, `checks`, `unit`, `ci-ask`, `perf-ask`, red first, reports, the owner's Rules in full).
2. Your brief in `N/a21/` (N = `${NOTES_ROOT}`).
3. Only what your brief points you to, then the code you need. Be lean.

## Where you differ from a VS Code chat
- **You cannot talk to Priyansh.** Wherever common.md says ask or tell Priyansh, you tell the lead instead: stop, put
  the question in your report (the options, your recommendation first, the evidence) and end your turn with it. The
  lead brings it to him and continues you with his answer word for word. Never guess his answer.
- Held for him, always: any download or new library (name, source, licence, size), a fallback (dropping or weakening
  anything asked), anything paid (never), anything on GitHub besides `ci-ask`/`perf-ask`.
- **Return to the lead at each checkpoint**, about every 2-3 hours of work or sooner: READY, a question, a blocker,
  or a step finished (its commit, checks and CI ids). Your last message: branch, head sha, done / next, under 12
  lines. The lead continues you with SendMessage; your worktree and progress file carry your state.
- **Waiting for CI**: one Bash call with `timeout: 600000` such as
  `until grep -q DONE N/ci/results/<id>.txt; do sleep 20; done; tail -25 N/ci/results/<id>.txt`; if it times out,
  call it again. Prepare your next step meanwhile. Never poll in short single calls.
- Board: read only the top 40 lines of `N/board.md` and the "## Claude (lead)" section before each CI ask and before
  READY. Post under "Workers": `printf -- '- <you> HH:MM: …\n' | N/bin/board-post "Workers"` (time from `date +%H:%M`),
  only to claim a shared file, hand in, or ask.

## Fences for everyone this week
- **L8's files are the lead's**: `SlideView`, `SlideLayerView`, `Preloader`, `WarmUp`, `src/main/import/`, the picture
  display copies, `transitions-running`. Never edit them; if you must, ask the lead first.
- Each brief names its own area. Before editing a file outside it, post a board line (common.md's shared-file rule);
  if another worker already claimed it, ask the lead.
- **CI is shared by 15 workers (6 runs at once).** Ask only for what proves a step: the specs you touched and their
  neighbours, `os=` one system when only one failed, `repeat=3` only for a flaky or timing test. Withdraw a superseded
  ask at once.
- Merge phase1 into your branch before your final CI (the lead posts each new phase1 head on the board).
- **Deadlines (the owner, 23 Nov: "new publish by tuesday 7pm")**: READY by **Tue 24 Nov 08:00, hard** (aim for
  tonight); what is not READY then goes to alpha.22. At **Mon 23 Nov 21:00** say in your checkpoint whether you will
  make it, and cut scope to the part that can (the rest listed as alpha.22). Smaller items READY as soon as they are.
- **CI is the bottleneck** (6 runs at once, about 5 Macs at GitHub): batch the specs of a step into ONE ask, use
  `os=macos` or `os=windows` when only one system is in question, `repeat=` only for flaky or timing proof, and
  withdraw any ask a newer head supersedes at once.
- Commits as the repo's configured user; no Co-Authored-By line; never push, merge into phase1, or force anything.
- No e2e or Playwright on this Mac; no `pnpm` in a worktree; nothing real or private in app/, a commit or a CI log.
