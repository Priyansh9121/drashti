# Codex prompt: a25-ui3 (cue state, Go key, Library Help and caller cleanup). Paste everything below the ---.

---

Builder for Drashti alpha.25. Read N/vscode/codex-a25-common.md (N =
${NOTES_ROOT}), N/reports/a25-ui-list-status.md and the CURRENT
N/a21/a25-board.md. APP = ${APP_ROOT} (local phase1, READ ONLY).
Piece: ui3. Worktree: N/bin/mkwt a25-ui3 s59-a25-ui3 from N, based on newest local phase1.
Items: 46 (missing Go key), 52, 54 (unclaimed callers only), 55; item 13 is a DECISION BRIEF ONLY.
Read N/reports/a24-keys-progress.md (Go key not started), N/reports/a24-review-liverows.md (45 is already proven),
N/reports/a24-middlehelp-progress.md:79-81 and N/reports/a24-depthall-progress.md. Do not redo DONE items 1/3/15/45/47.

THE ASK, independent work first: item 52 needs an engine regression, committed/run red, for Go then the SAME video
set looping before Go lands on every picture page. In src/main/engine/show-engine.ts backgroundLayer's same branch,
preserve the cueId for the same playback along with its startedAt/seek/fade; a genuinely different playback/restart
must not inherit it. Assert the engine command result and serialized/saved snapshot, then next-cue readiness. The
renderer workaround in render/background-slots.ts already fixes 47; keep it and do not edit rendering/audio/output
files. Do not add protocol/schema/bridge changes: folderlist owns those. Prove through the existing supported engine
and snapshot contracts. Phones/stream receive the engine state; include their relevant read-only regressions.

Item 46: the compact card is already built. Prepare a concrete Pro-only Go binding proposal; recommend Ctrl/Cmd+Enter
(Mod+Enter), after checking operator/window/menu conflicts. Space MUST keep Next on show controls as item 1 now does.
The binding/availability is a show-behaviour decision: ask the owner before enabling it, record the answer, continue
engine/Library work while waiting. Once approved, derive the sheet/hint/aria-keyshortcuts from the keymap, dispatch
only the CURRENT ready manual cue's id through the usual serialized action path; ignore repeat/IME/typing/dialog,
practice, Simple, missing/unready/error cues and automatic crossfade cues. A key must never start the hall's pending
cue while practising. Unit-test the actual action guards/current id and key filtering, plus one new native-key e2e.
Do not bypass or duplicate the cue state machine, change readiness/timeouts or move the Go/Cancel controls. Hand any
remaining stacked-long-notice visibility defect to liverows2 with measured evidence; they own LIVE/time-bar layout.

Item 55: reserve the Library search row's existing ? room with Help off as well as on (PresentationList.tsx), so Help
never narrows/moves the search field; test every Library tab, ordinary and long names at 1024x645, search on/off and
Help on/off. Assess Middle's ~158 px title versus the old 194 px without undoing item 6's held room or reintroducing a
wrapped heading; retain the full title/accessibility name. If reclaim needs a layout trade, present its measured
proposal for the owner's decision and retain the OPEN remainder. The stale App.tsx:207 Pro-only comment is claimed by
liverows2: write the exact one-line correction in your progress file for that owner; do not edit App.tsx.

For 54, remove unreachable help.card output slots ONLY in your listed PresentationList, Middle, NextBack, StatusBar,
OpenPlaylist, WallpapersPanel and Panel files. Preserve the help hook's existing card:null return contract until every
claimed caller is cleaned by its owner. ui2 owns LayerBar's slot/comment. Current owners must remove these remaining
slots themselves: liverows2 -> LivePreview; livelooks -> Header's cards array/output; flowscroll -> SabhaFlowPanel;
folderlist -> PlaylistPanel. Record exact caller locations and replacement/deletion suggestions in your progress,
never patch their worktrees. The what-is-this.png picture is DONE (fff1c29e8); no picture or screenshots-spec edit.

