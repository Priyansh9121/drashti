import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { EngineState, LowerThirdLayer, LowerThirdTakeover } from '../../../../shared/engine/state';
import { initialEngineState } from '../../../../shared/engine/state';
import { TEMPLATE_DESIGNS_29 } from '../../../../shared/lower-thirds/templates/lower-third-template-data';
import { DEFAULT_LIVE_GROUP_LOOK, type Movement } from '../../../../shared/controls/looks';
import {
  DEFAULT_LOWER_THIRD_LOOK,
  lowerThirdInputSchema,
} from '../../../../shared/lower-thirds/lower-thirds';
import { resolveLowerThirdTier } from '../../../../shared/lower-thirds/lifecycle/lower-third-tier';
import { ProgramView } from '../../program/ProgramView';
import { holdClock } from '../timer/clock';
import { LowerThirdView } from './LowerThirdView';
import { Scene } from '../Scene';
import { loadTemplateDesigns29 } from './template/template-designs';

/*
 * The Take's one predecessor (state.lowerThirdTakeover, runtime only) reaches the screens: the hall's screens (Scene)
 * and the stream's picture (ProgramView) pass it to LowerThirdView, so a Pro or Max lower third taken over another
 * draws both on one clock. A template keeps its own drawing: A goes at once and B plays its in (HANDOVER §10b).
 */
