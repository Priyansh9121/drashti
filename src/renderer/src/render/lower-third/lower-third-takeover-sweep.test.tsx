import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { LowerThirdLayer, LowerThirdTakeover } from '../../../../shared/engine/state';
import { DEFAULT_LOWER_THIRD_LOOK } from '../../../../shared/lower-thirds/lower-thirds';
import { stackOutgoingOrnaments29 } from './LowerThirdDrawing';
import { LowerThirdView } from './LowerThirdView';
import { ltLookInks29 } from './motion/lt-motion-overlay-29';

/*
 * sc-ltv2 (sweep A178): while an item draws its own takeover, the outgoing words stay above the incoming ground until
 * they are gone. Each band kept its stacking to itself, so the whole incoming band (its opaque ground first) was drawn
 * over the whole outgoing one, its words included, from the takeover's first frame. Now the pair shares one stacking
 * (kept to the pair, never above what the screen draws after it), and every word stands over every ground.
 */

vi.mock('./max/max-light-allowed', () => ({ maxLightAllowed: () => false }));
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
const draw = (animation: string, at = 2300, previous: LowerThirdTakeover = takeover): string =>
  renderToStaticMarkup(
    createElement(LowerThirdView, {
      layer: layer(animation),
      off: null,
      canvas: { width: 1920, height: 1080 },
      place: 'hall' as const,
      frozenAt: at,
      movement: 'bold',
      reduced: false,
      takeover: previous,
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

describe("the outgoing band's WebGL face goes under the incoming band with its other ornaments (F1, A178)", () => {
  // sc-rvmaxk-2's review of the LT merge, F1: an outgoing ribbon-gl or beam-gl (Max, Bold, a GPU) taken over by an item
  // that draws its own takeover. Its WebGL face is drawn at 1 over its own grounds, and in the pair's one stacking that
  // is over the incoming band's plate (0) too: it drew over it until it faded. Lowered with its accent and flare, it is
  // under the incoming band, which comes after it.
  /** A Max item with a WebGL face (its ribbon), outgoing. */
  const GL_ANIMATION = 'ribbon-gl';
  const glTakeover: LowerThirdTakeover = {
    from: { ...from, animation: GL_ANIMATION },
    at: 2000,
    toId: 'new',
  };

  it('in the pair, the outgoing band comes first and its WebGL face is drawn at 1 in the stacking they share', () => {
    const html = draw('ribbon-left', 2100, glTakeover);
    const outgoing = html.slice(
      html.indexOf('data-lt-replacement-role="from"'),
      html.indexOf('data-lt-replacement-role="to"'),
    );
    expect(outgoing).not.toBe('');
    // Its WebGL face: beside its panel (not carried by its stacking), at 1.
    expect(styleOf(outgoing, 'data-lt-gpu-face')).toContain('z-index:1');
    // Neither its root nor its band keeps a stacking of its own then: the face is stacked with the incoming band's parts.
    expect(styleOf(html, 'data-lt-replacement-role="from"')).not.toMatch(/isolation|z-index/u);
    expect(styleOf(outgoing, 'data-lt-band')).not.toMatch(/isolation|z-index/u);
  });

  /** A drawn part, as the frame loop writes its style. */
  const part = (zIndex: string) => ({ style: { zIndex } }) as unknown as HTMLElement;
  const inPanel = part('');
  const panel = { contains: (node: unknown) => node === inPanel } as unknown as HTMLElement;

  it('while an item draws its own takeover over it: its WebGL face at 0, with its accent and flare', () => {
    const targets = { accent: part(''), flare: part(''), gpuFace: part('1'), panel };
    stackOutgoingOrnaments29(targets, '0');
    expect(targets.gpuFace.style.zIndex).toBe('0');
    expect(targets.accent.style.zIndex).toBe('0');
    expect(targets.flare.style.zIndex).toBe('0');
  });

  it('otherwise each keeps its own stacking; a part inside the panel goes with the panel', () => {
    const targets = { accent: part(''), flare: part(''), gpuFace: part('1'), panel };
    stackOutgoingOrnaments29(targets, '');
    expect([targets.accent, targets.flare, targets.gpuFace].map((p) => p.style.zIndex)).toEqual([
      '',
      '',
      '1',
    ]);
    const carried = { accent: inPanel, flare: null, gpuFace: part('1'), panel };
    stackOutgoingOrnaments29(carried, '0');
    expect(inPanel.style.zIndex).toBe('');
    expect(carried.gpuFace.style.zIndex).toBe('0');
  });

  it('taken back to while it is replaced (the same element in the one keyed list): its WebGL face back at 1 (F1-a)', () => {
    // sc-review-2's F1-a: a quick Take back to the outgoing Max GL item keeps its element, so a face lowered while it
    // was replaced stayed at 0, under its own overlay (1), for the rest of its time up.
    const targets = { accent: part(''), flare: part(''), gpuFace: part('1'), panel };
    stackOutgoingOrnaments29(targets, '0');
    expect(targets.gpuFace.style.zIndex).toBe('0');
    stackOutgoingOrnaments29(targets, '');
    expect(targets.gpuFace.style.zIndex).toBe('1');
  });

  it('taken back to while it is replaced: its accent and flare back to their own stacking, none inline (F1-b)', () => {
    // sc-review-2's F1-b: a reviewed item's accent and flare are 2 in lower-third.css; left at 0 inline after a quick
    // Take back, they drew under its WebGL face and overlay, hidden where its ground is opaque.
    const targets = { accent: part(''), flare: part(''), gpuFace: part('1'), panel };
    stackOutgoingOrnaments29(targets, '0');
    expect([targets.accent.style.zIndex, targets.flare.style.zIndex]).toEqual(['0', '0']);
    stackOutgoingOrnaments29(targets, '');
    expect([targets.accent.style.zIndex, targets.flare.style.zIndex]).toEqual(['', '']);
    // '' gives back the stylesheet's stacking only while the markup sets none of its own.
    const html = draw(GL_ANIMATION, 2100, glTakeover);
    expect(html).toContain('data-lt-reviewed-accent');
    expect(html).toContain('data-lt-reviewed-flare');
    for (const marker of ['data-lt-reviewed-accent', 'data-lt-reviewed-flare'])
      expect(styleOf(html, marker), marker).not.toMatch(/z-index/u);
  });
});
