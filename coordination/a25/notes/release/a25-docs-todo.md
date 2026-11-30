# alpha.25 documentation integration todo

Prepared 2026-11-30 22:29:20 AEDT. Read-only APP observation: dd92a0e6f61ec4852a77fae8feae80f08596c13f. This is NOT the frozen release head.
Final release date: <PUSH-DATE>; frozen source: <FROZEN-HEAD>; final printout ranges: <FINAL-PAGE-MAP>.
Classification follows current lead state plus report handoffs; historical report endings do not overrule current integration.
This worker edited no APP document. Reconcile this snapshot again at freeze.

## Merged and checked before this snapshot

- phonepics, editfocus, folderlist, liverows2, flowscroll, audiodrop and loglines: source merged; lead records full integration checks clean. Final joined-head gates remain outstanding.
- folderlist: report says README, manual/playlists, admin and API documentation were delivered. Preserve those already merged sentences, the same-playlist/Undo behavior and Simple Mode authority checks. No additional exact shared-doc proposal appears in its report.
- liverows2: report records the three matching guides already changed with the LIVE/time-bar implementation. Preserve that text. The additional ui1 rounded-column sentence below is a future joined-Depth claim.
- editfocus says: “No keeper change, new library, UI words, existing e2e assertion, timeout, retry or skip was changed.” Its exact release sentence is retained below; no new UI wording was proposed.
- audiodrop source/CI checks do not settle the owner's original Mac/HDMI symptom. QA25-AUDIODROP-HW-1: “i will check after 25 publisj”. Hardware confirmation stays after publication.
- loglines: “CHANGELOG: no operator-facing line (tests only).”

## ui1 — independent splitter words

Item34 plus INACTIVE Depth preparation at 80adaeffc7df1b6fc8856d12e7d033666bba880a was reviewed and merged as bedea9730f3b94f65d35b928f856f212e55f1758. Lead docs/full checks were pending at the 22:24 checkpoint. Read the newer lead check result before marking integration done. No activation of items2/19/49/50/53 is included. Exact proposals from reports/a25-ui1.md:

- docs/operator-guide.md, window layout: "Drag the wider strip between columns to resize them. You can also focus a divider and use the arrow keys, Shift with an arrow for a larger step, Home or End for the limits, and Enter or a double-click to restore its starting size. Lists and their scrollbars remain separate from the grab strip."
- docs/design.md, target geometry: "The two vertical column splitters are real24px targets in20px layout gaps, reaching4px into protected space inside the preceding column. Layout includes both gaps when clamping220px playlists,400px middle and300px LIVE minima;620px LIVE remains available at1280px. Explicit row/control and customized scrollbar track/thumb nonoverlap replaces the superseded8px/zero-space geometry contract; pointer edges, drag and keyboard/reset remain required."

Exact independent CHANGELOG sentence: “The column dividers are easier to grab without covering list rows or scrollbars.”

The ui1 README proposal mixes splitter and future Depth claims. Preserve its complete wording in the future block below. A splitter-only README extraction is the lead's integration decision.

## ui1 — future Depth-all words, PENDING implementation and joined proof

Design choices are answered: Depth in every appearance's own palette, exact White #FFFFFF, measured dark ring >=1.5:1 with words >=4.5:1 and frames >=3:1. Matching livelooks CSS/service/schema/preview/Follow/shared acceptance/docs and joined palette/corner/alignment/Mac GPU/layer evidence are still required. Prepared props remain inactive. Exact proposals:

- README, Appearance section (after2/19/50 land): "Every appearance uses rounded column panels in its own colours. White keeps a pure white ground. The dividers have a wider grab strip, and the panels keep their corners clear while lists scroll."
- docs/manual/settings.md: "Follow the computer, the named appearances and your own appearances share the same rounded column layout; choosing an appearance keeps its colours, including White’s pure white ground. LIVE keeps its red frame and a clearer ring."
- docs/admin-guide.md, Appearance: "Depth’s column layout applies to every appearance on this computer, with each palette retained and White’s ground pure white. These choices affect the operator interface and do not change the hall, stage, phones or stream pictures."
- docs/design.md, Depth: "A static ground-colour::before ring sits at z-index:-1 under column content. A square viewport inset4px from every padding-box edge protects Library, Undo and scrolling rows at both ends; no rounded scrolling clip is added. Picture and Back/Next/Oops offsets compensate the inner inset. Moving surface light uses a separate host. All68 named palettes and custom palettes keep their ground/zone/header/band colours; pure White uses its crisp measured edge. Dark LIVE ring contrast is at least1.5:1, with3:1 frames and4.5:1 words retained. GPU and layer results are recorded from tests, not inferred from the pseudo-element name."
- docs/manual/live.md (liverows2 owner; after joined geometry is verified): "The live picture, Back, Next, next picture and Oops stay aligned inside the rounded column, and the column’s top and foot remain clear as its rows scroll."

Exact future CHANGELOG sentence, pending those gates: “Depth now keeps every appearance’s own colours and clears the column corners while scrolling, with a clearer LIVE ring.”

