# alpha.25 uiplan progress

- 2026-11-30 10:11:22 AEDT: Read planner/common rules, UI items 1–55 and release handover. Local phase1 b27ef6de2 is clean; read-only app inspection/history audit in progress. Claimed only planner note outputs. No app code, tests, builds or CI changed/run.

- 2026-11-30 10:23:06 AEDT: Completed read-only audit of all 55 items at phase1 b27ef6de20933ca83dc523df589eae7a6f1e4aa3; 41 DONE / 14 OPEN. Primary DONE commits verified reachable. Item-45 mutation proofs and stage-2 red are explicitly not in phase1. Used saved CI/review evidence; ran no app tests/build/CI.
- 2026-11-30 10:23:06 AEDT: New livelooks claim on look-depth.css (10:19:01) invalidated the first draft fence. Removed it from ui1; all Depth CSS changes are exact-hunk handoffs to livelooks. No override stylesheet or inline ring bypass authorized. Liverows2 retains item 43 and all its claims.
- 2026-11-30 10:23:06 AEDT: Wrote reports/a25-ui-list-status.md and vscode/codex-a25-ui1.md, ui2.md, ui3.md. Fresh board check: zero intersections with existing claims; app manifests pairwise disjoint (ui1 16 paths, ui2 6, ui3 23). Checked every existing acceptance-spec filename, all 55 rows, 41/14 counts, separator format and commit ancestry.

## Owner decisions and recommendations carried in the prompts

- Items 2/49: confirm all-appearance Depth scope after the later Follow-only deferral; recommend retaining each named palette and exact-white #FFFFFF while adding Depth structure. No answer inferred.
- Item 50: approve any changed ring-alpha design pin explicitly; recommend measured dark ring >=1.5:1, frame >=3:1 and words >=4.5:1. Existing pin is not loosened.
- Items 7/51: choose measured A/B spacing; recommend B (narrower held rooms / omit lit decorative icons) to preserve the confirmed compact-empty-icon rule.
- Item 46: confirm the new Pro-only cue-Go binding after conflict checks; recommend Ctrl/Cmd+Enter, with Space retaining Next and practice/Simple/typing/readiness guards.
- Item 13: choose an exact feature-moving direction before a separate file plan/build; recommend keeping redesign code out of these three scopes meanwhile. ui3 prepares the concrete brief.
- Item 55: measure title-space recovery separately from fixing Library search movement; retain the 36 px held Help room and full title unless the owner approves a different measured trade.

## Existing-owner handoffs

- 43 -> liverows2 only. 54 -> ui2 LayerBar; ui3 other unclaimed callers; liverows2 LivePreview; livelooks Header; flowscroll SabhaFlowPanel; folderlist PlaylistPanel. Keep the hook return compatible while those callers remain.
- 55 App.tsx:207 comment -> liverows2: `Help > Keyboard Shortcuts… (both modes).` No ui builder edits that file.
- 2/19/49/50/53 CSS -> livelooks/lead; shared README/manual/guide wording -> their current owners. Remaining handoffs stay OPEN until applied.

PLAN READY: ui1 2/19/34/49/50/53, ui2 7/51/54(LayerBar), ui3 13/46/52/54(other callers)/55
