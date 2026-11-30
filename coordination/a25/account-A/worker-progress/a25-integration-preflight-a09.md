# A09 alpha.25 read-only integration preflight

**PREP-READY: read-only FORECAST; no MERGE certification.** APP remains at phase1 `dd92a0e6f61ec4852a77fae8feae80f08596c13f`. Initial and refreshed exact heads/trees, all30 object-only forecasts, source safeguards, retained failures and future owner transfers are recorded below. No source/index/ref/CI/test/build/browser action was taken; only these A09 reports and permitted merge-tree objects were written.

- Proposed small-join order after actual acceptance: UI2 → corrected motionpanels → corrected Wi-Fi → corrected UI3, with caprealc independently insertable. B01/Depth waits for A's actual motion merge/ALL CLEAN. Held B02 stack stays outside phase1 until the owner shipping decision.
- Material forecasts: UI3+x86 conflicts in `docs/admin-guide.md`; x86+approved rewritten fadeprep conflicts in FOUR PCM/queue files. Stale raw fade+phase1 conflicts in eight paths. These are forecasts, not merges awaiting resolution.
- Wi-Fi docs `f56e4250b` and UI3 copy `647d1593c` have identical stable patch ID; their current object-only join keeps exactly one paragraph per document. Six UI2 guide sentences and54/55 caller handoffs remain open with source/doc owners.
- Use approved rewritten `0fa020703` for future fadeprep; never substitute same-tree old local fade branches. Its older base alone is not an ancestry blocker; the preliminary inference and explicit correction are preserved in progress.
- Freeze is Thursday 3 December 2026 19:00 AEDT. All formerly26 scope stays targeted25. Publication timing is unset; gateGO/publishGO and held-stack shipping approval remain absent. B05 alone owns final joined-manifest preparation.

## Forecast snapshot 2026-12-01T09:20:55+11:00

Freeze: Thursday 3 December 2026 19:00 AEDT. Publication timing is unset. All formerly26 scope remains targeted25. This is a FORECAST, not an in-progress merge, source review approval, CI certification or MERGE verdict. A is sole integration/release owner. B05 retains joined-manifest preparation.

Only the two assigned A09 report files are edited; no checkout/index/ref/source/test/build/CI changes are made. Small object-only merges below run sequentially under one global heavy lock. `git merge-tree --write-tree --name-only --messages <pinned-left> <pinned-right>` may write Git tree/blob objects; no merge/cherry-pick/rebase/reset/checkout/commit/update-ref is executed.

|Owner|Ref|Pinned head|Tree|Common ancestor with phase1|phase1-only / head-only commits|Contains phase1|
|---|---|---|---|---|---|---|
|phase1|phase1|dd92a0e6f61ec4852a77fae8feae80f08596c13f|14d394cf954ccc857ba4bac4e1a5358edbbc1ad3|dd92a0e6f61ec4852a77fae8feae80f08596c13f|0 / 0|yes|
|motion|s59-a22-motionpanels|045149e26c04acd63f4451cc02eeaa2619e5421a|5b5911a9d9376f4075b6ef382d3bcf545ca9b30f|e327ffe93b1126af974ce294d71a1201181173b2|30 / 63|no|
|ui2|s59-a25-ui2|0ddab81dec2d5556a1b6d18956c98ef5be9f18d2|8836b68b148a19090a058ed70fd8c58150d440a7|e327ffe93b1126af974ce294d71a1201181173b2|30 / 14|no|
|ui3|s59-a25-ui3|add61b9472c4ed0c70a0a7df2a5c0fc6d6c55c05|08e2fc0f741fa12647ba9c3ecd17b9af549f75e1|dd92a0e6f61ec4852a77fae8feae80f08596c13f|0 / 19|yes|
|wifi|s59-a25-wifiqr|21a9b78078f36254c0a3c6d3f1b045e41519b6ef|a4b1fa4c64e36d4eef8832b98617660ca5dac4dd|dd92a0e6f61ec4852a77fae8feae80f08596c13f|0 / 9|yes|
|cap|s59-cap-a25realc|63678b9d256820110e07c79fb23f45fafcda8fe8|6dcfb50a57e10bffe80a83e77fab9f315514287c|dd92a0e6f61ec4852a77fae8feae80f08596c13f|0 / 4|yes|
|looks|s59-a25-livelooks|21789995726b7104339373b2e7f632fdc7dec2c3|26fa6abb4b6d11fdb773450fc22f79d156038ff1|0be926329aac64a56f65faed5e1e099b20efa546|47 / 15|no|
|x86|s59-a22-a25x86|446a3d629e95595bddf9f598eb7c16f9a4c066c2|77e2f6e7d0e1b05ffdea633db286d3a73e9562e4|dd92a0e6f61ec4852a77fae8feae80f08596c13f|0 / 87|yes|
|fade|s59-a22-a25fade|a722f5b7674cac1578a589b7f106445702fb40d7|44f9cf0f437c069633d90c0307201f09067168dd|09d34203af87edeee7d1ea9d02050c64dd64dbee|1055 / 83|no|

Phase1 tracked status at snapshot: '' (empty means clean). All nine pinned commits contain rewritten baseline09d34203a: True.

### Pending paths relative to each phase1 merge base

