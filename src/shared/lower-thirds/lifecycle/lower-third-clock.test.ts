import { describe, expect, it } from 'vitest';
import {
  fallbackNameChangeClock30,
  lowerThirdFrame30,
  lowerThirdDesign30,
  LOWER_THIRD_DESIGNS_30,
} from './lower-third-clock';
import { isLowerThirdStyle30, LOWER_THIRD_STYLE_KEYS_30 } from '../templates/lower-third-identity';
import { STYLE_NAMES } from '../templates/lower-third-styles';
import { resolveLowerThirdTier } from './lower-third-tier';

describe('alpha.30 approved lower-third clocks', () => {
  it('keeps the compact startup registry equivalent to the full authored catalogue', () => {
    expect(LOWER_THIRD_STYLE_KEYS_30).toEqual(LOWER_THIRD_DESIGNS_30.map((d) => `lt30-${d.id}`));
    for (const design of LOWER_THIRD_DESIGNS_30) {
      const style = `lt30-${design.id}`;
      expect(isLowerThirdStyle30(style), style).toBe(true);
      if (!isLowerThirdStyle30(style)) throw new Error(`Unregistered ${style}`);
      expect(STYLE_NAMES[style], style).toBe(design.name);
      expect(resolveLowerThirdTier({ animation: 'fade-steady', look: { style } }).tier, style).toBe(
        design.group === 'std' ? 'standard' : design.group === 'pro' ? 'pro' : 'max',
      );
    }
  });
  it('never activates a style from a prefix, prototype name or non-string input', () => {
    for (const style of ['lt30-ST-99', 'lt30-PR-13', 'lt30-MX-01-extra', '__proto__', '', null, 0, {}, []])
      expect(isLowerThirdStyle30(style)).toBe(false);
  });
  it('caps every one of the 36 fallback name changes at 2500ms', () => {
    const fallback = LOWER_THIRD_DESIGNS_30.filter((design) => design.nextMs === undefined);
    expect(fallback).toHaveLength(36);
    for (const design of fallback) {
      expect(lowerThirdFrame30(design, 'next', 0).durationMs, design.id).toBeLessThanOrEqual(2500);
    }
  });
  it('contains exactly the 94 approved unique designs, then alpha.31’s own', () => {
    const own = LOWER_THIRD_DESIGNS_30.filter((d) => d.group === 'film');
    expect(LOWER_THIRD_DESIGNS_30).toHaveLength(94 + own.length);
    expect(LOWER_THIRD_DESIGNS_30.slice(94)).toEqual(own);
    expect(new Set(LOWER_THIRD_DESIGNS_30.map((d) => d.id)).size).toBe(94 + own.length);
    expect(lowerThirdDesign30('OB-18')?.name).toBe('Camera shutter');
    expect(lowerThirdDesign30('unknown')).toBeUndefined();
  });
  it('resamples both fallback halves to the original authored animation timeline', () => {
    for (const design of LOWER_THIRD_DESIGNS_30.filter((d) => d.nextMs === undefined)) {
      const start = fallbackNameChangeClock30(design, 0);
      expect(start.animationTimeMs).toBe(design.inMs);
      const middle = fallbackNameChangeClock30(design, start.durationMs / 2);
      expect(middle.second).toBe(true);
      expect(middle.animationTimeMs, design.id).toBe(design.id === 'MX-03' ? 600 : 0);
      expect(fallbackNameChangeClock30(design, start.durationMs).animationTimeMs).toBe(design.inMs);
      expect(lowerThirdFrame30(design, 'next', start.durationMs).phase).toBe('rest');
    }
  });
  it('uses the same explicit elapsed time on every output', () => {
    const d = lowerThirdDesign30('NW-01');
    if (!d) throw new Error('Missing approved NW-01');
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
    const d = lowerThirdDesign30('ST-01');
    if (!d) throw new Error('Missing approved ST-01');
    expect(lowerThirdFrame30(d, 'in', 10, true).phase).toBe('rest');
    expect(lowerThirdFrame30(d, 'out', 10, true).complete).toBe(true);
    expect(() => lowerThirdFrame30(d, 'in', NaN)).toThrow();
  });
});
