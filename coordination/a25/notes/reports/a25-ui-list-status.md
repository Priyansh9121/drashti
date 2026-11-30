# alpha.25 UI list status and builder plan

Audited 2026-11-30 10:22:34 AEDT. N = `${NOTES_ROOT}`. APP = `${APP_ROOT}`.
Read-only local `phase1` = `b27ef6de20933ca83dc523df589eae7a6f1e4aa3` (`b27ef6de2`, published alpha.24). The app checkout was clean.
Read the planner, both common-rule chains, UI list 1–55, release-lead notes, relevant decisions/reviews/handovers,
current source/tests, reachable history and saved item-45 CI results. No app code was edited; no build, test, browser,
CI ask, new download, worktree or commit was made. DONE below is a source/history disposition, not a new hands-on or
fresh CI certification. All listed DONE commits are verified ancestors of this phase1. Item 45's isolated mutants are
explicitly exceptions: evidence only, not integrated commits.

**41 DONE; 14 OPEN.** OPEN numbers: 2, 7, 13, 19, 34, 43, 46, 49, 50, 51, 52, 53, 54, 55.
Duplicates 2/49, 7/51 and 19/53 are one implementation each. A partially fixed item stays OPEN.
Item 10 is done within its approved pin; stronger ring scope is 50. Item 29 is a documented intentional keeper,
not a claim that persistent will-change was removed. Item 36's duplicate announcement is fixed; hidden hints remaining
readable is the recorded policy. Item 45's missing original-base run was resolved by targeted mutation proof.

Paths under `operator/`, `ui/`, `appearance/`, `help/`, `render/`, `practice/`, `screens/`, `access/`, `playlists/` and
`styles/` in the table are relative to `APP/src/renderer/src/`; paths starting `src/`, `tests/` or `docs/` are APP-relative.