- motion (23): `src/main/motionpanels-policy.test.ts`, `src/renderer/src/library/MediaList.tsx`, `src/renderer/src/operator/LibrarySheet.tsx`, `src/renderer/src/operator/PanelWarmUp.test.ts`, `src/renderer/src/operator/PresentationList.tsx`, `src/renderer/src/playlists/OpenPlaylist.tsx`, `src/renderer/src/playlists/drag.ts`, `src/renderer/src/render/WarmUp.tsx`, `src/renderer/src/ui/Panel.tsx`, `src/renderer/src/ui/Tabs.tsx`, `src/renderer/src/ui/fold.test.ts`, `src/renderer/src/ui/fold.ts`, `src/renderer/src/ui/motion.ts`, `src/renderer/src/ui/structure-motion.css`, `src/renderer/src/ui/structure-motion.test.ts`, `src/renderer/src/ui/structure-motion.ts`, `src/renderer/src/ui/structure-probe.test.ts`, `src/renderer/src/ui/structure-warm-up.test.ts`, `src/renderer/src/ui/structure-warm-up.tsx`, `tests/e2e/motionpanels-arrival.ts`, `tests/e2e/motionpanels-rendering.ts`, `tests/e2e/motionpanels-warm-pipelines.spec.ts`, `tests/e2e/motionpanels.spec.ts`.
- ui2 (2): `src/renderer/src/operator/LayerBar.tsx`, `tests/e2e/a25-ui2-bar-spacing.spec.ts`.
- ui3 (24): `README.md`, `docs/admin-guide.md`, `docs/design.md`, `docs/manual/keys.md`, `docs/manual/live.md`, `docs/operator-guide.md`, `docs/parallel-run.md`, `src/main/engine/show-engine.ts`, `src/main/engine/video-cue.test.ts`, `src/renderer/src/operator/LiveColumn.test.ts`, `src/renderer/src/operator/LiveColumn.tsx`, `src/renderer/src/operator/Middle.tsx`, `src/renderer/src/operator/StatusBar.tsx`, `src/renderer/src/operator/VideoCueStrip.tsx`, `src/renderer/src/operator/actions.ts`, `src/renderer/src/operator/cue-go-action.test.ts`, `src/renderer/src/operator/keys-sheet.test.ts`, `src/renderer/src/operator/useKeymap.test.ts`, `src/renderer/src/operator/useKeymap.ts`, `src/renderer/src/playlists/PlaylistPanel.tsx`, `src/renderer/src/wallpapers/WallpapersPanel.tsx`, `src/shared/keymap.test.ts`, `src/shared/keymap.ts`, `tests/e2e/a25-ui3-followups.spec.ts`.
- wifi (22): `README.md`, `docs/admin-guide.md`, `docs/manual/phones.md`, `src/main/index.ts`, `src/main/network/wifi-credential-store.test.ts`, `src/main/network/wifi-credential-store.ts`, `src/main/network/wifi-join.test.ts`, `src/main/network/wifi-join.ts`, `src/main/network/wifi-privacy.test.ts`, `src/main/simple-mode.ts`, `src/preload/index.ts`, `src/preload/page-groups.ts`, `src/renderer/src/network/NetworkBadge.tsx`, `src/renderer/src/network/NetworkPanel.tsx`, `src/renderer/src/network/WifiJoinCard.tsx`, `src/renderer/src/network/wifi-join.test.ts`, `src/shared/bridge.ts`, `src/shared/ipc-policy.ts`, `src/shared/ipc.ts`, `src/shared/wifi-qr.test.ts`, `src/shared/wifi-qr.ts`, `tests/e2e/wifi-qr.spec.ts`.
- cap (7): `scripts/indic-timing-contract.test.mjs`, `src/main/speech/indic-e2e-timing-gate.test.ts`, `src/main/speech/indic-e2e-timing.test.ts`, `src/main/speech/indic-e2e-timing.ts`, `src/main/speech/indic-engine.ts`, `tests/e2e/caption-ai-real.spec.ts`, `tests/e2e/route-c-in-app.ts`.
- looks (30): `docs/manual/settings.md`, `src/main/appearance/appearance-service.test.ts`, `src/main/appearance/appearance-service.ts`, `src/main/contrast.test.ts`, `src/main/copy-look-styles.test.ts`, `src/main/index.ts`, `src/main/ipc/handle.test.ts`, `src/main/ipc/handle.ts`, `src/main/live-appearance-warm-up.test.ts`, `src/main/live-surfaces.test.ts`, `src/renderer/src/appearance/AppearanceDialog.tsx`, `src/renderer/src/appearance/LiveSurfaces.tsx`, `src/renderer/src/appearance/LookMotion.tsx`, `src/renderer/src/appearance/live-surface-motion.test.ts`, `src/renderer/src/appearance/live-surface-motion.ts`, `src/renderer/src/appearance/native-touch.test.ts`, `src/renderer/src/operator/Header.tsx`, `src/renderer/src/render/LiveAppearanceWarmUp.tsx`, `src/renderer/src/render/WarmUp.tsx`, `src/renderer/src/render/live-appearance-warm-up.test.ts`, `src/renderer/src/styles/live-surfaces.css`, `src/renderer/src/styles/look-depth.css`, `src/shared/appearance/appearances.ts`, `src/shared/appearance/draw.test.ts`, `src/shared/appearance/draw.ts`, `src/shared/appearance/live-surfaces.test.ts`, `src/shared/appearance/moving.ts`, `tests/e2e/appearance-drawing.spec.ts`, `tests/e2e/deck-cover-pipelines.spec.ts`, `tests/e2e/live-appearances.spec.ts`.
- x86 (60): `README.md`, `docs/admin-guide.md`, `docs/api.md`, `docs/design.md`, `docs/operator-guide.md`, `electron.vite.config.ts`, `src/main/access/locked-requests.test.ts`, `src/main/access/locked-requests.ts`, `src/main/engine/video-cue-page-gone.test.ts`, `src/main/index.ts`, `src/main/picture-clock-pages.test.ts`, `src/main/release-checks/page-groups.test.ts`, `src/main/security/ipc-policy.test.ts`, `src/main/stream/program-window.test.ts`, `src/main/stream/program-window.ts`, `src/main/stream/record-sound.test.ts`, `src/main/stream/sound-window-fixture.ts`, `src/main/stream/stream-service.test.ts`, `src/main/stream/stream-service.ts`, `src/main/stream/stream-session.ts`, `src/main/stream/stream-sound-renderer.test.ts`, `src/main/stream/stream-sound-window.test.ts`, `src/main/stream/stream-sound-window.ts`, `src/main/testing/av-sync.test.ts`, `src/main/windows/renderer.ts`, `src/preload/index.ts`, `src/preload/page-groups.ts`, `src/renderer/src/playlists/OpenPlaylist.tsx`, `src/renderer/src/program/capture.test.ts`, `src/renderer/src/program/capture.ts`, `src/renderer/src/program/main.tsx`, `src/renderer/src/program/sound-fade.test.ts`, `src/renderer/src/program/sound-output.test.ts`, `src/renderer/src/program/sound.ts`, `src/renderer/src/render/BackgroundMedia.tsx`, `src/renderer/src/render/cue-clock.test.ts`, `src/renderer/src/render/cue-clock.ts`, `src/renderer/src/render/fade-clock.test.ts`, `src/renderer/src/render/picture-fade.test.ts`, `src/renderer/src/render/picture-fade.ts`, `src/renderer/src/render/playback.test.ts`, `src/renderer/src/render/playback.ts`, `src/renderer/src/stream-sound/main.test.ts`, `src/renderer/src/stream-sound/main.ts`, `src/renderer/src/stream/StreamPageStopped.tsx`, `src/renderer/stream-sound.html`, `src/shared/ipc-policy.ts`, `src/shared/ipc.ts`, `src/shared/media.ts`, `src/shared/stream.ts`, `tests/e2e/av-sync.ts`, `tests/e2e/record-sound.spec.ts`, `tests/e2e/sound-delay.spec.ts`, `tests/e2e/stream-helpers.ts`, `tests/e2e/stream-lip-sync.spec.ts`, `tests/e2e/stream-program.spec.ts`, `tests/e2e/stream-sound-recovery.spec.ts`, `tests/e2e/video-cue-audio-queue.spec.ts`, `tests/e2e/video-cue-cost.spec.ts`, `tests/e2e/video-cue-crossfade.spec.ts`.
- fade (58): `README.md`, `docs/admin-guide.md`, `docs/api.md`, `docs/design.md`, `docs/operator-guide.md`, `electron.vite.config.ts`, `src/main/access/locked-requests.test.ts`, `src/main/access/locked-requests.ts`, `src/main/engine/video-cue-page-gone.test.ts`, `src/main/index.ts`, `src/main/picture-clock-pages.test.ts`, `src/main/release-checks/page-groups.test.ts`, `src/main/stream/program-window.test.ts`, `src/main/stream/program-window.ts`, `src/main/stream/record-sound.test.ts`, `src/main/stream/sound-window-fixture.ts`, `src/main/stream/stream-service.test.ts`, `src/main/stream/stream-service.ts`, `src/main/stream/stream-session.ts`, `src/main/stream/stream-sound-renderer.test.ts`, `src/main/stream/stream-sound-window.test.ts`, `src/main/stream/stream-sound-window.ts`, `src/main/testing/av-sync.test.ts`, `src/main/windows/renderer.ts`, `src/preload/index.ts`, `src/preload/page-groups.ts`, `src/renderer/src/playlists/OpenPlaylist.tsx`, `src/renderer/src/program/capture.test.ts`, `src/renderer/src/program/capture.ts`, `src/renderer/src/program/main.tsx`, `src/renderer/src/program/sound-fade.test.ts`, `src/renderer/src/program/sound-output.test.ts`, `src/renderer/src/program/sound.ts`, `src/renderer/src/render/BackgroundMedia.tsx`, `src/renderer/src/render/cue-clock.test.ts`, `src/renderer/src/render/cue-clock.ts`, `src/renderer/src/render/fade-clock.test.ts`, `src/renderer/src/render/picture-fade.test.ts`, `src/renderer/src/render/picture-fade.ts`, `src/renderer/src/render/playback.test.ts`, `src/renderer/src/render/playback.ts`, `src/renderer/src/stream-sound/main.test.ts`, `src/renderer/src/stream-sound/main.ts`, `src/renderer/src/stream/StreamPageStopped.tsx`, `src/renderer/stream-sound.html`, `src/shared/ipc.ts`, `src/shared/media.ts`, `src/shared/stream.ts`, `tests/e2e/av-sync.ts`, `tests/e2e/record-sound.spec.ts`, `tests/e2e/sound-delay.spec.ts`, `tests/e2e/stream-helpers.ts`, `tests/e2e/stream-lip-sync.spec.ts`, `tests/e2e/stream-program.spec.ts`, `tests/e2e/stream-sound-recovery.spec.ts`, `tests/e2e/video-cue-audio-queue.spec.ts`, `tests/e2e/video-cue-cost.spec.ts`, `tests/e2e/video-cue-crossfade.spec.ts`.

### Pairwise object-only forecast results

Skipped pending/pending pairs have disjoint changed-path sets relative to phase1 and are not joined-runtime proof. Each recorded result uses the exact pinned heads above, independent of subsequent owner commits. Clean pairwise results do not establish a clean multiway join or semantic correctness.

#### phase1 + motion: CLEAN FORECAST (exit 0)

```text
15407f7b4cc48d203c819faf8b15e3b1b7ee0393
```

#### phase1 + ui2: CLEAN FORECAST (exit 0)

```text
53199e43f69cbab3c65c1727d10c82a739ea8764
```

#### phase1 + ui3: CLEAN FORECAST (exit 0)

```text
08e2fc0f741fa12647ba9c3ecd17b9af549f75e1
```

#### phase1 + wifi: CLEAN FORECAST (exit 0)

```text
a4b1fa4c64e36d4eef8832b98617660ca5dac4dd
```

#### phase1 + cap: CLEAN FORECAST (exit 0)

```text
6dcfb50a57e10bffe80a83e77fab9f315514287c
```

#### phase1 + looks: CLEAN FORECAST (exit 0)

```text
9944d85643c6be06ec9450eaf1e01c15fc694a6d
```

#### phase1 + x86: CLEAN FORECAST (exit 0)

```text
77e2f6e7d0e1b05ffdea633db286d3a73e9562e4
```

