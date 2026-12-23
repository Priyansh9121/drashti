import { isBigMoment30 } from '../../../shared/big-moments30';
import { describe, expect, it } from 'vitest';
import {
  PHASE2_PACES,
  PHASE2_TRANSITIONS,
  PHASE2_WORDS_READABLE_MS,
  phase2TransitionPace,
  type Phase2TransitionKind,
} from '../../../shared/phase2-transition-registry';
import { HELD_FADES31 } from '../../../shared/transition-registry';
import { isTransitionRework } from '../../../shared/transition-reworks-29';
import { resolveTransitionDuration, resolveTransitionKind } from './catalogue-motion';
import { curvedEdge31 } from './curved-reveal31';
import { phase2PlainWordClock, phase2UnitFrame, transitionPhase2Frame } from './transitions-phase2';

/*
 * Quick, Steady and Slow over the word clock (scope rows 6 and 23; the lead's ruling: the transition word clock
 * stays fitted to 600 ms). A pace changes how long the pictures and the decoration take, never when the words can be
 * read: by 600 ms at every pace and any length. By the lead's 16 Dec ruling that holds at Steady for the three text-led
 * kinds too, which settled at 660–720 ms. Wherever 60 % of the length is already by 600 ms a kind draws as before, and
 * Reduced motion still fades (Calm too, until alpha.31).
 */

const size = { width: 1920, height: 1080 };
const SHADER = new Set<string>(
  PHASE2_TRANSITIONS.filter((item) => 'shader' in item).map((item) => item.kind),
);
const plain = PHASE2_TRANSITIONS.filter(
  (item) => !SHADER.has(item.kind) && !isTransitionRework(item.kind) && !('nativeEffect' in item),
);
/** The text-led three whose reviewed Steady (1100 or 1200 ms) settled after 600 ms, at 60 % of it, until 16 Dec. */
const TEXT_LED: readonly Phase2TransitionKind[] = ['letters-rise', 'typewriter', 'verse-by-verse'];
/** The longest length whose 60 % is 600 ms: a plain kind's clock at it is the 60 % clock every kind had before. */
const UNSTRETCHED_MS = 1000;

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
  // A slide that carries its words up with it (Curved reveal): the edge is past them, and they are within 1 % of a
  // slide of where they stay.
  const edge = frame.sheet
    ? curvedEdge31(frame.sheet.rise, size.width / size.height)
    : { side: 1, middle: 1 };
  return words && units && edge.side >= 0.9 && edge.middle >= 0.98;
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
      for (const pace of PHASE2_PACES) {
        const durationMs = phase2TransitionPace(kind, pace);
        expect(readableMs(kind, durationMs), `${kind} ${pace}`).toBeLessThanOrEqual(PHASE2_WORDS_READABLE_MS);
      }
    },
  );

  it('holds for any length typed, up to the 1500 ms the output allows', () => {
    for (const item of PHASE2_TRANSITIONS) {
      for (const durationMs of [300, 999, 1000, 1001, 1100, 1200, 1250, 1499, 1500]) {
        const at = Math.min(1, PHASE2_WORDS_READABLE_MS / durationMs);
        expect(settled(item.kind, at, durationMs), `${item.kind} ${String(durationMs)} ms`).toBe(true);
      }
    }
  });

  it('fits Letters rise, Typewriter and Verse by verse to 600 ms at Steady, where 60 % of it was later', () => {
    for (const kind of TEXT_LED) {
      const steady = phase2TransitionPace(kind, 'steady');
      expect(0.6 * steady, kind).toBeGreaterThan(PHASE2_WORDS_READABLE_MS);
      expect(readableMs(kind, steady), kind).toBeLessThanOrEqual(PHASE2_WORDS_READABLE_MS);
      // Not yet settled 20 ms before: the units still arrive in order, only sooner.
      expect(readableMs(kind, steady), kind).toBeGreaterThan(PHASE2_WORDS_READABLE_MS - 20);
      expect(settled(kind, (PHASE2_WORDS_READABLE_MS - 20) / steady, steady), kind).toBe(false);
    }
    const late = PHASE2_TRANSITIONS.filter(
      (item) => readableMs(item.kind, item.durationMs) > PHASE2_WORDS_READABLE_MS,
    );
    expect(late).toEqual([]);
  });
});

