# B STANDBY — latest ownerinstruction

## CURRENT OWNER USAGE / HANDOVER OVERRIDE — 2026-12-01 10:00:29 AEDT

Owner: “I will not use account B, dont start any more chats as this account is running low on usage, finish whats started.” Latest contingent direction: “when usage reaches 1%, close all chats with handover, and do a lead handover for account b to take over”.

Finish only each existing chat’s CURRENT assigned work. Start NO more main chats or subagents; do not reuse completed chats for additional tasks. Already running children stop at safe checkpoints with their result preserved. Account B is STANDBY until the1%-remaining takeover, not an active second lead. A remains sole phase1/release writer until that transfer.

The usage tool is now available: mcp__codex_app__get_usage_limits, account-wide; usedPercent is CONSUMED, so remaining=100-usedPercent. Prefer rateLimitsByLimitId.codex; null/missing means UNKNOWN. Latest measured remaining11%, NOT a1%trigger. Lead checks centrally as work proceeds. At<=1%remaining(>=99%used), or the owner’s explicit1%signal: lead creates release/a25-coordination/LOW_USAGE_STOP; start no new edit/check/CI; finish only the current safe atomic checkpoint, retain pending CI and source, update per-worker handover, consolidatedlead handover and exact evidence/source snapshot, then archive alpha.25 release chats (preserve history, never delete or close unrelated chats). B takeover is explicitly owner-authorized at that trigger, with account/epoch/status recorded and no concurrent A writer. Gate/publish still need separate typed owner goes.

Keep each per-worker handover CURRENT now under release/a25-handover/workers/; root creates a draft from factual Git/progress, parent replaces stale facts at safe checkpoints. Required: exact head/tree/branch/dirtyfiles and savedpatches, completed gates versus pending claims, exact CIrun/jobs/manifests/specs/repeats/budgets, pathclaims, unsolvedMUSTs and nextcommands. No raw credentials/PCM/private content, no invented green/quota value. Source may remain dirty if honestly recorded; no cleanup/reset or guessed conflict resolution. New feature work and proposal-only diagnostics not yet begun stay in handover rather than consume this account’s remaining budget. Freeze Thu3Dec2026 19:00AEDT; publicationunset.

ExistingBreceiptretained; doNOTlaunchworkersnow. Btakeoveronlyafterobserved1%triggerandfinishedhandover. Readaccount-A/handover/lead.md atthatpoint.
