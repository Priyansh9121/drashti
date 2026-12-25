import { readdirSync, readFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * A source guard for the chosen bar's room under a held box (alpha.28, review12's §8ao follow-up and §8av nit, on
 * alpha.27's e95d72ec4 and steady2). Seven lists draw select-many's ChosenBar straight above rows a box chooses. Shown
 * or gone as the box grew, the bar moved the list under the held pointer by its room (36 to 44 px), so each keeps the
 * bar in a SteadyRoom, which holds that room as it was while the box is held. SteadyRoom is ui's, beside ChosenBar, not
 * the library's. Where it is told whether the bar shows (a column spaced with margins), it is told by ChosenBar's own
 * rule, chosenBarShown, never a copy of it. Read here from the sources, as button-forced-colors-header.test.ts reads
 * its rules (renderer tests take no Node APIs); ui/panels/steady-room.test.ts calls the parts, and
 * tests/e2e/library/steady-lists.spec.ts and select-many.spec.ts hold a box in the window.
 */

const RENDERER = join(__dirname, '../../../../src/renderer/src');
const read = (path: string): string => readFileSync(join(RENDERER, path), 'utf8');

/** Every renderer component file, by its path there, with forward slashes on every system (Windows lists `\`). */
const COMPONENTS = (readdirSync(RENDERER, { recursive: true }) as string[])
  .filter((path) => path.endsWith('.tsx'))
  .map((path) => path.split(sep).join('/'))
  .sort();

/** The lists that draw ChosenBar (select-many's) above rows a box chooses. */
const BOXED_LISTS = COMPONENTS.filter((path) => {
  const source = read(path);
  return source.includes('useBoxSelect(') && source.includes('<ChosenBar');
});

describe('every chosen bar above a box keeps its room while the box is held', () => {
  it('the seven bars are found: the library’s two, playlists, an open playlist, Audio’s two and the Lower Thirds', () => {
    expect(BOXED_LISTS).toEqual([
      'library/list/MediaList.tsx',
      'lower-thirds/LowerThirdsPanel.tsx',
      'music/MusicPanel.tsx',
      'operator/layout/PresentationList.tsx',
      'playlists/panel/OpenPlaylist.tsx',
      'playlists/panel/PlaylistPanel.tsx',
    ]);
    const bars = BOXED_LISTS.map((path) => read(path).split('<ChosenBar').length - 1);
    expect(bars.reduce((a, b) => a + b, 0)).toBe(7);
  });

  it('each ChosenBar is in a SteadyRoom, ui’s', () => {
    for (const path of BOXED_LISTS) {
      const source = read(path);
      const bars = source.split('<ChosenBar').length - 1;
      expect(source.split('<SteadyRoom').length - 1, `${path}: a SteadyRoom for each ChosenBar`).toBe(bars);
      expect(source, `${path}: SteadyRoom from ui`).toMatch(
        /import \{[^}]*\bSteadyRoom\b[^}]*\} from '(?:\.\.\/)+ui\/panels\/steady-room';/,
      );
    }
    expect(COMPONENTS).toContain('ui/panels/steady-room.tsx');
    expect(COMPONENTS).not.toContain('library/steady-room.tsx');
  });

  it('a SteadyRoom told whether the bar shows is told by ChosenBar’s own rule', () => {
    const told: string[] = [];
    for (const path of BOXED_LISTS) {
      for (const [tag] of read(path).matchAll(/<SteadyRoom\b[^>]*>/g)) {
        const shown = /\bshown=\{([^}]*)\}/.exec(tag)?.[1];
        if (shown === undefined) continue;
        told.push(path);
        expect(shown, `${path}: shown by ChosenBar's own rule`).toMatch(/^chosenBarShown\(/);
      }
    }
    // Audio's playlists and the Lower Thirds: their columns space their rows with margins (space-y-2).
    expect(told).toEqual(['lower-thirds/LowerThirdsPanel.tsx', 'music/MusicPanel.tsx']);
  });
});
