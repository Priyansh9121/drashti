import { describe, expect, it } from 'vitest';
import type { Movement } from '../../../shared/looks';
import { TRANSITION_KINDS, type TransitionKind } from '../../../shared/model';
import { drawnSlideTransition } from './catalogue-motion';

/**
 * What a slide layer draws for a transition asked of it, and for how long: SlideLayerView runs its fade for this `ms`
 * and shows the same value on itself (data-transition-ms), which flash-pixels times its held frames by (sc-orn12).
 */
const drawn = (
  requested: TransitionKind,
  requestedMs: number,
  movement: Movement,
  more: { native?: boolean; reduced?: boolean; kirtan?: boolean; fading?: boolean } = {},
) =>
  drawnSlideTransition({
    fading: more.fading ?? true,
    requested,
    requestedMs,
    native: more.native ?? false,
    kirtan: more.kirtan ?? false,
    policy: { movement, prefersReducedMotion: more.reduced ?? false },
  });

describe('the length a slide layer draws (and shows as data-transition-ms)', () => {
  it('an added kind the policy draws as a dissolve runs the 500 ms Fade, however long it was asked', () => {
    for (const ms of [100, 620, 4000]) {
      expect(drawn('whip-pan', ms, 'calm')).toEqual({ kind: 'dissolve', ms: 500 });
      expect(drawn('whip-pan', ms, 'bold', { reduced: true })).toEqual({ kind: 'dissolve', ms: 500 });
    }
  });

  it('an added kind drawn as itself runs as long as asked', () => {
    expect(drawn('whip-pan', 100, 'bold')).toEqual({ kind: 'whip-pan', ms: 100 });
  });

  it('a phase-2 kind runs between 300 and 1500 ms, on Calm (a standard one) and Bold', () => {
    for (const movement of ['calm', 'bold'] as const) {
      expect(drawn('cover-below', 100, movement)).toEqual({ kind: 'cover-below', ms: 300 });
      expect(drawn('cover-below', 900, movement)).toEqual({ kind: 'cover-below', ms: 900 });
      expect(drawn('cover-below', 10_000, movement)).toEqual({ kind: 'cover-below', ms: 1500 });
    }
  });

  it('a kind from before alpha.29 runs as asked; a deck’s own transition runs as the deck has it', () => {
    for (const movement of ['calm', 'bold'] as const) {
      expect(drawn('dissolve', 100, movement)).toEqual({ kind: 'dissolve', ms: 100 });
      expect(drawn('cover-below', 100, movement, { native: true })).toEqual({ kind: 'cover-below', ms: 100 });
    }
  });

  it('word by word on a kirtan is drawn line by line, at its own length', () => {
    expect(drawn('words', 800, 'bold', { kirtan: true })).toEqual({ kind: 'line-cascade', ms: 800 });
    expect(drawn('words', 800, 'bold')).toEqual({ kind: 'words', ms: 800 });
  });

  it("Calm: a kirtan's word by word fades whole, as Line cascade and Word rise do (the final Calm policy)", () => {
    expect(drawn('words', 800, 'calm', { kirtan: true })).toEqual({ kind: 'dissolve', ms: 800 });
    expect(drawn('words', 800, 'calm')).toEqual({ kind: 'words', ms: 800 });
  });

  it('Calm draws no transition as Focus pull, on a kirtan or not (alpha.29: a Calm Look draws Pro and Max as Fade)', () => {
    const pulled = TRANSITION_KINDS.flatMap((kind) =>
      [false, true]
        .filter((kirtan) => drawn(kind, 800, 'calm', { kirtan }).kind === 'focus-pull')
        .map((kirtan) => `${kind}${kirtan ? ' (a kirtan)' : ''}`),
    );
    expect(pulled).toEqual([]);
  });

  it('with no transition running, the kind asked, never resolved', () => {
    expect(drawn('whip-pan', 100, 'calm', { fading: false }).kind).toBe('whip-pan');
  });
});
