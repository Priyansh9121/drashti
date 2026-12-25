import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { REVIEWED_LOWER_THIRDS } from '../../../../shared/lower-thirds/lower-third';
import { LOWER_THIRD_TEMPLATES } from '../../../../shared/lower-thirds/templates/lower-third-templates';
import { lowerThirdSchema, NEW_LOWER_THIRD } from '../../../../shared/lower-thirds/lower-thirds';
import { holdClock } from '../timer/clock';
// Both pieces are read with this file: on a busy computer that alone takes longer than a hook may.
import '../../../../shared/lower-thirds/templates/lower-third-template-data';
import './films/FilmLowerThird';
import { loadFilms } from './films-load';
import { LowerThirdView } from './LowerThirdView';
import { loadTemplateDesigns29 } from './template/template-designs';

const originals = LOWER_THIRD_TEMPLATES.map((template) => ({
  id: template.id,
  input: template.input,
}));
const reviewed = REVIEWED_LOWER_THIRDS.map((animation) => ({
  id: `reviewed-${animation.id}`,
  input: { ...NEW_LOWER_THIRD, animation: animation.id },
}));
const savedWords = ['Saved user name28', 'મારા સાચવેલ શબ્દો', 'Saved role28'];

// An alpha.29 template draws nothing until its designs have loaded (template-lower-third.tsx), as on a screen; nor
// does one with a story of its own until its piece has (films-load.ts).
beforeAll(() => Promise.all([loadTemplateDesigns29(), loadFilms()]));
afterEach(() => holdClock(null));

/** Real LowerThirdView source, without an app/DOM/GPU: no fit, image loading or frame/perf claim. */
describe('removing baked symbols must retain the user-logo drawing path', () => {
  it.each([...originals, ...reviewed])('$id draws the saved words and one own user logo', ({ id, input }) => {
    holdClock(10_000);
    const layer = {
      ...lowerThirdSchema.parse({
        id: `qa-${id}`,
        ...input,
        lines: savedWords,
        logo: { media: 'user-owned-picture-28', fit: 'contain' },
      }),
      shownAt: 1000,
    };
    const html = renderToStaticMarkup(
      createElement(LowerThirdView, {
        layer,
        off: null,
        canvas: { width: 1920, height: 1080 },
        place: 'hall',
      }),
    );
    expect(html.match(/data-lt-logo=/gu) ?? []).toHaveLength(1);
    expect(html).toMatch(/<img [^>]*src="drashti-media:\/\/media\/user-owned-picture-28"/u);
    expect(html).toMatch(/<img [^>]*style="[^"]*object-fit:contain/u);
    expect(html.match(/data-lt-line=/gu) ?? []).toHaveLength(3);
    const drawnWords = html.replace(/<[^>]*>/gu, '');
    for (const line of savedWords) expect(drawnWords).toContain(line);
  });
});
