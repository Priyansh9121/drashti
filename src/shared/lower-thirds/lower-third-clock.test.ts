import { beforeAll, describe, expect, it, vi } from 'vitest';
import chosen from '../../../tests/e2e/every-colour/a31-lower-thirds.json';
import type * as Clock from './lifecycle/lower-third-clock';
import {
  LOWER_THIRD_DESIGNS_30,
  lowerThirdFrame30,
  type LowerThirdPhase30,
} from './lifecycle/lower-third-clock';

const MOVES: LowerThirdPhase30[] = ['in', 'next', 'out'];
/** The longest name change the owner approved is 2190 ms (OB-14): the next name must not keep the hall waiting. */
const NAME_CHANGE_MS = 2500;

/** Another screen: a window of its own, with its own copy of the clock, that has drawn nothing yet. */
let another: typeof Clock;
beforeAll(async () => {
  vi.resetModules();
  another = await import('./lifecycle/lower-third-clock');
});

describe('the owner’s 94 lower thirds', () => {
  it('are the ones chosen on 20 Dec 2026, by id and name, in order', () => {
    expect(LOWER_THIRD_DESIGNS_30.map((d) => [d.id, d.name])).toEqual(chosen.map((d) => [d.id, d.name]));
  });
});

describe.each(LOWER_THIRD_DESIGNS_30.map((d) => [`${d.id} ${d.name}`, d] as const))('%s', (_, d) => {
  it('takes the times the owner approved, and changes name in under 2.5 s', () => {
    const approved = chosen.find((c) => c.id === d.id);
    const ms = (phase: LowerThirdPhase30) => lowerThirdFrame30(d, phase, 0).durationMs;
    expect(ms('in')).toBe(approved?.inMs);
    if (approved?.outMs) expect(ms('out')).toBe(approved.outMs);
    if (approved?.nextMs) expect(ms('next')).toBe(approved.nextMs);
    expect(ms('next')).toBeGreaterThan(0);
    expect(ms('next')).toBeLessThanOrEqual(NAME_CHANGE_MS);
    expect(ms('out')).toBeGreaterThan(0);
    expect(ms('out')).toBeLessThanOrEqual(ms('in'));
  });

  it('only ever moves forward, and ends where it rests', () => {
    for (const phase of MOVES) {
      const ms = lowerThirdFrame30(d, phase, 0).durationMs;
      let last = -1;
      for (let t = 0; t < ms; t += 1000 / 60) {
        const f = lowerThirdFrame30(d, phase, t);
        expect(f.phase).toBe(phase);
        expect(f.progress).toBeGreaterThan(last);
        last = f.progress;
      }
      const end = lowerThirdFrame30(d, phase, ms);
      expect(end.complete).toBe(true);
      expect(end.phase).toBe(phase === 'out' ? 'out' : 'rest');
    }
  });

  it('is the same moment on every screen, however late a screen joins', () => {
    expect(another.lowerThirdFrame30, 'a copy of its own').not.toBe(lowerThirdFrame30);
    for (const phase of MOVES) {
      const ms = lowerThirdFrame30(d, phase, 0).durationMs;
      for (const t of [ms / 3, ms / 2, ms - 1]) {
        // One screen has drawn every frame since the start; the other joins now, and this is the first it draws.
        for (let s = 0; s < t; s += 1000 / 60) lowerThirdFrame30(d, phase, s);
        const now = lowerThirdFrame30(d, phase, t);
        expect(another.lowerThirdFrame30(d, phase, t), `${phase} at ${String(t)} ms`).toEqual(now);
        expect(now.timeMs, 'the time since the start, whoever asks').toBe(t);
        expect(now.progress).toBeCloseTo(t / ms, 9);
      }
    }
    expect(lowerThirdFrame30(d, 'in', 3_600_000).phase).toBe('rest');
    expect(lowerThirdFrame30(d, 'in', -5000).timeMs).toBe(0);
  });

  it('does not move with reduced motion', () => {
    for (const phase of MOVES) expect(lowerThirdFrame30(d, phase, 1, true).complete).toBe(true);
  });
});
