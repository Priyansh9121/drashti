# alpha.25 CHANGELOG draft — review only

Prepared 2026-11-30 22:29:20 AEDT. Observed APP head dd92a0e6f61ec4852a77fae8feae80f08596c13f, NOT the frozen release.
Final source <FROZEN-HEAD>; release date <PUSH-DATE>; gate <GATE-RUN>; publish <RELEASE-RUN>.
Only copy the dated candidate section after freeze and release gates. Facts are exact piece CHANGELOG handoffs.

## Candidate section: merged and full integration checked at the snapshot

~~~markdown
## 1.0.0-alpha.25 (<PUSH-DATE>)

- Hall sound keeps its chosen output through a brief device interruption, retries a failed switch, and keeps the active choice available in the selector; a stopped sound-device clock is restarted without moving the sound.
- Dropping or importing files into a library folder opens one playlist named after it; later drops add to that same playlist without repeated items, in Pro Mode and Simple Mode, with Undo.
- The Sabha flow’s PDF view scrolls within its panel, with its tabs and zoom controls reachable and the empty space above them removed.
- LIVE keeps Go, Cancel and picture zoom in place as time bars start, grow and finish, and short windows leave more room for sections beneath the show controls.
- Edit Video keeps the keyboard on a new part's start while its preview updates, and returns it to Add a part after removal.
~~~

Candidate section: 866 characters including placeholder heading/newlines; limit4000.
Audiodrop describes software behavior. Owner's original Mac/HDMI check stays after publish; no physical-symptom resolution claimed.

## HOLD — source merged but integration not certified at the snapshot

- ui1 item34: The column dividers are easier to grab without covering list rows or scrollbars.

Lead was integrating split-only docs/full checks. Promote only after those are clean. No Depth activation is covered.

## HOLD — unmerged candidates; DO NOT paste as shipped

- motionpanels: Warm playlist selection, Library controls and drag drawing before their first use, including compact operator windows.
- livelooks: Live appearances add slow light across the operator ground and panel headings, pause in hidden windows, and keep show controls still; White has a pure white ground and panels with crisp edges.
- ui1 future Depth-all: Depth now keeps every appearance’s own colours and clears the column corners while scrolling, with a clearer LIVE ring.
- ui2: The bottom clears sit closer together from1280px without moving during a show; empty layers keep their dimmed icons.
- ui3: Pro Mode gains Cmd/Ctrl+Enter for the ready cued video; same-video loop settings preserve a pending Go in engine snapshots.

Each needs its final implementation/docs, exact Windows/Mac proof, review, merge and full integration checks. Incomplete Depth/livelooks/UI stays pending. Wi-Fi QR has no final CHANGELOG handoff. X86/crossfade stays held; no new caption-latency claim.

## Omitted operator-facing items and source inventory

Loglines explicitly says no operator-facing line (tests only). Caprealc labels its line developer-only. Capspeed/halldrop refresh already shipped source with no new feature entry required. Phonepics changes test recipes only; optional exact handoff: “Updated the manual’s phone-picture recipes for the current phone controls.” No generated picture update is claimed.

Sources: reports/a25-audiodrop.md; a25-folderlist.md; a25-flowscroll.md; a25-liverows2.md; a25-editfocus.md; a25-motionpanels.md; a25-livelooks.md; a25-ui1.md; a25-ui2-progress.md; a25-ui3-progress.md. Full exact docs proposals/status: release/a25-docs-todo.md. Reclassify at freeze; final date/head remain placeholders.