| # | Status | Fix / current evidence | Remaining owner |
| --- | --- | --- | --- |
| 1 | DONE — `2292e9db7` | Keyboard-origin focus is tracked separately from Chromium’s :focus-visible. Space activates a keyboard-focused non-show button; show controls, mute/mode switches and mouse-focused buttons keep Next. `operator/useKeymap.ts:62`, `focus-origin.ts`; merged in `7465f1b28`. | — |
| 2 | OPEN | `src/main/appearance/appearance-service.ts:187` still sets `depth: this.settings.choice === FOLLOW`. The 28 Nov 02:38 decision explicitly returned the all-appearance scope to the owner. Same work as 49. | ui1; owner decision |
| 3 | DONE — `2292e9db7` | `operator/KeysSheet.tsx:29` has Simple’s own working-key groups and Help-menu access; merged in `7465f1b28`. | — |
| 4 | DONE — `050437390` | `operator/StatusLine.tsx:153` counts public visible/audible layers; `b18bfdaf4` also includes public caption bands. Merged in `eba192a59`. | — |
| 5 | DONE — `4ad68bfbb` | `access/AccessOfflineNotice.tsx:24` draws days/hours/minutes in the held status-bar room. Final status integration `1a628c7a7`. | — |
| 6 | DONE — `881404284` | Held ? rooms in playlists, wallpapers, slides and the open-playlist header; `050437390` holds the top-bar rooms too. Integrations `a526c017e` and `eba192a59`. Library-search exception is 55. | — |
| 7 | OPEN | `operator/LayerBar.tsx:116,151` still centers compact squares in rooms sized by unseen lit controls. The owner’s compact-icon rule remains; 28 Nov 02:46 leaves A/B spacing to the owner. Duplicate 51. | ui2; owner decision |
| 8 | DONE — `661abd11e` | `ui/fold.ts:99,115` and `ui/Panel.tsx:102` clear arrival state on the body’s finish/cancel and narrow the show-control copy guard. Integrated in `31b8ba69f`. | — |
| 9 | DONE — `7ba7f5bd5` | `appearance/AppearanceDialog.tsx:49` uses `DepthPreview` for Follow. Help menu already merged in `c0bfe5e7d`; preview integration `a21736cff`. | — |
| 10 | DONE — `9049da442` | The approved pill improvement is present (about 1.14:1 rest / 1.18:1 press, words 4.5:1); ring is raised to #d42a314b within the existing <0.3 alpha pin. `styles/look-depth.css:47,318`; integrated `a21736cff`. A stronger-than-pin ring is separately OPEN as 50. | — |
| 11 | DONE — `1d72e7955` | Focus integration fixes LIVE-scroller rings; `4ad68bfbb` and `3351a2c39` keep status-bar rings whole, with an inset rule in `operator/status-bar.css:7`. See `tests/e2e/focus-keeper.spec.ts:220` and status-bar regressions. | — |
| 12 | DONE — `ba57364ed` | `ui/motion.ts:539,600` copies original canvas pixels before attaching a leaving copy. Integrated `31b8ba69f`. | — |
| 13 | OPEN | Feature-moving v1 directions have no implementation in this scope; the 28 Nov 02:34 scope guard explicitly excludes rail/drawer, Prepare/Run and command-line changes. The comparison is `N/reports/ui-directions/compare-v1-moving-features.html`. | ui3 decision brief only; owner approval before any implementation |
| 14 | DONE — `fff1c29e8` | 147 manual pictures were retaken for alpha.24, including `docs/screenshots/access-offline.png`, `live-zoom.png` and `what-is-this.png`; integrated `5d8323538`. No new picture run needed for this historical finding. | — |
| 15 | DONE — `b223fe298` | `tests/e2e/look-depth.spec.ts:206` now probes painted boxes and stacking rather than pointer hit-testing, including thin clipped rows. Executable fixtures in `src/main/look-depth-corners.test.ts` cover pointer-free boxes and 3 px slivers. Integrated `a21736cff`. | — |
| 16 | DONE — `881404284` | `playlists/OpenPlaylist.tsx` icon-only From a Link… / Add files… titles start with those names; playlist-head assertions changed with the product. Integrated `a526c017e`. | — |
| 17 | DONE — `4ad68bfbb` | Fixed Sound/screens/calendar/Help rooms in `operator/StatusBar.tsx:55`; later crowded/calendar fix `cbf8e1a43`. Integrated `1a628c7a7`. | — |
| 18 | DONE — `c708a63a7` | `ui/focus-keeper.ts:174,187` and Dialog recover the outside opener/region after close, including the screens dialog. Follow-up `9ecd80b20`; integrated `1d72e7955`. | — |
| 19 | OPEN | `styles/look-depth.css:154` still draws the column ring with ::after at z-index 100. Under-content ring plus top/foot layout fixes was explicitly deferred. Duplicate/further findings in 53. CSS is now claimed by livelooks. | ui1 layout/tests; CSS handoff to livelooks; integrate after liverows2 |
| 20 | DONE — `2bc230027` | `help/WhatIsThis.tsx:263` portals cards to document.body; `card-place.ts` places them over the window. No caller-flow growth. Integrated `13c66a486`. | — |
| 21 | DONE — `881404284` | `operator/Middle.tsx:145` uses `keepRoom: true`; the 1024 Help-induced extra row is covered by middle-help. Integrated `a526c017e`. | — |
| 22 | DONE — `2bc230027` | The layer-bar card now uses the same portal; its old caller slot always receives null. No quick-pin movement. Integrated `13c66a486`; dead slot is cleanup 54. | — |
| 23 | DONE — `2bc230027` | `help/WhatIsThis.tsx:102` returns focus to the Help switch when Help is turned off. Later `bad2d74de` fixes the complete Tab circuit; integrated `13c66a486`. | — |
| 24 | DONE — `2292e9db7` | `operator/KeysSheet.tsx` renders HOLD_FOR_KEYS from shared/window-keys, including Option on Mac. Integrated `7465f1b28`. | — |
| 25 | DONE — `2292e9db7` | `gallery/Gallery.tsx:41,52` derives key text from KEYMAP/keyText/shortcutText by platform. Integrated `7465f1b28`. | — |
| 26 | DONE — `2bc230027` | Portal card placement bounds the Stage card below the header, clear of LIVE and the bars; resize alignment follow-up `fef3bab77`. Integrated `13c66a486`. | — |
| 27 | DONE — `de1870901` | Stage 1 places LIVE’s lines below picture/Next/Back/Oops; cue/zoom are below those controls too. `operator/LivePreview.tsx:227`, App/Simple roots; integrated `662beb4ea`. New/growing time bars moving the lower Go/zoom controls remain 43. | — |
| 28 | DONE — `a29cafc76` | Layer-bar lit clears, covers and Clear all retain their look on hover; brightness hover removed. Integrated `1390154fb`; `tests/e2e/bar-looks.spec.ts`. | — |
| 29 | DONE — `031b255b9` | Resolved by an explicit intentional-retention disposition, not removal: `operator/PanelWarmUp.tsx:275` explains the 32×16 chip-only keeper layer’s persistent will-change. It preserves a multisampled GPU drawing kind, and its unit pins that behavior. Integrated via `31b8ba69f`. No new trace or performance claim made by this audit. | — (retain the reviewed keeper) |
| 30 | DONE — `050437390` | Announcements’ waiting-state colours change immediately in `operator/Header.tsx`; topbar red `b7d104a09` covers this. Integrated `eba192a59`. | — |
| 31 | DONE — `f584ea68a` | `src/main/media/media-protocol.ts:295,403` returns a bodyless no-store 204 for a known video’s not-yet-made still; genuine refusals remain 404. Integrated `dfde46758`. | — |
| 32 | DONE — `050437390` | `operator/StatusLine.tsx:201` says Cleared when Off, or Live … (cleared) only while another public layer remains live. Integrated `eba192a59`. | — |
| 33 | DONE — `a29cafc76` | Off-state Wallpaper/Black-out use the zone-aware field edge at >=3:1, with no size change. Integrated `1390154fb`; bar-looks covers named appearances and Depth. | — |
| 34 | OPEN | Status controls are now 24 px (`4ad68bfbb`, `3351a2c39`); Music switch and sliders are 24 px (`473e92aab`). Splitters still use 8 px targets (`ui/Splitter.tsx:105`), and the spacing proof omits customized scrollbar targets. `N/reports/a24-review-targets.md` MUST-1 and `0583edaf9` retain this remainder. | ui1, splitters only |
| 35 | DONE — `c708a63a7` | Region recovery covers disabled/removed controls, playlist close, screens X/Stage and mode changes. `9ecd80b20` recovers disabled focus at the mutation checkpoint; integrated `1d72e7955`. | — |
| 36 | DONE — `a29cafc76` | Duplicate shortcut announcements removed: explicit labels omit chips where aria-keyshortcuts carries the key; other controls omit the first metadata key already in their name. Hidden key hints remaining readable is the recorded policy, not a new removal task. Integrated `1390154fb`; review `a24-review-bar.md` item 36. | — |
| 37 | DONE — `2bc230027` | `help/WhatIsThis.tsx:308` sets `describes={false}` on the same-name tooltip; the ? has its own name once. Integrated `13c66a486`. | — |
| 38 | DONE — `ff1c29d87` | `ui/Panel.tsx:18,28,168` supplies original-case names despite visible uppercase styling; native accessibility-tree assertions added. Integrated `31b8ba69f`. | — |
| 39 | DONE — `050437390` | Audience/Stage switch tooltips start with their names; the topbar follow-up explicitly tests both states. Integrated `eba192a59`. | — |
| 40 | DONE — `833253d0d` | `screens/ScreensSaid.tsx:118` uses each part’s own shared saidTips, including Dismiss for X. Integrated `18584f1cd`. | — |
| 41 | DONE — `881404284` | Playlist-tree first-row ring has room; status-bar controls use whole/inset rings (`4ad68bfbb`, `3351a2c39`). Integrated `a526c017e` / `1a628c7a7`. | — |
| 42 | DONE — `3f34dbdfd` | `practice/PracticeShow.tsx:63` draws no show-cue card or show zoom; the show’s pending cue survives practice. Integrated `662beb4ea`. | — |
| 43 | OPEN | `markers/PlayingBars.tsx:42,71` holds the tallest observed height while controls are below it, so an arriving/growing/second bar can still increase it. Stage 2 red `4deebc27a` is not in phase1; existing continuation owns this work. | EXISTING liverows2 only; no ui prompt edits these files |
| 44 | DONE — `fff1c29e8` | `docs/screenshots/live-zoom.png` was refreshed with the alpha.24 picture round. Integrated `5d8323538`. | — |
| 45 | DONE — `c3c4c1948` | Inherited Cancel/Pause and Tab-order checks now have independent mutation-red proof: `6b721c74a` / run 46036597291 and `7b554be70` / run 46036630014 each fail the intended check. Mutants are NOT in phase1 and must never merge. Current checks integrated with `662beb4ea`; `N/reports/a24-review-liverows.md:73` and both saved result files confirm proof. | — (verification debt closed; historical base-run absence remains historical) |
| 46 | OPEN | Compact/300 px safe cue card is built (`de1870901`, integration `662beb4ea`), but shared/keymap has no cue-Go action/key and `VideoCueStrip.tsx:119` only dispatches from its button. Keys handover explicitly says the new key was not started. Long-notice reachability still needs a fresh integrated check. | ui3: Go key; liverows2 retains layout ownership |
| 47 | DONE — `b0c42c92a` | `render/background-slots.ts:149` retains a pending playback’s cueId when the same playback is updated before Go lands; loop-at-once regressions exist. Integrated `753c5e2a0`. The engine/state counterpart remains 52. | — |
| 48 | DONE — `4ad68bfbb` | `screens/ScreensSaid.tsx:153,169` supplies `aria-description={tips.described}` for Stage actions while same-name tooltips remain undescribed. Integrated `1a628c7a7`. | — |
| 49 | OPEN | Duplicate of 2, confirmed by the current Follow-only condition at appearance-service.ts:187 and the later 28 Nov deferral. One implementation/decision, not a second task. | ui1; same gate as 2 |
| 50 | OPEN | Current ring is #d42a314b (about 1.28:1 dark / 1.56:1 light) and `src/main/look-depth.test.ts:246` still pins alpha <0.3. Stronger dark-ring contrast would change a design pin; only the owner can authorize that. Frame already meets >=3:1. | ui1 decision/tests; approved CSS handoff to livelooks |
| 51 | OPEN | Duplicate/further options for 7. Current 32 px compact squares and large held rooms are unchanged; filling a room would reverse the owner’s compact-icon rule. | ui2; same spacing decision as 7 |
| 52 | OPEN | `src/main/engine/show-engine.ts:2898` same-media backgroundLayer branch preserves startedAt/fade/seek but omits current.cueId. Renderer-only preservation at background-slots.ts:149 does not fix phones, stream snapshots or persisted state. | ui3; engine red before fix |
| 53 | OPEN | Duplicate/further constraints for 19: ::after/z=100 remains, and top/foot/scrolling rows need protection before moving the ring under content. Layout/stand/fit and GPU guards are part of the acceptance, not just a pseudo-element rename. | ui1; coordinate with liverows2 without editing its claims |
| 54 | OPEN | `help/WhatIsThis.tsx:333` still returns card:null; dead caller slots remain in Panel, Middle, OpenPlaylist, LayerBar, StatusBar, NextBack, LivePreview, Header, PresentationList, WallpapersPanel, PlaylistPanel and SabhaFlowPanel. LayerBar’s :302 comment still says in-flow. The screenshot part is DONE in `fff1c29e8`. | ui2: LayerBar only; ui3: unclaimed callers; claimed callers stay with current owners |
| 55 | OPEN | `operator/PresentationList.tsx:241` still lacks keepRoom, so SearchBox’s ? consumes 28 px on Help-on. `operator/App.tsx:207` still says Keyboard Shortcuts is Pro-only (claimed by liverows2). Middle’s ~158 px title is the documented cost of holding the 36 px help room; retain full-name title and assess any reclaim without restoring movement. | ui3: Library/title; App comment handoff to liverows2 |

