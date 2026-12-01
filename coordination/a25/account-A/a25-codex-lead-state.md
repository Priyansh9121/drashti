# Drashti alpha.25 — final handover: ten chats, one successor lead

Prepared 2026-12-01 12:06:32 AEDT. This is the **single final handover for all ten chats: this outgoing release lead and nine workers**. All nine workers were observed idle. Their handover records are embedded below, with exact source/head/tree/dirty state and file hashes in the ten-chat manifest. This is a handover record, not an export of every historical chat message.

---

You are the **one designated successor release lead** for Drashti alpha.25. Use this document as the current entry point. Read the lead record first; consult the nine embedded worker records for each task. Do not start worker chats, subagents or a second lead. Superseded prompts that say to start 10–11 workers are history.

## 1. Authority and owner instructions

- Account A is still the recorded release owner. Account B is on standby; preparing this document has not activated B, archived chats or claimed a 1% usage reading. This outgoing lead stops application work after delivering the handover. When the owner explicitly starts you as the replacement or gives the 1%-remaining takeover signal, claim the sole release-lead role under the coordination lock, record your actual chat/account and a new authority epoch, and replace the outgoing writer. Do not run concurrent A/B source writers. Merely finding a mirrored handover file is not an appointment.
- Owner monitors usage manually. The automatic `alpha-25-usage-handover-guard` automation was deleted. Do not recreate it or query usage automatically. Cached readings are historical.
- **Freeze: Thursday 3 December 2026 at 19:00 AEDT (UTC+11). Publication timing is unset.** The former Tuesday 08:00/noon/19:00 deadlines and automatic alpha.26 deferral are superseded.
- All formerly alpha.26/deferred work remains targeted to alpha.25. Preserve incomplete items explicitly; do not silently drop features or mark them done because time is short.
- No typed **gate GO** or **publish GO** has been given. Never push phase1/main/tags, run publish, or infer either approval from a handover.
- Owner identity only: `Priyansh9121 <108530128+Priyansh9121@users.noreply.github.com>`. No co-author/tool attribution, force pushes, reset/cleanup of other work, new libraries/downloads or weakened tests/timeouts/skips/retries.
- Code conflicts stop for owner direction. The six historical x86 code conflicts were explicitly authorized and resolved; that permission does not cover new conflicts. x86/crossfade shipping remains HELD under **QA23-FADE-8/9**, even after green proof.
- The owner's physical Mac/HDMI audio check is **after publication**, by explicit owner decision.
- After owner results: report verdict and action plainly, record a dated decision in the lead plan and piece progress, and keep a short status table. The current no-new-chats instruction overrides older directions to keep free chats busy.

## 2. Environment and baseline

Local notes (`N`): `${NOTES_ROOT}`. Application (`APP`): `${APP_ROOT}`. Existing worktrees: `N/wt`. Same Mac/shared folder is the intended local handover environment. A cloud/Linux lead cannot execute Mac helpers or access these local paths; use the GitHub transport fallback in section 7 and state environment limits honestly.

Application branch **phase1**, HEAD **dd92a0e6f61ec4852a77fae8feae80f08596c13f**, tree **14d394cf954ccc857ba4bac4e1a5358edbbc1ad3**, dirty/untracked paths **none**. Published alpha.24 baseline is `b27ef6de20933ca83dc523df589eae7a6f1e4aa3`. Local `main` is an older ref; do not reset or rewrite it as part of handover.

Already merged and checked into local phase1: phonepics, editfocus, folderlist, liverows2, flowscroll, audiodrop, loglines and ui1's independent splitters/inactive Depth preparation. Splitter documentation is in `dd92a0e6f`. Last integrated full check recorded **10,553 unit passes / 18 inherited skips, 1,202 files**, with required static/build checks clean. These are historical checks of this head, not alpha.25 joined native/gate certification. No new application merge, edit, test or CI ask was made while assembling this handover.

