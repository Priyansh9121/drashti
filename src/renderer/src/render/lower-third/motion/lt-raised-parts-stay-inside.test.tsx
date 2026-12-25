import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { lowerThirdSchema, NEW_LOWER_THIRD } from '../../../../../shared/lower-thirds/lower-thirds';
import { holdClock } from '../../timer/clock';
import { LowerThirdView } from '../LowerThirdView';

afterEach(() => holdClock(null));

/** A reviewed alpha.29 motion: its words (z-index 2) are raised above its overlay (z-index 1). */
const animation = 'type-caret';

/**
 * Black-out and the Wallpaper cover everything the screen draws, and messages come over a lower third: each is drawn
 * after the lower third, so above it only while nothing in the lower third is stacked above them. A reviewed motion
 * raises its words and logo over its overlay (BASICS point 12), and the built app showed those words, and a line of
 * the overlay, on the hall with black-out on and with the Wallpaper on (SC-ORN12). The lower third keeps its own
 * stacking to itself (isolation), so what it raises is above its own ornaments only.
 */
describe('a lower third whose words are raised above its ornaments', () => {
  it('keeps that stacking inside itself, under black-out, the Wallpaper and messages', () => {
    holdClock(1300);
    const layer = {
      ...lowerThirdSchema.parse({
        id: 'qa-raised',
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
    // Raised inside it: its words over its overlay.
    expect(html).toMatch(/data-lt-word-face="" style="[^"]*z-index:2/u);
    // The lower third is a stacking context of its own (no z-index of its own: it stays in the screen's order).
    const root = /<div[^>]*data-testid="lower-third-layer"[^>]*style="([^"]*)"/u.exec(html)?.[1] ?? '';
    expect(root).toMatch(/isolation:isolate/u);
    expect(root).not.toMatch(/z-index/u);
  });
});
