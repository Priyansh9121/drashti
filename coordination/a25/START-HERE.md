# alpha.25 — account B GitHub/cloud lead startup

Updated 2026-11-30 22:53:09 AEDT. Repository Priyansh9121/drashti; transport branch `s59-a25-account-sync`. This branch contains prompts, shared progress, handovers and a verified current-source bundle. It is deliberately separate from phase1/main/tags and has no workflow files. Never merge transport commits into application branches.

## Start now

You are account B's builder/review lead, authorized for up to10worker chats +this lead, no subagents. Account A remains release lead and sole phase1 merger/publisher, capped6total locally. Read this file, authority.json, account-A/status.json/progress.md, notes/questions-selected.md and prompts/codex-a25-account-b-common.md. THEN read prompts/codex-a25-account-b-lead.md and its11worker prompt files (10concurrentmaximum). This START-HERE cloud adapter overrides their older Mac-only paths/helper commands and automatic alpha.26 deferrals.

Set TRANSPORT to this checkout's absolute path; COORD_ROOT=$TRANSPORT/coordination/a25; NOTES_ROOT=$COORD_ROOT/notes. The original `/Users/.../s59-notes` maps to NOTES_ROOT. Do not try to access a Mac path from the cloud or search GitHub for unpublished local filenames. Use the exact repository/branch/folder.

The transport checkout is NOT the implementation source branch. Clone the public repository into a separate app-source checkout (or reuse a clean existing source checkout), fetch full published history including baseline `b27ef6de20933ca83dc523df589eae7a6f1e4aa3`, then:

```sh
git -C app-source bundle verify "$COORD_ROOT/snapshots/alpha25-source.bundle"
git -C app-source fetch "$COORD_ROOT/snapshots/alpha25-source.bundle" 'refs/heads/*:refs/remotes/a25-snapshot/*'
```

Audit snapshots/source-refs.json and restore exact phase1/piece source refs into isolated implementation worktrees. No implementation starts from the orphan transport branch. Original branch heads/progress are preserved. Only COMMITTED state is in the bundle; A's uncommitted work is excluded and remains owned by A. Fresh cloud clones must use repo-local owner configuration before any commit: user.name=Priyansh9121; user.email=108530128+Priyansh9121@users.noreply.github.com. Set those exact values in each transport/source repository if missing; never change global authentication or use --author/tool attribution.

## Account B tasks and priorities

B06/B07 certify EXISTING running motionpanels/ui2 jobs first, with actual logs/tree/parent/manifests0failed/0flaky; do not start CI. B01livelooks waits for A motionpanels merge/ALL CLEAN, preserves its WarmUp and coordinates Depth. B02x86/fade resumes clean stopped heads and strict proofs; shipping still HELD. B03kit, B04docs, B05joined-manifest can progress independently. B08PCM/B09Go/B10practice diagnose current supported evidence first, no speculative fix or edit to A claims. B11approved rail/drawer is prioritized ahead of B10 in the first wave; B10queued until a slot frees. No more10workers at once.

Owner moved ALL alpha.26/deferred scope into25 and selected rail/drawer FIRST; no silent old release deferral. Green/review/shipping restrictions remain;08:00readiness checkpoint, noonfreeze latest,19:00publish deadline. Other redesign directions remain proposals. No test skipping/loosening/timeouts/retries, paid products,new libraries/downloads or real content. Cloud tool/dependency availability must be verified; do not claim Mac checks/local helper access. Use installed project tools only; if prerequisites are missing, report exact blockage and continue independent review/prep. Local Mac N/bin helpers cannot be executed in a cloud path. New CI goes through requests to A, not private dispatchers or workflow reruns.

## Two-lead GitHub communication

