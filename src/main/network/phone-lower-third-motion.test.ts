import { describe, expect, it } from 'vitest';
import type { EngineMessage } from '../../shared/engine/protocol';
import { type EngineState, initialEngineState, type LowerThirdLayer } from '../../shared/engine/state';
import { CHOREOGRAPHIES, CHOREOGRAPHY_IDS } from '../../shared/lower-third-choreographies';
import { isDesignMotion } from '../../shared/lower-third-design-motions';
import { DEFAULT_LOWER_THIRD_LOOK, lowerThirdInputSchema } from '../../shared/lower-thirds';
import { TEMPLATE_DESIGNS_29 } from '../../shared/lower-third-template-data-29';
import { TEMPLATE_REGISTRATIONS_29 } from '../../shared/lower-third-template-registration-29';
import reference from '../../shared/__fixtures__/ui29-lower-third-reference.json';
import { engineForAlpha17Phone, engineForAlpha18Phone } from './phone-lower-third-motion';

/*
 * A phone or tablet page still running older code knows neither alpha.18's backgrounds nor alpha.28's choreographies:
 * it is sent the nearest it knows, so it draws a design's move rather than the default slide.
 */

const layer = (animation: string): LowerThirdLayer => ({
  id: 'lt-1',
  lines: ['Placeholder name', 'Placeholder role'],
  look: { ...DEFAULT_LOWER_THIRD_LOOK, motion: 'stars' },
  where: 'both',
  animation,
  shownAt: 1000,
});

function snapshot(
  up: LowerThirdLayer | null,
  off: LowerThirdLayer | null,
): Extract<EngineMessage, { kind: 'snapshot' }> {
  const base = initialEngineState();
  const state: EngineState = {
    ...base,
    layers: { ...base.layers, lowerThird: up },
    lowerThirdOff: off ? { layer: off, at: 2000 } : null,
  };
  return { kind: 'snapshot', version: 1, rev: 1, state, sentAt: 0 };
}

describe('engineForAlpha17Phone', () => {
  it('sends an alpha.28 choreography up or going as the nearest design move an older page knows', () => {
    for (const id of CHOREOGRAPHY_IDS) {
      const sent = engineForAlpha17Phone(
        snapshot(layer(id), layer(id)),
        snapshot(layer(id), layer(id)).state,
      );
      if (sent.kind !== 'snapshot') throw new Error('Expected a snapshot');
      const nearest = CHOREOGRAPHIES[id].nearest;
      expect(isDesignMotion(nearest), id).toBe(true);
      expect(sent.state.layers.lowerThird?.animation, id).toBe(nearest);
      expect(sent.state.lowerThirdOff?.layer.animation, id).toBe(nearest);
      // Its background too, as before.
      expect(sent.state.layers.lowerThird?.look.motion, id).toBe('sparkles');
    }
  });

  it('leaves an animation an older page knows as it is', () => {
    const message = snapshot(layer('design-lift'), null);
    const sent = engineForAlpha17Phone(message, message.state);
    if (sent.kind !== 'snapshot') throw new Error('Expected a snapshot');
    expect(sent.state.layers.lowerThird?.animation).toBe('design-lift');
  });

  it('sends every alpha.29 template as the whole-box Fade in a plain box, its words, colours and logo unchanged', () => {
    expect(TEMPLATE_REGISTRATIONS_29).toHaveLength(200);
    for (const design of TEMPLATE_DESIGNS_29) {
      const input = lowerThirdInputSchema.parse(design.template.input);
      const up: LowerThirdLayer = {
        id: 'lt-1',
        lines: [...input.lines],
        look: { ...input.look },
        logo: { media: 'media-logo-1' },
        where: input.where,
        animation: input.animation,
        outAnimation: input.animation,
        shownAt: 1000,
      };
      const message = snapshot(up, up);
      const sent = engineForAlpha17Phone(message, message.state);
      if (sent.kind !== 'snapshot') throw new Error('Expected a snapshot');
      for (const shown of [sent.state.layers.lowerThird, sent.state.lowerThirdOff?.layer]) {
        expect(shown, design.id).toEqual({
          ...up,
          animation: 'fade-steady',
          outAnimation: 'fade-steady',
          look: { ...up.look, style: 'box' },
        });
      }
      // The engine's own state is never changed.
      expect(message.state.layers.lowerThird, design.id).toBe(up);
    }
  });

  it('sends a template lower third changed in an op the same way, keeping every other op and its revision', () => {
    const design = TEMPLATE_DESIGNS_29[30];
    if (!design) throw new Error('Expected a template');
    const input = lowerThirdInputSchema.parse(design.template.input);
    const up: LowerThirdLayer = {
      id: 'lt-1',
      lines: [...input.lines],
      look: { ...input.look },
      where: input.where,
      animation: input.animation,
      shownAt: 1000,
    };
    const base = snapshot(up, null).state;
    const other = { path: ['layers', 'slide'], value: null };
    const message: EngineMessage = {
      kind: 'patch',
      version: 1,
      baseRev: 6,
      rev: 7,
      ops: [other, { path: ['layers', 'lowerThird'], value: up }],
      sentAt: 0,
    };
    const sent = engineForAlpha17Phone(message, base);
    if (sent.kind !== 'patch') throw new Error('Expected a patch');
    expect([sent.baseRev, sent.rev]).toEqual([6, 7]);
    expect(sent.ops[0]).toBe(other);
    expect(sent.ops[1]).toEqual({
      path: ['layers', 'lowerThird'],
      value: { ...up, animation: 'fade-steady', look: { ...up.look, style: 'box' } },
    });
  });
});

