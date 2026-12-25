import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { LowerThirdLayer, LowerThirdTakeover } from '../../../../shared/engine/state';
import { DEFAULT_LOWER_THIRD_LOOK } from '../../../../shared/lower-thirds/lower-thirds';
import { LowerThirdView } from './LowerThirdView';

vi.mock('./max/max-light-allowed', () => ({ maxLightAllowed: () => false }));
const fromAnimation = 'slide-left-steady';
const toAnimation = 'ribbon-left';
const from: LowerThirdLayer = {
  id: 'old',
  animation: fromAnimation,
  lines: ['Saved outgoing words'],
  logo: { media: 'old-user-logo' },
  where: 'both',
  look: DEFAULT_LOWER_THIRD_LOOK,
  shownAt: 1000,
};
const to: LowerThirdLayer = {
  id: 'new',
  animation: toAnimation,
  lines: ['Saved incoming words', 'શ્રી સ્વામિનારાયણ'],
  logo: { media: 'new-user-logo' },
  where: 'both',
  look: { ...DEFAULT_LOWER_THIRD_LOOK, align: 'right' },
  shownAt: 2000,
};
const takeover: LowerThirdTakeover = { from, at: 2000, toId: to.id };
function draw(
  at: number,
  movement: 'bold' | 'calm' = 'bold',
  reduced = false,
  incoming = to,
  previous = takeover,
) {
  const props = {
    layer: incoming,
    off: null,
    canvas: { width: 1920, height: 1080 },
    place: 'hall' as const,
    frozenAt: at,
    movement,
    reduced,
    takeover: previous,
  };
  return renderToStaticMarkup(createElement(LowerThirdView, props));
}

describe('replacement through the existing native lower-third picture renderer', () => {
  it('holds outgoing and incoming saved words/logos together on landed faces, without an out-then-in', () => {
    const html = draw(2300);
    expect(html.match(/data-lt-replacement-role="from"/gu)).toHaveLength(1);
    expect(html.match(/data-lt-replacement-role="to"/gu)).toHaveLength(1);
    expect(html.match(/data-lt-phase="still"/gu)).toHaveLength(2);
    expect(html).not.toContain('data-lt-phase="out"');
    expect(html).not.toContain('data-lt-phase="in"');
    expect(html.replace(/<[^>]*>/gu, '')).toContain('Saved outgoing words');
    expect(html.replace(/<[^>]*>/gu, '')).toContain('Saved incoming words');
    expect(html.replace(/<[^>]*>/gu, '')).toContain('શ્રી સ્વામિનારાયણ');
    expect(html).toContain('drashti-media://media/old-user-logo');
    expect(html).toContain('drashti-media://media/new-user-logo');
  });

  it('keeps each user logo above the two independently morphing reading grounds', () => {
    expect(draw(2300).match(/data-lt-logo="" style="[^"]*z-index:3/gu)).toHaveLength(2);
  });

  it('releases the old DOM at the deterministic600ms end, even for a late-joining output', () => {
    for (const at of [2600, 5000, 50000]) {
      const html = draw(at);
      expect(html).not.toContain('data-lt-id="old"');
      expect(html).not.toContain('Saved outgoing words');
      expect(html).toContain('Saved incoming words');
      expect(html).toContain('data-lt-phase="still"');
    }
  });

  it('uses a250ms Calm handover and an immediate Reduced cut', () => {
    expect(draw(2125, 'calm')).toContain('data-lt-replacement-role="from"');
    expect(draw(2250, 'calm')).not.toContain('data-lt-id="old"');
    expect(draw(2000, 'bold', true)).not.toContain('data-lt-id="old"');
    expect(draw(2000, 'bold', true)).toContain('Saved incoming words');
  });

  it('uses a native Standard entrance without a takeover and ignores a predecessor for another destination', () => {
    const animation = 'fade-steady';
    const standard = { ...to, animation };
    expect(draw(2050, 'bold', false, standard)).not.toContain('data-lt-id="old"');
    expect(draw(2050, 'bold', false, standard)).toContain('data-lt-phase="in"');
    expect(draw(2050, 'bold', false, to, { ...takeover, toId: 'different' })).not.toContain(
      'data-lt-id="old"',
    );
  });

  it('respects each output destination rather than drawing a stream predecessor on the hall', () => {
    const streamOnly = { ...takeover, from: { ...from, where: 'stream' as const } };
    expect(draw(2050, 'bold', false, to, streamOnly)).not.toContain('data-lt-id="old"');
  });
});
