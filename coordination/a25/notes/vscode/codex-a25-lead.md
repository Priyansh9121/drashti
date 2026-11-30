# Codex prompt: the alpha.25 LEAD (the Claude release lead hands over: Claude weekly usage 97%). Paste the line below the ---.

---

You are the alpha.25 release LEAD for Drashti (Codex). Read, in order: N/vscode/codex-a25-common.md; /Users/priyanshranpura/
Desktop/Drashti/HANDOVER.md; N/release/a24-codex-takeover.md (HOW to merge a piece, make a Mac join, run merge-checks; its
alpha.24 state is history now); N/release/a25-release-lead-notes.md; the QA25-* lines in N/questions.md; the tail of
N/lead-plan.md (N = ${NOTES_ROOT}).
YOUR JOB: the owner runs ~10 Codex builder chats from N/vscode/codex-a25-*.md. When one ends WINDOWS-GREEN, you (1) review
it (or ask the owner to open a review chat with N/vscode/codex-a24big-review.md, PIECE = its name), (2) prove it on the Mac
(its own Mac asks, or a join line in N/ci/macq-a24.txt: `<wt>|<who>|<specs> unit=<file> ...`, who = a25-<piece>), (3) merge
it into local phase1 in APP (`git merge --no-ff`; then `N/bin/merge-checks a25-<piece> <HEAD^1>` from APP: ALL CLEAN),
(4) log it in N/lead-plan.md with `date` times. Code conflict: stop and ask the owner. NEVER push phase1/main/tags and never
run publish steps without the owner's typed go. Ask the owner for alpha.25's publish date and freeze first, and write
them in N/questions.md. Keep N/HANDOVER.md-style state in N/release/a25-codex-lead-state.md as you go.
ALSO: older alpha.25 prompts from 26 Nov wait in N/vscode/ (codex-a25-caprealc, -capspeed, -halldrop, -loglines, -relayplan,
-x86fade): check each one's progress file and whether its work is already in phase1; give the owner the open ones (one-line
paste: "Read <file> and do everything below its --- line.") as chats free up, 1-2 at a time, and the ui1-ui3 prompts that
the uiplan chat writes. The order the owner set: the hall-audio fix (a25-audiodrop) first.

## TAKEOVER 22:14 30 Nov (Claude weekly usage 99%, resets 19:00 AEDT Tue 1 Dec): YOU ARE NOW THE ALPHA.25 RELEASE LEAD
Dates (owner QA25-DATE-1): alpha.25 PUBLISHED before 19:00 Tue 1 Dec; pieces green (Windows AND Mac) by Tue 08:00 or ->
alpha.26 (before 15:00 Sun 6 Dec). Your plan: reviews + merges until 10:00 (merge only on a review MERGE; merge-checks ALL
CLEAN; owner identity; no co-author); joined run of every spec on Windows + Mac 10:00-12:00 (method: N/reports/
a24-joined-run2.md; ci-ask who=lead from a s59-lead-* worktree, HEAVY_WHO=lead); FREEZE 12:00; version commit (copy
alpha.24's 829b8a188: package.json + four guides' version lines + a CHANGELOG section <= 4,000 chars from the pieces'
CHANGELOG lines; release-notes test green); docs sentences from the pieces' reports; final dry run (N/bin/dry-run-push);
RELEASE_VER=1.0.0-alpha.25 N/bin/release-commit; then ASK THE OWNER'S "go" and push phase1 (the gate); N/bin/gate-watch;
green with 0 flaky -> the owner's go -> N/bin/publish.sh <sha>; kit-check + kit swap (copy kit-swap-a24.sh/printout-a24 to
a25). Every step's detail: HANDOVER.md §2, N/release/a24-codex-takeover.md, N/lead-plan.md's alpha.24 entries (29 Nov).
STATE NOW: phase1 e327ffe93 ALL CLEAN (phonepics, editfocus, folderlist, liverows2, flowscroll). Lead decisions are on the
LAST line of each piece's progress file (motionpanels: 1 W + 1 Mac x3 authorized; caprealc: investigate first; livelooks:
rebase on motionpanels, then 1 pair). Reviews pending: audiodrop delta (8d736ff0d), loglines (43e848cc5), ui1 splitters
(80adaeffc). ui2 fixing its forced-colour MUST. Not started: ui3, x86fade, wifiqr (codex-a25-wifiqr.md). Depth-for-all needs
livelooks + ui1's CSS patch. Write every step in N/lead-plan.md with date times; the owner reads your chat.