## Dispatch and ownership

| Prompt | OPEN items / scope | Start and dependencies |
| --- | --- | --- |
| `N/vscode/codex-a25-ui1.md` | 2/49 Depth for all, 19/53 under-content corners, remaining 34 splitters, 50 stronger ring | 34 and unclaimed layout/test work actionable; 2/49 and 50 need owner decisions. ALL look-depth.css changes are a handoff to livelooks, which claimed it during planning. Read/run liverows2/GPU guards, never edit their claims. |
| `N/vscode/codex-a25-ui2.md` | 7/51 bottom-bar spacing, 54 LayerBar slot/comment only | Owner chooses measured spacing design before changed show-control presentation. Cleanup can proceed. |
| `N/vscode/codex-a25-ui3.md` | 46 Go key, 52 engine cueId, 54 other unclaimed callers, 55 Library/title; 13 decision brief only | Engine/Library/cleanup actionable. Go binding and feature-moving redesign remain owner gates. Claimed-callsite cleanup goes to current owners. |
| Existing `N/vscode/codex-a25-liverows2.md` | 43 | Already owns App, SimpleApp, LivePreview, PlayingBars and video-cue-still. Do not start a duplicate builder. |

The three app-file EDIT ALLOWLISTS below are closed and pairwise disjoint. They have **zero intersection with the live
board claims checked at 2026-11-30 10:22:34 AEDT**, including the livelooks/folderlist/flowscroll/audio/motionpanels/editfocus/phonepics
claims. Read/run overlap is intentional: every branch still runs mandatory operator guards. The planner claims only
its N/ output files; these app lists are planned ownership, not permission to override a subsequent claim. Builders
must recheck/claim at launch and before editing; if a new claim intersects, report and hold that subtask.