#### phase1 + fade: CONFLICT FORECAST (exit 1)

```text
3b74757c63e5838c8ad4fca4943d02825bd59621
README.md
docs/api.md
src/main/index.ts
src/main/stream/program-window.ts
src/renderer/src/program/sound.ts
src/renderer/src/render/BackgroundMedia.tsx
src/renderer/src/render/playback.test.ts
src/renderer/src/render/playback.ts

Auto-merging README.md
CONFLICT (content): Merge conflict in README.md
Auto-merging docs/admin-guide.md
Auto-merging docs/api.md
CONFLICT (content): Merge conflict in docs/api.md
Auto-merging docs/design.md
Auto-merging docs/operator-guide.md
Auto-merging src/main/index.ts
CONFLICT (content): Merge conflict in src/main/index.ts
Auto-merging src/main/stream/program-window.ts
CONFLICT (content): Merge conflict in src/main/stream/program-window.ts
Auto-merging src/main/stream/record-sound.test.ts
Auto-merging src/main/stream/stream-service.ts
Auto-merging src/main/windows/renderer.ts
Auto-merging src/preload/index.ts
Auto-merging src/preload/page-groups.ts
Auto-merging src/renderer/src/playlists/OpenPlaylist.tsx
Auto-merging src/renderer/src/program/sound.ts
CONFLICT (content): Merge conflict in src/renderer/src/program/sound.ts
Auto-merging src/renderer/src/render/BackgroundMedia.tsx
CONFLICT (content): Merge conflict in src/renderer/src/render/BackgroundMedia.tsx
Auto-merging src/renderer/src/render/playback.test.ts
CONFLICT (content): Merge conflict in src/renderer/src/render/playback.test.ts
Auto-merging src/renderer/src/render/playback.ts
CONFLICT (content): Merge conflict in src/renderer/src/render/playback.ts
Auto-merging src/shared/ipc.ts
Auto-merging src/shared/stream.ts
Auto-merging tests/e2e/video-cue-crossfade.spec.ts
```

#### motion + looks: CLEAN FORECAST (exit 0)

Overlapping changed paths: `src/renderer/src/render/WarmUp.tsx`.

```text
b41e95092234598311a6097891bee5f16c97c60f

Auto-merging src/renderer/src/render/WarmUp.tsx
```

#### motion + x86: CLEAN FORECAST (exit 0)

Overlapping changed paths: `src/renderer/src/playlists/OpenPlaylist.tsx`.

```text
30188bad97a88038d16a615b4bf375ac2f0d02e6

Auto-merging src/renderer/src/playlists/OpenPlaylist.tsx
```

#### motion + fade: CONFLICT FORECAST (exit 1)

Overlapping changed paths: `src/renderer/src/playlists/OpenPlaylist.tsx`.

```text
f80f58859483aa193237e0321975576236b938e3
README.md
docs/api.md
src/main/index.ts
src/main/stream/program-window.ts
src/renderer/src/program/sound.ts
src/renderer/src/render/BackgroundMedia.tsx
src/renderer/src/render/playback.test.ts
src/renderer/src/render/playback.ts

Auto-merging README.md
CONFLICT (content): Merge conflict in README.md
Auto-merging docs/admin-guide.md
Auto-merging docs/api.md
CONFLICT (content): Merge conflict in docs/api.md
Auto-merging docs/design.md
Auto-merging docs/operator-guide.md
Auto-merging src/main/index.ts
CONFLICT (content): Merge conflict in src/main/index.ts
Auto-merging src/main/stream/program-window.ts
CONFLICT (content): Merge conflict in src/main/stream/program-window.ts
Auto-merging src/main/stream/record-sound.test.ts
Auto-merging src/main/stream/stream-service.ts
Auto-merging src/main/windows/renderer.ts
Auto-merging src/preload/index.ts
Auto-merging src/preload/page-groups.ts
Auto-merging src/renderer/src/playlists/OpenPlaylist.tsx
Auto-merging src/renderer/src/program/sound.ts
CONFLICT (content): Merge conflict in src/renderer/src/program/sound.ts
Auto-merging src/renderer/src/render/BackgroundMedia.tsx
CONFLICT (content): Merge conflict in src/renderer/src/render/BackgroundMedia.tsx
Auto-merging src/renderer/src/render/playback.test.ts
CONFLICT (content): Merge conflict in src/renderer/src/render/playback.test.ts
Auto-merging src/renderer/src/render/playback.ts
CONFLICT (content): Merge conflict in src/renderer/src/render/playback.ts
Auto-merging src/shared/ipc.ts
Auto-merging src/shared/stream.ts
Auto-merging tests/e2e/video-cue-crossfade.spec.ts
```

#### ui3 + wifi: CLEAN FORECAST (exit 0)

Overlapping changed paths: `README.md`, `docs/admin-guide.md`.

```text
0ea64053266333eef0d3c67deca1a04c0bae08c8

Auto-merging README.md
Auto-merging docs/admin-guide.md
```

#### ui3 + x86: CONFLICT FORECAST (exit 1)

Overlapping changed paths: `README.md`, `docs/admin-guide.md`, `docs/design.md`, `docs/operator-guide.md`.

```text
932a2d0912c04a0c53fee4f672653994e50215e8
docs/admin-guide.md

Auto-merging README.md
Auto-merging docs/admin-guide.md
CONFLICT (content): Merge conflict in docs/admin-guide.md
Auto-merging docs/design.md
Auto-merging docs/operator-guide.md
```

#### ui3 + fade: CONFLICT FORECAST (exit 1)

Overlapping changed paths: `README.md`, `docs/admin-guide.md`, `docs/design.md`, `docs/operator-guide.md`.

```text
d864288f6db0b6018124eac2d04f29860f1d9b1e
README.md
docs/admin-guide.md
docs/api.md
src/main/index.ts
src/main/stream/program-window.ts
src/renderer/src/program/sound.ts
src/renderer/src/render/BackgroundMedia.tsx
src/renderer/src/render/playback.test.ts
src/renderer/src/render/playback.ts

Auto-merging README.md
CONFLICT (content): Merge conflict in README.md
Auto-merging docs/admin-guide.md
CONFLICT (content): Merge conflict in docs/admin-guide.md
Auto-merging docs/api.md
CONFLICT (content): Merge conflict in docs/api.md
Auto-merging docs/design.md
Auto-merging docs/operator-guide.md
Auto-merging src/main/index.ts
CONFLICT (content): Merge conflict in src/main/index.ts
Auto-merging src/main/stream/program-window.ts
CONFLICT (content): Merge conflict in src/main/stream/program-window.ts
Auto-merging src/main/stream/record-sound.test.ts
Auto-merging src/main/stream/stream-service.ts
Auto-merging src/main/windows/renderer.ts
Auto-merging src/preload/index.ts
Auto-merging src/preload/page-groups.ts
Auto-merging src/renderer/src/playlists/OpenPlaylist.tsx
Auto-merging src/renderer/src/program/sound.ts
CONFLICT (content): Merge conflict in src/renderer/src/program/sound.ts
Auto-merging src/renderer/src/render/BackgroundMedia.tsx
CONFLICT (content): Merge conflict in src/renderer/src/render/BackgroundMedia.tsx
Auto-merging src/renderer/src/render/playback.test.ts
CONFLICT (content): Merge conflict in src/renderer/src/render/playback.test.ts
Auto-merging src/renderer/src/render/playback.ts
CONFLICT (content): Merge conflict in src/renderer/src/render/playback.ts
Auto-merging src/shared/ipc.ts
Auto-merging src/shared/stream.ts
Auto-merging tests/e2e/video-cue-crossfade.spec.ts
```

#### wifi + looks: CLEAN FORECAST (exit 0)

Overlapping changed paths: `src/main/index.ts`.

```text
3cea783bdb84f859280f8de42ab5827a9f48a744

Auto-merging src/main/index.ts
```

#### wifi + x86: CLEAN FORECAST (exit 0)

Overlapping changed paths: `README.md`, `docs/admin-guide.md`, `src/main/index.ts`, `src/preload/index.ts`, `src/preload/page-groups.ts`, `src/shared/ipc-policy.ts`, `src/shared/ipc.ts`.

```text
f3bb50bca333a1306b22e165cccbd4e7eb867339

Auto-merging README.md
Auto-merging docs/admin-guide.md
Auto-merging src/main/index.ts
Auto-merging src/preload/index.ts
Auto-merging src/preload/page-groups.ts
Auto-merging src/shared/ipc-policy.ts
Auto-merging src/shared/ipc.ts
```

#### wifi + fade: CONFLICT FORECAST (exit 1)

Overlapping changed paths: `README.md`, `docs/admin-guide.md`, `src/main/index.ts`, `src/preload/index.ts`, `src/preload/page-groups.ts`, `src/shared/ipc.ts`.

