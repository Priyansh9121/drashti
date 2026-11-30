# a25-ui3 progress

- 2026-11-30 22:13:36 AEDT: Started; all required common chains, current UI plan/board, a24 keys/liverows/middlehelp/depthall evidence read. Created isolated N/wt/a25-ui3 branch s59-a25-ui3 from newest local phase1 e327ffe93; clean, configured owner Priyansh9121 verified. No APP edit, CI ask, download or new dependency.
- 2026-11-30 22:13:36 AEDT: Item46 settled owner answer from prompt: “Cmd/Ctrl+Enter, Pro only”; only current ready manual cue, never practice/Simple; Space keeps Next. No repeated binding question. Item13 decision brief only OPEN; item55 title trade OPEN.
- 2026-11-30 22:13:36 AEDT: FILE CONFLICT / OPEN55 and54: motionpanels renewed PresentationList.tsx/OpenPlaylist.tsx/Panel.tsx at19:34:20; liverows2 claimed NextBack.tsx at11:54:57. These files are read/run ONLY; no edits or overriding claims. Library keepRoom and four caller deletions require their owners or a later explicit lead release. PlaylistPanel cleanup released12:12:32 claimed for null-slot deletion only. Other callers/docs stay with current owners.
- 2026-11-30 22:13:36 AEDT: Starting engine regression red first; engine/help changes will have separate commits. CI allowance Windows0/2, Mac0/2.

- 2026-11-30 22:16:47 AEDT: OWNER deadline steering: alpha.25 publishes before19:00 AEDT Tue1Dec; piece must be Windows AND Mac green by08:00 Tue1Dec or moves alpha.26. Smallest correct fix; no extra scope.
- 2026-11-30 22:16:47 AEDT: Engine RED6a2bf75d0 committed/run: video-cue.test.ts2failed/11passed (unit-221445.log), both immediate-loop paths lose cueId. FIXaf811404b preserves cueId only in backgroundLayer same-playback branch. Supported command results, JSON engine snapshots, savedFrom future-Go pause, phone/stream EngineMirror patches, next cue readiness and different/restarted identity covered. Locked units169/169 in3files (unit-221454.log). Renderer workaround untouched; no audio/output/schema/bridge edit.

## OPEN documentation integration: exact proposed sentences

Shared docs remain read-only; source addition needs matching key rows before CI because guide.test.ts and keys-manual.test.ts enumerate KEYMAP. Lead/owners must integrate these exact proposals, then release a phase1 commit for this builder to merge before final checks.

- README.md (operator keys): “In Pro Mode, Cmd+Enter on a Mac or Ctrl+Enter on Windows starts the current ready cued video. It does nothing during practice, in Simple Mode, while typing or in a dialog, or for an automatic crossfade cue; Space keeps Next on show controls.”
- docs/manual/keys.md, OPERATOR key table, add row (Windows / Apple silicon / Intel): `| Go cued video (Pro Mode, current ready manual cue only; never while practising) | **Ctrl+Enter** | **⌘↩** | **⌘↩** |`.
- docs/manual/live.md: “When Cue ready is shown for a manual cue in Pro Mode, press Cmd+Enter on a Mac or Ctrl+Enter on Windows to Go. Practice and Simple Mode leave this key alone; Space remains Next on show controls.”
- docs/operator-guide.md, show keys table/paragraph: “In Pro Mode, **Cmd+Enter** on a Mac or **Ctrl+Enter** on Windows starts the current ready manual video cue. The key does nothing in practice, Simple Mode, a field or a dialog, or for an automatic crossfade cue; Space remains Next on show controls.”
- docs/parallel-run.md, Keys at a glance table: `| **Cmd+Enter** / **Ctrl+Enter** (Pro Mode, outside fields and dialogs) | Go the current ready manual video cue; never in practice or Simple Mode, and never an automatic crossfade cue |`. Preserve the words-editor row.
- docs/design.md: “The Pro-only Go key is derived from KEYMAP (Mod+Enter), guarded against practice, mode, missing/unready/error and automatic cues at execution time, and serialized with the existing operator actions using the current engine cue id.”
- docs/admin-guide.md: “The Pro-only cued-video key is Cmd+Enter on a Mac and Ctrl+Enter on Windows; it starts only the current ready manual cue and never the hall cue while practising. Space keeps Next on show controls, and the cue must finish preparing before Go can act.”
- Library Help wording after owner fix only (README/manual Library/operator guide): “Turning Help on or off keeps the Library search field in the same place and at the same width on every Library tab.” This sentence is PROPOSED, not currently true.
- CHANGELOG proposal: “Pro Mode gains Cmd/Ctrl+Enter for the ready cued video; same-video loop settings preserve a pending Go in engine snapshots.”

