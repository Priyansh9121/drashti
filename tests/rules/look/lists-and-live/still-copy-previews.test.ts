import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * s60-video4k2: a background video's copy in the operator window's previews (LIVE, a Screens card) is held still while
 * it is a picture of 3840 × 2160 pixels or more that one of this computer's screens shows (render/video/still-copy.ts). The
 * copy knows it is such a preview by its Scene's cueStartFirst (render/wallpaper/BackgroundMedia.tsx passes it to VideoSlot as
 * `preview`), which only those two previews set (QA23-CUELIVE-1). This guard reads the source, as motion.test.ts and
 * look-depth.test.ts do (a renderer's tests have no Node): a screen, the stage's audience box or the stream's page that
 * set it would stand still on the audience.
 */

const renderer = join(__dirname, '..', '..', '..', '..', 'src', 'renderer', 'src');
/** Every .tsx file under `dir`. */
function tsxFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return tsxFiles(path);
    return name.endsWith('.tsx') && !name.includes('.test.') ? [path] : [];
  });
}

/** Every .tsx file of the renderer: its path under src/renderer/src (with /), and its source. */
const sources = tsxFiles(renderer).map((path) => ({
  path: relative(renderer, path).split('\\').join('/'),
  source: readFileSync(path, 'utf8'),
}));

/** The two files that pass the flag on: a Scene to its background, the background to its slots. */
const PASS_ON: readonly string[] = ['render/Scene.tsx', 'render/wallpaper/BackgroundMedia.tsx'];

/**
 * Where cueStartFirst is set, and how (mount S3 and N1): `setters`, the files that name it at all, but the two that pass
 * it on; `notBare`, setters that give it anything but the bare word (a value, an expression: VideoSlot reads `preview`
 * once, as its playback starts, so it must never change for a slot's life); `passOn`, the two that give it on as
 * anything but itself.
 */
function flagUses(files: readonly { path: string; source: string }[]): {
  setters: string[];
  notBare: string[];
  passOn: string[];
} {
  const paths = (list: readonly { path: string }[]) => list.map((f) => f.path).sort();
  const setters = files.filter((f) => !PASS_ON.includes(f.path) && /\bcueStartFirst\b/u.test(f.source));
  return {
    setters: paths(setters),
    notBare: paths(setters.filter((f) => /\bcueStartFirst\s*[=:]/u.test(f.source))),
    passOn: paths(
      files.filter(
        (f) => PASS_ON.includes(f.path) && /\bcueStartFirst=(?!\{cueStartFirst\})/u.test(f.source),
      ),
    ),
  };
}

describe("the still copy's preview flag (s60-video4k2)", () => {
  it("only the operator window's LIVE and Screens card Scenes set cueStartFirst, each as the bare word", () => {
    expect(flagUses(sources)).toEqual({
      setters: ['operator/live/LivePreview.tsx', 'screens/ScreenCards.tsx'],
      notBare: [],
      passOn: [],
    });
  });
  it('a setter is found wherever it is: under render/, on a one-line Scene; and any but the bare word is refused', () => {
    const found = flagUses([
      {
        path: 'render/stage-screen/AudienceBox.tsx',
        source: '      <Scene state={state} look={look} cueStartFirst />\n',
      },
      { path: 'web/viewer/pages.tsx', source: '  return <Scene state={state} cueStartFirst />;\n' },
      {
        path: 'operator/live/LivePreview.tsx',
        source: '<Scene\n  state={state}\n  cueStartFirst={live}\n/>\n',
      },
      { path: 'screens/ScreenCards.tsx', source: '<Scene\n  state={state}\n  cueStartFirst\n/>\n' },
      { path: 'render/Scene.tsx', source: '<BackgroundPlayer\n  cueStartFirst={cueStartFirst}\n/>\n' },
      { path: 'render/wallpaper/BackgroundMedia.tsx', source: '<BackgroundPlayer cueStartFirst={true} />\n' },
    ]);
    expect(found.setters).toEqual([
      'operator/live/LivePreview.tsx',
      'render/stage-screen/AudienceBox.tsx',
      'screens/ScreenCards.tsx',
      'web/viewer/pages.tsx',
    ]);
    expect(found.notBare, 'a value, not the bare word').toEqual(['operator/live/LivePreview.tsx']);
    expect(found.passOn, 'passed on as anything but itself').toEqual([
      'render/wallpaper/BackgroundMedia.tsx',
    ]);
  });
  it('the background passes it on as the copy being a preview, and nothing else asks a copy to stand still', () => {
    const background = readFileSync(join(renderer, 'render', 'wallpaper', 'BackgroundMedia.tsx'), 'utf8');
    expect(background).toMatch(/preview=\{cueStartFirst\}/u);
    // Its slot tells it whether it leaves (mount S1): a held copy stays held through a dissolve or crossfade.
    expect(background).toMatch(/leaving=\{slot === leaving\}/u);
    // A 4K put up with Cue then Go is a cued picture only until its start was shown on this page (B1).
    expect(background).toMatch(/cued: cueStillPending\(layer\.cueId\),/u);
    expect(background).not.toMatch(/cued: layer\.cueId !== undefined/u);
    const askers = sources.filter((f) => /\bholdsStill\(/u.test(f.source)).map((f) => f.path);
    expect(askers).toEqual(['render/wallpaper/BackgroundMedia.tsx']);
  });
});