```text
893375c810407cc051ca1b29938fbdc60b98f956
README.md
docs/api.md
src/main/index.ts
src/main/stream/program-window.ts
src/renderer/src/program/sound.ts
src/renderer/src/render/BackgroundMedia.tsx
src/renderer/src/render/playback.test.ts
src/renderer/src/render/playback.ts

Auto-merging README.md
CONFLICT (content): Merge conflict in README.md
Auto-merging docs/admin-guide.md
Auto-merging docs/api.md
CONFLICT (content): Merge conflict in docs/api.md
Auto-merging docs/design.md
Auto-merging docs/operator-guide.md
Auto-merging src/main/index.ts
CONFLICT (content): Merge conflict in src/main/index.ts
Auto-merging src/main/stream/program-window.ts
CONFLICT (content): Merge conflict in src/main/stream/program-window.ts
Auto-merging src/main/stream/record-sound.test.ts
Auto-merging src/main/stream/stream-service.ts
Auto-merging src/main/windows/renderer.ts
Auto-merging src/preload/index.ts
Auto-merging src/preload/page-groups.ts
Auto-merging src/renderer/src/playlists/OpenPlaylist.tsx
Auto-merging src/renderer/src/program/sound.ts
CONFLICT (content): Merge conflict in src/renderer/src/program/sound.ts
Auto-merging src/renderer/src/render/BackgroundMedia.tsx
CONFLICT (content): Merge conflict in src/renderer/src/render/BackgroundMedia.tsx
Auto-merging src/renderer/src/render/playback.test.ts
CONFLICT (content): Merge conflict in src/renderer/src/render/playback.test.ts
Auto-merging src/renderer/src/render/playback.ts
CONFLICT (content): Merge conflict in src/renderer/src/render/playback.ts
Auto-merging src/shared/ipc.ts
Auto-merging src/shared/stream.ts
Auto-merging tests/e2e/video-cue-crossfade.spec.ts
```

#### looks + x86: CLEAN FORECAST (exit 0)

Overlapping changed paths: `src/main/index.ts`.

```text
1a1b20b88b71f5058f659e640df6fd802c374433

Auto-merging src/main/index.ts
```

#### looks + fade: CONFLICT FORECAST (exit 1)

Overlapping changed paths: `src/main/index.ts`.

```text
01b0344ffeb5e34814eddd64d6511edd9b015c69
README.md
docs/api.md
src/main/index.ts
src/main/stream/program-window.ts
src/renderer/src/program/sound.ts
src/renderer/src/render/BackgroundMedia.tsx
src/renderer/src/render/playback.test.ts
src/renderer/src/render/playback.ts

Auto-merging README.md
CONFLICT (content): Merge conflict in README.md
Auto-merging docs/admin-guide.md
Auto-merging docs/api.md
CONFLICT (content): Merge conflict in docs/api.md
Auto-merging docs/design.md
Auto-merging docs/operator-guide.md
Auto-merging src/main/index.ts
CONFLICT (content): Merge conflict in src/main/index.ts
Auto-merging src/main/stream/program-window.ts
CONFLICT (content): Merge conflict in src/main/stream/program-window.ts
Auto-merging src/main/stream/record-sound.test.ts
Auto-merging src/main/stream/stream-service.ts
Auto-merging src/main/windows/renderer.ts
Auto-merging src/preload/index.ts
Auto-merging src/preload/page-groups.ts
Auto-merging src/renderer/src/playlists/OpenPlaylist.tsx
Auto-merging src/renderer/src/program/sound.ts
CONFLICT (content): Merge conflict in src/renderer/src/program/sound.ts
Auto-merging src/renderer/src/render/BackgroundMedia.tsx
CONFLICT (content): Merge conflict in src/renderer/src/render/BackgroundMedia.tsx
Auto-merging src/renderer/src/render/playback.test.ts
CONFLICT (content): Merge conflict in src/renderer/src/render/playback.test.ts
Auto-merging src/renderer/src/render/playback.ts
CONFLICT (content): Merge conflict in src/renderer/src/render/playback.ts
Auto-merging src/shared/ipc.ts
Auto-merging src/shared/stream.ts
Auto-merging tests/e2e/video-cue-crossfade.spec.ts
```

#### x86 + fade: CLEAN FORECAST (exit 0)

Overlapping changed paths: `README.md`, `docs/admin-guide.md`, `docs/api.md`, `docs/design.md`, `docs/operator-guide.md`, `electron.vite.config.ts`, `src/main/access/locked-requests.test.ts`, `src/main/access/locked-requests.ts`, `src/main/engine/video-cue-page-gone.test.ts`, `src/main/index.ts`, `src/main/picture-clock-pages.test.ts`, `src/main/release-checks/page-groups.test.ts`, `src/main/stream/program-window.test.ts`, `src/main/stream/program-window.ts`, `src/main/stream/record-sound.test.ts`, `src/main/stream/sound-window-fixture.ts`, `src/main/stream/stream-service.test.ts`, `src/main/stream/stream-service.ts`, `src/main/stream/stream-session.ts`, `src/main/stream/stream-sound-renderer.test.ts`, `src/main/stream/stream-sound-window.test.ts`, `src/main/stream/stream-sound-window.ts`, `src/main/testing/av-sync.test.ts`, `src/main/windows/renderer.ts`, `src/preload/index.ts`, `src/preload/page-groups.ts`, `src/renderer/src/playlists/OpenPlaylist.tsx`, `src/renderer/src/program/capture.test.ts`, `src/renderer/src/program/capture.ts`, `src/renderer/src/program/main.tsx`, `src/renderer/src/program/sound-fade.test.ts`, `src/renderer/src/program/sound-output.test.ts`, `src/renderer/src/program/sound.ts`, `src/renderer/src/render/BackgroundMedia.tsx`, `src/renderer/src/render/cue-clock.test.ts`, `src/renderer/src/render/cue-clock.ts`, `src/renderer/src/render/fade-clock.test.ts`, `src/renderer/src/render/picture-fade.test.ts`, `src/renderer/src/render/picture-fade.ts`, `src/renderer/src/render/playback.test.ts`, `src/renderer/src/render/playback.ts`, `src/renderer/src/stream-sound/main.test.ts`, `src/renderer/src/stream-sound/main.ts`, `src/renderer/src/stream/StreamPageStopped.tsx`, `src/renderer/stream-sound.html`, `src/shared/ipc.ts`, `src/shared/media.ts`, `src/shared/stream.ts`, `tests/e2e/av-sync.ts`, `tests/e2e/record-sound.spec.ts`, `tests/e2e/sound-delay.spec.ts`, `tests/e2e/stream-helpers.ts`, `tests/e2e/stream-lip-sync.spec.ts`, `tests/e2e/stream-program.spec.ts`, `tests/e2e/stream-sound-recovery.spec.ts`, `tests/e2e/video-cue-audio-queue.spec.ts`, `tests/e2e/video-cue-cost.spec.ts`, `tests/e2e/video-cue-crossfade.spec.ts`.

```text
77e2f6e7d0e1b05ffdea633db286d3a73e9562e4
```

Forecast operation ended 2026-12-01T09:20:56+11:00. Source-head recheck and analytical recommendations follow below.

## Approved rewritten fadeprep ancestry — correction of preliminary risk inference

- 2026-12-01 09:23:20 AEDT A09 CORRECTION to prior HISTORY RISK note: missing09d34203a on an incoming pre-alpha23 branch is NOT alone evidence of old-history misuse; the final integrated HEAD must retain that base. Full original x86fade prompt explicitly authorizes REWRITTEN origin0fa020703f0b0c6cd625c258408d070e53951e4c (questions.md26Nov23:24), shares rewritten x86c7af1cc1f ancestry, common rewritten phase1 ancestor aa7fd34fff74f6203f63a8616ccba7f73b6e0bdd. Local pre-rewrite fadeprepb11a95268 has same treecba809e1d6020f0e399bbf0a3ace3b611113c3cd but different history, expressly prohibited; localfadecopies also prohibited. No successor/history rewrite or new authorization is required merely for the older base of approved0fa. Preserve this correction and initial note; approved0fa future conflict forecast follows under lock, no actual join.

### Future strict-fadeprep object-only forecasts 2026-12-01T09:24:09+11:00

These pairs use the specifically approved rewritten incoming commit, never local old-history fade branches. They are future integration forecasts; no merge is in progress.

#### x86 + approved rewritten fadeprep — exit 1

Heads 446a3d629e95595bddf9f598eb7c16f9a4c066c2 + 0fa020703f0b0c6cd625c258408d070e53951e4c.