| Merged piece | Source / merge evidence |
| --- | --- |
| phonepics | `2ee707462` → `74c3b3534`; test recipes, no runtime-CI claim |
| editfocus | `ee21ca6f4` → `162a1c2a0`; Windows 205/0/0 repeat 5, Mac 123/0/0 repeat 3 |
| folderlist | `d330c49a5` → `0be926329`; Windows/Mac 59/0/0 each |
| liverows2 | `a470be4b4` → `de98fcdd1`; Windows/Mac 307/0/0 each |
| flowscroll | `e4a75cef9` → `e327ffe93`; Windows/Mac 45/0/0 each |
| audiodrop | `8d736ff0d` → `8c54d7483`; Windows 48/0/0, Mac 144/0/0 repeat 3; hardware check after publication |
| loglines | `43e848cc5` → `9c1ba6dd0`; Windows/Mac 69/0/0 each |
| ui1 splitters | `80adaeffc` → `bedea9730`, docs `dd92a0e6f`; Windows/Mac 203/0/0 each; future Depth activation excluded |

## 3. All ten chats and current verdicts

The full chat IDs and titles are listed in the manifest and embedded record headings. Every source-bearing worker worktree was checked clean at recording time. No source belongs to A08/A09; A06/A07 are independent reviewers of their named builder branches.

| Chat | Latest recorded result | Remaining responsibility |
| --- | --- | --- |
| 1. Release lead (this chat) | Final ten-chat handover prepared; one successor lead designated; no release approval. | Successor handles outstanding integration, scope, proofs, docs, packaging and owner gates. |
| 2. UI2 | **Windows 173/0/0; Mac 519/0/0 (repeat 3); 649 selected units in each Mac repetition.** Exact case identities, zero retries/skips, HTML reporting and full workflow success. | Final lead certification/independent review reconciliation, six exact shared-doc sentences, then eligible for merge/full checks. No merge yet. |
| 3. Motionpanels | Local 851 units and owned GPU 9/0/0. Latest Windows **119 passed / 2 failed / 0 flaky**; all GPU/held-motion cases pass. | Two existing small-window reset checks expect 380 px versus the layout maximum of 364 px at 1024 px. Decide sizing/reset contract without deleting assertions; fresh Windows allowance required. Mac not started. |
| 4. Captions | Repaired real-ESM diagnostic: 49 contracts, 432 local units. Mac diagnostic **1 passed / 0 failed / 1 flaky**. | Gujarati first attempt 4566 ms exceeds unchanged 3000 ms; native infer up to 4137.6 ms. Original capacity hold not reproduced or causally fixed. Final Windows/Mac repeat-2 pair unused. |
| 5. UI3 | Corrected Next/Back fit; Windows **142/0/0**, one existing hidden-crossfade skip, 399 units. Independent source review clear. | Full Mac 25-spec/33-unit proof remains held. Preserve pending practice/raw dispatch, Pro Go-key and cueId behavior through integration. |
| 6. Wi-Fi | Final source clean; **384 local units, 12 owned E2E cases** passed; decoded raw pixels and report/PNG masking passed. | Corrected-source native Windows/Mac proof and independent review are absent. No final CI allowance. Preserve fail-closed ACL/native-tool selection and report privacy guards. |
| 7. A06 review | UI2 gzip source change independently clear, zero new source MUSTs/SHOULDs. Earlier Wi-Fi findings/proposal preserved. | Reconcile final UI2 Mac proof; independently review corrected Wi-Fi `6112d0845`. Do not treat the original Wi-Fi review as final-source approval. |
| 8. A07 review / Go | UI3 fit source clear. Historical Go failures and already-shipped protections analyzed. | Current Go overrun not demonstrated; fresh numeric measurement proposal unstarted/unapproved. |
| 9. A08 PCM / scope | Scope audit: 42 UI items closed, 13 outstanding numbered items (10 distinct requirements). PCM diagnosis remains blocked on attribution. Zero source edits/CI. | Four-file diagnostic / one Mac repeat-10 proposal preserved, unstarted/unapproved. Keep 33.333 ms bound, actual native PCM/sample clock and 30-chunk/300 ms behavior. |
| 10. A09 rail / integration | Thirty object-only integration forecasts and concrete rail plan complete; no implementation or CI. | Approve exact source/test ownership plan before rail work. One active tool body, running-state strip, Simple/OperateOnly behavior and LIVE reachability must survive. Title +28 px is a model, not measured proof. |

