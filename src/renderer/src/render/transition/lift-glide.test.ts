import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type EngineState, initialEngineState, type LowerThirdLayer } from '../../../../shared/engine/state';
import { DEFAULT_LIVE_GROUP_LOOK } from '../../../../shared/controls/looks';
import { DEFAULT_LOWER_THIRD_LOOK, NEW_LOWER_THIRD } from '../../../../shared/lower-thirds/lower-thirds';
import { MESSAGE_BAND } from '../../../../shared/screens/safe-areas';
import { holdClock } from '../timer/clock';
import {
  LIFT_GLIDE_MS,
  liftGlideFor,
  liftGlideHeight,
  liftGlideOffset,
  liftGlideTransform,
} from './lift-glide';
import { Scene } from '../Scene';

/*
 * alpha.27 (ui-output12): a lower third on air moves up out of the way of the standard messages' band in a quarter of
 * a second as the band comes in, by the engine's clock, where it jumped before; laid out at its place from the start,
 * only a transform moving. None under Black-out, or for one that went up after the band. Reduced motion on the show
 * computer never touches it, as it touches no motion on the audience screens (docs/design.md, section 40).
 */

const CANVAS = { width: 1920, height: 1080 };
const OWN = 86.4; // 8% of 1080: the standard lower third's own height.
const LIFT = Math.round(CANVAS.height * MESSAGE_BAND) + Math.round(CANVAS.height * 0.02);
const THIRD_UP = 1_000;
const BAND_UP = 5_000;

function up({ thirdAt = THIRD_UP, blackout = false } = {}): EngineState {
  const state = initialEngineState();
  const lowerThird: LowerThirdLayer = {
    ...NEW_LOWER_THIRD,
    id: 'lt1',
    lines: ['Placeholder name', 'Placeholder title', ''],
    look: { ...DEFAULT_LOWER_THIRD_LOOK, bottom: 8 },
    shownAt: thirdAt,
  };
  return {
    ...state,
    blackout,
    layers: {
      ...state.layers,
      lowerThird,
      messages: [{ id: 'm1', text: 'Placeholder message', shownAt: BAND_UP }],
    },
  };
}

/** The lower third's place as drawn at `now` by the engine's clock: its bottom and its transform. */
function drawnAt(state: EngineState, now: number): { bottom: number; transform: string | null } {
  holdClock(now);
  const html = renderToStaticMarkup(
    createElement(Scene, { state, canvas: CANVAS, scaling: 'fit', look: DEFAULT_LIVE_GROUP_LOOK }),
  );
  const from = html.indexOf('data-testid="lower-third-layer"');
  expect(from, 'the lower third drawn').toBeGreaterThanOrEqual(0);
  const tag = html.slice(from, html.indexOf('>', from));
  return {
    bottom: Number(/bottom:([\d.]+)px/.exec(tag)?.[1]),
    transform: /transform:([^;"]+)/.exec(tag)?.[1] ?? null,
  };
}

afterEach(() => {
  holdClock(null);
  vi.unstubAllGlobals();
});

describe('a lower third on air as the standard messages’ band comes in', () => {
  it('is laid out at its place at once and moves up to it from its own height in a quarter of a second', () => {
    expect(drawnAt(up(), BAND_UP)).toEqual({
      bottom: LIFT,
      transform: `translateY(${String(Math.round((LIFT - OWN) * 100) / 100)}px)`,
    });
    const half = drawnAt(up(), BAND_UP + LIFT_GLIDE_MS / 2);
    expect(half.bottom).toBe(LIFT);
    const offset = Number(/translateY\(([\d.]+)px\)/.exec(half.transform ?? '')?.[1]);
    expect(offset).toBeGreaterThan(0);
    expect(offset).toBeLessThan(LIFT - OWN);
  });

  it('ends at its place, just above the band, with nothing left moved', () => {
    expect(drawnAt(up(), BAND_UP + LIFT_GLIDE_MS)).toEqual({ bottom: LIFT, transform: null });
    expect(drawnAt(up(), BAND_UP + 60_000)).toEqual({ bottom: LIFT, transform: null });
  });

  it('moves with reduced motion on the show computer too: the audience screens’ motion is the show’s own', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(prefers-reduced-motion: reduce)',
    }));
    expect(drawnAt(up(), BAND_UP)).toEqual({
      bottom: LIFT,
      transform: `translateY(${String(Math.round((LIFT - OWN) * 100) / 100)}px)`,
    });
    expect(drawnAt(up(), BAND_UP + LIFT_GLIDE_MS)).toEqual({ bottom: LIFT, transform: null });
  });

  it('does not move under Black-out, nor when it went up after the band (it comes in at its place)', () => {
    expect(drawnAt(up({ blackout: true }), BAND_UP)).toEqual({ bottom: LIFT, transform: null });
    expect(drawnAt(up({ thirdAt: BAND_UP + 10 }), BAND_UP + 20)).toEqual({ bottom: LIFT, transform: null });
  });

  it('moves only when the band reaches higher than its own height, and from when the band went up', () => {
    const at = { own: 86.4, bottom: 137, bandSince: 5_000, shownAt: 1_000 };
    expect(liftGlideFor(at)).toEqual({ distance: 137 - 86.4, start: 5_000 });
    expect(liftGlideFor({ ...at, bottom: 86.4 })).toBeNull();
    expect(liftGlideFor({ ...at, bandSince: undefined })).toBeNull();
    expect(liftGlideFor({ ...at, shownAt: 5_000 })).toBeNull();
    const glide = { distance: 50, start: 5_000 };
    expect(liftGlideOffset(glide, 5_000)).toBe(50);
    expect(liftGlideOffset(glide, 5_000 + LIFT_GLIDE_MS)).toBe(0);
    expect(liftGlideOffset(null, 5_000)).toBe(0);
  });
});

