import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { LowerThirdLayer, LowerThirdTakeover } from '../../../../shared/engine/state';
import { DEFAULT_LOWER_THIRD_LOOK } from '../../../../shared/lower-thirds/lower-thirds';
import { LowerThirdView } from './LowerThirdView';

vi.mock('./max/max-light-allowed', () => ({ maxLightAllowed: () => false }));

/*
 * The Movement latch (LowerThirdDrawing.tsx: the Movement at the newest Take, kept for its holds) sets its state as it
 * draws whenever the newest Take's time is not the one it holds. A Take time that never equals itself (NaN) set it on
 * every draw: a loop React ends only by throwing ("Too many re-renders"), and the window's lower third with it
 * (sc-review-2's N1; A30-TRIAGE-FOR-29 U5). A time that is not finite is no Take time to the latch.
 */
const layer = (id: string, name: string, animation = 'slide-left-steady'): LowerThirdLayer => ({
  id,
  lines: [name, 'Placeholder role'],
  look: DEFAULT_LOWER_THIRD_LOOK,
  where: 'both',
  animation,
  shownAt: 0,
});
const draw = (at: number | undefined) => {
  // undefined stands for an older snapshot's Take that names no time.
  const takeover = { from: layer('a', 'Placeholder before'), at, toId: 'b' } as LowerThirdTakeover;
  return renderToStaticMarkup(
    createElement(LowerThirdView, {
      layer: layer('b', 'Placeholder after'),
      off: null,
      canvas: { width: 1920, height: 1080 },
      place: 'hall',
      frozenAt: 1000,
      takeover,
    }),
  );
};

describe('the Movement latch on a Take time that is not finite (sc-review-2 N1)', () => {
  it.each([
    ['NaN', Number.NaN],
    ['Infinity', Number.POSITIVE_INFINITY],
    ['-Infinity', Number.NEGATIVE_INFINITY],
    ['undefined', undefined],
  ])('%s: the one taken to is drawn, with no loop of draws', (_what, at) => {
    expect(draw(at)).toContain('Placeholder after');
  });

  it('a finite Take time draws as ever', () => {
    expect(draw(900)).toContain('Placeholder after');
  });
});