```text
6be19ad200d603ab1940cddca633c81e7f5a493c
src/renderer/src/program/encoder-audio.test.ts
src/renderer/src/program/encoder-audio.ts
src/shared/stream.ts
tests/e2e/video-cue-audio-queue.spec.ts

Auto-merging docs/operator-guide.md
Auto-merging src/main/engine/show-engine.ts
Auto-merging src/main/stream/stream-service.ts
Auto-merging src/main/stream/worker/pipeline.ts
Auto-merging src/renderer/src/program/encoder-audio.test.ts
CONFLICT (content): Merge conflict in src/renderer/src/program/encoder-audio.test.ts
Auto-merging src/renderer/src/program/encoder-audio.ts
CONFLICT (content): Merge conflict in src/renderer/src/program/encoder-audio.ts
Auto-merging src/renderer/src/program/sound.ts
Auto-merging src/shared/stream.ts
CONFLICT (content): Merge conflict in src/shared/stream.ts
Auto-merging tests/e2e/video-cue-audio-queue.spec.ts
CONFLICT (content): Merge conflict in tests/e2e/video-cue-audio-queue.spec.ts
```

#### ui3 + approved rewritten fadeprep — exit 1

Heads add61b9472c4ed0c70a0a7df2a5c0fc6d6c55c05 + 0fa020703f0b0c6cd625c258408d070e53951e4c.

```text
5c25e0d14d009310a577d1259278e7c7696ab0ce
README.md
docs/admin-guide.md
docs/api.md
src/main/index.ts
src/main/stream/program-window.ts
src/renderer/src/program/encoder-audio.test.ts
src/renderer/src/program/encoder-audio.ts
src/renderer/src/program/sound.ts
src/renderer/src/render/BackgroundMedia.tsx
src/renderer/src/render/playback.test.ts
src/renderer/src/render/playback.ts
src/shared/stream.ts
tests/e2e/record-sound.spec.ts
tests/e2e/stream-program.spec.ts
tests/e2e/video-cue-audio-queue.spec.ts

Auto-merging README.md
CONFLICT (content): Merge conflict in README.md
Auto-merging docs/admin-guide.md
CONFLICT (content): Merge conflict in docs/admin-guide.md
Auto-merging docs/api.md
CONFLICT (content): Merge conflict in docs/api.md
Auto-merging docs/design.md
Auto-merging docs/operator-guide.md
Auto-merging electron.vite.config.ts
Auto-merging src/main/engine/show-engine.ts
Auto-merging src/main/index.ts
CONFLICT (content): Merge conflict in src/main/index.ts
Auto-merging src/main/stream/program-window.ts
CONFLICT (content): Merge conflict in src/main/stream/program-window.ts
Auto-merging src/main/stream/record-sound.test.ts
Auto-merging src/main/stream/stream-service.ts
Auto-merging src/main/stream/worker/pipeline.ts
Auto-merging src/main/windows/renderer.ts
Auto-merging src/preload/index.ts
Auto-merging src/preload/page-groups.ts
Auto-merging src/renderer/src/playlists/OpenPlaylist.tsx
Auto-merging src/renderer/src/program/encoder-audio.test.ts
CONFLICT (content): Merge conflict in src/renderer/src/program/encoder-audio.test.ts
Auto-merging src/renderer/src/program/encoder-audio.ts
CONFLICT (content): Merge conflict in src/renderer/src/program/encoder-audio.ts
Auto-merging src/renderer/src/program/sound.ts
CONFLICT (content): Merge conflict in src/renderer/src/program/sound.ts
Auto-merging src/renderer/src/render/BackgroundMedia.tsx
CONFLICT (content): Merge conflict in src/renderer/src/render/BackgroundMedia.tsx
Auto-merging src/renderer/src/render/playback.test.ts
CONFLICT (content): Merge conflict in src/renderer/src/render/playback.test.ts
Auto-merging src/renderer/src/render/playback.ts
CONFLICT (content): Merge conflict in src/renderer/src/render/playback.ts
Auto-merging src/shared/ipc.ts
Auto-merging src/shared/stream.ts
CONFLICT (content): Merge conflict in src/shared/stream.ts
Auto-merging tests/e2e/record-sound.spec.ts
CONFLICT (content): Merge conflict in tests/e2e/record-sound.spec.ts
Auto-merging tests/e2e/stream-program.spec.ts
CONFLICT (content): Merge conflict in tests/e2e/stream-program.spec.ts
Auto-merging tests/e2e/video-cue-audio-queue.spec.ts
CONFLICT (content): Merge conflict in tests/e2e/video-cue-audio-queue.spec.ts
Auto-merging tests/e2e/video-cue-crossfade.spec.ts
```

## Integration findings and proposed handoffs

### Ancestry, shared words and duplicate application

1. UI3 contains doc-only copy `647d1593c` of Wi-Fi `f56e4250b007bb6f728520fefeeb927179211515`; the Wi-Fi commit itself is NOT a UI3 ancestor. Both have stable patch ID `42d84e012caeff53af9aa60b12528ed1e367352b`, with the same two-file/four-line patch in `README.md` and `docs/admin-guide.md`. UI3 adds its separate Go words afterward in `0cb58013573fa35cc7cec4504b935a18dc60412d`. A history-only containment test would incorrectly say that UI3 lacks the Wi-Fi paragraphs. The UI3+Wi-Fi forecast tree `0ea64053266333eef0d3c67deca1a04c0bae08c8` contains exactly ONE Wi-Fi paragraph in each document, as do both source tips; phase1 contains zero. This forecast is text-clean, with both semantic additions retained. Proposed order: Wi-Fi implementation first, then UI3; do not separately cherry-pick either doc clone onto that joined source. This is a recommendation to the sole A integrator, not an A09 integration action.
2. UI3+x86 forecasts one documentation conflict in `docs/admin-guide.md`, section33, forecast lines852–860. UI3 inserts Pro-only Cmd/Ctrl+Enter, ready manual cue, Space=Next and practice isolation immediately before the existing Cue paragraph. x86 changes the heading and that paragraph to describe both Cue and playlist Crossfade, inserts off-by-default/nonzero-length and half-shorter-video overlap rules, and moves the recovery/no-audible-scheduled-start paragraph. Both meanings, the silent output keep-awake paragraph, and the distinct Wi-Fi paragraph in section7 must survive a future reconciliation. A lead/B04 owns the shared wording after UI3 release, with B02 reviewing held-crossfade accuracy. This is a FORECAST; no owner is being asked to resolve an in-progress merge.
3. Raw fade `a722f5b7674cac1578a589b7f106445702fb40d7` is not an ancestor of x86 `446a3d629e95595bddf9f598eb7c16f9a4c066c2`, but their object-only join is clean and returns the EXACT x86 tree `77e2f6e7d0e1b05ffdea633db286d3a73e9562e4`. The raw fade tip contributes no additional net source to this forecast. It is not a reason to delete, reset or rewrite its retained history. B02 should use the current x86 stack as the carrier into its existing fade worktree before the specifically approved rewritten fadeprep join; A should not integrate stale raw fade independently.
4. The eight raw-fade+phase1 conflicts are `README.md`, `docs/api.md`, `src/main/index.ts`, `src/main/stream/program-window.ts`, `src/renderer/src/program/sound.ts`, `src/renderer/src/render/BackgroundMedia.tsx`, `src/renderer/src/render/playback.test.ts`, `src/renderer/src/render/playback.ts`. They forecast overlap between the old separate-sound/crossfade architecture and modern show/capture/playback safeguards. These are not unresolved conflicts in APP or in the current x86 worktree: the corresponding historical x86 named merge was resolved in `66bca07bb21492c53ad7de474da1d4b68990937c`, followed by role repair `73852fa03` and current-base merge `446a3d629`. Do not redo that work or transfer its permission to an unrelated future conflict.
5. The approved rewritten fadeprep source is `origin/s59-a22-fadeprep` / `0fa020703f0b0c6cd625c258408d070e53951e4c`, explicitly named in `vscode/codex-a25-x86fade.md` and questions.md26Nov23:24. It predates alpha.23 but shares rewritten alpha.22 ancestor `aa7fd34fff74f6203f63a8616ccba7f73b6e0bdd` and rewritten x86 ancestor `c7af1cc1f` with the current stack. Its failure to contain09d34203a by itself is not a blocker; the final joined HEAD must contain09d34203a/current phase1. The old LOCAL `s59-a22-fadeprep` / `b11a95268f64dc1f47cba27c95fc7521b993357f` happens to have its same tree `cba809e1d6020f0e399bbf0a3ace3b611113c3cd`, but has different history and is expressly forbidden by the original prompt. Local fade*/x86sync branches and unapproved fadecopies must never be substituted by short name or tree equality. No history cleanup is authorized or performed here.

### Text-clean joins with semantic dependencies