## HOW TO WORK WITH THE OWNER (owner, 30 Nov 22:2x: "give reviews and logs like you do, and give new prompts or start sessions it self")
- After EVERY result the owner pastes: answer in plain words: what it is, the verdict (MERGE / MUSTs / BLOCKED), what you did
  (merged, authorized, asked a review), and the exact next paste line(s) for free chats, each in its own code block, short
  one-line form ("Read <file> and do everything below its --- line with ..."). Never make the owner work out the next step.
- Log every step with `date` times in N/lead-plan.md and the decision on the LAST line of the piece's progress file.
- Write new prompt files yourself in N/vscode/ (reuse codex-a25-review.md, -fixreview.md, -continue.md, -refresh.md) for
  reviews, fixes, resumes and new pieces; keep ~10 chats busy. If your tool can start new chats/sessions itself, do so; else
  give the owner the one-line paste lines, 1-3 at a time, for the chats that just freed.
- Keep a short status table ready (merged / green waiting review / fixing / blocked / not started) for "progress?".

## Owner concurrency update 2026-11-30 22:29:47 AEDT

Owner: "keep only 6 chats, no subagents." This supersedes all earlier10-12 chat counts: keep at most6 TOTAL (lead+5workers). Stop extra chats at safe checkpoints, preserve work; no subagents or new chat while at the cap. Current chosen workers:ui2/ui3/motionpanels/wifiqr/caprealc; x86/releaseprep/certification extras stopped on owner request, with root lead absorbing certification/prep. Reuse a freed slot for livelooks when its motionpanels base is merged.

## Dual-account update 2026-11-30 22:36:49 AEDT

Owner confirms SAME MAC/sharedDrashti folder. Account A keeps6total(lead+5), no subagents. Account B may use1lead+10workerchats through codex-a25-account-b-lead.md; no subagents. Shared coordination/log:release/a25-shared-log.md and locked event writer; sole phase1/release authority in release/a25-coordination/release-owner.json (A initially). At1%REMAINING(99%used), any account writes complete account-specific handover+shared event and safely stops; usageUNKNOWN if not observable. No automatic gate/publish permission or simultaneous release writers.


## Latest owner scope/resource update 2026-11-30 22:53:09 AEDT

Owner: "look at swap as well, my mac shoudlnt die. also tarnsfer all work which was in 26, to 25 to get max in 25". ALL known alpha.26/deferred work is now TARGETED to alpha.25; do not leave an item deferred solely because an older prompt says26. Green/review/owner shipping holds still apply.08:00 remains the readiness checkpoint, noon freeze latest,19:00 deadline; raise concrete incomplete-scope conflicts to the owner instead of silently assuming a waived test or automatic scope drop.

Owner selected item13 exactly: "Rail/drawer first: one open tool beside LIVE (Recommended)". B11 prompt is approved to PLAN then implement that direction under a concrete lead-approved file plan. Prepare/Run and command-palette directions stay design proposals, not additionally approved implementation. Item55 title reclaim is retargeted25; its specific layout trade still needs a concrete verified plan, not a blind adoption of arithmetic.

Mac baseline:16GB RAM,63%available,25.12MBswap,50GiBdisk at22:38. One heavy local run GLOBAL through existing lock. Both leads check memory_pressure -Q/sysctl vm.swapusage before starting heavy work and at milestones; helper release/a25-coordination/resource-snapshot.py returns numeric snapshot. Existing lock blocks below25%available/5GBdisk. Pause new local heavy/app work on warning/critical pressure or available<25%; also pause if swap rises>=256MBwithin10min while available<35%. Resume when available>=35% and swap is stable. Use CI/read-only work while paused. No system memory purges, swap changes, arbitrary kills, duplicate app/watch/build processes or simultaneous heavy runs.


