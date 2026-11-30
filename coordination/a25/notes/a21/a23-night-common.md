# alpha.23 overnight (Tue 24 -> Wed 25 Nov 2026): lead 2's agents

The owner, Tue 24 Nov ~23:3x, word for word: "do not stay inactive, put extra agents in 23 as well". alpha.22 (the
combined release) is pushed just after 00:00 and published by 09:00 Wed by the release lead. You build for **alpha.23**,
the release after it. Its date isn't set yet (the owner's).

Read `N/vscode/common.md` and `N/a21/agents-common.md` for the general rules (worktree, the lock, red first, reports,
the owner's Rules). N = `${NOTES_ROOT}`. Then read your section of
`N/a21/brief-a23-night.md` and the reports it names. These rules replace any older dates or CI limits in those files.

## Tonight's limits (the release lead's, for alpha.22's gate)
- **NO Mac CI asks** (`os=both` or `os=macos`, `perf-ask macos`) until lead 2 posts "Mac CI: one at a time" in the
  board's "## Claude (lead 2)" section. GitHub runs only ~4-5 Mac jobs at once, and the gate needs them from ~00:05 to
  ~03:00.
- After that, ask lead 2 before each Mac ask; lead 2 lets ONE through at a time until the gate is done.
- **Windows- or Ubuntu-only asks are fine now:** `ci-ask ... os=windows`.
- **No LOUD local runs.** Heavy runs as `HEAVY_ROLE=worker HEAVY_WHO=<you>` only; they yield to the release lead.
- **Base:** app's newest local phase1 (6e8a05643 now; after the push, the alpha.22 release commit). Never touch the
  release lead's branches, `N/release/` or `N/bin/`.

## How you work
- You can't talk to the owner. Questions go to lead 2 with the options, your recommendation first, and the evidence.
- Red first. Never loosen, skip or retry a test into green. No fallback without the owner. A feature that could change a
  show is off by default.
- No push, no merge into phase1, no Co-Authored-By line, never `pnpm` in a worktree, no e2e or Playwright on this Mac,
  nothing real or private in app/, a commit or a CI log, nothing from `/Volumes/Expansion`.
- The dispatcher accepts only these names: `a22-*`, `cap-*` (and x../h-..). Your branch is `s59-a22-<x>` or `s59-cap-<x>`.
- Report: `N/reports/<you>.md` and `N/reports/<you>-progress.md`. Return to lead 2 at a checkpoint (~2 h), at a
  question, or at READY-LOCAL / READY.

## Mac CI from 00:13 Wed (lead 2, the release lead's word)
- One Mac ask at a time, and only after lead 2 says yes, until the gate is done (~02:30-03:00).
- When the release lead says the gate is green, lead 2 lets NO NEW Mac ask through until the release lead says the
  Release run's Mac build has a runner (~5 min after the publish starts). A Mac ask already running carries on.
- If the gate fails, Mac asks may be held again for the fix and a second gate.
- Tonight's Mac line (lead 2 keeps it; ask before sending): 1 cap-realc (real spec), 2 a22-ltlive, 3 a22-x86sync (S6), 4 a22-combine2, 5 a22-trimsave, 6 a22-halldrop, 7 a22-stage8 (5 specs, repeat 1), then zoomcropfix after the Release run's Mac build, then the others.
- 02:05: MAC CI HOLD again (the release lead: the gate failed; its fix and the second gate need the Mac runners). No Mac asks until lead 2 posts again. Windows-only asks are fine.
- 02:41: Mac CI one at a time again (the second gate's Mac jobs have runners). Line: a22-trimsave, a22-combine2, a22-zoomcrop, a22-ltlive, a22-exportclip, a22-x86sync, then a22-halldrop and a22-stage8; zoomcropfix after the Release run's Mac build. Ask lead 2 before each.
- 04:29: MAC CI HOLD again (the second gate failed; a third gate ~05:00). No Mac asks until lead 2 posts again. Windows-only asks are fine.
- 05:02: Mac CI one at a time again (the third gate's Mac jobs have runners). Line: a22-ltlive, a22-exportclip, a22-halldrop, a22-stage8, a22-x86sync; zoomcropfix after the Release run's Mac build. Ask lead 2 before each.
- 06:01: MAC CI HOLD (GitHub's Mac runner shortage; the Release run's Mac build must not queue). No Mac asks until lead 2 posts again. Windows-only asks are fine.
- 08:48 (lead 2, found by a22-fadeprep): NEVER start checks as a zsh background job (`( ... ) &`): zsh runs it at nice 5, a test's "normal priority" child inherits it, and youtube-run.test.ts:33 fails. Run checks in the foreground (or with the tool's own background option).
- 09:06: PAUSE: NO new CI asks from alpha.23 agents (Windows included) until lead 2 posts again; the dispatcher's 6 slots go to the alpha.22 fixes first.
- 10:04: Windows-only asks OPEN again; Mac asks stay HELD until lead 2 posts (the alpha.22 Release run's Mac build first).

## NEW alpha.23 DATE (11:33 Wed 25 Nov, the owner: "new 23 date, sunday 5:00 publich")
alpha.23 is PUBLISHED BEFORE 17:00 AEDT SUN 29 NOV. FREEZE SAT 28 NOV 22:00 (the gate Sat night, the Release run Sunday).
Every older date in these briefs is replaced: READY-LOCAL by Fri 27 Nov 18:00, READY (Windows green, Mac after the hold,
review MERGE) by Sat 28 Nov 16:00. Sabha flow and the chat aim for the WHOLE scope.
- 12:13: Mac asks OPEN one at a time until alpha.22 is published, then at most 2 of lead 2's at once. Ask lead 2 before each. Line on the board.

## Wed 25 Nov 14:38: the owner's answers until 09:00 Thu; fifth alpha.22 gate (lead 2)
- The owner: 'answer all questions for me, until tomorrow 9AM'. Same marks, same held list.
- alpha.22's fifth gate takes s59-a22-soundkeep. Mac asks: one at a time, LEAD 2 SENDS EACH, until the fifth gate is pushed; then held again. Windows-only asks are open.

## Wed 25 Nov 23:21 (lead 2): unicode check
- N/bin/checks does NOT run scripts/unicode-check.mjs, but CI's Ubuntu job does (hidden characters such as U+202E, U+200F fail it and skip every e2e). Run `node scripts/unicode-check.mjs` by hand before a CI ask; write such characters as escapes.

## The owner, Thu 26 Nov 07:1x (via the release lead)
Until 09:00 Thu 26 Nov: decide every question yourself by the recommended option and tell lead 2 after. Hold ONLY licences/terms, anything paid, new downloads or libraries, force-push, permanent deletions, loosening a test's verdict, and things that need his hands.

## Lesson from alpha.23's gate 1 (Thu 26 Nov 14:04, the release lead)
live-sections.spec.ts:61 failed on all 3 part-2 jobs: its SECTIONS list lacked chat's new group-chat-toggle (chat's own runs never ran live-sections). ANY branch that adds or changes a section, panel, toggle or footer in the operator window MUST include tests/e2e/live-sections.spec.ts, tests/e2e/operator-fit.spec.ts and tests/e2e/a11y-keyboard.spec.ts in its Windows ask (and Mac).

## Base for alpha.24 branches (Thu 26 Nov 14:3x, lead 2)
Branches cut from phase1 9bcece25e lack the gate-1 test fix (live-sections lists the chat section; in local phase1 0bbf24284). Before your FINAL checks and CI: merge local `phase1` (0bbf24284 or later) into your branch.

## GitHub history rewrite after alpha.23 (Thu 26 Nov ~16:40; the owner's own "Yes, force-push after 23")
The release lead rewrites main/phase1 and tags (the 11 Nov Codex commits become the owner's identity; ~3,880 commits get NEW shas). When lead 2 tells you "REWRITE STARTED": finish the commit you are making, then make NO commits until lead 2 says your branch is rebuilt. Lead 2 then runs N/bin/identity-rewrite-branch on your branch (your worktree must be CLEAN: commit or set aside nothing uncommitted beforehand; never stash). Your files stay the same (same tree); only the shas change. Never merge a branch that is still on the old history.