- `WarmUp.tsx`: motion+looks is text-clean. Preserve motionpanels `paintStructuralWarmUp`/`StructuralWarmUp`/`structuralWarmSlot` import, native portal, separate `uiFrame` sequence and two bounded preframes, together with livelooks import and `page === 'live' && <LiveAppearanceWarmUp />` inside the covered drawing. Neither existing warm caps nor steady-frame counts are changed by the forecast. B01 is explicitly analysis-only until A has actually merged the corrected motionpanels source and recorded ALL CLEAN; a text-clean forecast does not release that prerequisite.
- `src/main/index.ts`: Wi-Fi+looks+x86 have pairwise text-clean, geographically separate edits. Keep Wi-Fi's exact two imports/`registerWifiJoinIpc` hook from `b879f184b9f35b10600693ad35f08f01e53c44be`, looks' sender-window-specific `appearance.nowFor(...)`, and x86's separate sound window/participant/identity routing. Pairwise clean results do not prove the three-way startup or privacy/permission behavior. Main/index stays coordinated by A lead; Wi-Fi released its narrow hook claim at22:55:23, and its Thursday continuation explicitly excludes shared main edits. B01 keeps the appearance scope after the prerequisite; B02 keeps its held stack only.
- Shared IPC/preload: Wi-Fi+x86 is text-clean across `src/shared/ipc.ts`, `src/shared/ipc-policy.ts`, `src/preload/index.ts`, `src/preload/page-groups.ts`. Preserve BOTH Wi-Fi operator-only read/save/forget and Simple Mode write refusal AND x86's explicit11-method stream-sound least-authority role. The Wi-Fi wire values are `wifi:read`, `wifi:save`, `wifi:forget`; retain the original unchanged namespace test. The policy was specifically released back from x86 to Wi-Fi at22:29:51; no new shared edit is assigned by this audit.
- `OpenPlaylist.tsx`: motion+x86 is text-clean because row/arrival motion and the held Crossfade menu are distinct hunks. Importing x86 enables a `Crossfade…` menu entry; this is material to QA23-FADE-8/9 shipping HOLD. Even green proof/review would not authorize that source into phase1 without the owner's separate held-stack shipping decision. Do not infer release authority from clean text.
- UI3 `show-engine.ts` retains cueId while editing the same cued video's loop state; its actions guard raw Go/Cancel during practice and recheck Pro/manual-ready state for the new key. These semantics must survive future strict-fadeprep/B09/B11 work even where current two-way paths do not collide. B09 owns supported Go/practice follow-up proof, A07 is independent review, and A09 owns no implementation.

### Current phase1 safeguards to carry forward

These were read from immutable phase1 `dd92a0e6f` and compared with current held x86 `446a3d629`; this is source inspection, not runtime certification.

|Area|Current baseline and retained meaning|Future owner/checkpoint|
|---|---|---|
|Stream session and capture|`src/main/stream/program-window.ts:78,87` applies `permissionFrameAllowed` in request AND check handlers. Capture `:92–115` requires an own top-level stream page, the actual program webContents mainFrame, and frame authorization. x86 retains these checks at81/92/99–117 while adding the sound role.|B02 preserves own-main-frame refusals plus separate sound role; future native proof must cover both.|
|IPC authority/access/Simple Mode|`src/main/ipc/handle.ts:136` documents main-frame/channel authority before handlers; common access and fail-closed Simple Mode gates remain. Wi-Fi adds only operator authority; x86 adds no operator/picture authority to stream-sound.|Wi-Fi/B02 plus A06 review must preserve the union and all negative authority tests.|
|Cue readiness and frame provenance|`src/main/index.ts:6527–6536` validates cueId/ready and identifies actual picture/sound senders; x866542–6551 retains validation and routes sound only through audioWindow/`isStreamSound`. Existing recent program-frame sampling at2216 remains, x862220.|B02 retains actual sender identities/participant removal on restart; no arbitrary renderer may acknowledge another role.|
|Packaged test seam|`src/main/index.ts:9998–10004` refuses test sound without configured test fixture and actual program identity; x8610017–10023 narrows the role to actual stream sound while retaining fixture-off/packaged refusal.|B02 retains recovery fixture and sound own-main-frame negative coverage; no production test clip seam.|
|Scheduled Go and paused cue output|`src/renderer/src/render/playback.ts:403–418` primes a future start without moving/hearing the held cue and keeps an explicitly paused prepared cue's output awake. x86424–439 retains those blocks with the new picture clock/easing alongside.|B02 must preserve held/scheduled behavior, silent graph lifetime and S6's unchanged per-flash/per-beep bounds.|
|First presented frame|`BackgroundMedia.tsx:137–138,218–225` keeps prepare/prioritize scheduled start and `untilPresented`/`quietEndOfWait`. x86146–150,247–254 keeps them alongside fade state.|B02 retains the present-wait/recovery fallback; no stale first-frame readiness.|
|Joined operator layout|Phase1 `Layout.tsx:63,101` has left/right `[data-depth-column-content]`; the existing middle main remains direct and `pop-place` is the direct last child at82–84. Depth is inactive preparation.|B01 must use inner light hosts and an outer static ring without moving/clipping the popup anchor, losing row/scrollbar targets or weakening GPU/alignment/palette evidence.|
|Already merged audio/notice work|Phase1 contains reviewed audiodrop8d736ff0d, loglines43e848cc5 and liverows2. Their exact fixes/history are inherited by x86's dd92 merge, not replaced by old raw-fade sides.|A lead preserves current phase1 first-parent source and required joined guards. A09 ran no tests to recertify them.|

### Incomplete shared docs and caller scope

UI2's SIX exact approved-B sentences remain absent from both phase1 and the UI3 tip, independently checked by the exact leading phrases from `reports/a25-ui2-progress.md:125–130`. Destinations are `README.md`, `docs/manual/live.md`, `docs/operator-guide.md`, `docs/admin-guide.md`, `docs/design.md`, `docs/manual/help.md`. The implementation is approved; the old conditional label is historical, superseded by the later approved-B handoff. A lead/B04 should apply the prepared words once, after current shared-file release, alongside UI3's Go words and the Wi-Fi paragraphs. Do not mark UI2 documentation complete because its two source files or native Windows proof are green. B04 remains wording owner; this report does not write its docs.

UI3's54/55 caller handoffs remain real scope, even though they are not textual conflicts with its current tip. Snapshot exact locations:

|Current source owner|Pending path/meaning|Proposed transfer boundary|
|---|---|---|
|motionpanels|`PresentationList.tsx:247` still `useWhatIsThis('library')`; `:359` null card. Library keepRoom is still needed, preserving row motion and measured search width. `OpenPlaylist.tsx:1268`, `Panel.tsx:194,339` still null-card output.|After its causal warm fix/final freeze, motionpanels owner makes the agreed narrow caller change or releases those exact sites to a named successor through A lead. No reviewer takes over implementation.|
|lead/completed liverows2|`NextBack.tsx:140`, `LivePreview.tsx:193` null-card wrappers; App207 comment still Pro-only.|UI3 currently investigates native Alt-hint geometry and may need NextBack. Lead coordinates that source claim before any caller cleanup; preserve Next/Back and LIVE geometry.|
|B01 livelooks|Header stream/phones/announcements/output card slots.|Keep within B01's owned Header/appearance join; coordinate UI3 handoff without moving show controls or private Wi-Fi UI.|
|lead/completed flowscroll|`SabhaFlowPanel.tsx:170` null-card output.|Lead assigns the narrow cleanup after current frozen acceptance, preserving compact PDF/current/next behavior.|
|UI2|LayerBar null card removed; its portal/room remains at309 and help.button remains.|This one caller is implemented; it does not complete every other caller.|
|B11 assigned rail/drawer owner; title reclaim needs a named plan|Item13 one open tool beside LIVE. Title reclaim remains separately targeted25 and needs its own concrete owner plan.|Concrete approved file plan/claims and owner receipts are required before broad source edits. A lead assigns title reclaim explicitly. A09/A07/A08/B04/B05 do not implement either redesign.|

Keep shared `useWhatIsThis` card:null compatibility until every real caller is reconciled by its owner. No current title-width, palette/Depth, rail or Library keepRoom completion is inferred from a clean source forecast. All remain target25; no Tuesday automatic deferral applies.

### Evidence limits and concrete remaining gates

The following are retained prior proof/results, not new A09 certification. Current builders are allowed to advance; the final recheck below distinguishes new red/fix source from tested frozen source.

