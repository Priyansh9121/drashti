import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { combinationAppearance } from '../../../../src/shared/appearance/combinations/combination-appearance.fixture';
import { parseDraftCatalogue } from '../../../../src/shared/appearance/combinations/draft-combination-schema';
import { contrastRatio } from '../../../../src/shared/words/contrast';

/*
 * A chosen row's keyboard ring in the playlists' column (operator/layout/columns/arrangement-left.css). The ring is drawn inside the
 * row (c82b1fe304), and the row's own chosen marks are the ring's colour, so there it changed nothing: the queue's
 * chosen row's start side on its 3 px edge, the tree's framed row every side on its 1 px frame and its start on the
 * rail, and the tree's chosen row's backing under Rename and Delete lay over its top and foot. Now the tree's ring
 * stands 1 px further in, past the frame, the backing 4 px in, clear of it, and a 2 px line in the ring's colour lies
 * just inside a chosen row's start mark while it has the keyboard. Here: the rules say so; the ring and the marks are one
 * colour (why no other place would do); and the ring reads at 3:1 or more on the chosen ground it now lies on, in every
 * set of all twenty catalogues. tests/e2e/live-column/chosen-row-ring.spec.ts reads it from the window's pixels.
 * Read here, as arrangement-list-inset-css.test.ts reads the same file: the unit run hands a renderer test every .css
 * file empty (?raw too: Vitest's css-disable), and the renderer's tsconfig has no node:fs. Not a main-process test.
 */
const source = (file: string) =>
  readFileSync(join(__dirname, '..', '..', '..', '..', 'src', 'renderer', 'src', file), 'utf8');
const flat = (text: string) =>
  text
    .replace(/\/\*[\s\S]*?\*\//gu, '')
    .replace(/\s+/gu, ' ')
    .replace(/\( /gu, '(')
    .replace(/ \)/gu, ')')
    .trim();
const LISTS =
  "[data-arrangement-before-line] .arrangement-list-column :is([data-testid='playlist-tree'], [data-testid='playlist-folders'] > ul, [data-testid='presentation-list'])";

function sets() {
  const dir = join(__dirname, '..', '..', '..', '..', 'src', 'shared', 'appearance', 'catalogues');
  return readdirSync(dir)
    .filter((file) => file.endsWith('.json'))
    .flatMap((name) =>
      parseDraftCatalogue(JSON.parse(readFileSync(join(dir, name), 'utf8')) as unknown).combinations.map(
        (entry) => ({ name, entry }),
      ),
    );
}

describe("a chosen row's keyboard ring in the playlists' column", () => {
  it('stands past the tree row’s frame, and a 2 px line in its colour lies inside a chosen row’s start mark', () => {
    const left = flat(source('operator/layout/columns/arrangement-left.css'));
    expect(left).toContain(
      `${LISTS} .d-row:is(.list-row-selected, .list-row-marked, .list-row-drop):focus-visible { outline-offset: -3px; }`,
    );
    // Rename and Delete, solid keys on a foot since alpha.31, stand over its end: its long lines are drawn over them, on
    // the ring's own two pixels (a pixel in from the row's 1 px frame, 2 px thick, as the ring 3 px in is).
    expect(left).toContain(
      `@media (forced-colors: none) { ${LISTS} .d-row.list-row-selected:focus-visible::after { content: ''; position: absolute; z-index: 1; inset: 0 8px; border-block: 2px solid var(--color-accent); pointer-events: none; } }`,
    );
    // The backing under the chosen row's Rename and Delete, 1 px in from its top and foot, stands clear of the ring.
    expect(left).toContain(
      `${LISTS} span:has(> .d-row:focus-visible) + [data-row-backing] { inset-block: 4px; }`,
    );
    expect(source('playlists/panel/PlaylistPanel.tsx')).toContain(
      "'pointer-events-none absolute inset-y-px right-8 w-[3.75rem] bg-(--state-fill,var(--color-panel-3)) forced-colors:bg-[color:Canvas]'",
    );
    expect(left).toContain(
      `${LISTS} .d-row:is([aria-current='true'], [aria-selected='true'], .list-row-selected, [data-chosen]):focus-visible { --row-key-line: inset calc(var(--rail) + 2px) 0 0 var(--color-accent); box-shadow: var(--row-key-line); }`,
    );
    // The Library's row, whose edge is on its own button (alpha.31).
    expect(left).toContain(
      `[data-arrangement-before-line] .arrangement-list-column [data-testid='presentation-row'][aria-current='true']:focus-visible { --row-key-line: inset 6px 0 0 var(--color-accent); box-shadow: var(--row-key-line); outline-offset: -3px; }`,
    );
    expect(left).toContain(
      `.arrangement-playlist-queue li > button:is([aria-current='true'], [aria-pressed='true']):focus-visible { --row-key-line: inset 3px 0 0 var(--color-accent); box-shadow: var(--row-key-line); }`,
    );
    // A look's own shadow on a chosen row takes the line in: written over it, the start side was gone (alpha.31).
    expect(flat(source('styles/look.css')).match(/box-shadow: var\(--row-key-line, none\);/gu)).toHaveLength(
      2,
    );
    expect(flat(source('styles/shine.css'))).toContain(
      'box-shadow: var(--row-key-line, 0 0 #0000), inset 0 1px 0',
    );
    // What they lie on: the tree's row its 1 px frame and its rail, the queue's chosen row its 3 px edge.
    expect(source('ui/lists/ListRow.tsx')).toContain(
      "'d-row w-full rounded-md border text-left transition-colors'",
    );
    expect(left).toContain(
      `.arrangement-playlist-queue li > button:is([aria-current='true'], [aria-pressed='true']) { border-inline-start-color: var(--zone-left-selected-edge); background: var(--zone-left-selected); }`,
    );
  });

  it('is the chosen marks’ own colour, and reads at 3:1 or more on the chosen ground, in every set', () => {
    // The window's own: the ring's blue is the chosen edge's.
    const app = source('styles/app.css');
    expect(app).toContain('--color-accent: #8ab4f8; /* focus ring, selection, links */');
    expect(app).toMatch(/--color-second: #8ab4f8;/u);
    const under: string[] = [];
    let count = 0;
    for (const { name, entry } of sets()) {
      count++;
      const a = combinationAppearance(entry);
      const edge = entry.tokens['--zone-left-selected-edge'] ?? '';
      const ground = entry.tokens['--zone-left-selected'] ?? '';
      // A set's ring (its accent) and its chosen marks (its second colour) are one colour, its left zone's edge.
      expect(a.colours.accent, `${name}/${entry.name}: the ring`).toBe(edge);
      expect(a.decoration.second, `${name}/${entry.name}: the chosen mark`).toBe(edge);
      const ratio = contrastRatio(edge, ground);
      if (ratio < 3) under.push(`${name}/${entry.name}: ${edge} on ${ground} ${ratio.toFixed(2)}:1`);
    }
    expect(under).toEqual([]);
    expect(count).toBe(2000);
  });
});
