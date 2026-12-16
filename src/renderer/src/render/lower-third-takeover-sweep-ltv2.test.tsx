import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { LowerThirdLayer, LowerThirdTakeover } from '../../../shared/engine/state';
import { DEFAULT_LOWER_THIRD_LOOK } from '../../../shared/lower-thirds';
import { LowerThirdView } from './LowerThirdView';
import { ltLookInks29 } from './lt-motion-overlay-29';

/*
 * sc-ltv2 (sweep A178): while an item draws its own takeover, the outgoing words stay above the incoming ground until
 * they are gone. Each band kept its stacking to itself, so the whole incoming band (its opaque ground first) was drawn
 * over the whole outgoing one, its words included, from the takeover's first frame. Now the pair shares one stacking
 * (kept to the pair, never above what the screen draws after it), and every word stands over every ground.
 */

vi.mock('./max-light-allowed', () => ({ maxLightAllowed: () => false }));
/** A Pro lower third that is not one of the 48 (it draws no takeover of its own). */
const OUTGOING_ANIMATION = 'slide-left-steady';
const from: LowerThirdLayer = {
  id: 'old',
  animation: OUTGOING_ANIMATION,
  lines: ['Saved outgoing words'],
  where: 'both',
  look: DEFAULT_LOWER_THIRD_LOOK,
  shownAt: 1000,
};
/** The incoming look: another band colour, so each look's inks are told apart. */
const INCOMING_LOOK = { ...DEFAULT_LOWER_THIRD_LOOK, band: '#123456', accent: '#22c55e' };
const layer = (animation: string): LowerThirdLayer => ({
  id: 'new',
  animation,
  lines: ['Saved incoming words', 'શ્રી સ્વામિનારાયણ'],
  where: 'both',
  look: INCOMING_LOOK,
  shownAt: 2000,
});
const takeover: LowerThirdTakeover = { from, at: 2000, toId: 'new' };
const draw = (animation: string, at = 2300): string =>
  renderToStaticMarkup(
    createElement(LowerThirdView, {
      layer: layer(animation),
      off: null,
      canvas: { width: 1920, height: 1080 },
      place: 'hall' as const,
      frozenAt: at,
      movement: 'bold',
      reduced: false,
      takeover,
    }),
  );
/** The style of the element whose opening tag carries `marker`. */
const styleOf = (html: string, marker: string): string => {
  const at = html.indexOf(marker);
  if (at < 0) return '';
  const tag = html.slice(html.lastIndexOf('<', at), html.indexOf('>', at));
  return / style="([^"]*)"/u.exec(tag)?.[1] ?? '';
};

describe('an item drawing its own takeover shares one stacking with the band it replaces (A178)', () => {
  it('the pair keeps the stacking to itself; neither band shuts its words in under the other', () => {
    // ribbon-left draws its own takeover (it owns 'takeover').
    const html = draw('ribbon-left');
    expect(html.match(/data-lt-replacement-role="(from|to)"/gu)).toHaveLength(2);
    expect(styleOf(html, 'data-lt-replacement-pair')).toContain('isolation:isolate');
    expect(styleOf(html, 'data-lt-replacement-role="from"')).not.toContain('isolation');
    expect(styleOf(html, 'data-lt-replacement-role="to"')).not.toContain('isolation');
    // Every word face over every ground and ornament (the logo and words' z 3; the grounds' 0, the overlay's 1).
    expect(html.match(/data-lt-word-face="" style="[^"]*z-index:3/gu)?.length).toBeGreaterThanOrEqual(3);
  });

  it('once it has landed, the band keeps its stacking to itself again', () => {
    const html = draw('ribbon-left', 5000);
    expect(html).not.toContain('data-lt-replacement-role');
    expect(styleOf(html, 'data-testid="lower-third-layer"')).toContain('isolation:isolate');
  });
});

describe("the incoming band's native faces can draw in the outgoing look (B107)", () => {
  it("while it draws its own takeover, the incoming band carries the outgoing look's inks; once landed, none", () => {
    const outgoing = ltLookInks29(DEFAULT_LOWER_THIRD_LOOK);
    const to = styleOf(draw('ribbon-left'), 'data-lt-replacement-role="to"');
    expect(to).toContain(`--lt29-from-ground:${outgoing.ground}`);
    expect(to).toContain(`--lt29-from-accent:${outgoing.accent}`);
    expect(outgoing.ground).not.toBe(ltLookInks29(INCOMING_LOOK).ground);
    expect(styleOf(draw('ribbon-left'), 'data-lt-replacement-role="from"')).not.toContain(
      '--lt29-from-ground',
    );
    expect(styleOf(draw('ribbon-left', 5000), 'data-testid="lower-third-layer"')).not.toContain(
      '--lt29-from-ground',
    );
  });
});
