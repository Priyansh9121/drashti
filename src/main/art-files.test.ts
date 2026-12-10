import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * Drashti's own art (alpha.28, ui29 P13; src/renderer/src/ui/Art.tsx): every slot it names has its files, at 1x and 2x, light and dark (the
 * opening's dark only), small enough to load at once, and nothing else is in the folder.
 */
const FOLDER = join(__dirname, '..', 'renderer', 'src', 'assets', 'art');
const SLOTS = [
  'emblem-topbar',
  'emblem-welcome',
  'emblem-opening',
  'empty',
  'empty-compact',
  'empty-start',
  'about',
];
const DARK_ONLY = ['emblem-opening'];

describe('Drashti’s art files', () => {
  const wanted = SLOTS.flatMap((slot) =>
    (DARK_ONLY.includes(slot) ? ['dark'] : ['light', 'dark']).flatMap((theme) =>
      [1, 2].map((scale) => `${slot}-${theme}@${String(scale)}x.png`),
    ),
  );

  it('has every slot at 1x and 2x, in its themes', () => {
    for (const name of wanted) expect(existsSync(join(FOLDER, name)), name).toBe(true);
  });

  it('holds those files and no others, each under 40 KB', () => {
    expect(readdirSync(FOLDER).sort()).toEqual([...wanted].sort());
    for (const name of wanted) expect(statSync(join(FOLDER, name)).size, name).toBeLessThan(40 * 1024);
  });
});