## Item13: decision brief only — OPEN

Reference: N/reports/ui-directions/compare-v1-moving-features.html (existing comparison; recommendation A then B is historical, not current scope approval). Three independent owner decisions: (A) rail/drawer replaces stacked tools with one open tool and a keyboard toolbar; (B) Prepare/Run adds a separate show workspace and changes Simple Mode; (C) command palette adds searchable actions with confirmation for show-changing choices. Recommend defer all implementation to alpha.26 under this deadline. A separate lead-approved file plan is required even after an owner selects a direction; no redesign code, new app files or file reservations are authorized.

- Rail/drawer affects operator/App.tsx, operator/LiveColumn.tsx, simple/SimpleApp.tsx, ui/Panel.tsx, focus/section/fit specs and LIVE/operator/design docs. Show safety: preserve current show keys, Go/Cancel positions, visible running tools and focus recovery when switching tools.
- Prepare/Run additionally affects operator/Layout.tsx, Header.tsx, mode stores, SimpleApp and mode/keyboard/operator acceptance. Show safety: prevent hidden pending cues and mode changes from changing live output, retain a reachable Clear/Back/Next and current cue state in both rooms.
- Palette additionally affects shared/keymap.ts, operator/useKeymap.ts, actions.ts and an as-yet-unapproved dialog file plus keyboard/focus specs. Show safety: choosing a command must distinguish preparing from taking live, recheck current state at execution, and never send a hall command during practice.
- Explicit scope question for owner: defer all feature-moving work to alpha.26 (recommended), or explicitly approve one of A/B/C for a separate lead-approved plan? Item13 remains OPEN either way in ui3.

- 2026-11-30 22:18:07 AEDT: OWNER item13 answer verbatim: “Defer all redesign to alpha.26 (Recommended)”. Item13 remains OPEN/deferred; brief only; no redesign code/files/claims.
- 2026-11-30 22:18:07 AEDT: Deleted unreachable card slots ONLY in owned Middle:250, StatusBar:336, WallpapersPanel:309 and released PlaylistPanel:279 (original base lines); no hook contract, behavior, layout or folder path change. Existing help/card regressions will validate behavior; no deletion-only test.

## OPEN54/55 caller and comment handoffs (base e327ffe93 lines)

- motionpanels owns PresentationList.tsx:241: change `useWhatIsThis('library')` to `useWhatIsThis('library', { keepRoom: true })` for item55; at:353 delete the whole `{help.card}` line for54. Library tab/search measurement will be attached by ui3; source remains untouched.
- motionpanels owns OpenPlaylist.tsx:1266: delete `{help.card && <div className="min-h-0 overflow-y-auto pt-2">{help.card}</div>}`.
- motionpanels owns ui/Panel.tsx:194 and:339: delete both `{help.card}` output lines.
- liverows2 owns NextBack.tsx:140: delete `{help.card && <div className="pt-2">{help.card}</div>}`; no other change needed for54.
- liverows2 owns LivePreview.tsx:193: delete `{help.card && <div className="-mx-3">{help.card}</div>}`.
- livelooks owns Header.tsx:126: delete `const cards = [stream.card, phones.card, announcements.card].filter(Boolean);`; at:250 delete `{cards.length > 0 && <div className="shrink-0 pt-2">{cards}</div>}`. Correct its:122-123 comment to “What is this? for Stream, Phones and Announcements: each ? beside its button opens a portalled card; its room is held while Help is off, so Help moves nothing in the bar.”
- flowscroll owns SabhaFlowPanel.tsx:170: delete the whole `{help.card}` line.
- ui2 owns LayerBar slot/comment; keep that owner.
- liverows2 owns App.tsx:207 stale comment: exact replacement `// Help > Keyboard Shortcuts… (both Pro and Simple Mode).` Do not edit App here.
- Preserve useWhatIsThis card:null return until ALL owner callers are cleaned. what-is-this.png DONEfff1c29e8; no picture/screenshots-spec edit or run.

