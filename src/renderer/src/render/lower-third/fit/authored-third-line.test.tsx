import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  LOWER_THIRD_DESIGNS_30,
  type LowerThirdPhase30,
} from '../../../../../shared/lower-thirds/lifecycle/lower-third-clock';
import { AuthoredLowerThird30 } from './authored-lower-third';

/*
 * A name's third line is shown whatever it says. A design without a place for one shows it under the second line; which
 * they are was asked by looking for the line's own words among all that it draws, so one that stands in another line too
 * ("Placeholder town" and "town"), or in a style ("left"), was never shown.
 */
const DESIGNS = LOWER_THIRD_DESIGNS_30.filter((design) => design.group !== 'film');

/** How often `words` are seen: the lines for a screen reader, which are always there, not counted. */
function seen(
  id: string,
  words: string,
  lines: readonly string[],
  phase: LowerThirdPhase30 = 'rest',
  previousLines?: readonly string[],
): number {
  const html = renderToStaticMarkup(
    createElement(AuthoredLowerThird30, {
      id,
      lines,
      phase,
      elapsedMs: 10,
      ...(previousLines ? { previousLines } : {}),
    }),
  );
  const drawn = html.slice(html.indexOf('data-lt30-placement')).replace(/<[^>]*>/gu, '\n');
  return drawn.split('\n').filter((line) => line === words).length;
}

describe('the third line of a lower third', () => {
  it.each(DESIGNS.map((design) => design.id))('%s: shown when its words stand in another line too', (id) => {
    const alone = seen(id, 'town', ['Placeholder name', 'Placeholder role', 'town']);
    expect(alone).toBeGreaterThan(0);
    expect(seen(id, 'town', ['Placeholder name', 'Placeholder town', 'town'])).toBe(alone);
    const style = seen(id, 'Left', ['Placeholder name', 'Placeholder role', 'Left']);
    expect(seen(id, 'left', ['Placeholder name', 'Placeholder role', 'left'])).toBe(style);
  });

  it.each(DESIGNS.filter((design) => design.nextMs).map((design) => design.id))(
    '%s: a name of three lines keeps its third as one of two takes its place, and has it once',
    (id) => {
      const going = ['Placeholder before', 'Placeholder old', 'Placeholder gone'];
      const [role, third] = ['Placeholder old', 'Placeholder gone'].map((words) =>
        seen(id, words, ['Placeholder name', 'Placeholder role'], 'next', going),
      );
      expect(third).toBeGreaterThan(0);
      expect(third).toBeLessThanOrEqual(role ?? 0);
      expect(
        seen(
          id,
          'Placeholder gone',
          ['Placeholder name', 'Placeholder role', 'Placeholder come'],
          'next',
          going,
        ),
      ).toBe(third);
    },
  );
});
