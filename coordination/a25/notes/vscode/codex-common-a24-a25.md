# Codex agents, alpha.24 and alpha.25: the rules every prompt points to (the lead, Thu 26 Nov 2026)

N = ${NOTES_ROOT}. APP = ${APP_ROOT}.
The lead is ONE Claude chat (release lead + builder lead), briefed from /Users/priyanshranpura/Desktop/Drashti/HANDOVER.md.
The owner (Priyansh) pastes your prompt and carries messages between you and the lead. Up to 8 Codex agents run at
once on this Mac (10 cores, 16 GB): be light on memory.

Read these FIRST, in order: N/a21/a24-common.md (the builders' rules; it names a23-night-common.md, N/vscode/common.md
and N/a21/agents-common.md), then this file, then your prompt's own files.

## Dates
- alpha.24 is PUBLISHED BEFORE 12:00 SUN 29 NOV, with "no bugs". Every alpha.24 piece READY by SAT 28 NOV 08:00
  (READY = contains phase1 09d34203a, Windows AND Mac green with 0 failed and 0 flaky, review MERGE). Bug hunt Sat
  08:00-18:00, FREEZE Sat 20:00, gate 1 Sat ~22:00.
- alpha.25 agents (prompts named codex-a25-*): build and check ON THIS MAC ONLY until the lead says alpha.24 is
  published. NO ci-ask and NO perf-ask before that (the owner's QA25-CI-1). No Gujarati training runs before that
  either (QA25-CAPAI-1).

## Identity (the CI dispatcher and the lead refuse anything else)
- Commit ONLY as the git user already configured (`git config user.name` / `user.email` in your worktree: the owner).
- NEVER `--author`, NEVER "Codex" as a name, NO "Co-Authored-By" line, no skip-CI token in a message.
- NO push, NO merge into phase1, main or release-dry-run, NO tags, NO `gh` that writes, NO workflow started by hand.
- NEVER merge, rebase onto or cherry-pick from a commit made before 26 Nov's history rewrite (anything containing
  46d1b5399 or older shas): `git merge-base --is-ancestor 09d34203a HEAD` must say yes before any CI ask.

## The work
- Red first (commit the failing test, run it red, then the fix). Never loosen a test. ZERO FLAKY: a flaky test is a
  bug to fix, never a re-run.
- No paid products, no downloads, no new libraries (ask the owner through the lead, recommendation first).
- Never open N/private/ or .mcp.json; never print a token or a stream key. Placeholder text in tests; no real names,
  recordings or mandir content in app/; nothing from the Expansion drive into app/ or Git.
- No perf, soak, LOUD or picture runs unless your prompt says the owner allowed them.
- Heavy local runs ONLY through the lock: `HEAVY_WHO=<who> N/bin/checks <name> [unit files or folders…]` and
  `HEAVY_WHO=<who> N/bin/unit <files…>`. `git add` new files first (checks sees tracked files only). Never run tsc,
  eslint, vitest, playwright or pnpm yourself; never `pnpm` in a worktree. No e2e on this Mac.
- In zsh use `bash -c '…'` for anything with $VARS.
- Any branch that changes an operator-window section, panel, toggle, status line, popup or dialog includes
  tests/e2e/live-sections.spec.ts, operator-fit.spec.ts and a11y-keyboard.spec.ts in its Windows AND Mac asks.
- Uncommitted files already in your worktree are the stopped Claude builder's unfinished, UNCHECKED work (HANDOVER.md
  part C §3a). Read `git diff` and `git diff --cached`, continue, check, commit. Never throw them away silently.
  Uncommitted files NOT listed there: stop and report.
- One agent per worktree. Never touch another agent's worktree, APP's checkout, or N/bin.

## CI (alpha.24 pieces only)
- Windows: from your worktree, after committing:
  `HEAVY_ROLE=worker HEAVY_WHO=<who> N/bin/ci-ask <specs> unit=<file> unit=<file> … os=windows repeat=1`
  The result lands in N/ci/results/<id>.txt (20-60 min). Counts from the job log:
  `gh run view <run id> --json jobs -q '.jobs[] | select(.name|test("macos|windows")) | .databaseId'`, then
  `gh api --allow-escape-sequences repos/Priyansh9121/drashti/actions/jobs/<job id>/logs` and grep " passed",
  " failed", " flaky", "Retry #".
- Mac: NEVER ci-ask os=macos yourself. When Windows is green (0 failed, 0 flaky), append ONE line to the lead's Mac
  queue, which sends at most 2 Mac asks at once:
  `echo '<worktree>|<who>|<specs> unit=<file> unit=<file>' >> N/ci/macq-a24.txt`
  (the worktree name under N/wt, no os= or repeat=). Your worktree must have no uncommitted tracked files when the
  queue reaches your line (watch N/logs/lead/mac-lanes.log). The result id appears in that log.
- Withdraw an ask: `HEAVY_WHO=<who> N/bin/ci-withdraw <id>`.

## Reports
- Keep N/reports/<your name>-progress.md current: one dated line per step (time from `date`), shas, check names and
  counts, CI ids and counts.
- When DONE, the last line says exactly what the lead needs, e.g. "READY-CANDIDATE <branch> <sha>: Windows <id>
  e2e P/0/0, Mac <id> e2e P/0/0, units N/N; review needed" and you tell the owner the same line in your chat.
- Questions only the owner can answer: write them in your progress file with your recommendation first, tell the
  owner in one line, and carry on with anything that does not depend on the answer.