For 13, write a short concrete scope/option brief in YOUR progress file referencing the existing comparison page:
rail/drawer, Prepare/Run and command palette as separate owner decisions, effects on show safety and touched files.
Ask for explicit scope approval. No redesign code, new app files or reservation of another owner's files is authorized
by this prompt, even if the owner selects a direction; a separate lead-approved file plan is then needed. Keep 13 OPEN.

CHECKS: affected keymap/useKeymap/keys-sheet/cue-action/engine cue units plus existing help/card-placement units;
e2e your new a25-ui3-followups (including practice isolation), keys-sheet, help-switch, what-is-this, middle-help,
playlist-head, library, video-cue-loop-at-once, video-cue-still, video-cue-crossfade, phone-pages, stream-page,
stream-pictures, focus-keeper, focus-review + the three mandatory operator specs. Existing video-cue-still is
liverows2's: RUN ONLY.
Verify Pro/Simple/practice, 1024x645/1280x720/1410x900, Cmd/Ctrl, Help toggles, keyboard and mouse focus, Motion Off and
reduced motion. Keep engine and help changes in separate commits so either can be reviewed/merged independently.

FILE FENCE: the exact app-relative edit allowlist below is exhaustive. Claim only the files you need, before editing.
Re-read the board at start and before every edit: a later claim wins over this plan; stop that subtask and report the
conflict. Do not edit any file claimed by another piece, even a different region of it. Other ui prompts' files and
all existing claims are read/run only. Tests named as acceptance checks are NOT permission to edit them. Never edit
APP, N/bin, questions.md, lead-plan.md or the uiplan-owned status report. Write your own
N/reports/a25-<piece>-progress.md with date times; report every remaining owner gate/handoff as OPEN there.
Do not silently drop one or claim the whole list is done.
README.md, docs/design.md, docs/operator-guide.md, docs/admin-guide.md and relevant manual pages are already claimed:
put exact proposed documentation sentences in your progress file for their owners, including every required README,
manual and guide change; do not edit those shared files. Document integration remains a lead/owner dependency.

Red first: commit and demonstrate the failing regression BEFORE its product fix. No new library/download, test
loosening, timeout increase, skip, retry-into-green, push or phase1 merge. Use the configured owner's identity only.
Heavy checks use N/bin/heavy worker / N/bin/checks / N/bin/unit. Local e2e is allowed only for your OWN NEW spec,
quietly through the lock; existing specs run via ci-ask. Run Prettier, eslint, all required typechecks including
tsc --noEmit --composite false -p tsconfig.e2e.json through the lock, Unicode check and meaningful named units before
CI. At most TWO Windows and TWO Mac asks total, including red asks, unless the lead authorizes more. Both final asks
include live-sections, operator-fit and a11y-keyboard, and the checks listed below. Read real job-log counts; no unit=-.
Do not write a test solely for deletion of a null slot; preserve and run the existing behavior regressions.
End with the common DONE line (WINDOWS-GREEN s59-a25-<piece> <sha>: Windows <id> e2e P/0/0; Mac <id> P/0/0;
Mac specs: <list> unit=<real file> ...), or BLOCKED with the exact unresolved gate and recommendation. Tell the owner.

EDIT ALLOWLIST (app-relative; create a listed missing file only if the implementation needs it):
- `src/main/engine/show-engine.ts`
- `src/main/engine/video-cue.test.ts`
- `src/main/engine/show-engine.test.ts`
- `src/shared/keymap.ts`
- `src/shared/keymap.test.ts`
- `src/renderer/src/operator/actions.ts`
- `src/renderer/src/operator/actions-import.test.ts`
- `src/renderer/src/operator/cue-go-action.test.ts`
- `src/renderer/src/operator/useKeymap.ts`
- `src/renderer/src/operator/useKeymap.test.ts`
- `src/renderer/src/operator/KeysSheet.tsx`
- `src/renderer/src/operator/keys-sheet.test.ts`
- `src/renderer/src/operator/VideoCueStrip.tsx`
- `src/renderer/src/operator/PresentationList.tsx`
- `src/renderer/src/operator/Middle.tsx`
- `src/renderer/src/operator/NextBack.tsx`
- `src/renderer/src/operator/StatusBar.tsx`
- `src/renderer/src/playlists/OpenPlaylist.tsx`
- `src/renderer/src/wallpapers/WallpapersPanel.tsx`
- `src/renderer/src/ui/Panel.tsx`
- `tests/e2e/a25-ui3-followups.spec.ts`
- `tests/e2e/middle-help.spec.ts`
- `tests/e2e/keys-sheet.spec.ts`