Shared claimed docs stay with their owners. Each builder supplies exact README/manual/guide wording in its own
progress file; current doc owners/lead apply it. Do not mark the affected user-visible item DONE until required doc
handoffs land. No generated prompt edits README, design.md, operator-guide.md, admin-guide.md, manual/live.md or
manual/settings.md. No prompt edits app.css, look-depth.css, Header, appearances.ts, AppearanceDialog, WarmUp, PanelWarmUp, App,
SimpleApp, PlayingBars, LivePreview, PlaylistPanel, SabhaFlowPanel, screenshots.spec or the shared IPC/bridge files.

### Claim-preserving handoffs (still OPEN until applied)

| Item | Current owner | Exact remaining work (the new prompts do not edit these files) |
| --- | --- | --- |
| 43 | liverows2 | Finish/prove first/new/growing/second time-bar stability for Go/Cancel/zoom using the existing red handover. |
| 54 | liverows2 | Remove `src/renderer/src/operator/LivePreview.tsx:189`'s null help.card wrapper. |
| 54 | livelooks | Remove `src/renderer/src/operator/Header.tsx:126`'s always-empty cards array and its output. |
| 54 | flowscroll | Remove `src/renderer/src/sabha-flow/SabhaFlowPanel.tsx:168`'s null help.card slot. |
| 54 | folderlist | Remove `src/renderer/src/playlists/PlaylistPanel.tsx:265`'s null help.card slot. |
| 55 | liverows2 | Change `src/renderer/src/operator/App.tsx:207` comment to `Help > Keyboard Shortcuts… (both modes).` |
| 2/19/49/50/53 | livelooks/lead | Apply ui1's reviewed exact CSS hunks in claimed `src/renderer/src/styles/look-depth.css`; owner approval first for 2/49/50. Reconcile depth type comment/Follow-choice copy and preserve pure white. ui1 does not edit or override that stylesheet. |

