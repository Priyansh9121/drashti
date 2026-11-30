# alpha.25 liverows2 review

Reviewed 30 November 2026, 19:22 AEDT. Verdict: **MERGE — 0 MUSTs, 0 SHOULDs.**

Worktree: ${NOTES_ROOT}/wt/a22-liverows
Branch: s59-a22-liverows
Reviewed HEAD: a470be4b4d6da444a3d4e91e23ed0158611c154f
Local APP phase1 / merge base: 0be926329aac64a56f65faed5e1e099b20efa546

Read the review/common instructions and their required common files, the liverows2 prompt, both complete liverows progress files, the alpha.24 review and its stage-1 addendum, the alpha.25 handoff, relevant UI items, the QA25 answers and the inherited QA24-LIVEROWS-1 decision. Reviewed the complete git diff phase1...a470be4b4 and surrounding implementation, tests, claims, commit history and real validation logs.

No blocking or nonblocking defect was identified in this diff.

## Correctness and scope

- **Item 43 is closed.** PlayingBars.tsx:48, :73 and :80 reserve a fixed 68 px viewport whenever real bars or the rendered controls below them exist. The CSS :has condition sees a waiting cue or zoom before the first bar appears; no observer must first measure a bar. Additional players scroll within the same height. At :291 the fixed header/slider grid reserves A-B's column, so the badge cannot grow the row and move Go, Cancel or zoom. The room disappears when both players and controls are absent. Callers without "under" retain naturally sized bars.
- **Standing/scrolling does not alter LIVE width.** LiveColumn.tsx:57 and :94 use actual block height with a stable gutter in both overflow modes. The old scrollbar-height estimate is no longer needed. The existing whole-column fallback and notice handling remain.
- **Short-window room preserves the picture.** LivePreview.tsx:136–143 keeps the frame full width while limiting its inner box to 112 px high below 741 px viewport height. PlacedInParent still fits the complete canvas, rather than cropping it. Its surrounding zoom-drag arithmetic also accounts for fitted canvas dimensions. NextBack.tsx:76 and :93 only reduce internal padding below 19 rem; the navigation grid, outer button boxes, names, keys and actions remain.
- App.tsx:457 and SimpleApp.tsx:411 changes are comments inside their claimed LIVE blocks. All ten changed files match liverows2's board claims: PlayingBars, LiveColumn, LivePreview, NextBack, those two callers, video-cue-still.spec.ts and the three guides. NextBack was claimed before its correction. No dependency, main/shared engine, output, stage, phone, stream or command-routing source changes belong to this diff.
- The three guides accurately explain reserved bar room, scrolling additional players and the shorter fitted preview. The change introduces no new UI wording requiring a separate README entry.

## Keyboard, accessibility, motion and outputs

PlayingBars.tsx:283–369 retains named groups, slider names/value semantics, native buttons, existing commands and the instant/data-show-control flags on Play/Pause. Additional rows remain in DOM order and keyboard focus scrolls their native overflow container. Menus remain portalled outside that container. The slider grid leaves room for the drag-time label; inherited LIVE focus rules draw the ring inside the focused control.

The inherited cue keyboard regression passes on both systems, including the strict time-bar-only walk from Oops to Go/Cancel. The five-player Pro/Simple cases in time-bar-everywhere also pass, including their existing axe checks. No animation, transition, colour override or forced-colour opt-out is introduced. Existing reduced-motion, forced-colour and instant-show-control rules continue to apply. The new movement tests retain exact geometry comparisons across appearance, growth and disappearance.

The preview retains scoped useShowState('live') / useShowRev('live'), Scene, cue-start ordering and audience translation context. This piece changes operator layout only and adds no content or action on hall/stage/phones/stream.

These accessibility conclusions combine source inspection and existing automated evidence. No fresh interactive screen-reader or forced-colour session was performed for this review.

## Red-first and test integrity

