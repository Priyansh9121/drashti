import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { LEGACY_LOWER_THIRD_TEMPLATES } from '../../../../../shared/lower-thirds/templates/lower-third-templates';
import { lowerThirdSchema } from '../../../../../shared/lower-thirds/lower-thirds';
import { holdClock } from '../../timer/clock';
import { LowerThirdView } from '../LowerThirdView';

afterEach(() => holdClock(null));

/** The style attribute of each element carrying this data attribute, in order. */
const stylesOf = (html: string, attribute: string): string[] =>
  [...html.matchAll(new RegExp(`<div[^>]*${attribute}(?:="[^"]*")?[^>]*style="([^"]*)"`, 'gu'))].map(
    (m) => m[1] ?? '',
  );

/**
 * BASICS point 12 (words and the logo above every ornament). In a saved design whose lines each have a ground of
 * their own (Lavender labels: the split style), each ground moves with its line's in and out, and was drawn after the
 * logo and after the line above's words: the built app's probe found the name's ground over the logo while it came in
 * and went out (SC-ORN12). The words of each line and the logo are raised above every ground (z-index 1, as the
 * alpha.29 motions' are above their overlay), and the lower third keeps that order to itself (isolation), so nothing
 * it raises ever climbs over what the screen draws after it (messages, the Wallpaper, black-out).
 */
describe('a saved design with a ground for each line, with a logo', () => {
  it('draws the logo and every line’s words above the line grounds, within the lower third', () => {
    const template = LEGACY_LOWER_THIRD_TEMPLATES.find((t) => t.id === 'lavender-labels');
    if (!template) throw new Error('Lavender labels is a saved template');
    holdClock(1300);
    const layer = {
      ...lowerThirdSchema.parse({
        ...template.input,
        id: 'qa-labels-logo',
        lines: ['Placeholder name', 'Placeholder role'],
        logo: { media: 'placeholder-logo' },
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
    const [root] = stylesOf(html, 'data-testid="lower-third-layer"');
    expect(root).toMatch(/isolation:isolate/u);
    const grounds = stylesOf(html, 'data-lt-design-line');
    expect(grounds).toHaveLength(2);
    for (const ground of grounds) expect(ground).not.toMatch(/z-index/u);
    const [logo] = stylesOf(html, 'data-lt-logo');
    expect(logo).toMatch(/position:relative[^"]*z-index:1/u);
    const faces = stylesOf(html, 'data-lt-word-face');
    expect(faces).toHaveLength(2);
    for (const face of faces) expect(face).toMatch(/position:relative[^"]*z-index:1/u);
  });
});
