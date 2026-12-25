import { describe, expect, it } from 'vitest';
import type { Movement } from '../../../../shared/controls/looks';
import { TRANSITION_KINDS, type TransitionKind } from '../../../../shared/slides/model';
import {
  drawnSlideTransition,
  effectFailed,
  type EffectFailures,
  failedKindsAt,
  resolveTransitionKind,
} from './catalogue-motion';
import { BIG_MOMENTS_30 } from '../../../../shared/wallpapers/big-moments';
import effects from './TransitionShaderEffects.tsx?raw';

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
      expect(drawn('crash-zoom', ms, 'calm', { reduced: true })).toEqual({ kind: 'dissolve', ms: 500 });
      expect(drawn('whip-pan', ms, 'calm', { reduced: true })).toEqual({ kind: 'dissolve', ms: 500 });
      expect(drawn('whip-pan', ms, 'bold', { reduced: true })).toEqual({ kind: 'dissolve', ms: 500 });
    }
  });

  it('an added kind drawn as itself runs as long as asked', () => {
    expect(drawn('whip-pan', 100, 'bold')).toEqual({ kind: 'whip-pan', ms: 100 });
  });

  it('chosen on a Calm screen, it runs as long as asked, but between 300 and 1100 ms (alpha.31)', () => {
    for (const [asked, ms] of [
      [100, 300],
      [620, 620],
      [4000, 1100],
    ] as const)
      expect(drawn('whip-pan', asked, 'calm')).toEqual({ kind: 'whip-pan', ms });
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

  it("Calm: a kirtan's word by word comes line by line, as Word rise does there (alpha.31: a chosen change plays)", () => {
    expect(drawn('words', 800, 'calm', { kirtan: true })).toEqual({ kind: 'line-cascade', ms: 800 });
    expect(drawn('word-rise', 800, 'calm', { kirtan: true })).toEqual({ kind: 'line-cascade', ms: 800 });
    expect(drawn('words', 800, 'calm')).toEqual({ kind: 'words', ms: 800 });
  });

  it('Calm draws no transition as Focus pull but itself, and Refrain hold where no refrain is shared', () => {
    const pulled = TRANSITION_KINDS.flatMap((kind) =>
      [false, true]
        .filter((kirtan) => drawn(kind, 800, 'calm', { kirtan }).kind === 'focus-pull')
        .map((kirtan) => `${kind}${kirtan ? ' (a kirtan)' : ''}`),
    );
    expect(pulled).toEqual([
      'focus-pull',
      'focus-pull (a kirtan)',
      'refrain-hold',
      'refrain-hold (a kirtan)',
    ]);
  });

  it('with no transition running, the kind asked, never resolved', () => {
    expect(drawn('whip-pan', 100, 'calm', { fading: false }).kind).toBe('whip-pan');
  });
});

describe('a change whose drawing failed', () => {
  const none: EffectFailures = { gpu: false, kinds: [] };
  const drawnAt = (failures: EffectFailures, key: string) =>
    BIG_MOMENTS_30.map(({ kind }) => kind).filter(
      (kind) =>
        resolveTransitionKind(kind, {
          movement: 'calm',
          gpuAvailable: !failures.gpu,
          failedKinds: failedKindsAt(failures, key),
        }) === kind,
    );
  const all = BIG_MOMENTS_30.map(({ kind }) => kind);

  it('is a Fade on the slide whose picture could not be taken (a video), and itself again on the next', () => {
    const failures = effectFailed(none, 'whirlwind', 'slide', 'video@1');
    expect(drawnAt(failures, 'video@1')).toEqual(all.filter((kind) => kind !== 'whirlwind'));
    expect(drawnAt(failures, 'plain@2')).toEqual(all);
    // Each slide with a video in turn, and each change.
    const next = effectFailed(failures, 'gold-dust', 'slide', 'video@3');
    expect(drawnAt(next, 'video@3')).toEqual(all.filter((kind) => kind !== 'gold-dust'));
    expect(drawnAt(next, 'video@1')).toEqual(all);
  });

  it('is alone in it when the chip refuses Whirlwind: the others need no WebGL2', () => {
    const failures = effectFailed(none, 'whirlwind', 'kind', 'a@1');
    expect(drawnAt(failures, 'b@2')).toEqual(all.filter((kind) => kind !== 'whirlwind'));
    expect(effectFailed(failures, 'whirlwind', 'kind', 'c@3').kinds).toEqual(['whirlwind']);
    expect(effects).toMatch(
      /onFailure\(\s*kind,\s*shader === 'whirlwind' \|\| shader === 'universes' \|\| isHallMove\(shader\)\s*\? 'kind'\s*: 'chip',?\s*\)/u,
    );
    expect(effects).toContain("onFailure(kind, 'slide')");
  });

  it('takes every chip-drawn change with it when the chip itself has gone', () => {
    expect(drawnAt(effectFailed(none, 'gl-ripple', 'chip', 'a@1'), 'b@2')).toEqual([]);
  });
});