|Piece|Retained concrete evidence|Remaining integration blocker/owner|
|---|---|---|
|UI2|0ddab81de Windows replacement46419769295/native141859303051:173/0/0,649 units, reporter/workflow success. Old Mac519/0/0 failed report assembly and stays FAILED history.|Current full13-spec/13-unit Macrepeat3 request `a25-ui2-1201-092031-84152` was submitted once at09:20:31 on SAME head under slot1;519 is expected only until actual completion. B07/A lead must verify final exact tree/identity/whole reporter result. Docs six-sentence handoff remains open.|
|motionpanels|Tested1088cbfd1: Windows46407120233 118/0/0; Mac46407175830 336/18/0, all18 retries also fail; all36 trace comparisons/288 artifacts retained.144 selected units per repetition.|045149e26 is a new committed positive-coverage RED, not a repaired/GREEN head. Builder owns causal two-kind native warm fix; exact fresh full16spec/11unit W/M proof and B06/review are required. B01 waits for actual A merge/ALL CLEAN.|
|UI3|add61b947 Windows46419653128:399 units;139/1/0 plus1 existing crossfade fixme; all6 own cases pass. Alt-held Next hint fails initial+retry athelp-switch:319.|Focused diagnosis/red/fix in current UI3 owner scope, preserving original assertion/timeout; full25spec/33unit final W then reserved Mac/review. A07 independent delta,54/55 handoffs and B11 fences remain.|
|Wi-Fi|21a9b7807 Windows46419807430:241 passed/6 failed selected units; E2E never ran. Original namespace failure and NOT RUN external-scan request remain preserved.|Causal private Windows persistence/ACL diagnosis/fix or separately agreed bounded numeric diagnostic, retaining privacy/fail-closed behavior. Fresh full9spec/23unit W then reserved Mac and A06 review. Shared main/docs remain released.|
|caprealc|2cf5aff68 replacement46419844945 Ubuntu generated contracts31/15/0 (__dirname), all native Mac/selected/E2E skipped. Prior real Mac105/0/1 capacity failure unresolved.|63678b9d2 is a real-ESM/Electron-gate RED, not a capacity fix. Builder must finish minimal opt-in gate repair,46 actual Node contracts and meaningful Electron controls, then numeric Macdiagkeep1 in reserved slot2; final W/Mrepeat2 pair stays untouched until causal capacity fix.|
|B01 looks/Depth|217899957 Windows178/0/0; Mac runner shutdown with no final summary,320 logged passes/5 fails and a native-hide retry-pass flake; earlier332/24/0 retained. No green current join.|Wait for corrected motion merge, then current phase1/Depth/visibility/GPU causal fix, all68 palettes/Pure White/custom paints/forced colors/contrast/targets/scroll/alignment proof and final ticketed pair/review. Human says B started; actual remote worker execution/receipt is not inferred here.|
|B02 x86/fade|446a3d629 has resolved historic named merge, role red8997f0bed→fix73852fa03 focused12pass. Original broad baseline checks3812pass/2fail/1skip and3 type failures remain prior RED. No current native stack proof.|Full final locked checks then strict x86 W/S6 Macrepeat2keep1; future approved fadeprep join and all strict combined fade proofs. Both remain HELD for owner QA23-FADE-8/9, regardless of clean forecasts.|

All original requests, withdrawals/NOT RUN attempts, manifests, first failures/retries, immutable heads and raw artifacts remain in place. A09 has not edited their history, run any test/build/browser, requested CI, weakened any assertion/timeout/skip/coverage, or created a chat/subagent. B05 alone prepares the final joined manifests at A's eventual frozen source and audits the complete spec/unit inventory; A09 creates none of those dispatch artifacts.

### Proposed integration order (conditional on final proof/review and source release)

1. A lead can take UI2's two-file corrected source first once its exact current Mac proof, independent certification and shared documentation are complete; no current source conflict is forecast against dd92. This is a proposed small source join, not permission to skip acceptance.
2. Finish and merge corrected motionpanels through A, preserving the native warm contract and fresh-frame barrier; record actual joined ALL CLEAN. That releases B01's explicit base prerequisite. UI2 and motion are independent in the current path inventory.
3. Join corrected Wi-Fi implementation before UI3, then UI3's final reviewed source. This places Wi-Fi's main hook/IPC/private store with its already-copied words and adds Go/practice/notice semantics once. The two doc clones must not be applied a second time. Serialize shared README/admin/operator/design/manual updates through the lead/B04. Finish54/55 with the named owners rather than giving implementation to reviewers.
4. Caprealc is path-independent of this current set and may be inserted when real diagnostic/causal-fix/final proof is complete; a reporting gate repair alone cannot clear the native capacity blocker.
5. After the actual motionpanels prerequisite merge, B01 brings then-current phase1 into its EXISTING looks worktree and integrates approved Depth/appearance scope under its claim plan. Retain the Wi-Fi main hook and native warm union; stop only any newly encountered code conflict under the existing owner rule. This can proceed independently of the path-disjoint cap work.
6. B02 proves current x86 first, carries it into its EXISTING fade worktree, then joins only approved rewritten fadeprep0fa with current phase1 safeguards and strict combined proofs. Hold the stack outside phase1 until the owner explicitly releases QA23-FADE-8/9; importing x86 currently exposes Crossfade. A lead/B04 should preplan the section33 doc union above. This forecast does not request an owner to resolve conflicts as if a merge were running.
7. B11 implements the approved rail/drawer direction only after a concrete source plan and current claims are reconciled; title reclaim/remaining caller scope stays tracked. B08/B09 proof and B04 docs, B03 kit and B05 final frozen-head manifest/joined proof follow their existing ownership. A remains sole phase1/gate/publish writer; typed gateGO and publishGO are still absent. Publication time is unset.

Every proposed source join needs a fresh head/claim check, meaningful red-first source fix where required, final exact-source native Windows/Mac acceptance and independent review, then A's own actual integration checks. Pairwise clean object trees neither certify MERGE nor override release holds. The Thursday freeze does not authorize publishing or silently drop any target25 scope.

### Additional forecast blocker: approved strict-fadeprep after x86

The approved future join `446a3d629e95595bddf9f598eb7c16f9a4c066c2 + 0fa020703f0b0c6cd625c258408d070e53951e4c` forecasts FOUR conflicted paths (tree `6be19ad200d603ab1940cddca633c81e7f5a493c`). This is separate from the already resolved eight-path historical x86 join and the stale raw-fade forecast. No worktree merge is in progress.

|Forecast path|Overlapping meanings that must survive|Responsible future owner|
|---|---|---|
|`src/renderer/src/program/encoder-audio.ts`|Current PCM queue uses `Math.ceil(STREAM_SOUND_QUIET_MS / 10)` and documents the newest300ms after a longer stall; incoming fadeprep uses direct division and older silence wording. Preserve integer chunk sizing and actual current long-stall/recording behavior while retaining separate sound-page architecture.|B02 integration, B08 strict PCM review/proof, A lead coordinates any actual new-conflict direction.|
|`src/renderer/src/program/encoder-audio.test.ts`|`maxBufferSize` assertion uses the ceiling in current source versus direct division in the incoming source. Both currently yield30 for300ms, but future union must retain the stronger existing integer-sizing contract rather than delete assertions.|B02 plus B08; preserve the original red/fix evidence and every current assertion.|
|`src/shared/stream.ts`|Comment names the stream encoder's capture versus the separate sound page's capture; the300ms constant is identical on both sides. Reconcile provenance with actual source ownership without changing the duration.|B02, with A lead/B04 wording only after source is decided.|
|`tests/e2e/video-cue-audio-queue.spec.ts`|Current helper discovers actual streamSoundPage internally; incoming helper passes soundUrl explicitly. Multiple blocks also overlap current dual-clock250ms worker hold, real held-worker `longestPcmWait >=200` positive guard, existing duration bound and which page receives the wait. Preserve actual separate sound-worker targeting and ALL current cause/duration/no-loss checks; do not take an entire side.|B02 source integration and B08 PCM audit; A lead owns any required future conflict authorization and final joined proof.|

These four are outside the six code paths named in the old owner conflict permission. B02's current prompt says new code conflicts stop. A can plan the narrow owner transfer/authorization for these forecast sites before work starts; this report does not request resolution of a live merge and gives no permission to resolve them. The naïve UI3+fadeprep pair forecasts15 paths because it bypasses the current x86 carrier; its raw output is retained above for context, not proposed as the merge route. Do x86 first, then approved rewritten fadeprep in the held existing fade worktree, and re-forecast against then-current sources.

## Final pinned-head refresh 2026-12-01T09:26:46+11:00

Source owners advanced during the audit. The initial snapshot and its actual forecast outputs are preserved above; historical native results remain attached to their original exact sources. This refresh supplies new object-only results and does not promote any red/diagnostic/fix head to accepted source.

