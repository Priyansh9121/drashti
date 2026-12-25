import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_LOWER_THIRD_LOOK } from '../../../../shared/lower-thirds/lower-thirds';
import { LowerThirdView } from './LowerThirdView';

vi.mock('./max/max-light-allowed', () => ({ maxLightAllowed: () => true }));

describe('the owner’s abstract-only lower-third output rule', () => {
  it.each(['lt28-diya-flame', 'lt28-golden-lotus'])(
    '%s: keeps saved words and the user logo without the baked emblem clip',
    (animation) => {
      const html = renderToStaticMarkup(
        createElement(LowerThirdView, {
          layer: {
            id: 'saved',
            lines: ['Saved user words'],
            look: DEFAULT_LOWER_THIRD_LOOK,
            where: 'both',
            animation,
            shownAt: 0,
            logo: { media: 'user-selected-logo' },
          },
          off: null,
          canvas: { width: 1920, height: 1080 },
          place: 'hall',
        }),
      );
      expect(
        html.match(/<video/gu) ?? [],
        'a bundled cultural emblem must never be drawn by a saved animation',
      ).toHaveLength(0);
      expect(html.replace(/<[^>]*>/gu, '')).toContain('Saved user words');
      expect(html).toContain('drashti-media://media/user-selected-logo');
      expect(html.match(/data-lt-logo=/gu)).toHaveLength(1);
    },
  );
});
