import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { lowerThirdSchema, NEW_LOWER_THIRD } from '../../../../../shared/lower-thirds/lower-thirds';
import { holdClock } from '../../timer/clock';
import { LowerThirdView } from '../LowerThirdView';

afterEach(() => holdClock(null));

/** The reviewed animation whose name is typed with a caret. */
const animation = 'type-caret';

/**
 * BASICS point 12 (words above every ornament): type-caret's caret is drawn behind the letters it types, inside the
 * name's own stacking context (z-index 1), so it never paints over a glyph and still stays above the panel. The
 * built app's probe (tests/e2e/old-probes/ui29-ornaments.probe.ts) found it over the letters before (SC-ORN12).
 */
describe('the type-caret caret', () => {
  it('sits behind the name, inside the name’s own stacking context', () => {
    holdClock(1300);
    const layer = {
      ...lowerThirdSchema.parse({
        id: 'qa-caret',
        ...NEW_LOWER_THIRD,
        animation,
        lines: ['Placeholder name', 'Placeholder role'],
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
    const caret = /<span aria-hidden="true" data-lt-reviewed-caret="" style="([^"]*)"/u.exec(html);
    expect(caret?.[1]).toMatch(/z-index:-1/u);
    // Its box is the name's: the words' own positioned box (z-index 1) holds it, so -1 is behind the letters only.
    const name = html.slice(
      html.indexOf('data-lt-reviewed-words="0"'),
      html.indexOf('data-lt-reviewed-words="1"'),
    );
    expect(name).toMatch(/^data-lt-reviewed-words="0" style="[^"]*position:relative[^"]*z-index:1"/u);
    expect(name).toContain('data-lt-reviewed-caret');
  });
});
