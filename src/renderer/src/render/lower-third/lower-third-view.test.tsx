import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { LowerThirdLayer } from '../../../../shared/engine/state';
import { LOWER_THIRD_29_IDS } from '../../../../shared/lower-thirds/lower-third';
import { DEFAULT_LOWER_THIRD_LOOK } from '../../../../shared/lower-thirds/lower-thirds';
import { DEFAULT_ACCENT } from '../../../../shared/lower-thirds/templates/lower-third-styles';
import { contrastRatio } from '../../../../shared/words/contrast';
import { LowerThirdView } from './LowerThirdView';

vi.mock('./max/max-light-allowed', () => ({ maxLightAllowed: () => false }));

const layer = (animation: string): LowerThirdLayer => ({
  id: 'reviewed',
  lines: ['શ્રી સ્વામિનારાયણ', 'Placeholder role'],
  look: DEFAULT_LOWER_THIRD_LOOK,
  where: 'both',
  animation,
  shownAt: 0,
  logo: { media: 'placeholder-logo' },
});
const draw = (animation: string) =>
  renderToStaticMarkup(
    createElement(LowerThirdView, {
      layer: layer(animation),
      off: null,
      canvas: { width: 1920, height: 1080 },
      place: 'hall',
      frozenAt: 1000,
    }),
  );

describe('reviewed lower thirds in the original output renderer', () => {
  it.each(LOWER_THIRD_29_IDS)('%s: keeps native content and supplies independent paint faces', (id) => {
    const html = draw(id);
    expect(html).toContain(`data-lt-reviewed="${id}"`);
    expect(html.match(/data-lt-reviewed-words=/gu)).toHaveLength(2);
    expect(html.match(/data-lt-reviewed-mask=/gu)).toHaveLength(2);
    expect(html.match(/data-lt-reviewed-accent=/gu)).toHaveLength(1);
    expect(html.match(/data-lt-reviewed-flare=/gu)).toHaveLength(1);
    const text = html.replace(/<[^>]*>/gu, '');
    expect(text).toContain('શ્રી સ્વામિનારાયણ');
    expect(text).toContain('Placeholder role');
    expect(html.match(/data-lt-logo=/gu)).toHaveLength(1);
    expect(html).toContain('drashti-media://media/placeholder-logo');
    expect(html).not.toContain('<iframe');
  });

  it('keeps the original native renderer faces for preexisting animations', () => {
    for (const id of ['slide-left-steady', 'lt28-hairline']) {
      const html = draw(id);
      expect(html).not.toContain('data-lt-reviewed');
      expect(html).toContain('data-lt-logo=');
      expect(html).toContain('data-lt-line=');
    }
  });

  it('keeps words readable on the reviewed role bar, retaining the original text colour where it passes', () => {
    const html = draw('split-meet');
    const style = /data-lt-reviewed-words="1" style="([^"]*)"/u.exec(html)?.[1] ?? '';
    const ink = /(?:^|;)color:(#[\da-f]{6})/iu.exec(style)?.[1] ?? DEFAULT_LOWER_THIRD_LOOK.text;
    expect(
      contrastRatio(ink, DEFAULT_ACCENT),
      'words on the original accent-filled role bar',
    ).toBeGreaterThanOrEqual(4.5);
  });

  it('mounts one ornament canvas for a reviewed shader and none for a native CPU choreography', () => {
    expect(draw('ribbon-gl').match(/data-lt-reviewed-canvas=/gu)).toHaveLength(1);
    expect(draw('lt28-hairline')).not.toContain('data-lt-reviewed-canvas');
  });
});