Leave WhatIsThis's `card: null` API in place while claimed callers still consume it; deleting that return shape first
would break someone else's checkout. Item 54 is deliberately split by caller, with LayerBar exclusively ui2 and the
other unclaimed callers exclusively ui3. The screenshot portion is already DONE.

## Pending decisions and recommendations

These are planning gates, not new approval for changes. They are also recorded in `N/reports/a25-uiplan-progress.md`.
No answer was inferred from the expired 28 Nov delegation or the instruction to plan.

1. **2/49 — Depth scope:** recommend extending Depth structure while retaining each named palette and livelooks'
   #FFFFFF ground. The later 28 Nov C explicitly returned this to the owner; confirm before implementing.
2. **50 — ring pin:** recommend a measured >=1.5:1 dark ring, keeping frame >=3:1/words >=4.5:1. Explicit design-pin
   approval is required before replacing the existing alpha<0.3 test contract; never loosen a verdict to get green.
3. **7/51 — spacing:** recommend measured option B (narrower held rooms, omit lit decorative icons at the approved
   breakpoint) to preserve compact dimmed empty clears. Option A reverses the owner's confirmed compact-icon rule.
4. **46 — key:** recommend Pro-only Ctrl/Cmd+Enter after checking conflicts, using only the current ready manual cue.
   Space continues Next. Owner confirms the binding before it can affect the hall.
5. **13 — moving features:** recommend keeping this out of the three build scopes until the owner selects an exact
   direction and the lead produces a separate file plan. ui3 prepares that concrete decision brief; no redesign code.
6. **55 — title room:** the ~158 px heading is the explicit 36 px held-help trade, not the Library search movement.
   ui3 measures whether it can reclaim text room without movement; any new trade comes to the owner with evidence.

## Release-note carryover outside this UI split

