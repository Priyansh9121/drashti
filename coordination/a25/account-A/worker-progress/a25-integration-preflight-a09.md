# A09 alpha.25 read-only integration preflight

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