- Test-only 4deebc27a precedes all stage-2 product changes. Freshly read Windows job **140921011291**, run **46124920425**, proves both A-B regressions on both attempts: bar height 28 → 60 px; waiting cue and zoom controls move +32 px. The other three failures were sound-ending fixture failures and are not counted as movement proof.
- Fixture-only b1bc06058 changes completion to an ordinary one-track nonlooping playlist followed by moveTo near its end. Initial standalone sound arrival, actual row removal, retained cue identity, movement assertions and sample thresholds remain. Fresh Windows job **141537578449**, run **46322315645**, reaches all three intended movement assertions on both attempts: first bar moves Go/Cancel +36 px, second bar +98 px total, and Pro/Simple zoom +36 px. This proof finished before product fix e9d1a27ae.
- Local locked bb8613818 room reds precede that fix: Pro has 144 px rather than 190; Simple reports data-still=false. Both are intended failures, not setup failures.
- The first full pair on e9d1a27ae genuinely failed 301/4/0 per OS. The two minimum-width padding failures and two preview contract failures were diagnosed and corrected. Test-only 89835a825 also reproduces the preview failures locally before 82b233786. The corrected source then passes all nine new local regressions through the lock.
- Independently compared the inherited portion of video-cue-still.spec.ts with phase1: it is byte-identical apart from the added makeTestTone import. All new cases are appended. No inherited assertion, timeout, count, retry policy, skip or fixture verdict was weakened. No new real-clock sleep or skip was added. The new observation paths use bounded semantic/sample polls and retain more than ten fresh samples and moved=[].
- Extra final Windows/Mac asks have the recorded owner authorization, “Authorize both additional checks (Recommended)”, and use the concrete corrected source. They are not unchanged reruns of the failed source.

## Independently verified final CI

Read fresh GitHub job logs with gh api, and fresh run metadata with gh run view. Parsed every successful E2E case, normalized Windows path separators, and matched the exact SPECS and UNIT environment manifests against the 57-spec/18-unit request. Nothing requested is missing and no extra spec substituted for one.

| System | Request | Run / platform job | E2E passed / failed / flaky | Retry markers | Named units |
| --- | --- | --- | --- | --- | --- |
| Windows | a22-liverows-1130-120825-74678 | 46333131028 / 141572309799 | 307 / 0 / 0 | 0 | 653 / 653, 18 files |
| Mac | a22-liverows-1130-120825-74687 | 46333166925 / 141571680132 | 307 / 0 / 0 | 0 | 653 / 653, 18 files |

Each platform includes cue-still **20/20**, live-column-widths **2/2**, live-sections **3/3**, operator-fit **16/16**, a11y-keyboard **8/8**, time-bar **7/7**, time-bar-everywhere **5/5** and motion **19/19**. The fit sweep covers Pro and Simple at **1024×645, 1280×720 and 1410×900**, including column extremes. The new room cases cover **1008×681** in both modes.

Each E2E job has exactly one inherited parked crossfade fixme at video-cue-crossfade.spec.ts:324; that file is unchanged. The saved raw Ubuntu logs show **10,422 passed / 32 inherited skips**, 1,198 passing files and two skipped files. Fresh metadata confirms both Ubuntu gates and both whole-history secret scans succeeded. Unselected workflow matrix jobs are skipped by the targeted workflow, not missing requested tests.

The Windows wrapper 0f9044cf047053c753af9068d85b0a628c7a46ad and Mac wrapper d5bb529bc9c0be77c5b9f003125798bf6e794349 each have reviewed HEAD as their sole parent. Independently checked Git objects: both wrappers and reviewed HEAD share tree **81c28f04ca679f4cb31a00dc0798602548334c55**.

Saved checks-a25-joined-folder-extra.log confirms node/web/E2E typechecks, eslint, Prettier, the 653 named units and build succeeded through the heavy lock. Existing Unicode/whitespace evidence is clean; this review's git diff --check is also clean.

## History and reviewer actions

All ten branch-only commits have the configured owner, Priyansh9121 <108530128+Priyansh9121@users.noreply.github.com>, as author and committer. No Co-Authored-By, prohibited tool name or skip-CI token appears in their messages. Required ancestor 09d34203a is present.

No app code changed, no commits/merges/pushes made, no tests/builds or CI started. Only the requested review report, its delivery copy and scratch copies/audits of existing job logs were written. The reviewed worktree/index remained clean.

REVIEW liverows2 a470be4b4: MERGE
