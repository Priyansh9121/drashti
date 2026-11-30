# Drashti: THE ONE HANDOVER (all chats and all work), Thu 26 Nov 2026 ~20:30 AEDT

The owner: "i need to stop this chats. stop and do a handover of all chats and work", then "just 1 file handover and i
will continue from there". This is that file. It joins:
- part A: the old release lead's summary and the stop state (this page);
- part B: the release lead's handover, with the takeover session's state at the stop;
- part C: lead 2's handover (every alpha.24 piece).

N = ${NOTES_ROOT}. APP = ${APP_ROOT} (branch phase1).

## A1. How to continue (pick one)

- **A new Claude chat:** say "You are the Drashti release lead and the builder lead. Read
  /Users/priyanshranpura/Desktop/Drashti/HANDOVER.md first." Its memory (MEMORY.md) points here too.
- **Codex:** paste N/vscode/codex-release-lead-a24.md for the release work. For a piece, paste its
  N/vscode/codex-a24-<piece>.md into that piece's own worktree.
- **Every agent, every commit:** the owner's git identity only (never --author, never "Codex"), no Co-Authored-By line.

## A2. The stop (what was stopped, and what still runs by itself)

- **Stopped:** three Claude chats.
  - The old release lead (session c779fdb9): this file's writer.
  - Lead 2, "Drashti lead 2: next-release work and agents", session local_ca832604-…: it stopped its own builder agents
    first.
  - The takeover release lead, session local_7704cd8f-…, which ran only ~20 minutes: part B §7 says what it did.
- **The old release lead's agents, stopped:**
  - **Cleanup** (N/wt/rel-cleanup, branch s59-a24-cleanup, head 7c5ca9486; worktree clean):
    - 2 commits: 22 unused phone files moved to Drashti/removed-from-app/, and a docs/design.md line.
    - Its whole-suite checks PASSED (unit exit 0, build exit 0; log N/logs/rel-cleanup/checks-cleanup-whole.log).
    - Report N/reports/a24-cleanup.md; it may predate the last commit, so re-read git log.
    - Next: one Windows ci-ask, then merge like any piece.
  - **Relay plan** (alpha.25, the owner's "Yes, plan it"): stopped before writing N/reports/a25-relay-plan.md. Nothing
    written. Restart it after alpha.24 if wanted. The design is in part B and N/lead-plan.md 26 Nov 19:5x.
  - **Repo tidy:** DONE before the stop. Branch s59-a24-repotidy 1e6db3733, checks ALL CLEAN, NOT merged yet. Report
    N/reports/a24-repotidy.md.
    - Its GitHub settings are ALREADY APPLIED by the takeover lead: the description, website, 10 topics, `enhancement`
      renamed to `feature`, and 16 new labels. Private vulnerability reporting is ENABLED.
    - Don't re-run the gh steps: the labels exist now.
- **The owner's later answers (to the takeover lead):** SECURITY.md YES; README's long sections into docs/ YES;
  QCF-2 "Leave it out".
- **Takeover lead:** no merges, so phase1 = 09d34203a. Merge intelfix from GitHub's rewritten 0f3184d05 (the local
  branch is old history). **Its Intel proof, performance.yml run 45776746003, FAILED and is unread: read its log first;
  do NOT merge intelfix until the failure is understood.** Its round-2 tidy agent was stopped and left nothing (brief
  in N/reports/takeover-release-lead-state-2026-11-26.md). No merges, pushes or deletions: phase1 = origin = 09d34203a.
  Full state: part B §7 below.
- **Still running by itself, harmless:**
  - the local dispatchers (perf-dispatch and ci-dispatch, python processes ~57733/57734). They take CI and perf asks from
    the agents; with none coming, they idle.
  - CI runs already on GitHub (ids in part C), which finish by themselves. Their results land in N/ci/results/ only
    while ci-dispatch runs.
- **QCF-2:** the owner's one Mac perf pair is DONE (tables N/reports/measure-pair-a24-capfast-macos-qcf2.md). Lead 2's
  verdict: streaming worse in 14 of 16, so the Route C helper's utility QoS is OUT of alpha.24, with no second pair.

## A3. The aim

- alpha.24 PUBLISHED BEFORE **12:00 SUN 29 NOV**, with "no bugs": bug hunt, repository cleaning and repo-page tidy
  included.
- Freeze Sat 20:00. Gate 1 Sat ~22:00.
- Any failed or flaky gate check means no publish: fix, then rerun in full.

---

# PART B: the release lead's handover

# Release lead handover, Thu 26 Nov 2026 ~20:00 AEDT (for whichever agent takes over: Claude or Codex)

The owner is close to his usage limit and asked for "a handover for different agents to take over". This file is
everything the release lead was doing, with the exact next steps. N = ${NOTES_ROOT}.
APP = ${APP_ROOT} (branch phase1). The dated log of every step is N/lead-plan.md (read its
last 60 lines first). Lead 2 (all alpha.24 building and its agents) writes its own handover: N/reports/handover-lead2-2026-11-26.md.

## 1. Where things stand

- **alpha.23 is PUBLISHED** (17:57 Thu 26 Nov). v1.0.0-alpha.23 is the Latest release on GitHub. Release run 45769115366.
  - kit-check passed; the setup-weekend kit is swapped (printout 49 pages); PLAN.md is edited (backup
    /Users/priyanshranpura/Desktop/Drashti/assister/PLAN.before-alpha23.md).