Read `N/release/a25-release-lead-notes.md`. Its non-UI items are not silently assigned to these prompts:
audiodrop is the owner's first task and has its own claimed builder; flowscroll/livelooks/folderlist/motionpanels/
editfocus/phonepics already have dedicated prompts. The optional studiofonts change is unmerged work, not UI DONE.
Caption model cold-load warming, audio-queue:126's unchanged 33 ms bound, and short-window Messages room stay with the
lead/existing owners. Practice cue (42), focused Space (1) and help rooms are now in phase1. Go scheduling notes are
historical: phase1 already contains goquiet `b9faf3519`; do not start the old proposed diagnosis blindly.
Black Messages follow-ups must use the latest phase1: `f9495fb1b` changes/unskips the drag test after `20596431c`'s
temporary skip, so the older request to simply unskip it is stale. This is source/history checking, not a new runtime
verdict on Messages. Item 43 and the ~144 px sections below LIVE remain the existing liverows2 task.

## Editable manifests

### ui1

EDIT ALLOWLIST (app-relative; create a listed missing file only if the implementation needs it):
- `src/main/appearance/appearance-service.ts`
- `src/main/appearance/appearance-service.test.ts`
- `src/main/look-depth.test.ts`
- `src/main/look-depth-corners.test.ts`
- `src/renderer/src/appearance/AppearancePreview.tsx`
- `src/renderer/src/appearance/DepthPreview.tsx`
- `src/renderer/src/appearance/follow-preview.test.ts`
- `src/renderer/src/operator/Layout.tsx`
- `src/renderer/src/operator/live-stand.ts`
- `src/renderer/src/operator/live-stand.test.ts`
- `src/renderer/src/ui/Splitter.tsx`
- `src/renderer/src/ui/splitter-targets.css`
- `src/renderer/src/ui/splitter-targets.test.ts`
- `tests/e2e/look-depth.spec.ts`
- `tests/e2e/targets-24.spec.ts`
- `tests/e2e/a25-ui1-depth-targets.spec.ts`

### ui2

EDIT ALLOWLIST (app-relative; create a listed missing file only if the implementation needs it):
- `src/renderer/src/operator/LayerBar.tsx`
- `src/renderer/src/operator/layer-clears.ts`
- `src/renderer/src/operator/layer-clears.test.ts`
- `tests/e2e/bottom-bar.spec.ts`
- `tests/e2e/bar-looks.spec.ts`
- `tests/e2e/a25-ui2-bar-spacing.spec.ts`

### ui3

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

## Validation

- Exactly 55 numbered status rows, each DONE or OPEN; 41/14 counts checked.
- Every primary DONE SHA resolves and is an ancestor of audited phase1; item-45 mutant SHAs are evidence only.
- Current code inspected for every finding; saved reviews/CI used as historical evidence, never a new run claim.
- Pairwise edit-manifest intersection is empty; intersection with the timestamped board snapshot is empty.
- No app changes, builds, tests, CI asks, downloads, worktrees or commits by this planner.

PLAN READY: ui1 2/19/34/49/50/53, ui2 7/51/54(LayerBar), ui3 13/46/52/54(other callers)/55

## Lead update: owner gates answered 30 Nov 11:50

Recorded by lead 2026-11-30 12:05:58 AEDT; source questions.md QA25-UI-GATES. This supersedes the earlier PENDING decision wording, without marking unimplemented items DONE.

- 2/49: owner "Yes, Depth for all"; each palette retained, pure White #FFFFFF.
- 50: owner "Yes, stronger ring"; dark ring >=1.5:1, frames >=3:1 and words >=4.5:1. Replaces the old alpha<0.3 design pin with the approved measured contrast contract.
- 7/51: owner "B: narrower rooms"; omit lit decorative icons at the chosen breakpoint, preserve compact dimmed empty icons, words/keys in names/tooltips, fixed show-control targets between states.
- 46: owner "Cmd/Ctrl+Enter, Pro only"; only current ready manual cue, never practice or Simple, Space remains Next.
- Item 13 feature-moving scope and item 55 title trade remain with their concrete builder briefs. File-ownership/geometry/GPU and documentation integration requirements remain.

ui1/ui2 already have active worktrees/progress; do not create duplicates. ui1 received matching owner answers in its own chat at 11:56. ui2's lead answer and all three prompts now record the settled gates.