### Exact frozen candidate sources and CI anchors

| Candidate | Branch / exact head | Current native evidence and budget |
| --- | --- | --- |
| UI2 | `s59-a25-ui2` / `0ddab81dec2d5556a1b6d18956c98ef5be9f18d2` | Windows run **46419769295**, job **141859303051**, 173/0/0; Mac run **46526160091**, job **142237457861**, 519/0/0; same tree `8836b68b148a19090a058ed70fd8c58150d440a7`. Current Mac allowance 1/1 spent, lifetime W5/M4. No new ask. |
| Motionpanels | `s59-a22-motionpanels` / `77943f1c1b235b1ee31551770f3f37fba9b41621` | Windows run **46531886761**, job **142256268016**, 119/2/0, 146 units. Current Windows allowance spent. Mac conditional allowance has not been used/reserved. |
| Captions | `s59-cap-a25realc` / `4b1e7e212f8ab47ac9e2c688c1620ee9c165de5b` | Mac diagnostic run **46526901114**, job **142237843171**, 35 selected units and 1/0/1 E2E. Diagnostic 1/1 spent; final W/M repeat-2 pair 0/1 each. |
| UI3 | `s59-a25-ui3` / `d0618baf0cf7892229e0070bc58730b6fa5afc26` | Windows run **46531213827**, job **142252814720**, 142/0/0 plus one inherited skip. Current conditional Windows 1/1 spent, lifetime Windows 4. Mac 0/2 held; no reservation. |
| Wi-Fi | `s59-a25-wifiqr` / `6112d0845e7faede41a6a1fc90e468708c25c149` | Final head has local proof only. Prior diagnostic run **46529668813**, job **142247256115**, 244/7/0 selected units on older `4a0162524`, E2E skipped. Lifetime Windows 4, Thursday diagnostic 1/1 spent, Mac 0/2 held; final allowance not granted. |

UI2's former observer session 95785 exited normally. Its Mac job is complete; the successor can reconcile/release global slot 1 after checking the saved receipt. Do not duplicate the observer or re-ask the passing pair. Native raw log SHA-256 is **086339029283a6024d0d03f16a56971ec41888fa64dc86c402cb0c6c2463d127**; verification was recorded at **2026-12-01 11:58:47 AEDT**. The old parent workflow with 519 passes followed by a reporting RangeError remains failed history. Current success is on the corrected source above.

For every task, use the exact specs, unit files, repeat count, pre-ask manifest, prior failures and consumed allowances in its embedded worker record. A future account does not reset budgets. No current running CI is listed by the nine completed worker receipts; verify saved job state before any future scheduling rather than inferring a free lane from chat idleness.

## 4. Work outside this ten-chat worker round