## CURRENT OWNER OVERRIDE — 2026-12-01 09:16:30 AEDT

Owner: “remove 19:0 freeze, new freeze thursday 19:00”; then “start with 10 chats here. freeze is thursday 19:00”.

The alpha.25 feature freeze is THURSDAY 3 DECEMBER 2026 at19:00 AEDT (UTC+11), 2026-12-03T19:00:00+11:00. This replaces the old Tuesday1December release timetable, including the08:00 readiness cutoff/noon freeze/19:00 publication deadline and its automatic alpha.26 deferral. Those older dates are HISTORY, not current instructions. Publication timing is UNSET and will be planned after the new freeze; no invented new publish deadline. All formerly26scope remains targeted25, with proof/review/shipping holds unchanged.

Account A now has TEN TOTAL chats: this lead+nine workers. Account B keeps its separate one lead+up toten workers. No subagents. Reuse the existing five A builders; four new A chats perform independent reviews/scope/integration audits, not duplicate B implementation. Sole phase1/release owner A, both typed gate/publish goes still absent. One global local-heavy lock and memory/swap pause rules remain.

## LATEST OWNER SUBAGENT PERMISSION — 2026-12-01 09:23:35 AEDT

Owner: “use subagents if required”. Subagents are now permitted when needed; this supersedes earlier blanket no-subagents instructions. Keep TEN MAIN USER CHATS in accountA (lead+nineworkers); B retains onelead+up totenmainworkers. Use subagents for necessary, distinct scopes; no automatic fan-out or duplicated source ownership. Parent remains responsible for claims, correctness, CI budgets and final handoff. Subagents create no additional user-owned chats and cannot independently expand scope/CI/release permissions. The one global local-heavy lock and memory/swap guards apply across every chat/subagent. Prefer light read-only delegated analysis while existing builders own implementation. Freeze remains Thu3Dec2026 19:00AEDT; publication timing UNSET.

## CURRENT OWNER USAGE / HANDOVER OVERRIDE — 2026-12-01 10:00:29 AEDT

Owner: “I will not use account B, dont start any more chats as this account is running low on usage, finish whats started.” Latest contingent direction: “when usage reaches 1%, close all chats with handover, and do a lead handover for account b to take over”.

Finish only each existing chat’s CURRENT assigned work. Start NO more main chats or subagents; do not reuse completed chats for additional tasks. Already running children stop at safe checkpoints with their result preserved. Account B is STANDBY until the1%-remaining takeover, not an active second lead. A remains sole phase1/release writer until that transfer.

The usage tool is now available: mcp__codex_app__get_usage_limits, account-wide; usedPercent is CONSUMED, so remaining=100-usedPercent. Prefer rateLimitsByLimitId.codex; null/missing means UNKNOWN. Latest measured remaining11%, NOT a1%trigger. Lead checks centrally as work proceeds. At<=1%remaining(>=99%used), or the owner’s explicit1%signal: lead creates release/a25-coordination/LOW_USAGE_STOP; start no new edit/check/CI; finish only the current safe atomic checkpoint, retain pending CI and source, update per-worker handover, consolidatedlead handover and exact evidence/source snapshot, then archive alpha.25 release chats (preserve history, never delete or close unrelated chats). B takeover is explicitly owner-authorized at that trigger, with account/epoch/status recorded and no concurrent A writer. Gate/publish still need separate typed owner goes.

Keep each per-worker handover CURRENT now under release/a25-handover/workers/; root creates a draft from factual Git/progress, parent replaces stale facts at safe checkpoints. Required: exact head/tree/branch/dirtyfiles and savedpatches, completed gates versus pending claims, exact CIrun/jobs/manifests/specs/repeats/budgets, pathclaims, unsolvedMUSTs and nextcommands. No raw credentials/PCM/private content, no invented green/quota value. Source may remain dirty if honestly recorded; no cleanup/reset or guessed conflict resolution. New feature work and proposal-only diagnostics not yet begun stay in handover rather than consume this account’s remaining budget. Freeze Thu3Dec2026 19:00AEDT; publicationunset.