- 2026-11-30 22:21:32 AEDT: Go REDcffd0747f observed7failed/60passed,4files (unit-221647.log; lock wait142s): absent binding/sheet/current-id dispatch. FIX7c67f5950; key/action/menu/help units109passed, only TWO external-doc failures remain: guide.test.ts operator guide lacks goVideoCue(Cmd+Enter), keys-manual.test.ts operator key table lacks Ctrl+Enter/⌘↩ (unit-221936.log). No test weakened and no CI request spent on known-red Ubuntu gate. Merged latest phase1 9c1ba6dd0 INTO builder only, head44d731c49; owned scope preserved.
- 2026-11-30 22:21:32 AEDT: Conflict audit: Mod+Enter has no existing operator KEYMAP/menu accelerator; supported WINDOW_KEYS words editor uses it only in its own editing window. Operator fields/dialogs reject it; main menu-keys.test.ts passes its exhaustive Mac/Windows/menu/role collision checks. Existing Space behavior remains covered unchanged.
- 2026-11-30 22:21:32 AEDT: Complete proposed acceptance manifest logs/a25-ui3/acceptance-proposed.json:19 existing/owned e2e specs including mandatory operator trio and library-folder-playlist neighbor,27 unit files. Both platforms repeat1; requests0/2 each. Type/lint/format/build check queued under shared lock; own new quiet e2e follows.

- 2026-11-30 22:24:42 AEDT: First checks-ui3-local: node/web typechecks0, e2e typecheck2 from new fixture motion literal inference and app.setExtras (belongs to library); eslint5 new-test errors (3 forbidden non-null assertions and2 from that namespace), Prettier1;17files/289units passed, build0. Corrected fixture namespace/type and explicit non-null checks without changing verdicts. Added supported mirror-vs-drawing current-id proof and read-only measured stacked-notice handoff to OWN new spec; no product/layout scope added.

- 2026-11-30 22:29:08 AEDT: Joined phase1bedea9730 into builder only, head65248d79aa9ca5a325e65cdd75a03e82797e4dfb. checks-ui3-final:27 named files,363passed/2failed; failures ONLY owner-doc key coverage in guide.test.ts and keys-manual.test.ts. Node/web types0, eslint0, build0; e2e-only callback literal inference and formatter check still required one fixture correction (boolean argument now chooses motion in page callback). Focused static/type/Unicode gate queued, no changed unit/product behavior. Native own-spec proof and measurement pending.


## Final local evidence and owner handoff — 2026-11-30 22:39:00 AEDT