## livelooks — PENDING base, fixes, final proof/review/merge

Current report candidate 21789995726b7104339373b2e7f632fdc7dec2c3 is blocked on the motionpanels base. Prior Mac evidence includes a zero-pipeline failure and native-hide flake/interruption. Do not state live surfaces/White or Depth-all shipped. README/admin edits remain lead-owned; manual/settings was authored in the builder. Preserve motionpanels structural import/native portal/bounded preframes and ui1 wrappers/ring, with every contrast/output/pointer/pipeline verdict.

- README.md exact proposal: Live appearances add slow light to the operator ground and panel headings, using browser animation. Moving and Interface motion can stop them; they pause in a hidden window. White uses a pure #FFFFFF ground and panels with crisp edges. See the Manual's Settings and appearance chapter.
- docs/admin-guide.md section19 exact proposal: Live appearances also light the operator ground and panel headings, pause in hidden windows, and obey Moving off and Interface motion off. White has a pure #FFFFFF ground and panels; these choices stay on this computer.
- CHANGELOG proposal, pending: Live appearances add slow light across the operator ground and panel headings, pause in hidden windows, and keep show controls still; White has a pure white ground and panels with crisp edges.

## ui2 — approved B, PENDING final Mac/delta review/docs/merge

Frozen candidate cada795d52e31c1975220ff54c92852b84421f8a had Windows173/0/0; latest lead checkpoint still has Mac repeat3 pending. Forced-colour MUST/diagnostic SHOULD fixes need the final delta verdict. Older ca9e8ebea approval and prototype heights do not certify the fixed source. B is already approved. Exact proposals from reports/a25-ui2-progress.md:

- README.md (lead after folderlist release): “The clears along the bottom keep their places in every state; from 1280 px wide, lit clears use their words and keys without a decorative icon, while an empty layer keeps its dimmed icon.”
- docs/manual/live.md (liverows2): “From 1280 px wide, the lit clears show their words and keys without a decorative icon, leaving less space between the compact clears; an empty layer still shows its dimmed icon, with its name and key in its tooltip.”
- docs/operator-guide.md (liverows2): “At a fixed window size, every bottom show control keeps the same target through Clear all, Put it back, the layer clears, both covers and Help; a compact clear keeps its name and shortcut for a screen reader.”
- docs/admin-guide.md (lead): “The bottom bar needs no setting: its held rooms adapt to the window width, while Help and the key hints leave the show controls in place.”
- docs/design.md (liverows2/lead): “From 1280 px, each layer clear reserves the width of its words and key without the decorative lit icon; its button fills that held target in every state, with only the 32 px dimmed icon frame painted while empty, so the button and room boxes do not change.”
- docs/manual/help.md (lead/current owner): “Help and a look at the keys with Alt (Option on a Mac) keep each bottom show control in the same place; a clear’s tooltip and spoken shortcut remain available when its key is hidden.”

Exact CHANGELOG handoff: The bottom clears sit closer together from1280px without moving during a show; empty layers keep their dimmed icons.

Item54 covers LayerBar only; other callers remain with ui3/current owners. The named Black/White fixtures must join future Depth policy without weakening exact box/contrast verdicts.

## ui3 — PENDING implementation, coordinated docs, full proof/review/merge

The approved key is Pro-only Cmd/Ctrl+Enter for the current ready manual cue; never practice/Simple/field/dialog/automatic crossfade. The words-editor use remains. Active builder reports external key-table/guide dependencies; the lead coordinates these before final checks. Library Help stability is explicitly not proven. Exact proposals from reports/a25-ui3-progress.md:

- README.md (operator keys): “In Pro Mode, Cmd+Enter on a Mac or Ctrl+Enter on Windows starts the current ready cued video. It does nothing during practice, in Simple Mode, while typing or in a dialog, or for an automatic crossfade cue; Space keeps Next on show controls.”
- docs/manual/keys.md, OPERATOR key table, add row (Windows / Apple silicon / Intel): `| Go cued video (Pro Mode, current ready manual cue only; never while practising) | **Ctrl+Enter** | **⌘↩** | **⌘↩** |`.
- docs/manual/live.md: “When Cue ready is shown for a manual cue in Pro Mode, press Cmd+Enter on a Mac or Ctrl+Enter on Windows to Go. Practice and Simple Mode leave this key alone; Space remains Next on show controls.”
- docs/operator-guide.md, show keys table/paragraph: “In Pro Mode, **Cmd+Enter** on a Mac or **Ctrl+Enter** on Windows starts the current ready manual video cue. The key does nothing in practice, Simple Mode, a field or a dialog, or for an automatic crossfade cue; Space remains Next on show controls.”
- docs/parallel-run.md, Keys at a glance table: `| **Cmd+Enter** / **Ctrl+Enter** (Pro Mode, outside fields and dialogs) | Go the current ready manual video cue; never in practice or Simple Mode, and never an automatic crossfade cue |`. Preserve the words-editor row.
- docs/design.md: “The Pro-only Go key is derived from KEYMAP (Mod+Enter), guarded against practice, mode, missing/unready/error and automatic cues at execution time, and serialized with the existing operator actions using the current engine cue id.”
- docs/admin-guide.md: “The Pro-only cued-video key is Cmd+Enter on a Mac and Ctrl+Enter on Windows; it starts only the current ready manual cue and never the hall cue while practising. Space keeps Next on show controls, and the cue must finish preparing before Go can act.”
- Library Help wording after owner fix only (README/manual Library/operator guide): “Turning Help on or off keeps the Library search field in the same place and at the same width on every Library tab.” This sentence is PROPOSED, not currently true.

