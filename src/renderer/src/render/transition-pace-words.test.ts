import { describe, expect, it } from 'vitest';
import {
  PHASE2_PACES,
  PHASE2_TRANSITIONS,
  PHASE2_WORDS_READABLE_MS,
  phase2TransitionPace,
} from '../../../shared/phase2-transition-registry';
import { isTransitionRework } from '../../../shared/transition-reworks-29';
import { resolveTransitionDuration, resolveTransitionKind } from './catalogue-motion';
import { phase2PlainWordClock, phase2UnitFrame, transitionPhase2Frame } from './transitions-phase2';

/*
 * Quick, Steady and Slow over the word clock (scope rows 6 and 23; the lead's ruling: the transition word clock
 * stays fitted to 600 ms). A pace changes how long the pictures and the decoration take, never when the words can be
 * read: by 600 ms at every pace, or for the three text-led kinds whose reviewed Steady already settles later, never
 * later than at Steady. Steady and Quick draw exactly as before, and Reduced motion and Calm still fade.
 */

const size = { width: 1920, height: 1080 };
const SHADER = new Set<string>(
  PHASE2_TRANSITIONS.filter((item) => 'shader' in item).map((item) => item.kind),
);
const plain = PHASE2_TRANSITIONS.filter((item) => !SHADER.has(item.kind) && !isTransitionRework(item.kind));
/** The text-led three whose reviewed Steady settles after 600 ms (60 % of 1100 or 1200 ms). */
const LATE_AT_STEADY = ['letters-rise', 'typewriter', 'verse-by-verse'];

/** Whether the incoming words are settled at `progress` of a transition taking `durationMs`. */
function settled(kind: string, progress: number, durationMs: number): boolean {
  const frame = transitionPhase2Frame(kind, progress, size, durationMs);
  if (!frame) return false;
  if (isTransitionRework(kind))
    return frame.words.in.opacity === 1 && (frame.rework?.wordProgress ?? 0) >= 0.5;
  if (SHADER.has(kind)) return frame.gpuProgress === 1 && frame.words.in.opacity === 1;
  const words =
    frame.words.in.opacity === 1 &&
    frame.words.in.transform === '' &&
    frame.words.in.clip === '' &&
    (frame.words.in.mask ?? '') === '' &&
    frame.words.out.opacity === 0;
  const units = [1, 4, 200].every((count) =>
    [0, count - 1].every((index) => {
      const unit = phase2UnitFrame(kind, 'in', progress, index, count, size, durationMs);
      return unit.opacity === 1 && unit.transform === '' && unit.clip === '';
    }),
  );
  return words && units;
}

const readable = new Map<string, number>();
/** When (ms) a kind's words are first settled at a length, to the millisecond: a 10 ms walk, then back by 1 ms. */
function readableMs(kind: string, durationMs: number): number {
  const key = `${kind}@${String(durationMs)}`;
  const known = readable.get(key);
  if (known !== undefined) return known;
  let ms = 0;
  while (ms < durationMs && !settled(kind, ms / durationMs, durationMs)) ms += 10;
  ms = Math.min(ms, durationMs);
  while (ms > 0 && settled(kind, (ms - 1) / durationMs, durationMs)) ms--;
  const at = settled(kind, ms / durationMs, durationMs) ? ms : Number.POSITIVE_INFINITY;
  readable.set(key, at);
  return at;
}

describe('a pace never makes a transition’s words readable later than 600 ms', () => {
  it.each(PHASE2_TRANSITIONS.map((item) => item.kind))(
    '%s: readable by 600 ms at Quick, Steady and Slow',
    (kind) => {
      const steady = readableMs(kind, phase2TransitionPace(kind, 'steady'));
      for (const pace of PHASE2_PACES) {
        const durationMs = phase2TransitionPace(kind, pace);
        const at = readableMs(kind, durationMs);
        if (LATE_AT_STEADY.includes(kind)) expect(at, `${kind} ${pace}`).toBeLessThanOrEqual(steady);
        else expect(at, `${kind} ${pace}`).toBeLessThanOrEqual(PHASE2_WORDS_READABLE_MS);
      }
    },
  );

  it('holds for any length typed, up to the 1500 ms the output allows', () => {
    for (const item of PHASE2_TRANSITIONS) {
      const limit = LATE_AT_STEADY.includes(item.kind) ? 0.6 * item.durationMs : PHASE2_WORDS_READABLE_MS;
      for (const durationMs of [300, 999, 1000, 1001, 1250, 1499, 1500]) {
        const at = Math.min(1, limit / durationMs);
        expect(settled(item.kind, at, durationMs), `${item.kind} ${String(durationMs)} ms`).toBe(true);
      }
    }
  });

  it('names the three that settle after 600 ms at Steady, as reviewed: no other kind does', () => {
    const late = PHASE2_TRANSITIONS.filter(
      (item) => readableMs(item.kind, item.durationMs) > PHASE2_WORDS_READABLE_MS,
    ).map((item) => item.kind);
    expect(late).toEqual(LATE_AT_STEADY);
  });
});

