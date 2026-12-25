import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { APPROVED_COLOURS_30 } from '../../../../src/shared/appearance/colours/approved-look';
import { contrastRatio } from '../../../../src/shared/words/contrast';
import { COLOUR_COUNT } from '../../../../src/shared/appearance/colours/colour-count.fixture';

/*
 * In the live column and in a tool the keyboard's ring lies inside its control. On a main key (Next, Go live) the
 * window's own ring was the key's own fill, 1.0:1 in most colours: nobody saw where the keyboard was (alpha.31, the
 * hard tests); on one that is open or pressed it was faint in eight. There it is the colour of the key's words.
 * tests/e2e/hard/people/hard-everyone-places.strict.ts reads it from the window.
 */
const flat = (file: string) =>
  readFileSync(join(__dirname, '..', '..', '..', '..', 'src', 'renderer', 'src', 'styles', file), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//gu, '')
    .replace(/\s+/gu, ' ')
    .replace(/(?<=\() | (?=\))/gu, '');
const INSIDE = ":is([data-testid='live-scroll'], .arrangement-tool-body)";
const MAIN =
  ":is([data-variant='primary'], [data-variant='live'], [aria-expanded='true'], [aria-pressed='true']):focus-visible { outline-color: currentColor; }";

it("draws the keyboard's ring inside a main key in its words' colour, in the Console's look too", () => {
  expect(flat('app.css')).toContain(`${INSIDE} ${MAIN}`);
  const look = flat('console-look.css');
  const console = "html[data-arrangement='console'][data-window-look='depth'][data-appearance]";
  const all = look.indexOf(`${console} [data-variant]:focus-visible { outline-color: var(--console-fr); }`);
  expect(all, 'the ring of every key').toBeGreaterThan(-1);
  expect(look.indexOf(`${console} ${INSIDE} ${MAIN}`), 'after it, that of a main key').toBeGreaterThan(all);
});

it("draws it in the header's own ring colour on the header's states too, which have no panel there", () => {
  expect(flat('console-look.css')).toContain(
    '[data-header] :is([data-variant], [data-header-states] *):focus-visible { outline-color: var(--color-header-ring); }',
  );
});

it("stands 3:1 or more on every part of a main key's fill, in every colour", () => {
  expect(APPROVED_COLOURS_30).toHaveLength(COLOUR_COUNT);
  const faint = APPROVED_COLOURS_30.flatMap(({ id, t }) => {
    const fill = t.acbi === 'none' ? [t.acb] : (t.acbi.match(/#[0-9a-f]{6}/giu) ?? []);
    expect(fill.length, id).toBeGreaterThan(0);
    const worst = Math.min(...fill.map((part) => contrastRatio(t.act, part)));
    return worst < 3 ? [`${id}: ${worst.toFixed(2)}`] : [];
  });
  expect(faint).toEqual([]);
});
