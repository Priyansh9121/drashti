import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ALPHA28_DESIGNS } from '../../../../../shared/lower-thirds/designs/lower-third-designs-28';
import { DEFAULT_LOWER_THIRD_LOOK } from '../../../../../shared/lower-thirds/lower-thirds';
import { LowerThirdView } from '../LowerThirdView';

const allowed = vi.hoisted(() => ({ value: true }));
vi.mock('./max-light-allowed', () => ({ maxLightAllowed: () => allowed.value }));

describe('a Max lower third on a screen', () => {
  const design = ALPHA28_DESIGNS.find((d) => d.tier === 'max');
  const draw = (frozenAt?: number) =>
    renderToStaticMarkup(
      createElement(LowerThirdView, {
        layer: {
          id: 'max',
          lines: ['Placeholder name', 'Placeholder role'],
          look: { ...DEFAULT_LOWER_THIRD_LOOK, ...design?.look },
          where: 'both',
          animation: design?.animation ?? '',
          shownAt: 0,
        },
        off: null,
        canvas: { width: 1920, height: 1080 },
        place: 'hall',
        frozenAt,
      }),
    );
  beforeEach(() => {
    allowed.value = true;
  });

  it('lays its three clips over the panel, muted, hidden until the engine’s time shows one', () => {
    const html = draw();
    expect(html.match(/<video/gu) ?? []).toHaveLength(3);
    for (const clip of ['in', 'out', 'loop']) expect(html).toContain(`data-lt-light-clip="${clip}"`);
    expect(html).not.toMatch(/<video(?![^>]*muted)/u);
    expect(html).toContain('data-lt-flare');
  });

  it('sets a strip light over its band, and an emblem (a diya, a lotus) on top of its band’s start, clear of the words', () => {
    expect(draw()).toContain('data-lt-light-shape="strip"');
    const emblem = ALPHA28_DESIGNS.find((d) => d.animation === 'lt28-diya-flame');
    const html = renderToStaticMarkup(
      createElement(LowerThirdView, {
        layer: {
          id: 'emblem',
          lines: ['Placeholder name', 'Placeholder role'],
          look: { ...DEFAULT_LOWER_THIRD_LOOK, ...emblem?.look },
          where: 'both',
          animation: emblem?.animation ?? '',
          shownAt: 0,
        },
        off: null,
        canvas: { width: 1920, height: 1080 },
        place: 'hall',
      }),
    );
    expect(html).toContain('data-lt-light-shape="emblem"');
    expect(html).toMatch(/data-lt-light-shape="emblem"[^>]*style="[^"]*bottom:100%/u);
  });

  it('plays its Pro version where a light may not play (a phone, no graphics chip) and in a thumbnail', () => {
    allowed.value = false;
    expect(draw()).not.toContain('<video');
    expect(draw()).toContain('data-lt-flare');
    allowed.value = true;
    expect(draw(400)).not.toContain('<video');
  });
});