describe('Steady is the reviewed frame; Quick, Reduced motion and Calm draw as before', () => {
  const grid = [0, 0.05, 0.13, 0.21, 0.3, 0.37, 0.45, 0.5, 0.55, 0.59, 0.6, 0.61, 0.75, 0.9, 1];

  it.each(PHASE2_TRANSITIONS.map((item) => item.kind))('%s at Steady is its reviewed frame', (kind) => {
    const steady = phase2TransitionPace(kind, 'steady');
    for (const p of grid)
      expect(transitionPhase2Frame(kind, p, size, steady)).toEqual(transitionPhase2Frame(kind, p, size));
  });

  it.each(plain.map((item) => item.kind))(
    '%s draws on its 60 %% clock, as before, at each pace whose 60 %% is by 600 ms',
    (kind) => {
      const kept = PHASE2_PACES.filter(
        (pace) => 0.6 * phase2TransitionPace(kind, pace) <= PHASE2_WORDS_READABLE_MS,
      );
      expect(kept).toContain('quick');
      expect(kept.includes('steady')).toBe(!TEXT_LED.includes(kind));
      for (const pace of kept) {
        const durationMs = phase2TransitionPace(kind, pace);
        for (const p of grid) {
          expect(transitionPhase2Frame(kind, p, size, durationMs)).toEqual(
            transitionPhase2Frame(kind, p, size, UNSTRETCHED_MS),
          );
          for (const index of [0, 5, 11])
            expect(phase2UnitFrame(kind, 'in', p, index, 12, size, durationMs)).toEqual(
              phase2UnitFrame(kind, 'in', p, index, 12, size, UNSTRETCHED_MS),
            );
        }
      }
    },
  );

  it('stretches a plain kind’s word clock only past the length whose 60 % is 600 ms', () => {
    expect(phase2PlainWordClock('clock-wipe', 0.3, 900)).toBe(0.5);
    expect(phase2PlainWordClock('clock-wipe', 0.3, 1000)).toBe(0.5);
    expect(phase2PlainWordClock('clock-wipe', 0.3, 1440)).toBeCloseTo(0.72, 12);
    expect(phase2PlainWordClock('clock-wipe', 600 / 1440, 1440)).toBe(1);
    expect(phase2PlainWordClock('typewriter', 0.3, 720)).toBe(0.5);
    expect(phase2PlainWordClock('typewriter', 0.3, 1200)).toBeCloseTo(0.6, 12);
    expect(phase2PlainWordClock('typewriter', 0.5, 1200)).toBe(1);
    expect(phase2PlainWordClock('typewriter', 600 / 1500, 1500)).toBe(1);
    expect(phase2PlainWordClock('letters-rise', 600 / 1100, 1100)).toBe(1);
    // Without a length, a kind's reviewed (Steady) one, as the WebGL clock does.
    expect(phase2PlainWordClock('clock-wipe', 0.3)).toBe(0.5);
    expect(phase2PlainWordClock('typewriter', 0.3)).toBeCloseTo(0.6, 12);
    expect(phase2PlainWordClock('verse-by-verse', 0.3)).toBeCloseTo(0.55, 12);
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

  it.each(PHASE2_TRANSITIONS.map((item) => item.kind))(
    '%s: Calm keeps a chosen kind at its pace, but fades one that is held in 500 ms (alpha.31)',
    (kind) => {
      const plays = !HELD_FADES31.includes(kind);
      for (const pace of PHASE2_PACES) {
        const durationMs = phase2TransitionPace(kind, pace);
        const resolved = resolveTransitionKind(kind, { movement: 'calm', gpuAvailable: true });
        expect(resolved).toBe(plays ? kind : 'dissolve');
        expect(resolveTransitionDuration(kind, resolved, durationMs)).toBe(plays ? durationMs : 500);
      }
    },
  );
});