vi.mock('./max/max-light-allowed', () => ({ maxLightAllowed: () => false }));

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
  const draw = (
    incoming: LowerThirdLayer,
    previous: LowerThirdLayer,
    at: number,
    movement: Movement = 'bold',
    reduced = false,
  ) =>
    renderToStaticMarkup(
      createElement(LowerThirdView, {
        layer: incoming,
        off: null,
        canvas,
        place: 'hall',
        frozenAt: at,
        movement,
        reduced,
        takeover: { from: previous, at: incoming.shownAt, toId: incoming.id },
      }),
    );
  /** The phase the picture of this id draws (data-lt-phase on its own element), or undefined where it is not drawn. */
  const phaseOf = (html: string, id: string) =>
    new RegExp(`<[^>]*data-lt-id="${id}"[^>]*>`, 'u').exec(html)?.[0].match(/data-lt-phase="(\w+)"/u)?.[1];

  it('a Pro or Max template exists to test with', () => {
    expect(moving).toBeGreaterThanOrEqual(0);
  });

  // Bold, a template with a tiered lower third either way round: A goes at once, B plays its in. Template over template
  // on Bold is held as on Calm (below: the lead's ruling of 16 Dec 2026, flash-29-bright).
  it.each([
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
  ] as const)('%s, Bold: never both drawn, and the new one plays its in', (_name, incoming, previous) => {
    const html = draw(incoming(), previous(), AT + 100);
    expect(html).not.toContain('data-lt-replacement-role');
    expect(html).not.toContain('data-lt-replacement-pair');
    expect(html).toContain('data-lt-phase="in"');
    expect(text(html)).not.toContain('Placeholder outgoing');
    expect(text(html)).toContain('Placeholder incoming');
  });

  // Calm: A stays whole and still under B until B's 250 ms in is over, then goes at once. Going at once, before B's
  // fade, let the picture behind show through: a flash over a bright one (flash-29-calm, lt29-orthogonal-weave over a
  // bright picture, 4 swings a second; the lead's ruling, 16 Dec 2026: a photosensitivity limit outranks the look).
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
  ] as const)(
    '%s, Calm: the old one stays whole under the new one’s in, then goes at once',
    (_name, incoming, previous) => {
      const a = previous(),
        b = incoming();
      for (const at of [AT, AT + 100, AT + 249]) {
        const html = draw(b, a, at, 'calm');
        expect(html).not.toContain('data-lt-replacement-role');
        expect(html).not.toContain('data-lt-replacement-pair');
        expect(phaseOf(html, a.id), `at ${String(at - AT)} ms`).toBe('still');
        expect(phaseOf(html, b.id), `at ${String(at - AT)} ms`).toBe('in');
        // Under it: drawn first.
        expect(html.indexOf(`data-lt-id="${a.id}"`)).toBeLessThan(html.indexOf(`data-lt-id="${b.id}"`));
        expect(text(html)).toContain('Placeholder outgoing');
        expect(text(html)).toContain('Placeholder incoming');
      }
      for (const at of [AT + 250, AT + 5_000]) {
        const html = draw(b, a, at, 'calm');
        expect(phaseOf(html, a.id), `at ${String(at - AT)} ms`).toBeUndefined();
        expect(phaseOf(html, b.id)).toBe('still');
        expect(text(html)).not.toContain('Placeholder outgoing');
      }
      // Reduce motion: no in to wait for, so A goes at once, as before.
      expect(phaseOf(draw(b, a, AT + 100, 'calm', true), a.id)).toBeUndefined();
    },
  );

  // Bold, template over template: the same. A goes at once when B's own in is over (a Pro or Max design's plan, a
  // Standard one's 250 ms fade). Going at once at the Take let the picture behind show through: over a bright picture,
  // lt29-open-interval reached 3 swings a second on the hall, the stream and a key, the limit with no margin
  // (flash-29-bright, flash-29-screens; the lead's ruling of 16 Dec 2026). Was "A goes at once, B plays its in" here.
  const standard = TEMPLATE_DESIGNS_29.findIndex(
    (d) => resolveLowerThirdTier(d.template.input).tier === 'standard',
  );
  /** A design's own in, Bold: its plan's. */
  const inOf = (index: number) => TEMPLATE_DESIGNS_29[index]?.motion.plan.in.ms ?? Number.NaN;
  it.each([
    ['a Pro or Max template', () => moving],
    ['a Standard template', () => standard],
  ] as const)(
    'template over template (%s), Bold: the old one stays whole under the new one’s own in, then goes at once',
    (_name, index) => {
      const a = template(index(), 'a', AT - 10_000, 'Placeholder outgoing'),
        b = template(index(), 'b', AT, 'Placeholder incoming'),
        length = inOf(index());
      expect(length).toBeGreaterThan(0);
      for (const at of [AT, AT + 100, AT + length - 1]) {
        const html = draw(b, a, at);
        expect(html).not.toContain('data-lt-replacement-role');
        expect(html).not.toContain('data-lt-replacement-pair');
        expect(phaseOf(html, a.id), `at ${String(at - AT)} ms`).toBe('still');
        expect(phaseOf(html, b.id), `at ${String(at - AT)} ms`).toBe('in');
        expect(html.indexOf(`data-lt-id="${a.id}"`)).toBeLessThan(html.indexOf(`data-lt-id="${b.id}"`));
        expect(text(html)).toContain('Placeholder outgoing');
        expect(text(html)).toContain('Placeholder incoming');
      }
      for (const at of [AT + length, AT + 5_000]) {
        const html = draw(b, a, at);
        expect(phaseOf(html, a.id), `at ${String(at - AT)} ms`).toBeUndefined();
        expect(phaseOf(html, b.id)).toBe('still');
        expect(text(html)).not.toContain('Placeholder outgoing');
      }
      expect(phaseOf(draw(b, a, AT + 100, 'bold', true), a.id)).toBeUndefined();
    },
  );

  // A hide, or another Take, while one is held under the one that took it (Bold's own ins run up to 900 ms).
  const held = {
    a: () => template(moving, 'a', AT - 10_000, 'Placeholder first'),
    b: () => template(moving, 'b', AT, 'Placeholder second'),
    c: (at: number) => template(moving, 'c', at, 'Placeholder third'),
  };
  const hiddenHeld = (at: number): EngineState => {
    const state = initialEngineState();
    return {
      ...state,
      lowerThirdOff: { layer: held.b(), at },
      lowerThirdTakeover: null,
      lowerThirdTakeovers: [{ from: held.a(), at: AT, toId: 'b' }],
    };
  };
  const pictures = (html: string) => html.match(/data-testid="lower-third-layer"/gu)?.length ?? 0;

  it.each([
    ['bold', 200],
    ['calm', 100],
  ] as const)(
    '%s: hidden while the old one is held, both go out together as they are (a 180 ms fade), then neither',
    (movement, after) => {
      holdClock(AT + after + 90);
      const html = hall(hiddenHeld(AT + after), movement);
      expect(html).toContain('data-lt-pair-out');
      expect(html).not.toContain('data-lt-replacement-role');
      expect(text(html)).toContain('Placeholder first');
      expect(text(html)).toContain('Placeholder second');
      expect(html).not.toContain('data-lt-phase="out"');
      expect(html).toMatch(/data-lt-pair-out="" style="[^"]*opacity:0\.5/u);
      expect(pictures(html)).toBe(2);
      holdClock(AT + after + 181);
      expect(pictures(hall(hiddenHeld(AT + after), movement))).toBe(0);
    },
  );

  it('Bold: hidden once the new one’s in is over, its own out, as before (the old one already gone)', () => {
    const at = AT + inOf(moving) + 50;
    holdClock(at + 50);
    const html = hall(hiddenHeld(at));
    expect(html).not.toContain('data-lt-pair-out');
    expect(html).toContain('data-lt-phase="out"');
    expect(text(html)).not.toContain('Placeholder first');
  });

  // A weave (A, B, A, B, 250 ms apart): a layer taken more than once keeps the hold of its newest Take, drawn as it
  // was then. Its oldest hold ended part-way through the newest in: A went 0.1 s into it (sc-trproof's review of
  // 2967c73d3f, finding 1: the flash itself, in lt29-orthogonal-weave's pattern).
  it('Bold, a weave: a layer taken again keeps the hold of its newest Take, drawn as it was then', () => {
    const t1 = AT,
      t2 = AT + 250,
      t3 = AT + 500;
    const a1 = template(moving, 'a', AT - 10_000, 'Placeholder old a');
    const b1 = template(moving, 'b', t1, 'Placeholder old b');
    const a2 = template(moving, 'a', t2, 'Placeholder new a');
    const b2 = template(moving, 'b', t3, 'Placeholder new b');
    const newest: LowerThirdTakeover = { from: a2, at: t3, toId: 'b' };
    const state: EngineState = {
      ...stateWith(b2, newest),
      lowerThirdTakeovers: [newest, { from: b1, at: t2, toId: 'a' }, { from: a1, at: t1, toId: 'b' }],
    };
    const length = inOf(moving);
    for (const at of [t3 + 100, t1 + length + 10, t3 + length - 1]) {
      holdClock(at);
      const html = hall(state);
      expect(phaseOf(html, 'a'), `at ${String(at - t3)} ms into the newest in`).toBeDefined();
      expect(phaseOf(html, 'b'), `at ${String(at - t3)} ms`).toBe('in');
      expect(text(html)).toContain('Placeholder new a');
      expect(text(html)).not.toContain('Placeholder old a');
      expect(pictures(html)).toBe(2);
    }
    holdClock(t3 + length);
    const done = hall(state);
    expect(phaseOf(done, 'a')).toBeUndefined();
    expect(pictures(done)).toBe(1);
  });

  it('Bold: a Take while the old one is held keeps each under the one that took it until that one is in', () => {
    const again = AT + 200;
    const into: LowerThirdTakeover = { from: held.b(), at: again, toId: 'c' };
    const state: EngineState = {
      ...stateWith(held.c(again), into),
      lowerThirdTakeovers: [into, { from: held.a(), at: AT, toId: 'b' }],
    };
    holdClock(AT + 300);
    const html = hall(state);
    expect(pictures(html)).toBe(3);
    expect(html.indexOf('data-lt-id="a"')).toBeLessThan(html.indexOf('data-lt-id="b"'));
    expect(html.indexOf('data-lt-id="b"')).toBeLessThan(html.indexOf('data-lt-id="c"'));
    expect(phaseOf(html, 'b')).toBe('in');
    expect(phaseOf(html, 'c')).toBe('in');
    // The second is in (its own in from AT): the first goes; the third is not yet in: the second stays under it.
    holdClock(AT + inOf(moving));
    const later = hall(state);
    expect(phaseOf(later, 'a')).toBeUndefined();
    expect(phaseOf(later, 'b')).toBe('still');
    expect(pictures(later)).toBe(2);
    holdClock(again + inOf(moving));
    const done = hall(state);
    expect(pictures(done)).toBe(1);
    expect(phaseOf(done, 'c')).toBe('still');
  });
});

