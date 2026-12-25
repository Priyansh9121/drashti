# Max lower thirds: Blender light (alpha.28)

The Max templates' light (streaks, sheen, embers, flame, bloom, rays) is rendered here, in Blender, as short alpha
video clips. The text, panel and accent stay live in the app; only light comes from here.

- `lt_common.py`: the stage every scene shares. A 1920 x 360 strip, an orthographic camera, a black world, Eevee,
  Standard colour, emissive planes with procedural gradients, and the app's easings.
- `build_<id>.py`: one scene per Max template. It builds the scene, keys every frame, and renders `in/`, `out/` and
  `loop/` as PNG frames. It also writes `timing.json`: the clip lengths, plus where the light's head is on each
  frame. `src/renderer/src/render/lower-third/max/max-light.test.tsx` holds the app's choreography to that file.
- `encode.mjs`: turns the frames into the clips the app plays. The light's brightness becomes alpha, and the
  result is VP9 with alpha in WebM (`yuva420p`), the one alpha video Chromium plays on the Mac and on Windows. It
  uses the app's bundled FFmpeg (`vendor/ffmpeg`).

Nothing is downloaded or installed. There are no add-ons, HDRIs, textures or asset packs, only built-in nodes.
`--factory-startup` keeps any add-ons out. There are no photographs and no mandir imagery.

## Re-render one template

Use Blender 4.5 (free, GPL), from `app/`. On the shared Mac, wrap long runs in `N/bin/heavy worker lt28-blender`.

```bash
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P tools/lt-blender/build_golden_streak.py -- --out ../frames/golden-streak --blend ../blend/golden-streak.blend
```

```bash
node tools/lt-blender/encode.mjs ../frames/golden-streak src/renderer/src/render/max/golden-streak
```

Then format the copied `timing.json` (Python writes one number a line; the lint's Prettier check wants them wrapped):

```bash
node_modules/.bin/prettier --write src/renderer/src/render/max/golden-streak/timing.json
```

- `--smoke` renders at a tenth of the size with one sample. Use it to try a script quickly, and never ship it.
- `--blend FILE` saves the scene for hand-tweaking in Blender. Keep it outside Git. Fold any tweak back into the
  script before it ships.
- Rendering is deterministic: every frame is keyed from the same formulas the app uses
  (`src/shared/lower-thirds/designs/lower-third-max.ts`).

The app's unit tests cap the clips at 1.5 MB per template and 12 MB in all.