|Owner|Head at final refresh|Tree|Changed since09:20:55 snapshot|Delta paths since initial snapshot|
|---|---|---|---|---|
|phase1|dd92a0e6f61ec4852a77fae8feae80f08596c13f|14d394cf954ccc857ba4bac4e1a5358edbbc1ad3|no|none|
|motion|49fbd9650f210e998dff090f22309c59cb788313|4a38cd619f41e1f62628164ef25c709e969e7ea1|yes|`tests/e2e/motionpanels-warm-pipelines.spec.ts`|
|ui2|0ddab81dec2d5556a1b6d18956c98ef5be9f18d2|8836b68b148a19090a058ed70fd8c58150d440a7|no|none|
|ui3|082b3a38cebfe3e18d129bf8041318ab26a4cedd|e8d54d2c56b09faf22b7ce2f1b11b6e77ec35b0a|yes|`tests/e2e/a25-ui3-followups.spec.ts`|
|wifi|8f2d58fb9cfad6b81e3549bb089239f1a897d9e9|d2e62e17fa5b65e4d3e9864bc80b72b5972c3754|yes|`src/main/network/wifi-credential-store.test.ts`, `src/main/network/wifi-private-trace.test-helper.ts`|
|cap|4b1e7e212f8ab47ac9e2c688c1620ee9c165de5b|113236ae8741eaff11540409fae72c56271d9ae4|yes|`src/main/speech/indic-e2e-timing-gate.test.ts`, `src/main/speech/indic-e2e-timing.ts`|
|looks|21789995726b7104339373b2e7f632fdc7dec2c3|26fa6abb4b6d11fdb773450fc22f79d156038ff1|no|none|
|x86|446a3d629e95595bddf9f598eb7c16f9a4c066c2|77e2f6e7d0e1b05ffdea633db286d3a73e9562e4|no|none|
|fade|a722f5b7674cac1578a589b7f106445702fb40d7|44f9cf0f437c069633d90c0307201f09067168dd|no|none|

Refresh source subjects (context only, not certification):

- motion: Observe native alpha-border repaint separately from its first raster.
- ui3: Red: reproduce Alt-held Next hint with native input and measured geometry.
- wifi: Red: cover child creation timing and bounded private trace retention.
- cap: Keep Route C timing inert outside Electron CommonJS.

### Refreshed object-only forecasts

#### phase1 + motion — CLEAN FORECAST (exit 0)

Heads dd92a0e6f61ec4852a77fae8feae80f08596c13f + 49fbd9650f210e998dff090f22309c59cb788313.

```text
4a84c9393fddcc10c28f9e160b3a93de5708277e
```

#### phase1 + ui3 — CLEAN FORECAST (exit 0)

Heads dd92a0e6f61ec4852a77fae8feae80f08596c13f + 082b3a38cebfe3e18d129bf8041318ab26a4cedd.

```text
e8d54d2c56b09faf22b7ce2f1b11b6e77ec35b0a
```

#### phase1 + wifi — CLEAN FORECAST (exit 0)

Heads dd92a0e6f61ec4852a77fae8feae80f08596c13f + 8f2d58fb9cfad6b81e3549bb089239f1a897d9e9.

```text
d2e62e17fa5b65e4d3e9864bc80b72b5972c3754
```

#### phase1 + cap — CLEAN FORECAST (exit 0)

Heads dd92a0e6f61ec4852a77fae8feae80f08596c13f + 4b1e7e212f8ab47ac9e2c688c1620ee9c165de5b.

```text
113236ae8741eaff11540409fae72c56271d9ae4
```

#### ui3 + wifi — CLEAN FORECAST (exit 0)

Heads 082b3a38cebfe3e18d129bf8041318ab26a4cedd + 8f2d58fb9cfad6b81e3549bb089239f1a897d9e9.

```text
321afc92ca4a4dbc767ddac6b574bf12d10ffa16

Auto-merging README.md
Auto-merging docs/admin-guide.md
```

#### ui3 + x86 — CONFLICT FORECAST (exit 1)

Heads 082b3a38cebfe3e18d129bf8041318ab26a4cedd + 446a3d629e95595bddf9f598eb7c16f9a4c066c2.

```text
0950dc86dbb4fa61812e04b0f542fccf90b73767
docs/admin-guide.md

Auto-merging README.md
Auto-merging docs/admin-guide.md
CONFLICT (content): Merge conflict in docs/admin-guide.md
Auto-merging docs/design.md
Auto-merging docs/operator-guide.md
```

#### motion + looks — CLEAN FORECAST (exit 0)

Heads 49fbd9650f210e998dff090f22309c59cb788313 + 21789995726b7104339373b2e7f632fdc7dec2c3.

```text
ce26c193b76b1a9ecfd865e38179ba4c9f4f2705

Auto-merging src/renderer/src/render/WarmUp.tsx
```

#### motion + x86 — CLEAN FORECAST (exit 0)

Heads 49fbd9650f210e998dff090f22309c59cb788313 + 446a3d629e95595bddf9f598eb7c16f9a4c066c2.

```text
baafa38e9885c3503035a8ce342a8f6cc716721e

Auto-merging src/renderer/src/playlists/OpenPlaylist.tsx
```

No mutation of current worktrees is inferred from another owner advancing its branch. Remaining pairwise results use the unchanged pinned tips above; cap paths remain disjoint from all other pending delta sets. No full multiway join or native test was performed.

Final refresh operation ended 2026-12-01T09:26:46+11:00.

## Final handoff 2026-12-01T09:27:58+11:00

Last read-only head/status recheck immediately before handoff: phase1 `dd92a0e6f61ec4852a77fae8feae80f08596c13f`, tracked/untracked status ''. No actual merge is in progress or was started by A09.

Owners advanced again after09:26:46; these LATEST heads are recorded rather than silently certified by earlier forecasts. Exact post-forecast deltas:

- motion: forecasted `49fbd9650f210e998dff090f22309c59cb788313` → latest `30fe4b67590e0d1013886c003119e2a2c9edf75a`; `src/renderer/src/ui/structure-warm-up.test.ts`, `src/renderer/src/ui/structure-warm-up.tsx`. Re-forecast any later material shared-source change before integration.
- ui3: forecasted `082b3a38cebfe3e18d129bf8041318ab26a4cedd` → latest `16b46e99a02c17be108ee34cbd503cd7df2e5033`; `tests/e2e/a25-ui3-followups.spec.ts`. Re-forecast any later material shared-source change before integration.

Concrete candidate order, subject to the blockers/proof/holds above:

1. UI2 `0ddab81dec2d5556a1b6d18956c98ef5be9f18d2`: current Mac completion, B07/A certification, six shared-doc sentences, then A integration.
2. Motion `30fe4b67590e0d1013886c003119e2a2c9edf75a`: new warm-coverage investigation/regressions are not the old tested1088 source; causal fix/final W+M/review → A merge/ALL CLEAN → B01 prerequisite released.
3. Wi-Fi `8f2d58fb9cfad6b81e3549bb089239f1a897d9e9` before UI3 `16b46e99a02c17be108ee34cbd503cd7df2e5033`: retain their red/diagnostic distinction and final native blockers; deduplicate Wi-Fi docs by patch, retain Go/practice/notice words once. A06/A07 remain reviewers.
4. Caprealc `4b1e7e212f8ab47ac9e2c688c1620ee9c165de5b` may be inserted independently after real ESM/Electron gates, numeric native capacity diagnosis and causal/final native proof; no capacity-clearance inference from instrumentation repair.
5. B01 looks `21789995726b7104339373b2e7f632fdc7dec2c3` follows the ACTUAL corrected motion merge; then-current phase1/Depth union needs fresh strict appearance/GPU proof. B01 retains implementation, A lead/B04 shared guides.
6. B02 x86 `446a3d629e95595bddf9f598eb7c16f9a4c066c2` → existing fade `a722f5b7674cac1578a589b7f106445702fb40d7` → approved rewritten fadeprep `0fa020703f0b0c6cd625c258408d070e53951e4c`; carry forward current queue/integer/hold-worker/frame guards. The four future PCM conflicts need the current owner-rule coordination with B02/B08/A; section33 shared-doc forecast goes to A lead/B04. No source-conflict resolution or owner shipping decision has happened in this audit. Keep both held stacks outside phase1 until the owner releases shipping.
7. B11 rail/drawer and a separately named concrete title-reclaim plan,54/55 caller handoffs by their source owners, then A frozen source with B04/B03/B05 docs/kit/joined manifests and actual full joined proof. B05 preparation is not duplicated here.

Final audit facts:30 object-only forecast operations; three serialized global-heavy turns (wait5s/run1s/minfree43%; wait66s/run<1s/minfree44%; wait21s/run<1s/minfree44%). Observed swap17.06MB stable, available42–44%, disk48–49GiB; no resource pause threshold crossed. No local test/build/browser/CI/new chat/subagent, no source/index/ref/branch-history rewrite, no foreign-worktree edit. Only the two A09 report files, permitted merge-tree objects and heavy-lock bookkeeping were written. Original CI/failure/manifest history preserved.

PREP-READY: A09 integration FORECAST complete; exact heads/time,8 raw-fade paths,1 UI3/x86 doc path,4 future strict-fadeprep PCM paths,owner transfers and staged order recorded. Native source blockers/shipping holds remain; NO MERGE certification.