describe('a rapid Take, and a hide part-way through a handover (state.lowerThirdTakeovers)', () => {
  // A taken over by B at AT, then C taken over B 200 ms (Bold) or 300 ms (Calm) into that.
  const first: LowerThirdLayer = { ...from, id: 'first', lines: ['Placeholder first'] };
  const second: LowerThirdLayer = { ...to, id: 'second', lines: ['Placeholder second'], shownAt: AT };
  const third = (at: number): LowerThirdLayer => ({
    ...to,
    id: 'third',
    lines: ['Placeholder third'],
    shownAt: at,
  });
  const rapid = (at: number): EngineState => {
    const into: LowerThirdTakeover = { from: second, at, toId: 'third' };
    return {
      ...stateWith(third(at), into),
      lowerThirdTakeovers: [into, { from: first, at: AT, toId: 'second' }],
    };
  };
  const hidden = (at: number, takeovers = true): EngineState => {
    const state = initialEngineState();
    return {
      ...state,
      lowerThirdOff: { layer: second, at },
      lowerThirdTakeover: null,
      ...(takeovers && { lowerThirdTakeovers: [{ from: first, at: AT, toId: 'second' }] }),
    };
  };
  const pictures = (html: string) => html.match(/data-testid="lower-third-layer"/gu)?.length ?? 0;

  it('Bold: a Take while the handover runs carries it on, from the one going (never the one half come in)', () => {
    holdClock(AT + 300);
    const html = hall(rapid(AT + 200));
    expect(html.match(/data-lt-replacement-role="from"/gu)).toHaveLength(1);
    expect(text(html)).toContain('Placeholder first');
    expect(text(html)).toContain('Placeholder third');
    expect(text(html)).not.toContain('Placeholder second');
    expect(pictures(html)).toBe(2);
    // Over on the first Take's clock (600 ms from AT), the third alone.
    holdClock(AT + 650);
    const after = hall(rapid(AT + 200));
    expect(after).not.toContain('data-lt-replacement-role="from"');
    expect(text(after)).toContain('Placeholder third');
    expect(pictures(after)).toBe(1);
  });

  it('Calm: the first handover (250 ms) was over at that Take, so the second hands over, whole, as before', () => {
    holdClock(AT + 400);
    const html = hall(rapid(AT + 300), 'calm');
    expect(html.match(/data-lt-replacement-role="from"/gu)).toHaveLength(1);
    expect(text(html)).toContain('Placeholder second');
    expect(text(html)).not.toContain('Placeholder first');
  });

  it('without the list (one predecessor only): the one taken over hands over, as before', () => {
    holdClock(AT + 300);
    const html = hall({ ...rapid(AT + 200), lowerThirdTakeovers: null });
    expect(text(html)).toContain('Placeholder second');
    expect(text(html)).not.toContain('Placeholder first');
  });

  it('Bold: hidden while the handover runs, both go out together as they are (a 180 ms fade), then neither', () => {
    holdClock(AT + 290);
    const html = hall(hidden(AT + 200));
    expect(html).toContain('data-lt-pair-out');
    expect(html.match(/data-lt-replacement-role="from"/gu)).toHaveLength(1);
    expect(html.match(/data-lt-replacement-role="to"/gu)).toHaveLength(1);
    expect(text(html)).toContain('Placeholder first');
    expect(text(html)).toContain('Placeholder second');
    expect(html).not.toContain('data-lt-phase="out"');
    expect(html).toMatch(/data-lt-pair-out="" style="[^"]*opacity:0\.5/u);
    holdClock(AT + 200 + 181);
    expect(pictures(hall(hidden(AT + 200)))).toBe(0);
  });

  it('hidden after the handover ended here, or with no list: its own out, as before', () => {
    for (const [movement, state] of [
      ['bold', hidden(AT + 700)],
      ['calm', hidden(AT + 300)],
      ['bold', hidden(AT + 200, false)],
    ] as const) {
      holdClock((state.lowerThirdOff?.at ?? 0) + 50);
      const html = hall(state, movement);
      expect(html, movement).not.toContain('data-lt-pair-out');
      expect(html, movement).not.toContain('data-lt-replacement-role');
      expect(html, movement).toContain('data-lt-phase="out"');
      expect(text(html), movement).not.toContain('Placeholder first');
    }
  });

  it('the stream’s picture (ProgramView, Camera layout) does the same', () => {
    const program = (state: EngineState) =>
      renderToStaticMarkup(
        createElement(ProgramView, {
          state,
          layout: 'camera',
          languages: null,
          movement: 'bold',
          canvas,
          camera: null,
        }),
      );
    holdClock(AT + 300);
    expect(text(program(rapid(AT + 200)))).toContain('Placeholder first');
    expect(program(hidden(AT + 250))).toContain('data-lt-pair-out');
  });
});