- **Livelooks / Depth-all:** `s59-a25-livelooks` at `21789995726b7104339373b2e7f632fdc7dec2c3`. It still waits for the corrected motionpanels base merged into phase1 with full checks. Its saved interrupted Mac run is not green. Required causal deck-pipeline/native-hide corrections, palette/visibility/scroll/contrast/forced-colour and exact output/target proof remain. The previously authorized W repeat-1 / Mac repeat-2 pair (13 specs/16 units) is unused. Reconcile source claims before resuming; do not launch an extra worker under the current instruction.
- **x86:** `s59-a22-a25x86` at `446a3d629e95595bddf9f598eb7c16f9a4c066c2`. Named historical merge conflicts resolved, sound-page policy/fixtures red-first fix has 12 focused passing units, phase1 base joined, clean. Full final checks, Windows and strict S6 Mac repeat-2/keep-1 remain. Budget W0/2, M0/2. **Shipping HELD.**
- **Crossfade:** existing `s59-a22-a25fade` at `a722f5b7674cac1578a589b7f106445702fb40d7` remains clean and untouched. It still needs current x86/base and the specifically approved rewritten fadeprep **`0fa020703f0b0c6cd625c258408d070e53951e4c`**, then strict combined proofs. Do not substitute the older `s59-a22-fadeprep` ref (`b11a95268...`), raw fade or fadecopies. Forecast four PCM/audio conflicts are outside the old six-path permission; actual new code conflicts stop. Budget W0/2, M0/2. **Shipping HELD.**
- **Capspeed and halldrop:** refreshed already-shipped source at `e327ffe93`; capspeed W/M 12/0/0 each with 30 units, halldrop W/M 58/0/0 each with 88 units. No new feature merge. The 0.5-second caption-latency target is still unmeasured.
- **Relay:** plan only. Owner chose Wi-Fi QR first, then encrypted relay; Phones panel/pairing dialog only and remember locally. Other account/deployment/terms choices remain pending. No relay deployment or account creation is authorized or implemented.
- **Optional old studiofonts/golive branches:** retained for evidence; inspect current ancestry before proposing work. A07 showed keepAwake/priority/goearly/goquiet already shipped. Do not apply an old proposed fix merely because a historical note says pending.
- **Scope audit and claim closure:** `reports/a25-scope-audit-a08.md` inventories UI 1–55 and 16 non-UI/caption requirements. Its old candidate heads/status tables are historical; the current heads and UI2 completion above supersede them. Outstanding distinct work includes Depth/palette/ring/corner behavior (2/19/49/50/53), rail/drawer (13), final UI2 integration (7/51), UI3 practice/Go/cueId integration (42/46/52), remaining Help-card callers (54), Library Help-room stability and title reclaim (55). These are not all closed by Windows-only success.
- **Rail:** owner selected one tool beside LIVE. A09 proposes a 40 px rail inside `LiveColumn.rest`; an exterior 62 px rail fails 1024 px fit. Cover all 13 tools, one active body plus running-state strip, focus recovery, Simple Audio plus at most three tools, OperateOnly, notices and fixed show controls. App/Simple/Panel/PanelGroup/Help/Chat/caller claims and equally strong existing multi-open test migration need a concrete lead decision. Prepare/Run and command-palette alternatives are not separately selected implementation.
- **Integration:** `reports/a25-integration-preflight-a09.md` records 30 forecasts, not actual merges. Forecasts must be refreshed against current heads; ui3+x86 shares admin docs, x86+approved fadeprep overlaps four PCM paths, raw fade overlaps more. Preserve all current integer chunk-size, sound-page, held-worker and no-loss guards. Do not import stale whole files.

## 5. First actions for the single successor lead

1. Read this lead record and verify the ten-chat manifest. Check the actual environment, owner identity, APP head/dirty state, authority file and board. If the owner has appointed you, claim the sole lead epoch; otherwise stay read-only. Start no additional chats/subagents.
2. Verify the saved UI2 final success/parent/tree/519 identities and independent A06 review. Complete its six exact shared-doc sentences with current ownership. UI2 is the smallest ready candidate for a normal merge decision; it has not yet been merged or assigned a final MERGE verdict by this outgoing lead.
3. Resolve the motionpanels 380-versus-364 sizing/reset contract with evidence and preserve all acceptance. Its GPU correction does not authorize changing somebody else's splitter/tests. Obtain only the specific missing CI allowance before new asks. This is the prerequisite for livelooks/Depth work.
4. Complete corrected Wi-Fi independent review and arrange specifically authorized Windows/Mac proof; preserve the later motion.ts pin guards during any three-way integration. Complete UI3 Mac proof under its held/queued allowance. Do not reuse old Wi-Fi diagnostic counts as corrected-source proof.
5. Work through the remaining scope audit sequentially under the current one-lead/no-new-workers instruction. Numeric caption, PCM and Go proposals remain proposals until their necessary source/CI scope is concretely authorized. Treat x86/crossfade hold separately from source proof.
6. Refresh integration forecasts and the joined acceptance manifest only after source heads are settled. Keep exact specs/unit lists/repeats and explicit platform/FFmpeg/caption admission coverage. Merge only an independently reviewed, exact-source Windows-and-Mac green piece with `git merge --no-ff`; run `N/bin/merge-checks a25-<piece> <HEAD^1>` from APP to ALL CLEAN and log the dated result. Stop on new code conflicts.

No tests, new CI or merge are being started by these instructions during preparation. This is the remaining plan for the appointed successor.

## 6. Release preparation still outstanding

