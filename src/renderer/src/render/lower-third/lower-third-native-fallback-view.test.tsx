import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { DEFAULT_LOWER_THIRD_LOOK } from '../../../../shared/lower-thirds/lower-thirds';
import { LowerThirdView } from './LowerThirdView';

const animation = 'unrecognised-saved-animation';

it('binds the canonical native fallback without retiming its default slide or adding an on-air loop', () => {
  const html = renderToStaticMarkup(
    createElement(LowerThirdView, {
      layer: {
        id: 'unrecognised-saved-animation',
        animation,
        lines: ['Saved words'],
        shownAt: 1000,
        look: DEFAULT_LOWER_THIRD_LOOK,
        where: 'both',
      },
      off: null,
      canvas: { width: 1920, height: 1080 },
      place: 'hall',
      frozenAt: 1300,
    }),
  );
  expect(html).toContain('data-lt-live-tier="standard"');
  expect(html).toContain('data-lt-phase="in"');
  expect(html).not.toContain('data-lt-live-ornament');
  expect(html.replace(/<[^>]*>/gu, '')).toContain('Saved words');
});
