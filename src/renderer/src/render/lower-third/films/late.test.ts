import { describe, expect, it } from 'vitest';
import { LOWER_THIRD_DESIGNS_30 } from '../../../../../shared/lower-thirds/lifecycle/lower-third-clock';
import { type Coming, comingAfter, LATE_MS, momentOf } from './late';

/** How it comes, its drawing ready so long after its press, asked every 16 ms from the first one on. */
function comes(readyAt: number, first = 8): Coming | null {
  let how: Coming | null = null;
  for (let at = first; at < 1500; at += 16) how = comingAfter(how, how !== 'plain' && at < readyAt, at);
  return how;
}

describe('a lower third whose drawing is not ready as it is shown', () => {
  it('comes in time, late or plainly, and stays with that', () => {
    expect(comes(0)).toBe('in time');
    expect(comes(9)).toBe('late');
    expect(comes(LATE_MS - 20)).toBe('late');
    expect(comes(LATE_MS + 20)).toBe('plain');
    // First asked when it should have begun already, as by a page that has just come.
    expect(comes(700, 600)).toBe('plain');
    expect(comes(0, 600)).toBe('in time');
  });

  it('comes from its first moment to its last all the same, and stands when it would have', () => {
    for (const { group, inMs } of LOWER_THIRD_DESIGNS_30.filter((design) => design.group === 'film')) {
      expect(group).toBe('film');
      expect(momentOf('late', 10, inMs)).toBe(0);
      expect(momentOf('late', LATE_MS, inMs)).toBe(0);
      expect(momentOf('late', inMs, inMs)).toBeCloseTo(inMs, 6);
      // Quicker, but by no more than a third.
      expect(momentOf('late', LATE_MS + 100, inMs)).toBeLessThan(134);
      expect(momentOf('in time', 123, inMs)).toBe(123);
    }
  });
});