Read `N/release/a25-docs-todo.md`, `N/release/a25-changelog-draft.md`, `N/reports/a25-releaseprep.md`, `N/reports/a25-releaseprep-progress.md`, `/Users/priyanshranpura/Desktop/Drashti/HANDOVER.md` section 2 and the procedural parts of `N/release/a24-codex-takeover.md`. Older schedule, feature-done and alpha.24 gate-exception statements are history. No alpha.24 flaky/rerun exception transfers to alpha.25 automatically.

- Reconcile exact piece docs and final behavior; ui1 splitter docs are already integrated. Depth/livelooks, UI2, UI3 key tables/Help and Wi-Fi guide wording remain conditional on final source/proof. Shared README/admin guide ownership belongs to the lead. Wi-Fi's prepared guide hook/registration must preserve current claims; do not reapply an already integrated hook blindly.
- Finalize package version and four guide version lines (`admin-guide`, `api`, `parallel-run`, `setup-day`); date CHANGELOG to the actual push day and keep the alpha.25 section <=4000 characters. Draft text is not shipped behavior. Pictures need the final version/source; existing printout images/page facts are not new release artifacts.
- Complete frozen-head joined Windows/Mac runs (method `reports/a24-joined-run2.md`), every spec once per platform, real-caption pair isolated and explicit native/platform/FFmpeg unit files. Audit inherited skips/fixmes/flakes without silently inheriting alpha.24 exceptions.
- Finish `release/printout-a25/release-facts.json` and quick sheet only from verified final facts. Retain seven-page markers and provenance/parser/image/privacy/security/readback/page-map guards. Final PDF/page hashes/installer sizes are pending. `release/kit-a25/README.txt` retains eleven required numeric/date placeholders; fill only with actual final facts. The real PLAN was still at alpha.23 in the release-prep report; reconcile the alpha.24 prerequisite before the strict alpha.25 PLAN helper, not by bypassing its guard.
- Use the existing dry-run/release workflow in order: final docs/version and full checks; `N/bin/dry-run-push`; release commit for `RELEASE_VER=1.0.0-alpha.25`; **typed owner gate GO** before pushing phase1; `N/bin/gate-watch`; fully green zero-flaky gate; **separate typed publish GO** before `N/bin/publish.sh <full-sha>`; then kit-check, verified kit swap and post-publication checks. Read actual helper interfaces before running them. No release push or publish was performed here.

## 7. Shared GitHub transport and preservation

Public folder: https://github.com/Priyansh9121/drashti/tree/s59-a25-account-sync/coordination/a25 . This is an orphan **metadata transport branch**, not application source and not a release branch. Never merge its commits into phase1/main/source. Push only ordinary authorized metadata to this branch, never force.

Local transport worktree: `N/wt/lead-a25-sync`. Final portable document: `coordination/a25/account-A/handover/final-handover.md`; ten-chat manifest and all ten individual records sit beside it. Source bundle is `coordination/a25/snapshots/alpha25-source.bundle`, with `source-refs.json` and advertised refs/SHA-256. It holds nine committed source refs, including the exact current phase1 and candidates above, and excludes uncommitted files. Validate the entire bundle and exact advertised heads, not just its file hash. Fetch it into a separate source repository with published baseline history; do not implement in the transport checkout. On cloud, map `${NOTES_ROOT}` to the transported notes; Mac execution/proof still requires the Mac. A fetched copy cannot update the Mac's live worktrees automatically.

Existing `N/release/a25-coordination/github-sync.py` exports guarded metadata at about two-minute intervals while running. It uses `github-sync.lock`, owner-path checks, secret scan over outgoing history, exact source-object validation and resource guards; the interval can wait for the heavy lock. Stop via its own `STOP-SYNC` marker if a future writer needs an explicit transfer; do not kill an unrelated process or spawn duplicate sync writers. The separate automatic usage checker is deleted. Sync helper regression validation previously passed eight real-Git cases. No account auth/tokens/private media/raw PCM belong in the transport.

Only one lead must own canonical authority and transport writes after takeover. Existing Account B cloud receipt had zero workers; do not infer active implementation from the owner previously saying 'started'. Preserve B-owned files and requests when updating shared metadata. Pending jobs, dirty state, existing worktrees and historical failures must survive handover. This recording created no new source changes or CI requests.

