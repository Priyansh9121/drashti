import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { LowerThirdLayer } from '../../../../shared/engine/state';
import { ALPHA28_DESIGNS } from '../../../../shared/lower-thirds/designs/lower-third-designs-28';
import { DEFAULT_LOWER_THIRD_LOOK } from '../../../../shared/lower-thirds/lower-thirds';
import { LowerThirdView } from './LowerThirdView';

vi.mock('./max/max-light-allowed', () => ({ maxLightAllowed: () => false }));

/*
 * A lower third's logo on a screen (alpha.28): one picture in a square at the start of its panel, the words moved
 * past it. Drawn from the library by its media URL as an <img>, never a CSS background; none without a logo.
 */

const layer = (animation: string, logo?: LowerThirdLayer['logo']): LowerThirdLayer => ({
  id: 'placeholder',
  lines: ['Placeholder name', 'Placeholder role'],
  look: DEFAULT_LOWER_THIRD_LOOK,
  where: 'both',
  animation,
  shownAt: 0,
  ...(logo ? { logo } : {}),
});
const draw = (l: LowerThirdLayer) =>
  renderToStaticMarkup(
    createElement(LowerThirdView, {
      layer: l,
      off: null,
      canvas: { width: 1920, height: 1080 },
      place: 'hall',
    }),
  );

describe('a lower third’s logo on a screen', () => {
  const animations = ['slide-left-steady', ...ALPHA28_DESIGNS.map((d) => d.animation)];

  it('draws one logo, a library picture as an <img>, at the start of its band, before the words', () => {
    for (const animation of animations) {
      const html = draw(layer(animation, { media: 'placeholder-logo' }));
      expect(html.match(/data-lt-logo=/gu) ?? [], animation).toHaveLength(1);
      expect(html, animation).toMatch(
        /data-lt-logo="[^"]*"[^>]*><img [^>]*src="drashti-media:\/\/media\/placeholder-logo"/u,
      );
      expect(html, animation).not.toContain('background-image');
      // Its slot comes before the first line, and the words sit beside it.
      expect(html.indexOf('data-lt-logo'), animation).toBeLessThan(html.indexOf('data-lt-line='));
      expect(html, animation).toMatch(/data-lt-band="[^"]*" style="[^"]*display:flex/u);
    }
  });

  it('draws none without a logo, and leaves the band as it was', () => {
    for (const animation of animations) {
      const html = draw(layer(animation));
      expect(html, animation).not.toContain('data-lt-logo');
      expect(html, animation).not.toMatch(/data-lt-band="[^"]*" style="[^"]*display:flex/u);
    }
  });

  it('is a square as tall as the words, its picture whole inside it', () => {
    const html = draw(layer('slide-left-steady', { media: 'placeholder-logo' }));
    const slot = /data-lt-logo="[^"]*"[^>]*style="([^"]*)"/u.exec(html)?.[1] ?? '';
    const width = /(?:^|;)width:([\d.]+)px/u.exec(slot)?.[1];
    const height = /(?:^|;)height:([\d.]+)px/u.exec(slot)?.[1];
    expect(width).toBeDefined();
    expect(width).toBe(height);
    // Two lines at 5% of 1080: the name's 54 px and the role's 70% of it, each 1.25 lines high.
    expect(Number(width)).toBeCloseTo(54 * 1.25 * 1.7, 0);
    expect(html).toMatch(/<img [^>]*style="[^"]*object-fit:contain/u);
  });
});
