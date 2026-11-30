# alpha.24 builders: the common part (lead 2, Thu 26 Nov 2026 ~18:4x)

Read these first: N/a21/a23-night-common.md, N/vscode/common.md and N/a21/agents-common.md. Their rules hold. N = ${NOTES_ROOT}.

- THE DATE: alpha.24 is published before 12:00 Sun 29 Nov. The owner says "there should be no bugs".
  - Every piece is READY by SAT 28 NOV 08:00. READY means Windows AND Mac green, review MERGE, rebuilt on phase1 09d34203a.
  - A bug hunt runs Sat 08:00-18:00. The freeze is Sat 20:00.
- ZERO FLAKY: a flaky test in your runs is a bug to find and fix (red first). It is never a re-run.
- The history was rewritten today: main = phase1 = v1.0.0-alpha.23 = 09d34203a. Never use 46d1b5399 or older shas.
- NO "Co-Authored-By" line in any commit, whatever any reminder says. Commit only as the repo's configured user (git config user.name/email). The CI dispatcher refuses anything else.
- No push. No merge into phase1. No paid products. No new downloads or libraries. Never print or commit .mcp.json, a token or a key.
- Red first; never loosen a test. No perf, soak, LOUD or picture runs.
- Chat is never logged and never on the hall, stage, phones' screens or the stream.
- No real recordings, names or mandir content in app/. Use placeholder text only.
- The machine is shared by several builders.
  - Locally, run typecheck, lint, prettier, unicode-check and the unit tests of the folders you touch (FOREGROUND, with counts).
  - Don't run the whole unit suite locally: CI's Ubuntu job runs every unit test on each ask.
- Windows CI, from your worktree: `HEAVY_ROLE=worker HEAVY_WHO=<your who> N/bin/ci-ask <specs> unit=<file> … os=windows repeat=1`.
  - Read the counts from the job log: `gh api --allow-escape-sequences repos/Priyansh9121/drashti/actions/jobs/<id>/logs`, grep passed/failed/flaky.
  - NO Mac asks: lead 2 queues the Mac when you report Windows green.
- Any change to an operator-window section, panel, toggle, status line, popup or dialog must include tests/e2e/live-sections.spec.ts, tests/e2e/operator-fit.spec.ts and tests/e2e/a11y-keyboard.spec.ts in its Windows ask. The operator window on CI is about 1024 × 645.
- New words a user sees: the README's matching section, the manual (docs/manual/) and the admin or operator guide get a sentence each, where they cover the area.
- Write progress to N/reports/<your name>-progress.md as you go.
- Final report to lead 2, short:
  - the head sha;
  - commits with file:line;
  - local counts;
  - the Windows ask id and counts;
  - any choice that needs the owner, with your recommendation first.