For transported handover files, the manifest records both the original Mac-file `sha256` and `portableSha256` after notes/application paths are normalized. Verify the matching representation. If the specifically approved fadeprep object is unavailable in a cloud bundle, obtain that exact committed object through the existing coordination path; do not substitute an older similarly named ref.

## 8. Resource and operating rules

This Mac has 16 GB RAM. UI2's last saved snapshot at 11:58:57 AEDT reported 63% available and 17.06 MB swap; this is historical, not a current reading. Check `N/release/a25-coordination/resource-snapshot.py` before heavy work and at milestones. One global local-heavy operation via `N/bin/heavy`; pause new heavy/app work below 25% available, pressure warning/critical or disk below 5 GB. Also pause on swap growth >=256 MB within 10 minutes while memory available <35%; resume at >=35% with stable swap. No memory purges, swap changes, arbitrary process kills or duplicate apps/watchers/builds.

Use red-first fixes. No existing local E2E; only an owned new quiet spec may run locally under the lock. Use installed project dependencies, current source claims and exact CI manifests. Do not weaken tests, reduce cases/repeats, raise limits, retry into green or claim simulated data as native proof. Source candidate, local green, Windows-only green, code-review-complete and MERGE certification are separate states. Keep those distinctions in reports.

## 9. Outgoing lead chat record

Chat: **Review alpha.25 release lead notes**, ID `01a22c2a-018d-7253-976d-588a4b9c493f`, local host. Prepared this final record and captured all nine worker receipts, including UI2's newly completed Mac proof. Recorded exact source states and known pending decisions. Current application remains unchanged at `dd92a0e6f61ec4852a77fae8feae80f08596c13f`. No new chats/subagents, source edits, tests, CI asks, merges, gate pushes or publication. Nine workers are idle; this lead ends with the handover. History is retained; chats were not automatically archived because no owner 1% signal was supplied in this turn. Account B remains the one designated successor, pending explicit takeover.

Single final document: `a25-final-handover.md`; all ten chats: `a25-handover/final-ten-chat-manifest.json`.

## Sole successor takeover — 2026-12-01 12:52:18 AEDT

Authority epoch 2; chat `01a22f4c-23dc-7fc3-994b-5acf2d2d78bf`; local Mac. Owner explicitly appointed this chat sole alpha.25 release lead. Replaces outgoing lead; no worker chats/subagents. All ten handover hashes and recorded source worktrees verified; phase1 dd92a0e6f clean. Account service identity is not exposed in environment; local successor recorded without claiming an account switch or usage signal. Preserve budgets, source claims, x86/crossfade QA23-FADE-8/9 shipping HOLD, Thursday 3 Dec 19:00 AEDT freeze, publication unset, gateGo=false/publishGo=false. Next: reconcile UI2 exact-source native receipts and A06 review, six shared-doc sentences, then merge decision/full checks; motion sizing and other held work remain explicit. No source edits, tests, CI asks, merges or pushes during takeover.

| Area | State |
| --- | --- |
| Leadership | Sole successor active; outgoing writer replaced |
| UI2 | Recorded Windows/Mac green; lead reconciliation/docs/merge pending |
| Motion / Depth | Reset sizing unresolved; Depth waits |
| Wi-Fi / UI3 | Corrected-source native proof / Mac proof pending |
| Captions / PCM / Go | Causal or numeric proof remains open |
| Rail / remaining scope | Plan/claim approval and implementation pending |
| x86 / crossfade | Proof pending; shipping HELD |
| Release | Joined gates, docs, packaging and owner approvals pending |

## Parallel release round 2 — 2026-12-01T12:54:32+11:00

Owner: “start with 10-15 chats with subagents to finish the project asap”. Supersedes no-new-chats/no-subagents/finish-only-started restrictions. Start12workerchats plus this solelead=13. Distinct subagents allowed. No secondlead, new CI budgets, source-plan/conflict waivers, gateGO or publishGO. Existing holds and global resource controls remain. Worker registry: release/a25-coordination/round2-workers.json. Shared APP/release writes and phase1 merges stay lead-only; workers use own reports and original owned worktrees.