## Settled owner decisions: QA25-UI-GATES, 30 Nov 11:50

The owner has ALREADY chosen "Cmd/Ctrl+Enter, Pro only" for item 46: only the current ready manual cue, never practice or Simple Mode; Space keeps Next. This supersedes the unanswered Go-binding gate above. Check conflicts and prove the existing action guards/serialization, without asking the same binding again. Item 13's feature-moving redesign and item 55's title trade remain subject to their concrete decision briefs; the Go answer does not approve them. All existing file fences and show-control invariants hold.

Lead recorded 2026-11-30 11:59:59 AEDT; source: N/questions.md QA25-UI-GATES and owner hand-in in lead chat.

## Released caller handoff after folderlist integration

Lead 2026-11-30 12:12:32 AEDT: folderlist d330c49a5 is reviewed MERGE and integrated in phase1 0be926329, full merge-checks ALL CLEAN. Its file claims are released. Extend the EDIT ALLOWLIST by this one file for item 54 only:

- `src/renderer/src/playlists/PlaylistPanel.tsx`

You may claim/remove its unreachable help.card slot, preserving the hook's card:null contract and every existing folder drop/import/rename/Undo path. This supersedes the old instruction that the now-finished folderlist builder must remove this caller. Run tests/e2e/library-folder-playlist.spec.ts as a read-only neighbor in the acceptance manifest if you edit this caller. Do not alter its behavior or the folderlist units. Other claimed callers remain with their active owners.


## CURRENT OWNER OVERRIDE — 2026-12-01 09:16:30 AEDT

Owner: “remove 19:0 freeze, new freeze thursday 19:00”; then “start with 10 chats here. freeze is thursday 19:00”.

The alpha.25 feature freeze is THURSDAY 3 DECEMBER 2026 at19:00 AEDT (UTC+11), 2026-12-03T19:00:00+11:00. This replaces the old Tuesday1December release timetable, including the08:00 readiness cutoff/noon freeze/19:00 publication deadline and its automatic alpha.26 deferral. Those older dates are HISTORY, not current instructions. Publication timing is UNSET and will be planned after the new freeze; no invented new publish deadline. All formerly26scope remains targeted25, with proof/review/shipping holds unchanged.

Account A now has TEN TOTAL chats: this lead+nine workers. Account B keeps its separate one lead+up toten workers. No subagents. Reuse the existing five A builders; four new A chats perform independent reviews/scope/integration audits, not duplicate B implementation. Sole phase1/release owner A, both typed gate/publish goes still absent. One global local-heavy lock and memory/swap pause rules remain.

## LATEST OWNER SUBAGENT PERMISSION — 2026-12-01 09:23:35 AEDT

Owner: “use subagents if required”. Subagents are now permitted when needed; this supersedes earlier blanket no-subagents instructions. Keep TEN MAIN USER CHATS in accountA (lead+nineworkers); B retains onelead+up totenmainworkers. Use subagents for necessary, distinct scopes; no automatic fan-out or duplicated source ownership. Parent remains responsible for claims, correctness, CI budgets and final handoff. Subagents create no additional user-owned chats and cannot independently expand scope/CI/release permissions. The one global local-heavy lock and memory/swap guards apply across every chat/subagent. Prefer light read-only delegated analysis while existing builders own implementation. Freeze remains Thu3Dec2026 19:00AEDT; publication timing UNSET.