- Owner item55 answer verbatim: “Keep current layout; defer title reclaim to alpha.26 (Recommended)”. Current layout retained. No title-trade or item13 redesign code was written; both remainders stay OPEN/alpha.26, with no unanswered design approval being treated as granted.
- Frozen clean branch `s59-a25-ui3`, HEAD `691cd6eb9da8ff2b87cf379ab349c71d18773052`. Contains phase1 `bedea9730`; the later phase1 `dd92a0e6f` is shared splitter documentation only and must be joined with the eventual owner-doc/source handoffs before final CI. Configured identity audit is owner-only for author/committer; `09d34203a` ancestry and diff/Unicode checks pass. No push, phase1 merge, new dependency/download, private content or change to output/audio/rendering/schema/bridge files by this piece.
- Engine: RED `6a2bf75d0` failed exactly2/13; fix `af811404b` carries only the same playback's cueId with the existing start/seek/fade, and preserves the supported JSON/saved snapshot contract. Negative different/restarted playback and next-cue readiness pass. Explicit-null test cleanup `8a58307e0` retains every assertion. Engine/recovery focused3files169/169; final named-unit run includes all engine/Go/mirror/stream-frame/audio-cue/help contracts.
- Help cleanup `007583b6a`: exactly four dead output lines removed from Middle, StatusBar, WallpapersPanel and released PlaylistPanel. Other slots are explicit owner handoffs above. The hook still returns card:null. No folder drop/import/rename/Undo implementation changed; library-folder-playlist is in both proposed acceptance manifests.
- Go RED `cffd0747f`:7failed/60passed across key/action/sheet files before product fix. Product `7c67f5950` adds only the approved Pro key, execution-time guards and current mirror id, and shared-keymap metadata. Space remains Next. The Go hint is its native title, derived from shortcutText, with aria-keyshortcuts from ariaKeys; this adds no width to Go/Cancel. The existing sheet derives its row automatically. Queued practice, current/replaced cue, stale drawing vs supported current mirror, mode, readiness/error/automatic guards and repeat/IME/typing/dialog/platform filtering pass; no readiness or serialization timeout changed.
- Final named units:27files, **363 passed / 2 failed / 0 skipped** (checks-ui3-final.log). The ONLY failures are the two required external-doc key coverage checks described above. Node/web types0, eslint0, build0 there. The exact `tsc --noEmit --composite false -p tsconfig.e2e.json`, eslint and Prettier passed after the final test-fixture correction, through the lock (final-static.log and measurements-retained.log). Final Unicode reports “No hidden characters”; git diff --check0.
- Own NEW quiet locked e2e only: first run **4/0/0**,20.9s, no retries/skips (native-first.log), including actual Cmd+Enter, Space on Go = Next, practice retaining the exact hall cue/layers, Simple omission, fields/dialogs, Help on/off,1024x645/1280x720/1410x900, keyboard/mouse focus, Motion Off/calm/reduced motion. Existing e2e specs were not run locally.
- Passing-run attachments are removed by the runner's configured failures-only preservation. Added diagnostic stdout and heading part widths, then ran ONLY the two already-green measurement cases with their verdicts unchanged: **2/0/0**,12.8s (measurements-retained.log). Extracted exact records to logs/a25-ui3/native-evidence/. This was retention of missing measured evidence, not a retry of a failing test or a product change.

### Item55 measured proposal — OPEN for source owner / alpha.26 title remainder

At1024x645, ordinary and long placeholder names, Presentations/Media/Books, search empty/nonempty and Help off/on:24 Library combinations plus4 Middle reads. Saved `ui3-library-title-owner-evidence.json` contains every box.

| Area | Help off width | Help on width | Owner action |
| --- | ---: | ---: | --- |
| Presentations search |184px|154px|motionpanels: useWhatIsThis('library', { keepRoom:true }) in PresentationList:241; no ui3 edit permitted |
| Media search |184px|154px|same parent help room |
| Books words search |184px|184px|unchanged; keep behavior |
| Books reference |115.9453125px|85.9453125px|same parent help room must also remain held on Books |
| Middle title, both names |154.4453125px|154.4453125px|full accessible name/title retained;24px one line, top58px |

The historical report's ~158px versus old194px is approximate; this joined build measures154.45px. Measured heading pieces: decorative icon16px, title154.4453125px, held Help room24px, Edit slides93.5546875px, menu28px; four gaps12px. A proposed future narrow-width trade could hide the decorative16px icon and its12px gap, then reduce the three remaining gaps12→8px: reclaim40px and estimate a194.4453125px title, preserving full accessibility/title and the24px Help room. This is arithmetic from actual boxes, not an implemented or validated alternative. Owner explicitly deferred it to alpha.26; leave current layout intact and remainder OPEN.

### OPEN measured long-notice defect — liverows2 owns LIVE/notice layout

At1024x645, all LIVE sections open, a ready manual cue retained, Motion Off, scroll positions reset to0. A short notice versus a long placeholder notice plus four refused-import notices, through existing supported main-to-renderer notice events:

| Measure | Short notice | Stacked long notices |
| --- | --- | --- |
| Go box |x904.7734375,y379,w34.1953125,h28,bottom407|identical (no Go movement) |
| LIVE scroll clip |y48,bottom533.5,height485.5|y48,bottom60,height12 |
| Notice area |y533.5,height42.5,bottom576|y-76,height657,bottom581 |
| Centre receives pointer |true; video-cue hit|false; notice-place hit |

Saved exact `ui3-stacked-notice-owner-evidence.json`. The ready cue id is unchanged throughout. Thus the stacked-notice visibility defect remains OPEN despite the fixed control position and Go key. Recommend liverows2 constrain/scroll its notice stack within the footer allocation while retaining usable space for LIVE's controls; no change by ui3 to their files, and no waived layout verdict.

### Required acceptance still OPEN

Both platforms:19specs/27real unit files in logs/a25-ui3/acceptance-proposed.json. It includes a25-ui3-followups, keys-sheet, help-switch, what-is-this, middle-help, playlist-head, library, video-cue-loop-at-once, video-cue-still (RUN ONLY), video-cue-crossfade, phone-pages, stream-page, stream-pictures, focus-keeper, focus-review, library-folder-playlist and all three mandatory operator guards (live-sections/operator-fit/a11y-keyboard). **No CI request sent; Windows0/2, Mac0/2.** No job-log counts exist to claim. The known-red documentation gate must be integrated before spending an ask. Remaining caller/Library and long-notice owner work must be reconciled and validated on the joined source. Must be Windows AND Mac green by08:00 AEDT Tue1Dec or move to alpha.26, per owner.

BLOCKED: s59-a25-ui3 691cd6eb9da8ff2b87cf379ab349c71d18773052: shared Go documentation fails guide.test.ts and keys-manual.test.ts; Library keepRoom and remaining caller/comment changes are held by current source owners; stacked long notices still clip Go (liverows2). Recommend lead/owners integrate the exact progress-file handoffs, then merge current phase1 into this builder and run the saved 19-spec/27-unit Windows and Mac acceptance manifests. Windows0/2 and Mac0/2 asks used. Item13 and title reclaim remain OPEN for alpha.26 by explicit owner decision.

- 2026-11-30 22:53:09 AEDT RELEASE LEAD: BLOCKED handoff received/accepted. Continuation vscode/codex-a25-ui3-finish.md; ui3-finish: Go doc claim transfer+named notice regression/fix; Library owner handoffs preserved; Windows1final after gates, Mac slot held. No final green/merge claimed.

- 2026-11-30 22:55:21 AEDT: Sole ui3 successor started at clean691cd6eb9da8ff2b87cf379ab349c71d18773052; read common chains, all ui3 handoff/progress, current board/shared journal. Account A cap6total preserved, no chats/subagents; usage UNKNOWN. Taking only explicit22:53:09 Go-doc and LiveColumn notice transfer; README/admin await wifiqr specific release, motionpanels and item13/B11 fences preserved. Windows0/2 Mac0/2.

- 2026-11-30 22:57:34 AEDT: Joined phase1dd92a0e6f cleanly into builder; meaningful new long+four-import regression committed RED35921f0bd before product fix. Static exact e2e typecheck/eslint/Prettier/build0. Initial anchored grep selected no tests (not a verdict); corrected full-title filter is now running first actual red through quiet lock. Resource66%available,25.12MBswap,50.4GBdisk. wifiqr22:55:39 specifically released README/admin after doc-only f56e4250b; claiming for distinct exact Go sentences and preserving Wi-Fi/splitter words.

- 2026-11-30 22:58:25 AEDT: RED35921f0bd OBSERVED through permitted own-new quiet lock:1failed/0passed/0skipped,3.2s; exact intended assertion receivesPointer=false, Go remains x904.7734375 y379 w34.1953125 h28 but live-scroll only12px and notices521px. Log finish-red-observed.log; failure trace/screenshots preserved finish-red-results. Initial selector-only no-tests invocation separately recorded; no retry/skip/timeout/verdict relaxation. Next minimal last-card allowance cap plus real numeric boundary units, preserving notice words and every LIVE/cue/show contract.

