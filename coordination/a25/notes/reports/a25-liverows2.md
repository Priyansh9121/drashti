# alpha.25 liverows2 — item 43 and room beneath LIVE

Completed on branch s59-a22-liverows, tested frozen head a470be4b4d6da444a3d4e91e23ed0158611c154f. The validated base includes phase1 0be926329 (phone-picture recipes, editor focus and folder playlists). Worktree: ${NOTES_ROOT}/wt/a22-liverows. CI identity: a22-liverows. Ready for the alpha.25 lead's review and merge.

A new, growing, second or disappearing time bar leaves waiting Go/Cancel and picture zoom controls exactly still. PlayingBars reserves one wrapped row (68 px) while a player, cue or picture zoom is present, including before the first player. Additional players scroll within that space. Its fixed header/slider grid reserves A-B's place; native keyboard order, names, actions, focus outlines and the drag-time label remain usable. With no player, cue or zoom, that space collapses.

The LIVE scroller keeps its scrollbar gutter, so changing between a standing block and whole-column scrolling cannot alter control widths. In short windows the frame stays at Back/Next up's full width and fits the entire canvas into a shallower box. At 1008 × 681, both modes leave at least 190 px for sections that scroll while every LIVE show and volume control stays fixed. Narrow navigation buttons use slightly less internal padding to keep their words whole; their outer size, keys and commands stay the same.

The source changes are in PlayingBars.tsx, LiveColumn.tsx, LivePreview.tsx and NextBack.tsx. App.tsx and SimpleApp.tsx changes stay in their LIVE blocks. The owned video-cue-still spec and three matching guides cover the resulting behavior.

Key locations, relative to the worktree: src/renderer/src/markers/PlayingBars.tsx:48; src/renderer/src/markers/PlayingBars.tsx:118; src/renderer/src/operator/LiveColumn.tsx:57; src/renderer/src/operator/LivePreview.tsx:136; src/renderer/src/operator/NextBack.tsx:76; tests/e2e/video-cue-still.spec.ts:962; tests/e2e/video-cue-still.spec.ts:1204; tests/e2e/video-cue-still.spec.ts:1257.

## Red evidence

Inherited 4deebc27a / Windows46124920425 proved both A-B movement cases on both attempts: bar28 → 60 px and waiting cue/zoom controls +32 px. Its three sound-ending fixture failures were never movement proof.

Fixture-only correction b1bc06058 uses a normal one-track, non-looping playlist for the finishing sound. Standalone sounds deliberately keep replayable bars; music bookkeeping clears the last track without cancelling the retained manual cue. Initial playAudio arrival, cue identity, actual row removal, zero movement, >10 samples and all timeouts remain unchanged.

Corrected red request a22-liverows-1130-101407-7867 / run46322315645 / Windows job141537578449: 0 passed, 3 failed, 0 flaky. Both attempts reach the intended movement verdicts: Go/Cancel +36px with the first bar and +98px with two; Pro/Simple zoom +36px. No fixture failures remain. All 653 named units and Ubuntu 10,397 units passed (+32 existing skips).

Room red bb8613818: quiet locked local 0/2/0. Pro leaves exactly 144 px; Simple scrolls the entire column. Raw geometry and traces are saved as a25-room-red-*.

The first full checks on e9d1a27ae returned 301/4/0 on each platform. All 18 then-current cue-still cases and all required guards passed. Four deterministic layout failures were exposed: two minimum-width padding cases, preview right-edge alignment and the minimum preview width. New boundary red 89835a825 reproduced the preview faults locally; both CI systems proved the padding fault. Correction82b233786 preserves the full-width frame with a fitted shallow canvas and fixes minimum-width internal padding. No existing verdict, count, timeout or retry setting was weakened.

## Final validation

Required locked checks a25-joined-folder-extra: node, web and e2e typechecks; eslint; Prettier; 18 unit files / 653 tests; build; Unicode; whitespace — all clean. The nine new regression cases passed locally, quiet and through the lock: 9 passed, 0 failed, 0 retries. Existing e2e cases ran on CI.

Full handover manifest: 57 specs and 18 named unit files, repeat 1 on both systems.

- Windows a22-liverows-1130-120825-74678, run46333131028: 307 passed, 0 failed, 0 flaky, 0 Retry markers. Named units 653/653. Ubuntu 10422 passed with 32 existing skips. Secret scan passed.
- Mac a22-liverows-1130-120825-74687, run46333166925: 307 passed, 0 failed, 0 flaky, 0 Retry markers. Named units 653/653. Ubuntu 10422 passed with 32 existing skips. Secret scan passed.

Every requested spec is accounted for. Cue-still20/20, live-column-widths 2/2, live-sections 3/3, operator-fit 16/16 and a11y-keyboard 8/8 on each system. Each has only the unchanged parked video-cue-crossfade fixme. Both dispatcher wrappers have this head as their sole parent and exactly the same full source tree. Source is clean; author and committer identities match the worktree's configured owner.