Exact CHANGELOG proposal, pending proven implementation: “Pro Mode gains Cmd/Ctrl+Enter for the ready cued video; same-video loop settings preserve a pending Go in engine snapshots.”

Item13 moving-feature directions remain alpha.26 proposals, with no redesign authorized for this release. Item55 title trade/help callers require their actual final handoff.

## Other exact relevant release handoffs

Sentences stay verbatim from the pieces' reports; classification prevents false completion.

- audiodrop, merged/reviewed: Hall sound keeps its chosen output through a brief device interruption, retries a failed switch, and keeps the active choice available in the selector; a stopped sound-device clock is restarted without moving the sound.
- folderlist, merged/reviewed: Dropping or importing files into a library folder opens one playlist named after it; later drops add to that same playlist without repeated items, in Pro Mode and Simple Mode, with Undo.
- flowscroll, merged/reviewed: The Sabha flow’s PDF view scrolls within its panel, with its tabs and zoom controls reachable and the empty space above them removed.
- liverows2, merged/reviewed: LIVE keeps Go, Cancel and picture zoom in place as time bars start, grow and finish, and short windows leave more room for sections beneath the show controls.
- editfocus, merged/reviewed: Edit Video keeps the keyboard on a new part's start while its preview updates, and returns it to Add a part after removal.
- motionpanels, final native pair/delta review pending: Warm playlist selection, Library controls and drag drawing before their first use, including compact operator windows.
- phonepics, optional test-recipe note; no new screenshots/runtime green: Updated the manual’s phone-picture recipes for the current phone controls.
- capspeed: “No user-visible words or UI changed; no guide or screenshot updates are needed for these internal changes.” Refreshed source is already in alpha.24; no new CHANGELOG item. The0.5s latency target remains unmeasured.
- halldrop optional verification line: “Hall video failures explain what happened to the operator and keep LIVE honest; a phone opens turned or cropped PDF pages at the part shown on the screens.” Its report says these behaviors already shipped and no new feature entry is required.
- caprealc: “Pictures: none. Operator wording: none. CHANGELOG for lead, developer-only: Tests time each generated real Route C clip by when the stream played it, keeping the three-second caption limit.” Diagnostic/final proof remains pending; no new latency improvement is claimed.
- x86/crossfade: shipping HELD under QA23-FADE-8/9 even after allowed conflict resolution. No new current CHANGELOG handoff was provided to this worker; do not invent one.
- wifiqr: active builder; no final documentation/CHANGELOG handoff yet. Phones/pairing only, locally remembered details; no hall/stage/stream/poster Wi-Fi display. main/index hook is coordinated with livelooks. No relay/account/deployment feature is claimed.
- relayplan: planning complete; Q1/Q6 answered, other choices held. Planning completion is not an implemented relay.

## Freeze/release-only integration for the lead

- Reclassify open pieces against the final merged/reviewed source and Windows/Mac logs. Pieces missing08:00Tue1Dec move to alpha.26; a schedule never marks them complete.
- Set package.json and version lines in docs/admin-guide.md, docs/api.md, docs/parallel-run.md and docs/setup-day.md at the reviewed release commit. Date CHANGELOG to the actual push day and keep its candidate section <=4000 characters. Run existing required word/release checks through the authorized lead workflow.
- Coordinate exact README/manual/operator/admin/design/key-table proposals against the final behavior and current doc owners. Preserve every other builder's words; run applicable existing guide/key checks. This worker wrote no APP doc/test.
- Fill release/printout-a25/release-facts.json from the full release head and verified schema, then finish the quick sheet. Preserve seven page markers and provenance/parser/image/privacy/security/readback/page-map guards. Final PDF/pages/hashes/pictures/installer sizes are not available.
- release/kit-a25/README.txt retains all eleven numeric/date placeholders once each and refusing pending markers. Reconcile final features/signing/start checks and copy only the actual final page map before reviewed --dry and real kit swap.
- Read-only real PLAN still has alpha.23 in its four release places: alpha.24 prerequisite has not landed. Reconcile it first. bin/plan-edit-a25.py deliberately requires alpha.24 and a fresh byte-identical PLAN.before-alpha25.md. This worker did not edit or back up PLAN.
- Regenerate the joined MANIFEST at <FROZEN-HEAD>. Every spec once/platform; isolated real-caption pair; explicit platform/FFmpeg units. Audit all current skips/fixmes/flakes, with no alpha.24 exception inherited. Owner's typed gate go and separate publish go remain required.
