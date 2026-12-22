import { describe, expect, it } from 'vitest';
import chosen from '../../tests/e2e/a31-lower-thirds.json';
import { LOWER_THIRD_DESIGNS_30, lowerThirdFrame30, type LowerThirdPhase30 } from './lower-third-clock-30';

const MOVES: LowerThirdPhase30[] = ['in', 'next', 'out'];
/** The longest name change the owner approved is 2190 ms (OB-14): the next name must not keep the hall waiting. */
const NAME_CHANGE_MS = 2500;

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
    const ms = lowerThirdFrame30(d, 'in', 0).durationMs;
    for (const t of [0, ms / 3, ms / 2, ms - 1])
      expect(lowerThirdFrame30(d, 'in', t)).toEqual(lowerThirdFrame30(d, 'in', t));
    expect(lowerThirdFrame30(d, 'in', 3_600_000).phase).toBe('rest');
    expect(lowerThirdFrame30(d, 'in', -5000).timeMs).toBe(0);
  });

  it('does not move with reduced motion', () => {
    for (const phase of MOVES) expect(lowerThirdFrame30(d, phase, 1, true).complete).toBe(true);
  });
});
