import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { EngineState, LowerThirdLayer, LowerThirdTakeover } from '../../../shared/engine/state';
import { initialEngineState } from '../../../shared/engine/state';
import { TEMPLATE_DESIGNS_29 } from '../../../shared/lower-third-template-data-29';
import { DEFAULT_LIVE_GROUP_LOOK, type Movement } from '../../../shared/looks';
import { DEFAULT_LOWER_THIRD_LOOK, lowerThirdInputSchema } from '../../../shared/lower-thirds';
import { resolveLowerThirdTier } from '../../../shared/lower-third-tier-29';
import { ProgramView } from '../program/ProgramView';
import { holdClock } from './clock';
import { LowerThirdView } from './LowerThirdView';
import { Scene } from './Scene';
import { loadTemplateDesigns29 } from './template-designs-29';

/*
 * The Take's one predecessor (state.lowerThirdTakeover, runtime only) reaches the screens: the hall's screens (Scene)
 * and the stream's picture (ProgramView) pass it to LowerThirdView, so a Pro or Max lower third taken over another
 * draws both on one clock. A template keeps its own drawing: A goes at once and B plays its in (HANDOVER §10b).
 */
vi.mock('./max-light-allowed', () => ({ maxLightAllowed: () => false }));

const AT = 2_000_000;
// A native Pro animation of the whole box (tiered, never one of the 48), and a Standard whole-box fade.
const PRO = 'slide-left-steady';
const STANDARD = 'fade-steady';
const from: LowerThirdLayer = {
  id: 'old',
  animation: PRO,
  lines: ['Placeholder outgoing'],
  where: 'both',
  look: DEFAULT_LOWER_THIRD_LOOK,
  shownAt: AT - 10_000,
};
const to: LowerThirdLayer = {
  id: 'new',
  animation: PRO,
  lines: ['Placeholder incoming', 'શ્રી સ્વામિનારાયણ'],
  where: 'both',
  look: DEFAULT_LOWER_THIRD_LOOK,
  shownAt: AT,
};
const takeover: LowerThirdTakeover = { from, at: AT, toId: to.id };
const stateWith = (layer: LowerThirdLayer, previous: LowerThirdTakeover | null): EngineState => {
  const state = initialEngineState();
  return {
    ...state,
    layers: { ...state.layers, lowerThird: layer },
    lowerThirdTakeover: previous,
  };
};
/** A hall screen (Scene) in a room of this Movement. */
const hall = (state: EngineState, movement: Movement = 'bold') =>
  renderToStaticMarkup(
    createElement(Scene, {
      state,
      canvas,
      scaling: 'fit',
      look: { ...DEFAULT_LIVE_GROUP_LOOK, movement },
    }),
  );
const text = (html: string) => html.replace(/<[^>]*>/gu, '');
const canvas = { width: 1920, height: 1080 };

afterEach(() => {
  holdClock(null);
});