/** A template lower third, as the engine has it up. */
function templateLayer(index: number, overrides: Partial<LowerThirdLayer> = {}): LowerThirdLayer {
  const design = TEMPLATE_DESIGNS_29[index];
  if (!design) throw new Error('Expected a template');
  const input = lowerThirdInputSchema.parse(design.template.input);
  return {
    id: 'lt-1',
    lines: [...input.lines],
    look: { ...input.look },
    logo: { media: 'media-logo-1' },
    where: input.where,
    animation: input.animation,
    shownAt: 1000,
    ...overrides,
  };
}

/*
 * alpha.18 to alpha.28 pages (their hello says 'alpha.18') know alpha.18's backgrounds but none of alpha.29's
 * templates. Their styleDrawing returns nothing for a style it lacks, and their LowerThirdView then throws: the page
 * goes blank (independent review of 1676e1f8b, 15 Dec 2026). They are sent each template as the plain box and the
 * whole-box Fade, and everything else as it is.
 */
describe('engineForAlpha18Phone', () => {
  it('sends every alpha.29 template, up or going, as the whole-box Fade in a plain box, nothing else changed', () => {
    for (const [i, design] of TEMPLATE_DESIGNS_29.entries()) {
      const up = templateLayer(i, {
        outAnimation: TEMPLATE_DESIGNS_29[(i + 1) % 200]?.template.input.animation,
      });
      const message = snapshot(up, up);
      const before = structuredClone(message);
      const sent = engineForAlpha18Phone(message, message.state);
      if (sent.kind !== 'snapshot') throw new Error('Expected a snapshot');
      for (const shown of [sent.state.layers.lowerThird, sent.state.lowerThirdOff?.layer])
        expect(shown, design.id).toEqual({
          ...up,
          animation: 'fade-steady',
          outAnimation: 'fade-steady',
          look: { ...up.look, style: 'box' },
        });
      // The engine's own state and the message are never changed, not even inside.
      expect(message, design.id).toEqual(before);
    }
  });

  it('keeps what those pages know: backgrounds, choreographies, alpha.28’s two reviewed IDs and every other animation', () => {
    for (const id of [
      ...CHOREOGRAPHY_IDS,
      'design-lift',
      'slide-left-steady',
      'fade-steady',
      'letter-drop',
      'letter-rise',
    ]) {
      const message = snapshot(layer(id), layer(id));
      const sent = engineForAlpha18Phone(message, message.state);
      if (sent.kind !== 'snapshot') throw new Error('Expected a snapshot');
      // The very same lower thirds, up and going (the new handover field is all that is left out).
      expect(sent.state.layers.lowerThird, id).toBe(message.state.layers.lowerThird);
      expect(sent.state.lowerThirdOff, id).toBe(message.state.lowerThirdOff);
    }
  });

  it('sends every reviewed animation alpha.28 did not have, in or out, as the whole-box Fade (second review)', () => {
    const reviewed = reference.items.map((item) => item.id);
    expect(reviewed).toHaveLength(48);
    for (const id of reviewed.filter((x) => x !== 'letter-rise' && x !== 'letter-drop')) {
      const up = { ...layer(id), outAnimation: id };
      const message = snapshot(up, null);
      const sent = engineForAlpha18Phone(message, message.state);
      if (sent.kind !== 'snapshot') throw new Error('Expected a snapshot');
      expect(sent.state.layers.lowerThird, id).toEqual({
        ...up,
        animation: 'fade-steady',
        outAnimation: 'fade-steady',
      });
    }
  });

  it('maps a template style with a known animation, and a template animation out after a known one in, each alone', () => {
    const styled = templateLayer(5, { animation: 'slide-left-steady' });
    const outOnly = { ...layer('slide-left-steady'), outAnimation: templateLayer(7).animation };
    const message = snapshot(styled, outOnly);
    const sent = engineForAlpha18Phone(message, message.state);
    if (sent.kind !== 'snapshot') throw new Error('Expected a snapshot');
    expect(sent.state.layers.lowerThird).toEqual({ ...styled, look: { ...styled.look, style: 'box' } });
    expect(sent.state.lowerThirdOff?.layer).toEqual({ ...outOnly, outAnimation: 'fade-steady' });
  });

  it('sends a template going in a lowerThirdOff op the same way, and never the new handover field', () => {
    const going = templateLayer(12);
    const base = initialEngineState();
    const state: EngineState = { ...base, lowerThirdOff: { layer: going, at: 2000 } };
    const other = { path: ['layers', 'slide'], value: null };
    const message: EngineMessage = {
      kind: 'patch',
      version: 1,
      baseRev: 8,
      rev: 9,
      ops: [
        other,
        { path: ['lowerThirdOff'], value: state.lowerThirdOff },
        { path: ['lowerThirdTakeover'], value: null },
      ],
      sentAt: 0,
    };
    const before = structuredClone(message);
    const sent = engineForAlpha18Phone(message, state);
    if (sent.kind !== 'patch') throw new Error('Expected a patch');
    expect([sent.baseRev, sent.rev]).toEqual([8, 9]);
    expect(sent.ops).toHaveLength(2);
    expect(sent.ops[0]).toBe(other);
    expect(sent.ops[1]).toEqual({
      path: ['lowerThirdOff'],
      value: {
        layer: { ...going, animation: 'fade-steady', look: { ...going.look, style: 'box' } },
        at: 2000,
      },
    });
    expect(message).toEqual(before);
    // A snapshot with the handover field: never sent it either.
    const snap = {
      ...snapshot(null, null),
      state: { ...snapshot(null, null).state, lowerThirdTakeover: null },
    };
    const sentSnapshot = engineForAlpha18Phone(snap, snap.state);
    if (sentSnapshot.kind !== 'snapshot') throw new Error('Expected a snapshot');
    expect(Object.hasOwn(sentSnapshot.state, 'lowerThirdTakeover')).toBe(false);
  });
});

describe('engineForAlpha17Phone, an alpha.28 choreography going out', () => {
  it('sends it as its nearest design move, as it does one coming in (review of 1676e1f8b)', () => {
    for (const id of CHOREOGRAPHY_IDS) {
      const going = { ...layer('slide-left-steady'), outAnimation: id };
      const message = snapshot(going, null);
      const sent = engineForAlpha17Phone(message, message.state);
      if (sent.kind !== 'snapshot') throw new Error('Expected a snapshot');
      expect(sent.state.layers.lowerThird?.outAnimation, id).toBe(CHOREOGRAPHIES[id].nearest);
    }
  });
});
