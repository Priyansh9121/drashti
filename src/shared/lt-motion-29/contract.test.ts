import { describe, expect, it } from 'vitest';
import { lowerThirdFadeEase } from '../lower-third-29-frame';
import {
  ltEase29,
  ltLoopMs29,
  ltMotion29,
  ltSample29,
  registerLtMotion29,
  unregisterLtMotion29,
  type LtMotion29,
} from './contract';
import { ltMotionProblems29, sampleLtContext29 } from './conformance';

describe('lt-motion-29 contract', () => {
  it('uses the alpha28 ease-out exactly', () => {
    for (let i = 0; i <= 40; i++) expect(ltEase29(i / 40)).toBe(lowerThirdFadeEase(i / 40));
  });

  it('samples a track: holds outside, exact at keys, eased inside', () => {
    const keys = [
      { atMs: 100, value: 0 },
      { atMs: 300, value: 0.04 },
      { atMs: 500, value: 1 },
    ];
    expect(ltSample29(keys, 0)).toBe(0);
    expect(ltSample29(keys, 300)).toBe(0.04);
    expect(ltSample29(keys, 900)).toBe(1);
    expect(ltSample29(keys, 400)).toBeCloseTo(0.04 + 0.96 * ltEase29(0.5), 12);
    expect(ltSample29([], 10)).toBeNaN();
  });

  it('wraps the loop', () => {
    expect(ltLoopMs29(12500, 12000)).toBe(500);
    expect(ltLoopMs29(10, 0)).toBe(0);
  });

  it('registers once per id', () => {
    const motion: LtMotion29 = {
      id: 'contract-test-item',
      kind: 'rework',
      sha256: 'f3513cf1',
      owns: ['in', 'out', 'still'],
      inMs: 600,
      outMs: 400,
      takeoverMs: 600,
      loopMs: 8000,
      scene: (ctx) => [
        {
          id: 'p0',
          part: 'p0',
          kind: 'rect',
          fill: 'accent',
          rest: { x: 0, y: 0, width: ctx.box.width, height: 4 },
        },
      ],
      frame: (phase, ms, ctx) => ({
        nodes: [{ id: 'p0', opacity: ctx.reduced ? 1 : phase === 'still' ? 1 : Math.min(1, ms / 600) }],
      }),
    };
    registerLtMotion29(motion);
    try {
      expect(ltMotion29('contract-test-item')).toBe(motion);
      expect(() => registerLtMotion29(motion)).toThrow(/already registered/u);
      expect(ltMotionProblems29(motion, sampleLtContext29())).toEqual([]);
    } finally {
      unregisterLtMotion29('contract-test-item');
    }
  });
});