- 2026-11-30 22:58:55 AEDT: Notice allocation fix committed after observed RED35921f0bd; only LiveColumn max-height math changed, all StatusBar/notice/status/privacy words untouched.4 meaningful numeric units pass; unchanged new regression1/0/0 first fix run (6.9s), six combinations across1024x645/1280x720/1410x900, pointer+native key, Help off/on, Motion Off/calm/reduced. LIVE clip12px ->455px at smallest, exact Go box unchanged; every Dismiss and long first/last words scroll into sight; cue/layers/hall paused until deliberate Go. finish-notice-fix.log retained. Joined wifiqr DOC-ONLY f56e4250b by clean cherry-pick after explicit release; no Wi-Fi source/hook imported. Adding exact approved Go words next; no CI used.

- 2026-11-30 23:00:50 AEDT: Exact approved Go sentences/row now present in all7released docs including README/admin; every prior word/table row retained (formatter only adjusts parallel-run table spacing), editor Mod+Enter row and Wi-Fi/splitter paragraphs explicitly audited; pending Library Help promise NOT added. Full locked joined gate33files397/397units now GREEN, including both former required docs failures; all3 exact nonincremental typechecks/eslint/Prettier/Unicode/build0. Own full5-case quiet spec running next in same lock turn. Resource59%available,25.12MBswap stable,50.4GBdisk. Draft acceptance25spec/33unit preserves saved19/27 plus actual changed notice/live-column/status/import neighbors. Source+docs certification only: item54/55 owner handoffs remainOPEN; B11 item13 and title trade remain targeted25 under separate approvedplan.

- 2026-11-30 23:01:22 AEDT: FROZEN LOCAL-GREEN 0cb58013573fa35cc7cec4504b935a18dc60412d, treefa7f25f0d85927350b1704cd41ded83c7454d443, current phase1dd92a0e6f61ec4852a77fae8feae80f08596c13f and rewritten09d34203a contained; tracked/untracked clean and owner-only identity checked. Go docs committed; notice fixb7f2bf067 after RED35921f0bd. Full current joined33files397/397units, all3exacttypes/eslint/Prettier/build/Unicode/diff0 and own5/0/0quiet26.3s, no retries/skips; minfree50%,swap25.12MB. Exact25spec/33unit committed source/blob manifest saved BEFORE ask logs/a25-ui3/ci-manifest-final.json; retains saved19/27 plus notice/live-column/status/import neighbors. Authorized Windows1final repeat1 next; Mac0/2 HELD for global lead slot. Source frozen. Remaining54/55 and B11/title integration explicitlyOPEN.

- 2026-11-30 23:01:38 AEDT: CI quick check asked: a25-ui3-1130-230138-58686, clean frozen 0cb58013573fa35cc7cec4504b935a18dc60412d, treefa7f25f0d85927350b1704cd41ded83c7454d443;25fullspecs/33realunitfiles Windowsrepeat1; saved19/27 retained plus6actual notice neighbors and6meaningful units. All local gates397/397+own5/0/0green before ask. AllowanceWindows1/2,Mac0/2HELD; no duplicate ask, no Mac queue append. Manifest logs/a25-ui3/ci-manifest-final.json, following actual job counts/source tree.

- 2026-11-30 23:04:02 AEDT: Windows1final a25-ui3-1130-230138-58686 dispatched run46414815038; scratch02a599ce21593aaf687610c4c632c19d78df4bdf has sole parent0cb58013573fa35cc7cec4504b935a18dc60412d and identical treefa7f25f0d85927350b1704cd41ded83c7454d443 (windows-source-proof.json). Secret scan job141834700320 succeeded; Ubuntu141834699852 typecheck running, native Windows not yet started. No result/count claim; source stays frozen, Mac0/2 held with no slot ticket.

- 2026-11-30 23:04:31 AEDT RELEASE LEAD MUST / item42: Root source review confirms practice pointer Go/Cancel bypass: VideoCueStrip raw dispatch to real engine, unlike guarded Go key. A ui3 successor assigned committed actual-pointer red + supported isolation fix within already-owned files before final CI; B10 independent audit only, no source duplicate.