A owns `account-A/`, `snapshots/`, `authority.json`, canonical prompts/notes. B owns ONLY `account-B/`. Individual B workers send results to B lead; B lead is B's single transport writer. Log every meaningful step with time, actor,piece,head,actual tests/jobs/counts/claims/budgets,next action. Publish current account-B/progress.md, append events.jsonl and keep handover.md current. Put exact CI/claim/questions requests in new unique JSON/Markdown files in account-B/requests; put review reports, format-patches or source bundles of B-only commits in account-B/results. Include exact base/head/ref and SHA256 with every patch/bundle. Never put credentials, real media, private logs, node_modules/vendor/downloads or account auth files in Git.

Before push: fetch this same transport branch, fast-forward/rebase ONLY your metadata commits onto it, preserve A's files; never force. Never merge/rebase transport into implementation. If a metadata conflict occurs, keep both actors' meanings; a source-code conflict still stops for the owner. Commit with owner identity and plain subject, no co-author/tool names/skip tokens. Push ONLY `s59-a25-account-sync`. Read new A status/authority before dispatching and at checkpoints; pull at bounded intervals during active work. A reads B requests/progress here and returns decisions in account-A. Existing source snapshots are immutable until A refreshes them; never pretend a cloud copy updates the Mac's live filesystem by itself.

A alone fetches/reviews/imports proposed B implementation commits into named local source worktrees, applies explicit CI tickets and executes phase1 --no-ff merges/full merge-checks. A alone receives owner gate/publish goes. B may not run release steps or publish. No new GitHub issue/email/messages outside this authorized shared branch.

## Resource and usage handover

A's Mac baseline16GB/63%available/25MBswap/50GiBdisk. One heavy Mac run global through lock; below25%available/pressurewarning or rapid swap growth, pause new local heavy work; no memory purge/arbitrary kills. Cloud workers run remotely and must not claim that Mac lock is shared in cloud.

At1%REMAINING(99%used), or owner signal: start no new work/CI, stop own workers safely, preserve edits/jobs, complete account-B/handover.md and HANDOVER event, push that checkpoint and stop. Account usage is UNKNOWN unless observed/reported. Include all branches/dirty files/claims/jobs/budgets/evidence/next exact commands. A uses same rule. No implicit role transfer: authority.json + explicit A handover or human appointment is required. No publish permission transfers silently.

First respond with actual environment/source verification, then start assigned separate worker chats if tools support it and their source/context is available; otherwise give1-3exact prompts and clearly report which tasks started. Do not claim10workers are running without receipts. No subagents. Source clone/network access and GitHub write auth must come from the user's existing connection; never ask for raw tokens in chat.

## Latest infrastructure/source correction 2026-11-30 23:32:14 AEDT

Read account-A/a25-codex-lead-state.md before certifying any piece. Sync secret scan is CLEARED. B07 follows corrected ui2 source0ddab81de (lossless reporter fix) and its new CI, not the old parent counts; source review includes byte-preserving gzip/red proof. B06 motionpanels source1088cbfd1 stays unchanged. A has resumed existing five workers; B must not duplicate their implementation or request CI directly.


## CURRENT OWNER OVERRIDE — 2026-12-01 09:16:30 AEDT

Owner: “remove 19:0 freeze, new freeze thursday 19:00”; then “start with 10 chats here. freeze is thursday 19:00”.

The alpha.25 feature freeze is THURSDAY 3 DECEMBER 2026 at19:00 AEDT (UTC+11), 2026-12-03T19:00:00+11:00. This replaces the old Tuesday1December release timetable, including the08:00 readiness cutoff/noon freeze/19:00 publication deadline and its automatic alpha.26 deferral. Those older dates are HISTORY, not current instructions. Publication timing is UNSET and will be planned after the new freeze; no invented new publish deadline. All formerly26scope remains targeted25, with proof/review/shipping holds unchanged.

Account A now has TEN TOTAL chats: this lead+nine workers. Account B keeps its separate one lead+up toten workers. No subagents. Reuse the existing five A builders; four new A chats perform independent reviews/scope/integration audits, not duplicate B implementation. Sole phase1/release owner A, both typed gate/publish goes still absent. One global local-heavy lock and memory/swap pause rules remain.

