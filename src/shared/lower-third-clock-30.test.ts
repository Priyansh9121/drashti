import { describe, expect, it } from 'vitest';
import { lowerThirdFrame30, lowerThirdDesign30, LOWER_THIRD_DESIGNS_30 } from './lower-third-clock-30';

describe('alpha.30 approved lower-third clocks', () => {
  it('contains exactly the 94 approved unique designs', () => {
    expect(LOWER_THIRD_DESIGNS_30).toHaveLength(94);
    expect(new Set(LOWER_THIRD_DESIGNS_30.map((d) => d.id)).size).toBe(94);
    expect(lowerThirdDesign30('OB-18')?.name).toBe('Camera shutter');
    expect(lowerThirdDesign30('unknown')).toBeUndefined();
  });
  it('uses the same explicit elapsed time on every output', () => {
    const d = lowerThirdDesign30('NW-01')!;
    expect(lowerThirdFrame30(d, 'in', 675)).toEqual({
      phase: 'in',
      timeMs: 675,
      durationMs: 1350,
      progress: 0.5,
      complete: false,
    });
    expect(lowerThirdFrame30(d, 'next', 800)).toEqual({
      phase: 'rest',
      timeMs: 0,
      durationMs: 0,
      progress: 1,
      complete: true,
    });
    expect(lowerThirdFrame30(d, 'in', -3).timeMs).toBe(0);
    expect(lowerThirdFrame30(d, 'out', 900).progress).toBe(1);
  });
  it('settles reduced motion immediately and rejects invalid clocks', () => {
    const d = lowerThirdDesign30('ST-01')!;
    expect(lowerThirdFrame30(d, 'in', 10, true).phase).toBe('rest');
    expect(lowerThirdFrame30(d, 'out', 10, true).complete).toBe(true);
    expect(() => lowerThirdFrame30(d, 'in', NaN)).toThrow();
  });
});