describe('Steady, Quick, Reduced motion and Calm draw as before', () => {
  const grid = [0, 0.05, 0.13, 0.21, 0.3, 0.37, 0.45, 0.5, 0.55, 0.59, 0.6, 0.61, 0.75, 0.9, 1];

  it.each(PHASE2_TRANSITIONS.map((item) => item.kind))('%s at Steady is its reviewed frame', (kind) => {
    const steady = phase2TransitionPace(kind, 'steady');
    for (const p of grid)
      expect(transitionPhase2Frame(kind, p, size, steady)).toEqual(transitionPhase2Frame(kind, p, size));
  });

  it.each(plain.map((item) => item.kind))('%s at Quick and Steady ignores its length, as it did', (kind) => {
    for (const pace of ['quick', 'steady'] as const) {
      const durationMs = phase2TransitionPace(kind, pace);
      for (const p of grid) {
        expect(transitionPhase2Frame(kind, p, size, durationMs)).toEqual(
          transitionPhase2Frame(kind, p, size),
        );
        for (const index of [0, 5, 11])
          expect(phase2UnitFrame(kind, 'in', p, index, 12, size, durationMs)).toEqual(
            phase2UnitFrame(kind, 'in', p, index, 12, size),
          );
      }
    }
  });

  it('stretches a plain kind’s word clock only past the length whose 60 % is 600 ms or its Steady', () => {
    expect(phase2PlainWordClock('clock-wipe', 0.3, 900)).toBe(0.5);
    expect(phase2PlainWordClock('clock-wipe', 0.3, 1000)).toBe(0.5);
    expect(phase2PlainWordClock('clock-wipe', 0.3, 1440)).toBeCloseTo(0.72, 12);
    expect(phase2PlainWordClock('clock-wipe', 600 / 1440, 1440)).toBe(1);
    expect(phase2PlainWordClock('typewriter', 0.3, 1200)).toBe(0.5);
    expect(phase2PlainWordClock('typewriter', 720 / 1500, 1500)).toBe(1);
    expect(phase2PlainWordClock('clock-wipe', 0.3)).toBe(0.5);
    expect(phase2PlainWordClock('clock-wipe', Number.NaN, 1440)).toBe(0);
    expect(phase2PlainWordClock('clock-wipe', 2, 1440)).toBe(1);
    expect(phase2PlainWordClock('dissolve', 0.3, 1440)).toBe(0.5);
  });

  it.each(PHASE2_TRANSITIONS.map((item) => item.kind))(
    '%s: Reduced motion fades in 500 ms at every pace',
    (kind) => {
      for (const pace of PHASE2_PACES) {
        const resolved = resolveTransitionKind(kind, { movement: 'bold', prefersReducedMotion: true });
        expect(resolved).toBe('dissolve');
        expect(resolveTransitionDuration(kind, resolved, phase2TransitionPace(kind, pace))).toBe(500);
      }
    },
  );

  it.each(PHASE2_TRANSITIONS.map((item) => [item.kind, item.tier] as const))(
    '%s (%s): Calm keeps a Standard kind at its pace and fades the rest in 500 ms',
    (kind, tier) => {
      for (const pace of PHASE2_PACES) {
        const durationMs = phase2TransitionPace(kind, pace);
        const resolved = resolveTransitionKind(kind, { movement: 'calm', gpuAvailable: true });
        expect(resolved).toBe(tier === 'standard' ? kind : 'dissolve');
        expect(resolveTransitionDuration(kind, resolved, durationMs)).toBe(
          tier === 'standard' ? durationMs : 500,
        );
      }
    },
  );
});