describe('the Take’s predecessor on the screens', () => {
  it('is a Pro lower third’s (the fixture is Pro and tiered, not a template)', () => {
    expect(resolveLowerThirdTier(to)).toMatchObject({ tier: 'pro', drawing: 'tiered', takeover: 'morph' });
  });

  it('the hall’s screens (Scene) draw both on one clock part-way, then only the new one', () => {
    holdClock(AT + 300);
    const during = hall(stateWith(to, takeover));
    expect(during).toContain('data-movement="bold"');
    expect(during.match(/data-lt-replacement-role="from"/gu)).toHaveLength(1);
    expect(during.match(/data-lt-replacement-role="to"/gu)).toHaveLength(1);
    expect(text(during)).toContain('Placeholder outgoing');
    expect(text(during)).toContain('Placeholder incoming');
    expect(during).not.toContain('data-lt-phase="in"');
    holdClock(AT + 5_000);
    const after = hall(stateWith(to, takeover));
    expect(after).not.toContain('data-lt-replacement-role="from"');
    expect(text(after)).not.toContain('Placeholder outgoing');
    expect(text(after)).toContain('Placeholder incoming');
  });

  it('the hall’s screens in a Calm room: a 250 ms handover, both drawn part-way, then only the new one', () => {
    holdClock(AT + 125);
    const during = hall(stateWith(to, takeover), 'calm');
    expect(during).toContain('data-movement="calm"');
    expect(during.match(/data-lt-replacement-role="from"/gu)).toHaveLength(1);
    holdClock(AT + 250);
    expect(hall(stateWith(to, takeover), 'calm')).not.toContain('data-lt-replacement-role="from"');
  });

  it('the hall’s screens with no predecessor: the new one plays its in, as before', () => {
    holdClock(AT + 300);
    const html = hall(stateWith(to, null));
    expect(html).not.toContain('data-lt-replacement-role');
    expect(html).toContain('data-lt-phase="in"');
  });

  it('the hall’s screens with a Standard one taken: no handover, it fades in (250 ms) and the old one is gone at once', () => {
    const standard: LowerThirdLayer = { ...to, animation: STANDARD };
    expect(resolveLowerThirdTier(standard)).toMatchObject({ tier: 'standard', takeover: 'none' });
    holdClock(AT + 100);
    const html = hall(stateWith(standard, { ...takeover, toId: standard.id }));
    expect(html).not.toContain('data-lt-replacement-role');
    expect(html).toContain('data-lt-phase="in"');
    expect(text(html)).not.toContain('Placeholder outgoing');
  });

  it.each(['camera', 'slides'] as const)(
    'the stream’s picture (ProgramView, %s layout) draws both on one clock part-way, then only the new one',
    (layout) => {
      const program = (state: EngineState) =>
        renderToStaticMarkup(
          createElement(ProgramView, {
            state,
            layout,
            languages: null,
            movement: 'bold',
            canvas,
            camera: null,
          }),
        );
      holdClock(AT + 300);
      const during = program(stateWith(to, takeover));
      expect(during).toContain(`data-kind="${layout === 'camera' ? 'camera' : 'scene'}"`);
      expect(during.match(/data-lt-replacement-role="from"/gu)).toHaveLength(1);
      expect(text(during)).toContain('Placeholder outgoing');
      holdClock(AT + 5_000);
      const after = program(stateWith(to, takeover));
      expect(after).not.toContain('data-lt-replacement-role="from"');
      expect(text(after)).toContain('Placeholder incoming');
    },
  );

  it.each(['camera', 'slides'] as const)(
    'the stream’s picture (ProgramView, %s layout) in a Calm stream group: the 250 ms handover, as the hall’s in Calm',
    (layout) => {
      const program = (state: EngineState) =>
        renderToStaticMarkup(
          createElement(ProgramView, {
            state,
            layout,
            languages: null,
            movement: 'calm',
            canvas,
            camera: null,
          }),
        );
      holdClock(AT + 125);
      expect(program(stateWith(to, takeover)).match(/data-lt-replacement-role="from"/gu)).toHaveLength(1);
      // Past Calm's 250 ms and short of Bold's 600: only the new one.
      holdClock(AT + 300);
      const after = program(stateWith(to, takeover));
      expect(after).not.toContain('data-lt-replacement-role="from"');
      expect(text(after)).toContain('Placeholder incoming');
    },
  );
});

describe('a template keeps its own drawing when taken over or taking over (A goes at once, B plays its in)', () => {
  beforeAll(async () => {
    await loadTemplateDesigns29();
  });
  const template = (index: number, id: string, shownAt: number, words: string): LowerThirdLayer => {
    const design = TEMPLATE_DESIGNS_29[index];
    if (!design) throw new Error('Expected a template design');
    return {
      ...lowerThirdInputSchema.parse(design.template.input),
      id,
      lines: [words, 'Placeholder role'],
      shownAt,
    };
  };
  const moving = TEMPLATE_DESIGNS_29.findIndex(
    (d) => resolveLowerThirdTier(d.template.input).tier !== 'standard',
  );
  const draw = (incoming: LowerThirdLayer, previous: LowerThirdLayer, at: number) =>
    renderToStaticMarkup(
      createElement(LowerThirdView, {
        layer: incoming,
        off: null,
        canvas,
        place: 'hall',
        frozenAt: at,
        movement: 'bold',
        takeover: { from: previous, at: incoming.shownAt, toId: incoming.id },
      }),
    );

  it('a Pro or Max template exists to test with', () => {
    expect(moving).toBeGreaterThanOrEqual(0);
  });

  it.each([
    [
      'template over template',
      () => template(moving, 'b', AT, 'Placeholder incoming'),
      () => template(moving, 'a', AT - 10_000, 'Placeholder outgoing'),
    ],
    [
      'template over a tiered lower third',
      () => template(moving, 'b', AT, 'Placeholder incoming'),
      () => from,
    ],
    [
      'tiered lower third over a template',
      () => to,
      () => template(moving, 'a', AT - 10_000, 'Placeholder outgoing'),
    ],
  ] as const)('%s: never both drawn, and the new one plays its in', (_name, incoming, previous) => {
    const html = draw(incoming(), previous(), AT + 100);
    expect(html).not.toContain('data-lt-replacement-role');
    expect(html).not.toContain('data-lt-replacement-pair');
    expect(html).toContain('data-lt-phase="in"');
    expect(text(html)).not.toContain('Placeholder outgoing');
    expect(text(html)).toContain('Placeholder incoming');
  });
});