## LATEST OWNER SUBAGENT PERMISSION — 2026-12-01 09:23:35 AEDT

Owner: “use subagents if required”. Subagents are now permitted when needed; this supersedes earlier blanket no-subagents instructions. Keep TEN MAIN USER CHATS in accountA (lead+nineworkers); B retains onelead+up totenmainworkers. Use subagents for necessary, distinct scopes; no automatic fan-out or duplicated source ownership. Parent remains responsible for claims, correctness, CI budgets and final handoff. Subagents create no additional user-owned chats and cannot independently expand scope/CI/release permissions. The one global local-heavy lock and memory/swap guards apply across every chat/subagent. Prefer light read-only delegated analysis while existing builders own implementation. Freeze remains Thu3Dec2026 19:00AEDT; publication timing UNSET.

## Cloud worker fallback after subagent permission

Owner now permits subagents if required. If this Cloud environment has no user-owned worker-chat tool, use its available subagent capability for necessary assigned B worker tasks under the same ownership/CI/resource rules. Keep within the actual available concurrency and assigned ten-worker scope; report actual started worker IDs/tasks rather than inventing ten starts. Parent B lead remains the sole account-B writer and validates all results. All formerly no-subagent sentences above are superseded by the latest owner permission.

## CURRENT OWNER USAGE / HANDOVER OVERRIDE — 2026-12-01 10:00:29 AEDT

Owner: “I will not use account B, dont start any more chats as this account is running low on usage, finish whats started.” Latest contingent direction: “when usage reaches 1%, close all chats with handover, and do a lead handover for account b to take over”.

Finish only each existing chat’s CURRENT assigned work. Start NO more main chats or subagents; do not reuse completed chats for additional tasks. Already running children stop at safe checkpoints with their result preserved. Account B is STANDBY until the1%-remaining takeover, not an active second lead. A remains sole phase1/release writer until that transfer.

The usage tool is now available: mcp__codex_app__get_usage_limits, account-wide; usedPercent is CONSUMED, so remaining=100-usedPercent. Prefer rateLimitsByLimitId.codex; null/missing means UNKNOWN. Latest measured remaining11%, NOT a1%trigger. Lead checks centrally as work proceeds. At<=1%remaining(>=99%used), or the owner’s explicit1%signal: lead creates release/a25-coordination/LOW_USAGE_STOP; start no new edit/check/CI; finish only the current safe atomic checkpoint, retain pending CI and source, update per-worker handover, consolidatedlead handover and exact evidence/source snapshot, then archive alpha.25 release chats (preserve history, never delete or close unrelated chats). B takeover is explicitly owner-authorized at that trigger, with account/epoch/status recorded and no concurrent A writer. Gate/publish still need separate typed owner goes.

Keep each per-worker handover CURRENT now under release/a25-handover/workers/; root creates a draft from factual Git/progress, parent replaces stale facts at safe checkpoints. Required: exact head/tree/branch/dirtyfiles and savedpatches, completed gates versus pending claims, exact CIrun/jobs/manifests/specs/repeats/budgets, pathclaims, unsolvedMUSTs and nextcommands. No raw credentials/PCM/private content, no invented green/quota value. Source may remain dirty if honestly recorded; no cleanup/reset or guessed conflict resolution. New feature work and proposal-only diagnostics not yet begun stay in handover rather than consume this account’s remaining budget. Freeze Thu3Dec2026 19:00AEDT; publicationunset.

## LATEST OWNER UPDATE 2026-12-01 11:24:09 AEDT

All nine worker handovers are recorded under `account-A/handover/`. The owner now monitors usage manually; the automatic usage heartbeat is deleted. Account B remains on standby until the owner's 1%-remaining signal. Do not start new workers, chats or subagents. Use the current index, lead handover and manifest for current counts and pending checks.