describe('a lower third on air as the standard messages’ band goes', () => {
  const at = { own: 86.4, bottom: 86.4, bandSince: undefined, shownAt: 1_000 };
  const down = { off: 9_000, from: 137 };

  it('moves back down from where the band had it, from when the band went, in a quarter of a second', () => {
    expect(liftGlideFor({ ...at, down })).toEqual({ distance: 86.4 - 137, start: 9_000 });
    const glide = { distance: 86.4 - 137, start: 9_000 };
    expect(liftGlideOffset(glide, 9_000)).toBeCloseTo(86.4 - 137, 9);
    const half = liftGlideOffset(glide, 9_000 + LIFT_GLIDE_MS / 2);
    expect(half).toBeLessThan(0);
    expect(half).toBeGreaterThan(86.4 - 137);
    expect(liftGlideOffset(glide, 9_000 + LIFT_GLIDE_MS)).toBe(0);
    // Drawn above its place, moving down to it.
    expect(liftGlideTransform(86.4 - 137)).toBe('translateY(-50.6px)');
    expect(liftGlideTransform(-0.001)).toBe('');
  });

  it('does not move for one up after the band went, nor from where it already is, nor with no band gone', () => {
    expect(liftGlideFor({ ...at, shownAt: 9_000, down })).toBeNull();
    expect(liftGlideFor({ ...at, down: { off: 9_000, from: 86.4 } })).toBeNull();
    expect(liftGlideFor({ ...at, down: null })).toBeNull();
    expect(liftGlideFor(at)).toBeNull();
  });

  it('moves up, not down, while a band is up again', () => {
    expect(liftGlideFor({ ...at, bottom: 137, bandSince: 12_000, down })).toEqual({
      distance: 137 - 86.4,
      start: 12_000,
    });
  });
});

describe('a lower third still moving as the band comes back or goes again (alpha.27, A wave)', () => {
  const at = { own: 86.4, shownAt: 1_000 };
  const down = { off: 9_000, from: 137 };
  const downGlide = { distance: 86.4 - 137, start: 9_000 };
  const upGlide = { distance: 137 - 86.4, start: 5_000 };

  it('moves up from where it is drawn when the band comes back before it is down, not from its own height', () => {
    const back = 9_000 + 100;
    // On its way down: above its own height then.
    const drawn = liftGlideHeight(86.4, downGlide, back);
    expect(drawn).toBeGreaterThan(86.4);
    expect(drawn).toBeLessThan(137);
    const glide = liftGlideFor({ ...at, bottom: 137, bandSince: back, down });
    expect(glide?.start).toBe(back);
    // Its first frame where the last one had it, no jump down first; at its place a quarter of a second later.
    expect(liftGlideHeight(137, glide, back)).toBeCloseTo(drawn, 9);
    expect(liftGlideOffset(glide, back + LIFT_GLIDE_MS)).toBe(0);
    // A band back once it is down: from its own height, as before.
    expect(liftGlideFor({ ...at, bottom: 137, bandSince: 9_000 + LIFT_GLIDE_MS, down })).toEqual({
      distance: 137 - 86.4,
      start: 9_000 + LIFT_GLIDE_MS,
    });
  });

  it('moves down from where it is drawn when the band goes before it is up, not from where the band had it', () => {
    const off = 5_000 + 100;
    // On its way up: below where the band had it then.
    const drawn = liftGlideHeight(137, upGlide, off);
    expect(drawn).toBeGreaterThan(86.4);
    expect(drawn).toBeLessThan(137);
    expect(drawn).toBeCloseTo(137 - liftGlideOffset(upGlide, off), 9);
    const glide = liftGlideFor({ ...at, bottom: 86.4, bandSince: undefined, down: { off, from: drawn } });
    expect(liftGlideHeight(86.4, glide, off)).toBeCloseTo(drawn, 9);
    // Gone as it came: drawn at its own height, so nothing to move.
    expect(liftGlideHeight(137, upGlide, 5_000)).toBeCloseTo(86.4, 9);
    // Once up, or with no move: where it is laid out.
    expect(liftGlideHeight(137, upGlide, 5_000 + LIFT_GLIDE_MS)).toBe(137);
    expect(liftGlideHeight(137, null, 5_100)).toBe(137);
  });
});