The owner authorized the two additional full checks after the checked correction, word for word: “Authorize both additional checks (Recommended)”. They used the corrected source unchanged, with the latest base integrated before validation.

## Commits

4deebc27a Red: keep waiting cue and zoom controls still as time bars arrive and grow
44ee87ecc Merge branch 'phase1' into s59-a22-liverows
b1bc06058 Red: let the waiting sound fixture finish through its playlist
bb8613818 Red: leave useful section room under still LIVE controls
4c1d921d8 Merge branch 'phase1' into s59-a22-liverows
e9d1a27ae Keep waiting LIVE controls still as time bars arrive and grow
89835a825 Red: preserve the LIVE frame and minimum-width control fit
82b233786 Preserve LIVE frame alignment and minimum-width button padding
57f3665f9 Merge branch 'phase1' into s59-a22-liverows
a470be4b4 Merge commit '0be926329aac64a56f65faed5e1e099b20efa546' into s59-a22-liverows

Evidence: ${NOTES_ROOT}/logs/a22-liverows/a25-extra-windows-verified.json and a25-extra-macos-verified.json, their raw job logs, a25-red-verified.json, a25-first-full-failures.json, a25-corrected-requests.json and checks-a25-joined-folder-extra.log.

CHANGELOG: LIVE keeps Go, Cancel and picture zoom in place as time bars start, grow and finish, and short windows leave more room for sections beneath the show controls.

WINDOWS-GREEN s59-a22-liverows a470be4b4d6da444a3d4e91e23ed0158611c154f: Windows a22-liverows-1130-120825-74678 e2e 307/0/0; Mac a22-liverows-1130-120825-74687 307/0/0; Mac specs: tests/e2e/video-cue-still.spec.ts tests/e2e/video-cue-primed.spec.ts tests/e2e/video-cue-crossfade.spec.ts tests/e2e/video-cue-held-decoder.spec.ts tests/e2e/video-cue-audio-queue.spec.ts tests/e2e/video-cue-cost.spec.ts tests/e2e/live-column.spec.ts tests/e2e/live-column-widths.spec.ts tests/e2e/live-sections.spec.ts tests/e2e/operator-fit.spec.ts tests/e2e/a11y-keyboard.spec.ts tests/e2e/small-window.spec.ts tests/e2e/motion.spec.ts tests/e2e/picture-looks.spec.ts tests/e2e/simple-sabha.spec.ts tests/e2e/simple-mode.spec.ts tests/e2e/simple-pro-parts.spec.ts tests/e2e/help-targets.spec.ts tests/e2e/help-switch.spec.ts tests/e2e/phone-full-quality.spec.ts tests/e2e/sabha-flow-panel.spec.ts tests/e2e/sabha-flow-zoom.spec.ts tests/e2e/auto-advance.spec.ts tests/e2e/editor-slides.spec.ts tests/e2e/first-frame-slow.spec.ts tests/e2e/fonts-missing.spec.ts tests/e2e/lower-thirds.spec.ts tests/e2e/missing-background-file.spec.ts tests/e2e/missing-sound-file.spec.ts tests/e2e/pip.spec.ts tests/e2e/playback.spec.ts tests/e2e/remote-mirror.spec.ts tests/e2e/repeat-slides.spec.ts tests/e2e/screen-languages.spec.ts tests/e2e/simple-features.spec.ts tests/e2e/twin-screens.spec.ts tests/e2e/video-error-comes-off.spec.ts tests/e2e/video-input-items.spec.ts tests/e2e/wallpaper-missing.spec.ts tests/e2e/timer-slide.spec.ts tests/e2e/video-captions.spec.ts tests/e2e/skips.spec.ts tests/e2e/music.spec.ts tests/e2e/time-bar.spec.ts tests/e2e/time-bar-everywhere.spec.ts tests/e2e/ab-repeat.spec.ts tests/e2e/deck-show.spec.ts tests/e2e/prepared-translations.spec.ts tests/e2e/playlist-rows.spec.ts tests/e2e/wallpapers.spec.ts tests/e2e/first-start.spec.ts tests/e2e/live-and-add.spec.ts tests/e2e/appearance-drawing.spec.ts tests/e2e/live-once.spec.ts tests/e2e/look-depth.spec.ts tests/e2e/video-cue-loop-at-once.spec.ts tests/e2e/what-is-this.spec.ts unit=src/main/motion.test.ts unit=src/main/live-timer-controls.test.ts unit=src/main/render-imports-lint.test.ts unit=src/main/engine-time-lint.test.ts unit=src/main/sink-lint.test.ts unit=src/main/guide.test.ts unit=src/main/guides.test.ts unit=src/main/manual.test.ts unit=src/main/strings.test.ts unit=src/main/words.test.ts unit=src/main/panel-help.test.ts unit=src/main/editor-guide.test.ts unit=src/main/chat-guides.test.ts unit=src/main/phone-guides.test.ts unit=src/main/pictures/pdf-words-guides.test.ts unit=src/main/books-words.test.ts unit=src/main/report/report-features.test.ts unit=src/main/contrast.test.ts
