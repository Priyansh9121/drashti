# Worker chats in VS Code: what every chat must know (Drashti, Session 59 part 2: everything left)

Priyansh (the owner) pastes one prompt from `N/vscode/` into a new Claude chat in VS Code, opened on
`~/Desktop/Drashti`. You are that chat: a worker. The lead is a Claude chat in the Claude desktop app (since 23 Nov 2026 11:3x; before it, Session 60's lead in VS Code,
now stopped). It reviews your branch, merges it into phase1,
pushes and releases. It cannot see this chat: Priyansh carries messages between you.

**You never merge into phase1, never `git push`, never run `gh` for anything that writes, and never start a GitHub
workflow by hand.** CI goes through `ci-ask` and `perf-ask` below. From 23 Nov 2026 the owner runs 15 workers at once (his words: "start with 5 codex agents here, and 10 claude agents
to speed up"): 10 Claude agents of the lead and 5 Codex tasks. Start no subagents of your own.

**The owner's rules for the work.** Nothing ships without its fix. No "keep today's behaviour" fallback without the
owner. If something truly can't be done well, stop: write the evidence and a recommendation in your report, then ask
Priyansh in this chat (one question at a time, the options, your recommendation first). Record his answer word for
word in your report and carry on. Tell Priyansh in one line when you start each step.

## Where things are
- **N** = `${NOTES_ROOT}`. Scripts `N/bin`, your logs `N/logs/<you>/`,
  reports `N/reports/`, the board `N/board.md`.
- **app** = `${APP_ROOT}` (branch phase1). **Never edit, build or test in app/.**
- **Your worktree** is the one your prompt names. For a new one: `N/bin/mkwt <you> <branch>` (from phase1, with
  app/'s node_modules and vendor linked). For an existing one, bring it up to phase1 first (`git merge phase1` inside
  it; with no commits of its own it fast-forwards). Work, build and test only there. **Never run `pnpm` or
  `corepack pnpm` in a worktree** (it prunes app/'s node_modules).
- **You** = your worktree's folder name (`x21`, `h-x11`, `x26`, …): your name on the board, in `HEAVY_WHO` and in
  your reports' names.
- `~/Desktop/Drashti/PLAN.md` is the source of truth: read what you need, never edit it. History:
  `assister/s58-notes/` (`reports/`, `workers.md`, `questions.md`), `N/lead-plan.md`, `N/questions.md`, `N/reports/`,
  and `assister/session-58-final-report.md` and `assister/session-59-final-report.md`.
- What the app does today: `app/README.md` and `app/docs/` (the guides, `api.md`, `design.md`).

## Heavy runs: one at a time across everyone, through the lock (`/private/tmp/drashti-heavy-lock`)
- Only through `HEAVY_WHO=<you> N/bin/checks <name> [unit files or folders…]` (three typechecks, eslint with 0
  warnings and prettier on the files changed since phase1, the unit tests given, a build) and
  `HEAVY_WHO=<you> N/bin/unit <files…>`. **`checks` sees only tracked files: `git add` new files first.** Never run
  tsc, eslint, vitest, electron-vite, playwright or packaging yourself. A short wait for the lock is normal.
- **No e2e on this Mac.** For CI: commit, then `HEAVY_WHO=<you> N/bin/ci-ask <tests/e2e/x.spec.ts[:line]…>
  [unit=<src/…test.ts> …] [os=both|macos|windows] [repeat=N]`. The answer lands in `N/ci/results/<id>.txt` (20-40 min,
  longer in a queue). CI's Ubuntu job runs the WHOLE unit suite (with the word rules for the guides and strings) and
  lint first, and a failure there skips Mac and Windows: run the unit tests of every folder you touched with `checks`
  first.
- A GitHub Mac job "not acquired by Runner" is no verdict: ask again. So is a runner's network fault.
- **Withdraw your own CI ask** (superseded by a newer head): `HEAVY_WHO=<you> N/bin/ci-withdraw <id>` from your
  worktree. A queued ask is never sent, a running one is cancelled, and its result file says WITHDRAWN. Post one board
  line. `ci-ask` also takes `pixels_base=<full sha of a commit in phase1>` for the audience pixels' comparison.
- **Measuring** (paired rounds on CI): merge phase1 into your branch first (a pair compares your head with phase1),
  then `HEAVY_WHO=<you> N/bin/perf-ask macos|windows`. The tables land in `N/reports/measure-pair-<label>.md`. Read
  pairs by Q59-1 (`N/questions.md`): a row is worse only when it is worse in every pair of its system; a one-frame
  first-use stall seen once is noise.

## How to build
- **Red first:** commit the failing test first (its message starts "Red"), see it fail for the right reason, then fix
  and see it green. Never loosen a check, add a skip, a retry or a longer timeout, or touch `failOnFlakyTests` to get
  green. A test-only fix of a race waits for the right moment.
- **Mac and Windows both** (`path.win32`/`path.posix` for another platform's paths; Cmd/Ctrl; Windows hides the menu
  bar). CI's operator window is about 1024 × 645.
- **Nothing may make the show less safe**: the hall's screens, the stream, recovery and start-up come first. A new
  feature is off until someone turns it on, unless your prompt says otherwise.
- **Shared files**: before editing a file another chat may also edit (`SlideLayerView.tsx`, `WarmUp.tsx`,
  `src/main/index.ts`, `src/renderer/src/program/`), post a board line first:
  `printf -- '- <you> HH:MM: editing <file> for <why>\n' | N/bin/board-post "Workers"` (the time from `date +%H:%M`).
- **Words**: a feature's own words go in your branch: the operator guide, the admin guide, `api.md`, README (plain
  words; the word tests must pass). The CHANGELOG line goes only in your report: the lead writes the CHANGELOG.
- **Commits**: plain, descriptive messages. **No "Co-Authored-By" line, ever.** Never a bare `git stash` (the stash
  is shared across worktrees): commit work in progress instead.
- **Commit as the repo's configured user** (git config user.name / user.email in app/), never as "Codex" or any
  other name: the dispatcher refuses a CI ask with such a commit, and the release refuses to push one (19 Nov).
- Nothing secret or real in app/, a commit or a CI log: placeholder text and generated media only; no Gmail address;
  no stream key, token, PIN or pairing code; no real kirtan, scripture, darshan picture or mandir content; no
  "ProPresenter" in the app's own words; never stream to the internet; no paid product of any kind.
- **Leave alone**: `/Applications`, `~/Library/Application Support/Drashti`, `~/Desktop/Drashti/weekend-setup/`,
  `/Volumes/Expansion`, `.mcp.json`, the third-party folders at `~/Desktop/Drashti/`, the AI Visibility repo.
  **Never launch PowerPoint or Keynote** (only the PowerPoint chat, prompt 05, and only after Priyansh's "go"). Keep
  anything you need later out of `/private/tmp` (use `N/logs/<you>/`).
- **Downloads and new libraries**: none without Priyansh's yes in this chat (say what, from where, its licence, its
  size). Free and open-licensed only.
- Be lean: read only what you need.

## Asking the lead
For what only the lead does (a merge, a review, anything on GitHub besides `ci-ask` and `perf-ask`): post one board
line under "Workers" AND tell Priyansh in this chat, in one sentence he can pass on.

## Report and hand-in
- `N/reports/<you>-progress.md`: one line per step (what, commit, the checks' real results, CI id and result).
- `N/reports/<you>.md`: the cause or design, the commits, every check and CI result (real numbers), measuring tables,
  open points, the owner's answers word for word, and one CHANGELOG line (plain words, for operators).
- When it is done: the board line `- <you> HH:MM: READY <branch> <sha>`. Your last message to Priyansh: the branch,
  its head sha, READY (or what is left and why), in under 10 lines. He gives it to the lead.

## Rules (the owner's, in full: every prompt carries them)
- NO PAID PRODUCTS.
- No "Co-Authored-By" line in any commit. Never force-push.
- The approver Gmail is never written into the public repo, and neither is Priyansh's other Gmail.
- A token is never pasted into any chat: Priyansh types every token.
- Never repeat a stream key, and never put mandir content into `app/` or a brief.
- Leave alone: `/Applications` and `~/Library/Application Support/Drashti`, `weekend-setup/` (except in a session's
  kit step), the AI Visibility repo, and Priyansh's browser.
- `PLAN.md` is the source of truth; don't edit it.
- Never print, copy or commit `.mcp.json`. Leave the third-party folders alone. No "ProPresenter" in the UI. Mac and
  Windows both.
- Nothing secret or real goes into `app/` or a CI log: no stream keys, device or node tokens, pairing codes, PINs,
  private keys, certificates or signing passwords; no real kirtan or scripture text, quotes, darshan pictures,
  calendars, decks or music; nothing from the mandir's library or this Mac's ProPresenter libraries; and no real
  camera pictures or sound. Placeholder text and generated media only. The one exception is the built-in default
  opening photo of Swamishri, credited to BAPS.
- Never stream to YouTube or anywhere else on the internet from a test or CI.
- Never touch the AI Visibility repo or its worktrees, test databases or processes.
- If the network drops, commit at each clean point and keep working locally; never publish from a `main` that isn't
  the release commit.
- The opening pack is private: never into `app/`, Git or GitHub.
- Leave the external drive `/Volumes/Expansion` alone, including the Satsang AI downloads there. Nothing from it goes
  into `app/`, Git, GitHub or CI.
- 15 workers at once from 23 Nov (10 Claude agents + 5 Codex); heavy runs one at a time through `/private/tmp/drashti-heavy-lock`. The lead does every
  merge, push and release.