- **GitHub history REWRITTEN and FORCE-PUSHED** (18:1x-18:3x, the owner's go "Yes, force-push after 23").
  - main = phase1 = v1.0.0-alpha.23 = **09d34203a** (the same tree as the old 46d1b5399).
  - Tags alpha.16-23 and caption-packs moved. The 27 work branches were rewritten too.
  - Only the owner's identity is left, and 0 co-author lines.
  - Backups: /Users/priyanshranpura/Desktop/Drashti/history-rewrite-2026-11-22/github-before.bundle (all of GitHub's refs
    before the push) and app-before.bundle. The branches' copy is in history-rewrite-branches-2026-11-26/.
  - Keep both folders until after alpha.24 is published: they restore anything deleted.
  - The old unpushed 22 Nov attempt is renamed history-rewrite-2026-11-22.unpushed-22nov.
- **NEVER merge or push a branch made before the rewrite** (anything whose history has the old 46d1b5399 or earlier
  old shas). prepush and release-commit refuse a non-owner identity.

## 2. alpha.24: the owner's aim and schedule

- **PUBLISH BEFORE 12:00 SUN 29 NOV**, with "no bugs" (his words: "get all features build, bug hunt, repository cleaning,
  github organisation, etc, all needs to be done by sunday 12:00PM").
- **Schedule:**
  - Lead 2's pieces READY by **Sat 08:00**.
  - **Bug hunt** on the merged phase1, Sat 08:00-18:00.
  - **FREEZE Sat 20:00.**
  - **Gate 1 Sat ~22:00**, leaving room for gates 2 and 3 before Sun 12:00.
- **Rule 2:** any failed or flaky check in the gate means no publish: fix, then rerun in full. A re-run without a fix
  needs the owner's own yes. Read every job's log for "flaky" and "Retry #" before publishing (the 26 Nov method: `gh run
  view --job <id> --log`, then grep the counts).
- **Pieces, and how they arrive:** lead 2 sends READY lines one at a time. READY means rebuilt on 09d34203a, Windows +
  Mac green, and review MERGE.
  - The merge order: intelfix first; then capjoin (s59-cap-capjoin: caplang1 + capui/captrans/captime + capclean + capfast,
    joined, as ONE piece); then pippreview (only after pipjoin; on the screenrec x pippreview conflict in PipDialog.tsx,
    take pippreview's side and add platform={platform}); then diagname, crashstream, quitrace, screenrec, chatpop, flowdrop,
    wallblack3, cuelive, firstwipe (only if its 3 Mac pairs pass); and signing only if the owner's secrets + the dry-run
    proof are green by the freeze.
  - **For each READY:**
    1. In APP on phase1: `git merge --no-ff <branch> -m "Merge <branch> <sha> (...)"`.
    2. `N/bin/merge-checks <name>`: typechecks, eslint, prettier, the whole unit suite and a build. It must be ALL CLEAN.
    3. Check identity: `git log --format='%an <%ae>%n%cn <%ce>' 09d34203a..HEAD | sort -u` must show the owner only.
- **Release steps** (the alpha.23 ones, which worked):
  1. **Version commit:** package.json 1.0.0-alpha.24; the version lines in docs/admin-guide.md, docs/api.md,
     docs/parallel-run.md and docs/setup-day.md; and the CHANGELOG heading "## 1.0.0-alpha.24 (<push day>)" with one
     line per merged piece (scripts/release-notes.mjs: max 4,000 characters; the tests books-words.test.ts and
     update/release-notes.test.ts read it). Copy alpha.23's version commit (git log --grep "Set the release version").
  2. `RELEASE_VER=1.0.0-alpha.24 N/bin/release-commit "<words>"`. It refuses if the CHANGELOG heading isn't dated today:
     re-date it in its own commit if the push slips past midnight. It runs prepush and prints the push.
  3. `git -C APP push origin phase1`. The push itself is the gate (ci.yml, ~2h15m).
  4. Watch it: `N/bin/gate-watch <run id> 1` (run in the background).
  5. Green with 0 flaky: `N/bin/publish.sh <full sha>`, then gate-watch the Release run (~20 min).
  6. `N/bin/kit-check.sh v1.0.0-alpha.24 2>&1 | tee N/release/logs/kit-check-a24.log`.
  7. Then the kit and PLAN. kit-swap-a23.sh / plan-edit-a23.py / printout-a23 have to be copied to a24, as the 26 Nov
     agent did: read its report in this log, 17:4x.
  8. Memory and the log.
- **release-commit's BASE** now reads the v1.0.0-alpha.19 tag (fixed 26 Nov; it was the old sha).

## 3. Owner decisions for alpha.24 (all in N/questions.md)

- QCF-5 = D: Noisy hall keeps the 700 ms final.
- QA24-DIAG-2 = A: names of 5 or more letters are blanked inside other words.
- QA24-FIRSTWIPE-1 = A: 3 Mac perf pairs once a fix with a named cause is Windows-green; the bar is 60 ms or less in 2 of 3.
- WALLBLACK-2 = A: the wallpaper shows behind an unswapped PiP box.
- QA24-CHATPOP-1, his ask: a chat pop-up in the operator window, above the bottom LayerBar and centred. The lead's
  defaults: ~10 s, "and N more", × to dismiss, a click opens Chat, no focus taken, no sound, both modes.
- QA24-FLOWDROP-1, his ask: drag a PDF onto the Sabha flow panel; it confirms before replacing.
- capclean ships with the 20 list entries he hasn't checked yet: his check can drop some later.
- QA24-SIGN-1: release-dry-run is ALREADY protected (ruleset 28132756 now names main, phase1 and release-dry-run). His
  steps are in N/reports/a24-sign-steps.md. He sends only "signing secrets added". Part 2 is lead 2's a24-signing.
- Codex is allowed ("we can use codex as well"). EVERY Codex commit must be the owner's identity (git config user.name
  and user.email: never --author, never "Codex"), with no Co-Authored-By line.

## 4. Running when this was written (check each; restart if a limit or network drop killed it)

- **QCF-2, the owner's one Mac perf pair:**
  - Run as `MEASURE_PAIR_CAPTIONS=alongside:rc-gu,rc-hi N/bin/measure-pair2 a24-capfast-macos-qcf2 fd542f790
    macos false ef87f1c4c` (t = Route C helper at utility QoS, p = the base).
  - Tables in N/reports/measure-pair-a24-capfast-macos-qcf2.md when done. Send them to lead 2.
  - If it died: `pgrep -f measure-pair2`, then run it again (it deletes its own scratch branches s59-lead-mpair-a24-*).
- **Cleanup agent:** worktree N/wt/rel-cleanup, branch s59-a24-cleanup. It moves unused files to
  /Users/priyanshranpura/Desktop/Drashti/removed-from-app/. Report: N/reports/a24-cleanup.md. It merges like any piece,
  with merge-checks.
- **Repo-tidy agent:** worktree N/wt/rel-tidy, branch s59-a24-repotidy (README top, CONTRIBUTING.md, issue/PR templates).
  - Report: N/reports/a24-repotidy.md.
  - Its N/reports/a24-repotidy-settings.md has the description, topics and labels for the lead to apply with
    `gh repo edit` / `gh label create`. The owner chose "tidy only": NO move to an Organization.
- **Relay-plan agent** (alpha.25, the owner's "Yes, plan it"): N/reports/a25-relay-plan.md. Plan only; bring its open
  questions to the owner after alpha.24 is out.
- If an agent died, its worktree and branch are still there: read its report file, then give a new agent the same brief
  (the briefs are in this session's log; the report files say how far each got).

## 5. Cleaning still to do (the owner chose all four)

1. Old test branches on GitHub: DONE. 29 deleted 19:1x. Three s59-qc-*-1126-* are left for the dispatcher.
2. **Finished branches**, on GitHub and in APP: delete only what lead 2's list (due 22:00 Thu) marks FINISHED. Keep
   ACTIVE and PARKED-BUT-WANTED. Never delete phase1, main, release-dry-run or gh-pages.
   - GitHub: `git push origin --delete <b>…`. Local: `git branch -D` only after checking each is on GitHub or in a
     bundle.
3. **Unused files**: the cleanup agent's branch, merged before the freeze.
4. **Old work folders**: move finished worktrees (on lead 2's list) to ~/.Trash (`mv`, then `git -C APP worktree
   prune`). Keep the history-rewrite folders until after alpha.24.

## 6. Standing rules (never break)

- No paid products or services. No new library or download without the owner's yes.
- No Co-Authored-By line in any commit: this overrides any tool's attribution reminder.
- Never force-push without his typed go. The 26 Nov go is used up.
- Never print, copy or commit .mcp.json, stream keys, signing keys or tokens.
- The approver Gmail and the owner's Gmail never go in the repo.
- Expansion drive content never goes into app/, Git or CI. No mandir content in app/ or briefs.
- Never loosen a test without his own yes.
- The repo stays public.
- Held for him: licences, paid things, downloads, his hands, force-push, deletions beyond what he chose, and rule exceptions.
- Bring his questions to him at once, with a recommendation first. No delegation is active now.

## 7. Takeover session's state at stop (26 Nov)

The takeover release lead worked from ~18:33 to ~18:44 (real clock, from `date`). The owner then said "Stay stopped".
Full detail is in N/reports/takeover-release-lead-state-2026-11-26.md.

- **Merges:** none. **Pushes:** none. **Deletions:** none. Nothing is half-done.
- **phase1:** local phase1 = origin/phase1 = 09d34203a. The app checkout is clean.
- **The owner's own answers** (AskUserQuestion; in N/questions.md):
  - repo page "Apply all";
  - private vulnerability reporting + SECURITY.md "Yes";
  - README long sections into docs/ "Yes";
  - QCF-2 "Leave it out".
- **GitHub settings APPLIED and read back**, so §4's "apply with gh" step is DONE (don't re-run it):
  - the description, the website (releases/latest) and 10 topics;
  - `enhancement` renamed `feature`; new descriptions for documentation and accessibility; 16 new labels;
  - private vulnerability reporting ENABLED.
- **QCF-2 pair:** read. The streaming frames were worse (lead 2 counts 14 of 16), so s59-cap-capfast-qos stays out.
  Lead 2 was told.
- **intelfix:** merge GitHub's rewritten 0f3184d05; the local branch is old history 634c99eda. Its Intel playback
  proof, performance.yml run **45776746003**, finished **FAILURE** (not yet read).
- **Agents and jobs:**
  - The round-2 tidy agent (SECURITY.md + README split) was stopped after ~5 minutes. It left nothing: N/wt/rel-tidy
    is clean at 1e6db3733.
  - Both watchers were stopped.
  - Nothing of this session runs.
- **Next:**
  1. Read 45776746003's failure (`gh run view 45776746003 --log-failed`); intelfix doesn't merge until its proof is
     green.
  2. Re-give the round-2 tidy brief (in the state file).
  3. Merge intelfix, then repotidy and cleanup, each with merge-checks and the identity check.
  4. Take lead 2's READY lines in order.
  5. Clean nothing outside ACTIVE until N/reports/a24-inventory.md has landed and been checked.


---

# PART C: lead 2's handover (every alpha.24 piece)

# Lead 2's handover, Thu 26 Nov 2026 ~18:4x (alpha.24)

This is for a fresh Claude session or a Codex agent taking over lead 2's work. The release lead's handover is
N/reports/handover-release-lead-2026-11-26.md; read it too. It owns releases, merges into phase1, pushes, N/bin and
N/release.

N = ${NOTES_ROOT}. The app repo is ${APP_ROOT}
(its checkout is the release lead's: never change it, never switch its branch).

## 0. The rules (read before anything)

- **The builders' common rules:** N/a21/a24-common.md. It names N/a21/a23-night-common.md, N/vscode/common.md and
  N/a21/agents-common.md.
- **Commits:**
  - Commit ONLY as the configured git user (`git config user.name` / `user.email` in app/: the owner).
  - Never use `--author`. Never commit as "Codex". No "Co-Authored-By" line. The CI dispatcher refuses any of these,
    and the release lead checks every commit's identity before a merge.
- **Pushing and merging:** no push, and no merge into phase1, main or release-dry-run. No tags. The release lead
  pushes and merges.
- **Never:**
  - paid products, new downloads or libraries;
  - printing or committing .mcp.json, a token or a stream key;
  - opening N/private/ (the bad-word list in plain text: never quote a listed word; tests use placeholder words);
  - putting anything from the Expansion drive into app/ or Git;
  - real names, recordings or mandir content in app/.
- **Tests:** red first; never loosen a test. ZERO FLAKY: a flaky test is a bug to fix, never a re-run.
- **Runs:** no perf, soak, LOUD or picture runs unless the owner asks. His one allowed set is firstwipe's 3 pairs (§3).
- **Held for the owner:** licences, paid things, downloads, force-push, permanent deletions, loosening a test verdict,
  things needing his hands. Bring them through the release lead with a recommendation first.
- **Mac CI:** at most 2 of lead 2's Mac asks at once. The release lead's perf pairs count against those 2.
- **The operator window:** any branch that changes an operator-window section, panel, toggle, status line, popup or
  dialog includes tests/e2e/live-sections.spec.ts, operator-fit.spec.ts and a11y-keyboard.spec.ts in its Windows AND
  Mac asks.

## 1. The date and what READY means

- alpha.24 is **PUBLISHED BEFORE 12:00 SUN 29 NOV** (the owner: "get all features build, bug hunt, repository
  cleaning, github organisation… by sunday 12:00PM"; "there should be no bugs").
- **Every piece READY by SAT 28 NOV 08:00.** READY = it contains phase1 09d34203a, Windows AND Mac green (0 failed,
  0 flaky), review MERGE.
- Send READY lines to the release lead ONE AT A TIME, as each gets ready. It runs merge-checks (the whole suite plus a
  build) and an identity check on each.
- Then: bug hunt Sat 08:00-18:00 on the merged phase1; FREEZE (last READY) Sat 20:00; gate 1 Sat ~22:00, with room for
  two more before Sun 12:00.
- **The history was rewritten on 26 Nov:** main = phase1 = v1.0.0-alpha.23 = **09d34203a**. Never use 46d1b5399 or
  older shas. My rebuild tool (for the record):
  /private/tmp/claude-503/-Users-priyanshranpura-Desktop-Drashti/7602bf5a-eace-4c57-8446-9d641775b0ea/scratchpad/map-rebuild.py
  (the scratchpad may be cleared). Backups of every rebuilt branch are refs/backup/<branch>-before-map; keep them until
  alpha.24 publishes.

## 2. CI: how

- **A Windows ask,** from the piece's worktree:
  `HEAVY_ROLE=worker HEAVY_WHO=<who> N/bin/ci-ask <specs> unit=<file> … os=windows repeat=1`.
  - who must match a22-* or cap-*, and the branch s59-a22-* or s59-cap-* (the dispatcher refuses others).
  - The result goes to N/ci/results/<id>.txt.
- **Counts** come from `gh api --allow-escape-sequences repos/Priyansh9121/drashti/actions/jobs/<job id>/logs`, grepping
  " passed", " failed", " flaky" and "Tests ". Get the job id with
  `gh run view <run id> --json jobs -q '.jobs[] | select(.name|test("macos|windows")) | .databaseId'`.
- **Withdraw an ask:** `HEAVY_WHO=<who> N/bin/ci-withdraw <id>`.
- **Mac lanes:** lead 2 ran two background lanes with `scratchpad/macq4.sh <queue> <A|B> [running result file]`.
  - The queue files are scratchpad/macqA4.txt and macqB4.txt, one line each: `worktree|who|specs and unit=…`. Append
    lines to add work; a line `END` ends a lane.
  - Stop a lane with `touch N/ci/lead2-mac-stop-A` (or -B); an ask already on CI keeps running.
  - IF THE LANES ARE GONE (session ended): send each Mac ask by hand with the same ci-ask line and `os=macos`, two at
    a time.
- **Shell:** zsh doesn't word-split $VAR; use `bash -c '…'`.

## 3a. STOPPED: the exact state at ~18:50 Thu 26 Nov (the owner: "stop and do a handover of all chats and work")

All of lead 2's agents and both Mac lanes are STOPPED. The stop files N/ci/lead2-mac-stop-A and -B are set. Nothing new
was started.
- Uncommitted files were LEFT as they are: unfinished and unchecked.
- A worktree with uncommitted files must be taken over by ONE agent only. It reads `git diff` and `git diff --cached`,
  continues, checks and commits.
- Nothing was pushed or merged by lead 2 after the release lead's 18:3x pushes.

| Piece | Worktree (N/wt/…) / branch | Head (committed) | Uncommitted (left as is) | Last step done | Next step | Codex prompt |
|---|---|---|---|---|---|---|
| CAPTIONS join | a24-capjoin / s59-cap-capjoin | **b774f3d54** | none | ALL the join work committed: 4 merges (J2 in the capclean merge), J1 33f1e3231 + 2b5e31dd0, J3 341857176 + d8cc82cd0, join test 5ea989dda (early final + words left out + translation together), the admin-guide sentence b774f3d54 | Local checks (typecheck, lint, prettier, unicode-check, the speech/translation/db/shared/captions/render unit folders); then the Windows ask (who cap-capjoin; spec list in the prompt); then Mac; a short review of the join commits; READY | vscode/codex-a24-capjoin.md (skip to CHECKS) |
| PiP dissolve | a22-pippreview / s59-a22-pippreview | **4b3c6436a** (the dissolve's RED test committed) | `M docs/design.md`, `M src/renderer/src/render/Scene.tsx` (the dissolve fix in progress: drawing nothing-up inside the background's MainSlot) | step 2 (LIVE rule 590189d78), step 3 red 4b3c6436a | Finish the Scene fix and docs, make the red green, run the render/operator units, Windows (list in prompt), Mac, short re-review, READY | vscode/codex-a24-pipjoin.md |
| Signing part 2 | a22-signing / s59-a22-signing | **ab895e231** (red) | `M scripts/signing-plan.mjs` (the fix for ab895e231's red, in progress) | 932adc78d red + ea5ad017f fix (the DR check in verify-signing); 5dd130283 (signing choice moved into scripts/signing-plan.mjs, unchanged, with tests); ab895e231 red (MAC_SIGN_KEYCHAIN = sign as "Drashti Code Signing") | Finish signing-plan.mjs; then release.yml: build-mac job with `environment: release`, ref check before key import, temp keychain, the check-workflows rules (design in N/reports/a24-signing-progress.md); local checks; one ci-ask; then the release lead's dry run. Ships only if the owner's secrets + dry run are green by Sat 20:00 | none: brief in this file's §3 row + progress file |
| CHATPOP | a22-chatpop / s59-a22-chatpop | 09d34203a (no commits) | staged NEW: `src/renderer/src/chat/ChatPop.tsx`, `chat-pop.ts`, `chat-pop.test.ts` (the first draft; was reading ChatSection.tsx to wire it) | logic and component drafted, unchecked | Check the draft, red first (commit the test red, then the logic), wire into the operator window above the LayerBar, the e2e spec, Windows, review, Mac | vscode/codex-a24-chatpop.md |
| FLOWDROP | a22-flowdrop / s59-a22-flowdrop | 09d34203a (no commits) | staged: NEW `src/main/sabha-flow/dropped-pdf.ts` + test, `src/shared/sabha-flow-drop.ts` + test, `src/renderer/src/sabha-flow/flow-store-drop.test.ts`, `tests/e2e/sabha-flow-drop.spec.ts`; MODIFIED `src/renderer/src/sabha-flow/flow-store.ts` (staged and more unstaged), `src/shared/bridge.ts`, `src/shared/ipc.ts` | drafted the main, shared and store parts and the spec; was writing the store's red test | Split into red-then-fix commits (tests first, run them red), finish the panel's drop zone, Windows, review, Mac | vscode/codex-a24-flowdrop.md |
| WALLBLACK-3 | a22-wallblack3 / s59-a22-wallblack3 | **c4105b8a5** (item 1's red) | `M src/main/import/media-store.ts`, `M src/main/import/relink.ts` (item 1's fix in progress) | item 1 red | Finish item 1's fix (Find… right after Delete…), then items 2-7, Windows, review, Mac | vscode/codex-a24-wallblack3.md |
| CUELIVE | a22-cuelive / s59-a22-cuelive | 1bc46cac2 (phase1 merged) | none | step 1 (merge); was starting to read the probe data | Steps 2-3 (the three suspects, fixes red first; item 4 the owner's) | vscode/codex-a24-cuelive.md |
| FIRSTWIPE | a22-firstwipe / s59-a22-firstwipe | d58fe323a (does NOT contain phase1 yet) | none | analysis had just begun; no report written | Write N/reports/a24-firstwipe.md (cause + fix design), merge phase1, a Windows ask, then the owner's 3 Mac pairs through the release lead | none (brief: §3 row) |
| QUITRACE review | a22-quitrace (read only) | 930e198e6 | none | the reviewer was stopped before writing; no review file | Run a fresh review (the key question: a REFUSED quit must not leave the manager "quitting" forever, so screens can reopen); then Mac (spec list: §3 row / N/reports/a24-quitrace.md) | none |
| Inventory (A/B/C) | read only | n/a | none | stopped before writing N/reports/a24-inventory.md | Re-run the read-only inventory (its brief: this file §7 lists what is known) | none |
| diagname | a22-diagname / s59-a22-diagname | d39007287 | none | Windows green, round 4 done | Mac ask: tests/e2e/diagnostics.spec.ts report-problem.spec.ts crash-files.spec.ts + unit=src/main/library-redaction.test.ts, src/main/diagnostics.test.ts, src/main/report/report-files.test.ts, src/main/log-commands.test.ts; then READY | none needed |
| screenrec | a22-screenrec / s59-a22-screenrec | 6ed4e1781 | none | phase1 merged; Windows 2163 running | Read 2163; Mac ask (show-a-window, guides, live-sections, operator-fit, a11y-keyboard + unit=src/renderer/src/live-window/screen-recording-notice.test.ts, src/main/screen-recording-guide.test.ts); READY | none needed |
| crashstream | a22-crashstream / s59-a22-crashstream | 6be135614 | none | phase1 merged; Windows 2150 + Mac 5577 running | Read both; READY | none needed |
| capclean, capfast, caplang1, captrans, capui, captime | cap-* | (§3) | none | inside capjoin | Nothing (capjoin is the piece) | none |

**CI still running on GitHub (left alone):**
- cap-captrans-1126-181816-93251, Mac, run 45774354601: the captions-translated, captions, captions-ai,
  captions-coordinator, indic-captions, caption-words, video-captions, caption-ai-chain, live-sections, operator-fit and
  a11y-keyboard specs, plus 14 caption unit files. For information only: captrans is inside capjoin.
- a22-crashstream-1126-182733-5577, Mac, run 45775478367: captions and updates specs, plus 5 speech/update unit files.
- a22-crashstream-1126-182532-2150, Windows, run 45775241948: the same specs and units.
- a22-screenrec-1126-182532-2163, Windows, run 45775271092: show-a-window, guides, live-sections, operator-fit and
  a11y-keyboard, plus 2 unit files.

Read each one's result from N/ci/results/<id>.txt (counts from the job log, §2). No other lead-2 ask is queued. The
rel-cleanup-* ask in the queue is the release lead's.

## 3. Every active piece (as of ~18:40 Thu)

Shas are the heads at 18:40. Builders were still committing; read `git -C N/wt/<w> log -3` for the newest.

| Piece | Branch / worktree (N/wt/…) | Head | Status | Brief / report | Next step |
|---|---|---|---|---|---|
| CAPTIONS (CAPLANG-1, CAPLANG-2 + spoken times, CAPCLEAN-1, CAPFAST-1 QCF-1/QCF-5 D) as ONE piece | s59-cap-capjoin / a24-capjoin | d8cc82cd0 (building) | All 4 merges in (J2 done, settings.md + admin-guide resolved); J1 red 33f1e3231, fix in progress; J3 next | progress N/reports/a24-capjoin-progress.md; join notes in N/reports/alpha23-plan.md ("JOIN NOTE" lines) | Finish J1, J3 (red first); Windows ask (who cap-capjoin; the spec list is in the agent's brief: the captions specs + live-sections, operator-fit, a11y-keyboard, guides, manual); then Mac; then READY |
| caplang1 (inside capjoin) | s59-cap-caplang1 / cap-caplang1 | 7d20bb77b | Windows green, **Mac green 50743** (e2e 35/0/0, unit 17/17), review MERGE | N/reports/a24-caplang1*.md | Nothing; merged via capjoin |
| captrans + captime (inside capui, in capjoin) | s59-cap-captrans / cap-captrans | 13f065538 | Windows green; **Mac 93251 RUNNING** (run 45774354601) | a24-captrans*.md, a24-captime.md | Read the Mac result (information for capjoin) |
| capui (inside capjoin) | s59-cap-capui / cap-capui | 004f00562 | Windows green, **Mac green 50748** (e2e 41/0/0, unit 17/17), review MERGE | a24-capui*.md | Nothing |
| capclean (inside capjoin) | s59-cap-capclean / cap-capclean | 032e9169c | Windows green, review round 3 MERGE; Mac queued in lane A | a24-capclean.md, a24-review-capclean.md | Mac (information); ships AS BUILT (the owner's check of the 20 flagged entries is a later one-line change, not blocking) |
| capfast (inside capjoin) | s59-cap-capfast / cap-capfast | 902bb9c5f | Windows green, review round 2 MERGE | a24-capfast.md §8c | Nothing more needed (capjoin covers it) |
| QCF-2 (caption helper at utility QoS on a Mac) | t = s59-cap-capfast-qos fd542f790, p = s59-cap-capfast-macpair ef87f1c4c | | **OUT of alpha.24.** The owner's one Mac pair (runs 45773493063 / 45773523462; N/reports/measure-pair-a24-capfast-macos-qcf2.md): "the show's frames no worse" NOT met. Streaming is worse for t in 14 of 16 paired cases (p95 +12 to +33 ms on shapes, Random Bars, 4:3) | a24-capfast.md §8 | Nothing. The Mac helper stays at background QoS (as today). A second pair would need the owner's own yes, and both leads recommend against it. Mac captions are about 0.66 s after the speaker stops (QCF-1), against about 0.38 s with QCF-2 |
| PIPPREVIEW-1 + WALLBLACK-2 A + Swap dissolve | s59-a22-pippreview / a22-pippreview | 590189d78 (building) | Old part review round 2 MERGE; phase1 merged, LIVE missing-line rule done (590189d78); the **dissolve (step 3) in progress**: a MUST for alpha.24 (else Swap cuts the wallpaper to black: the owner's "never black") | a24-pippreview.md, a24-review-pippreview.md R5/R6, progress a24-pipjoin-progress.md | Dissolve red first + held-clock frames test; Windows (spec list in progress file / brief); Mac; a short re-review of the new steps; READY |
| SCREENREC-1 (the box's words + admin guide) | s59-a22-screenrec / a22-screenrec | 6ed4e1781 (phase1 merged by lead 2) | Review MERGE (a24-review-screenrec.md); **Windows 2163 RUNNING** (run 45775271092); Mac queued lane B | a24-screenrec.md | Mac; READY (signing stacked on it, may be left out) |
| SIGN-1 part 2 (release.yml self-signed Mac identity) | s59-a22-signing / a22-signing | 932adc78d (building) | Design: the Mac build becomes its own job `build-mac` with `environment: release`; ref check; temp keychain; DR check in verify-signing.mjs; check-workflows rules | progress a24-signing-progress.md; design N/reports/a24-screenrec-signing.md; the owner's steps a24-sign-steps.md (the release lead's, read only) | Build, local checks, Ubuntu unit via ci-ask; then the release lead's Release dry run. Ships ONLY if the owner's environment secrets are added AND the dry run is green by Sat 20:00; else alpha.25 |
| DIAG-1/DIAG-2 (name redaction) | s59-a22-diagname / a22-diagname | d39007287 | Windows green 62916 (e2e 8/0/0, Ubuntu unit 8,949), review round 4 done (R4-1, R4-2 in); Mac queued lane A | a24-diagcrash.md | Mac; READY |
| CRASH-1 (ReadableStream closed) | s59-a22-crashstream / a22-crashstream | 6be135614 (phase1 merged by lead 2) | Review MERGE; **Windows 2150 RUNNING** (run 45775241948); **Mac 5577 RUNNING** (run 45775478367) | a24-diagcrash.md | READY when both green |
| QUITRACE-1 (app never exits after a quit) | s59-a22-quitrace / a22-quitrace | 930e198e6 | Windows green 48921 repeat 3 (e2e 168/0/0); **review running** (a24-review-quitrace, read only); Mac queued lane A | a24-quitrace.md; review will be N/reports/a24-review-quitrace.md | Read the review (key question: a REFUSED quit must not leave screens unable to reopen); fix MUSTs red first; Mac; READY |
| CHATPOP-1 (chat popup, the owner's new ask) | s59-a22-chatpop / a22-chatpop | 09d34203a (just started) | Building | brief = the release lead's defaults (below); progress a24-chatpop-progress.md | Build, Windows (incl. live-sections, operator-fit, a11y-keyboard), review, Mac, READY. Codex prompt: N/vscode/codex-a24-chatpop.md |
| FLOWDROP-1 (PDF drop on Sabha flow) | s59-a22-flowdrop / a22-flowdrop | 09d34203a (just started) | Building (found SabhaFlowPanel.tsx, flow-store chooseFlow, Main's flow:choose, playlists/drag.ts) | progress a24-flowdrop-progress.md | Same path. Codex prompt: N/vscode/codex-a24-flowdrop.md |
| WALLBLACK-3 (7 follow-ups) | s59-a22-wallblack3 / a22-wallblack3 | 09d34203a (just started) | Building | items in alpha23-plan.md "QA24-WALLBLACK-3"; a24-review-wallblack.md | Same path. Changes only LIVE's F12 WORDS (pipjoin owns that line's gate). Codex prompt: N/vscode/codex-a24-wallblack3.md |
| CUELIVE-1 (LIVE's late starts) | s59-a22-cuelive / a22-cuelive (probes a22-cuelive-probe-base 88e7e2eda, -fix 6e62a232d) | 1bc46cac2 (phase1 merged) | Investigating the 3 suspects (a23-cuelive.md §6) | a22-cuelive.md, a22-review-cuelive.md, a23-cuelive.md, gate5-cue-flakes.md | Fix the real causes red first; Windows repeat 3; Mac proof = the cue specs at repeat=5 on the Mac (lead 2 sends); item 4 (how the spec reads LIVE's start) is the owner's only. Codex prompt: N/vscode/codex-a24-cuelive.md |
| FIRSTWIPE (Cue's first-wipe stall) | s59-a22-firstwipe / a22-firstwipe | d58fe323a | Analysis only, no CI (a24-firstwipe) | a22-firstwipe.md, questions.md "FIRSTWIPE" | The owner's QA24-FIRSTWIPE-1 = A: once a fix with a NAMED cause is Windows-green, 3 Mac perf pairs through the release lead's perf-ask (bar: head <= 60 ms in 2 of 3, base > 60 ms in 2 of 3); a miss = out of alpha.24. Merge phase1 first |

**Agents running at handover** (Claude subagents of lead 2's session; if that session is gone, they are gone too):
capjoin, pipjoin, signing, chatpop, flowdrop, wallblack3, cuelive, firstwipe, review-quitrace, and inventory (the A/B/C
lists, read only, writing N/reports/a24-inventory.md).
- Each writes N/reports/a24-<name>-progress.md.
- A new lead restarts any unfinished one from its progress file plus this table.
- Their worktrees are clean between commits. Check `git status` before taking one over.

### Defaults for the owner's two new asks (the release lead's; he can change them)

- **QA24-CHATPOP-1** (his words: "if a chat comes, it should pop up in drashti app in desktop, that there is a chat
  from this person saying this … abvove clear all, slide, background, audio, messages, ticker, but in middle screen so
  its viewable"):
  - OPERATOR WINDOW ONLY, never the hall, stage, phones' screens or stream.
  - Just above the LayerBar (operator/LayerBar.tsx), centred.
  - "Chat from <name>: <message>", 2 lines with "…".
  - About 10 s, then it fades. A newer one replaces it; "and N more"; × dismisses; a click opens Chat.
  - Never takes focus. No sound.
  - Pro and Simple. Polite to screen readers. Not for the operator's own messages. No fade under reduced motion.
- **QA24-FLOWDROP-1** ("also in sabha flow, pdf can be drag and drop"):
  - A dropped PDF on the Sabha flow panel = Choose…, by the same path.
  - Anything else is refused in words.
  - With a flow loaded, it asks "Replace the running order?" first.
  - Several files: only one PDF is taken, and it says so.

## 4. Merge order (agreed with the release lead)

1. intelfix (the release lead's)
2. wallblack follow-ups (s59-a22-wallblack3, when READY)
3. **s59-cap-capjoin** (all captions as ONE piece; NOT the five separately)
4. pippreview, only after the dissolve. At the screenrec × pippreview conflict in PipDialog.tsx, take pippreview's
   side and add `platform={platform}` to its `<WindowChoice/>`.
5. diagname
6. crashstream
7. quitrace
8. screenrec
9. signing, if its conditions hold
10. then chatpop, flowdrop, cuelive and firstwipe as each gets READY
11. (QCF-2 qos: OUT; its pair was not green)

## 5. The owner's decisions in force (all in N/questions.md, newest at its end)

- **Captions:**
  - QA24-CAPLANG-1 "Show in Gujarati letters (Recommended)", "Leave it out (Recommended)".
  - QA24-CAPLANG-2 all A.
  - CAPCLEAN "Yes, clean them too" (YouTube caption files too), "List each form" (no ending matching), "Yes, we'll check
    them" (his 20 flagged entries: pending, not blocking).
  - QCF-1 "Yes, show at once"; QCF-2 "Yes, after one check" (the one Mac pair); QCF-3 keep 700; QCF-4 keep 1.5 s;
    QCF-5 D.
- **Signing:** QA24-SIGN-1 "Yes, set it up" (A).
- **Wallpaper and PiP:** QA24-WALLBLACK-2 A (`!up?.swapped`).
- **Diagnostics:** QA24-DIAG-2 "Hide long names inside words (Recommended)".
- **Phones:** QA23-PHONE-2 "Keep the deck as made"; QA23-PHONE-3 "Yes, take them out".
- **Perf:** QA24-FIRSTWIPE-1 A "Allow 3 runs (Recommended)".
- **For alpha.25, nothing to build now:** a relay for phones on other Wi-Fi networks.
- **The owner's hands, pending:**
  - the 20 flagged bad-word entries (N/reports/a24-review-capclean.md §2; words only in N/private/);
  - the signing certificate and the two environment secrets (N/reports/a24-sign-steps.md);
  - the spoken-times reader check (N/reports/a24-captime.md §3);
  - the real-hardware camera check.

## 6. Open follow-ups not yet in a branch (alpha.24 if time, else alpha.25)

All listed in N/reports/alpha23-plan.md under "After alpha.23":
- QA24-PHONE-A/B/C, QA24-CHAT-1, QA24-ROWDEL-2, QA24-UNDOLINE-2, QA24-INTELFIX-S (optional);
- QA24-FLAKE-CLIPEXPORT: clip-export-service.test.ts's 1 s vi.waitFor failed under heavy local load (twice). Under the
  zero-flaky rule this is a real one to fix (find why the copy can take > 1 s).

The release lead's "no bugs" list had CAPLANG-1, WALLBLACK-2 A, DIAG-1/2, CRASH-1, QUITRACE-1, WALLBLACK-3, CUELIVE and
FIRSTWIPE. All of them are in §3.

## 7. A/B/C lists (the release lead's cleanup asks)

**The full lists** are being written by the read-only inventory helper to **N/reports/a24-inventory.md** (A: every
branch local and on GitHub, B: every worktree with owner, C: the old feature branches' state). What I know for certain:

**A. ACTIVE for alpha.24** (keep, locally and on GitHub):
- Captions: s59-cap-capjoin, s59-cap-caplang1, s59-cap-captime, s59-cap-captrans, s59-cap-capui, s59-cap-capclean,
  s59-cap-capfast, s59-cap-capfast-qos, s59-cap-capfast-macpair.
- Others: s59-a22-pippreview, s59-a22-screenrec, s59-a22-signing, s59-a22-diagname, s59-a22-crashstream,
  s59-a22-quitrace, s59-a22-chatpop, s59-a22-flowdrop, s59-a22-wallblack3, s59-a22-cuelive,
  s59-a22-cuelive-probe-base, s59-a22-cuelive-probe-fix, s59-a22-firstwipe.
- Keep the refs/backup/*-before-map refs until alpha.24 publishes.
- The local branches pushed today are behind their local heads. Push their final shas at READY.

**A. FINISHED / OLD (lead 2's knowledge):**
- s59-a22-wallblack: fully in phase1.
- Everything merged in alpha.20-23 (phone*, chat*, flow*, undoline*, rowdel*, daylist*, ribbonfold, x95nits, ortcache,
  whisper-ctx and so on: in alpha.23 per its CHANGELOG).
- s59-cap-caplang2: a translation bench, superseded by captrans.
- s59-a22-stage8-cam: "Red scratch (never to merge)".
- refs/lead2-remote/*: lead 2's fetch scratch; safe to delete.
- The scratch branches s59-qc-*, s59-lead-mpair-* and s59-lead-*: deleting them is the owner's call.

**A. PARKED-BUT-WANTED or UNSURE** (the inventory decides; don't delete before it):
- The fade/crossfade stack (s59-a22-fade, fade-picture, fade-pictureb, fade-tests, fadecopies, fadeprep, fadeskip): out
  of alpha.23. soundkeep (fadeskip's last commit) reached alpha.22 by its own branch.
- s59-cap-realc-graph and s59-cap-realc-next: out of alpha.23.
- s59-a22-x86sync and s59-x86-stream-sound.
- s59-a22-pcmlong, s59-a22-gatefix-product, s59-a22-intelfix (the release lead's).
- Each still adds files to phase1 (counts in the inventory brief).

**B. Worktrees:**
- ~317 under N/wt, ~77 under assister/s58-notes/wt, 5 under ~/.codex/worktrees, about 10 under ~/Documents/Codex/….
- ACTIVE (lead 2's): a24-capjoin, a22-pippreview, a22-screenrec, a22-signing, a22-diagname, a22-crashstream,
  a22-quitrace, a22-chatpop, a22-flowdrop, a22-wallblack3, a22-cuelive, a22-cuelive-probe-base, a22-cuelive-probe-fix,
  a22-firstwipe, cap-caplang1, cap-captime, cap-captrans, cap-capui, cap-capclean, cap-capfast.
- All other lead-2 worktrees (a22-*, a23-*, cap-*, a21-*) are FINISHED once the inventory confirms their branch. The
  s58 ones, the Codex ones and the ~/Documents/Codex ones are older sessions': the inventory names their owners.

**C. "All features build":** the old feature branches above are the open question; the inventory gives each one's
state with evidence. Everything the owner asked for this week is in §3.

## 8. Codex prompts (ready to paste; each piece's own worktree, owner identity only)

- N/vscode/codex-a24-chatpop.md
- N/vscode/codex-a24-flowdrop.md
- N/vscode/codex-a24-wallblack3.md
- N/vscode/codex-a24-cuelive.md
- N/vscode/codex-a24-pipjoin.md (the Swap dissolve, if a24-pipjoin hasn't finished)
- N/vscode/codex-a24-capjoin.md (J1, J3 and the join's checks, if a24-capjoin hasn't finished)

Before pasting one: check that piece's progress file and `git -C N/wt/<w> log -5`, so Codex continues the work instead
of redoing it. Never give two agents the same worktree at once.

---

# PART D: the new lead (one Claude chat: release lead + builder lead), Thu 26 Nov 2026 from ~18:46 AEDT

- The owner: "use codex very aggresively with multiple agents ... focus on 25 as well", "focus on captionAI", "24
  release by 12PM". His answers: he pastes the prompts; 8 Codex agents at once; alpha.25 CI only after alpha.24 is
  published; caption AI code now, training after (N/questions.md, 19:27).
- THE PASTE LIST: N/vscode/CODEX-QUEUE.md (waves 1-3, the review prompt, the branch/worktree table). Shared rules:
  N/vscode/codex-common-a24-a25.md.
- The Mac queue: N/bin/mac-lanes (2 Mac asks at a time from N/ci/macq-a24.txt; log N/logs/lead/mac-lanes.log).
- intelfix's Intel proof 45776746003 READ: getGPUInfo threw "GPU access is disabled due to frequent crashes" on
  macos-15-intel before any video played. The piece is now s59-a22-intelgpu (codex-a24-intelgpu.md).
- Merges: ALPHA.24 PUBLISHED 29 Nov 19:33 (main b27ef6de2; Release 46241596434; gate 3 46223824996 green on attempt 2; kit swapped, printout 49 pages ae42080c) = alpha.23 + crashstream, serialtests, packrace, clipwait, intelgpu, diagname, flowdrop, capjoin (+S1 fix), pippreview, screenrec, repotidy, cleanup, wallblack3, chatpop, uifix, phonefix, quitrace (+S3), flowzoom, uimotion (follow-up for the skips/time-bar show controls asked of lead 2), cuelive (keepAwake + priority Go checks; Mac repeat-5 40/0/0), uibar (compact clears, trace removed), capspeed (FFT twiddle reuse, output identical), caprealc (real Route C test, hand-asked runs only), loglines (tests), dlquality (download Quality; docs words in N/release/a24-docs-todo.md), keyplat (keys per computer + the manual table), screenname (twin screens), vidparts (parts joined + the export-twice fix), huntfix (4 hunt fixes), uimotion follow-up a34c0d0cb, screenname follow-up b136278f3, clearroom, uitop, uilook, uihelp, helpmenu, accessline, livesay, edsmall (test fix), oopsfix (restore covers), qtargets (24 px ?), hunt3fix (S3-2 + S3-3), signing (self-signed Mac; 4th dry run green), hdrwrap (one-row playlist header), signing follow-up be2d64677, bgblack (no black frames at a handover), docs pass, copylook (Depth copies; ring move reverted), screensaid (Stage line in the status bar), goearly (cue Go checked 25 ms early). saidwords (warning words kept where needed). cuestill (Cue card under the time bars), coverpipe (Cover warm-up copy). In flight (28 Nov 01:11): streamwarm, golive, pdfwindow, Nature-hang diagnosis (gate blockers or flakes found by joined run 2). Next (OWNER 28 Nov 02:34 QA24-BIG-1: NO Sat gate; bigger alpha.24 with the 48-item UI list, FREEZE Sun 04:00, gate ~Sun 06:00, publish Sun by 14:00 max (12:00 aim); max Claude agents until Sat 07:00 then max Codex; OWNER 28 Nov 02:28 QA24-GATE-RERUN-1: ONE re-run only if only crossfade:306 / audio-queue:126 trip): Sat 08:00 triage, fixes by 11:00, freeze 12:00, CHANGELOG (N/release/a24-changelog-v3.md) + version commit, merge 28ecab473 (tree-identical), final dry run + gate push ~13:00-14:00, publish when green. Unpushed. Next: quitrace (independent review), phonefix (Mac), cuelive (Mac proof), flowzoom (MUST fixes), signing (owner secrets), the UI slices (lead 2). Still to come: capjoin S1 fix, chatpop (3 MUSTs), wallblack3 (1 MUST; J1 test line at its join), cuelive (Mac repeat 5), flowzoom, quitrace, phonefix, uifix, cleanup, firstwipe (pairs), signing.
- 26 Nov 21:5x: CLAUDE AGENTS TOO (the owner: "use more agents here as well, speed the fuck up. need to meet sunday
  12pm publish"): the lead chat runs re-reviews (pippreview, capjoin), full reviews (chatpop, wallblack3), builders
  phonefix / uifix / repotidy2 (off the Codex list) and a release-prep agent (N/release/a24-changelog-draft.md + the
  a24 kit/PLAN script copies). Codex: signing (resume), review-flowdrop, review-cuelive, quitrace, inventory, plus
  flowzoom / chatpop / wallblack3 still building. firstwipe's 3 Mac pairs running (perf a22-firstwipe-macos-1..3);
  mac-lanes-max is 1 until they finish (set back to 2 after). cuelive's repeat-5 Mac proof = macq line 10.
  Cleanup's Windows ask re-sent a22-relcleanup-1126-215017-73726.
- 26 Nov 23:0x: CODEX = 3 ONLY (wallblack3, flowzoom, quitrace). TWO LEADS: this one = alpha.24 only; LEAD 2 =
  session "lead2-ui-a25" (brief N/reports/lead2-ui-a25-brief.md, log N/lead2-plan.md): the uncongested UI (audit,
  directions, mockups, the owner's pick, build in alpha.25) + alpha.25 loglines/halldrop/x86fade/relayplan, local only.
  Claude agents (this lead): chatpop's 3 MUSTs, inventory, uifix, phonefix, capjoin S1, signing review.
  Local phase1 fbcbebb69 (ALL CLEAN 9,342) = ... + cleanup. Signing dry run 45814030306 (no secrets: ad hoc path).
- 26 Nov 23:2x THE OWNER (QA24-UI-2): "everything that gets done before saturday 22:00 goes in alpha 24 ... redesign in 24
  only": the FULL UI redesign goes into alpha.24 (lead 2, up to 8 agents, slices s59-a22-ui*); cutoff for EVERY piece =
  Sat 28 Nov 22:00 (READY to the release lead by ~20:00; merges + checks; gate push ~22:00; publish before Sun 12:00).
  The bug hunt (Sat 08-18) covers the redesign. Lead 2's alpha.25 track is paused.
- 26 Nov 23:4x THE OWNER: bug hunt -> alpha.25; redesign = look + motion with features in place (QA24-UI-3); leads answer as
  recommended until 09:00 Fri 27 Nov (held items still wait). Reminder for him 09:00 (session cron b997bbcc).
- The dated log continues in N/lead-plan.md.
