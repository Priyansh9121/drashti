import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { LowerThirdLayer } from '../../../shared/engine/state';
import { TEMPLATE_DESIGNS_29 } from '../../../shared/lower-third-template-data-29';
import { lowerThirdInputSchema } from '../../../shared/lower-thirds';
import { LowerThirdView } from './LowerThirdView';
import { loadTemplateDesigns29 } from './template-designs-29';

vi.mock('./max-light-allowed', () => ({ maxLightAllowed: () => false }));

const layer = (index: number): LowerThirdLayer => {
  const design = TEMPLATE_DESIGNS_29[index];
  if (!design) throw new Error('Expected a template design');
  const input = lowerThirdInputSchema.parse(design.template.input);
  return {
    ...input,
    id: `template-${String(index)}`,
    lines: ['શ્રી સ્વામિનારાયણ', 'Placeholder role'],
    shownAt: 0,
    logo: { media: 'placeholder-logo' },
  };
};
const draw = (shown: LowerThirdLayer, frozenAt: number) =>
  renderToStaticMarkup(
    createElement(LowerThirdView, {
      layer: shown,
      off: null,
      canvas: { width: 1920, height: 1080 },
      place: 'hall',
      frozenAt,
    }),
  );

describe('an alpha.29 template on the screens: its own authored scene', () => {
  beforeAll(async () => {
    await loadTemplateDesigns29();
  });

  it.each(TEMPLATE_DESIGNS_29.map((design, index) => [design.id, index] as const))(
    '%s: its scene, its words and the logo, never the band and words of the older lower thirds',
    (id, index) => {
      const html = draw(layer(index), 5000);
      expect(html).toContain(`data-lt-template="${id}"`);
      expect(html).toContain(`data-lt-authored-scene="${id}"`);
      expect(html).toContain('data-lt-phase="hold"');
      expect(html).not.toContain('data-lt-line=');
      const text = html.replace(/<[^>]*>/gu, '');
      expect(text).toContain('શ્રી સ્વામિનારાયણ');
      expect(text).toContain('Placeholder role');
      expect(html).toContain('drashti-media://media/placeholder-logo');
    },
  );

  it('is in its in at the start, and held once it is up', () => {
    expect(draw(layer(30), 100)).toContain('data-lt-phase="in"');
    expect(draw(layer(30), 5000)).toContain('data-lt-phase="hold"');
  });
});
