import { describe, expect, it } from 'vitest';
import { animationById } from '../../../../shared/lower-thirds/designs/lower-third-animations';
import { lowerThirdLiveFrame } from '../../../../shared/lower-thirds/lifecycle/lower-third-live';
import { DEFAULT_LOWER_THIRD_LOOK } from '../../../../shared/lower-thirds/lower-thirds';
import * as Studio from '../../lower-thirds/studio/StudioPreview';
import { lowerThirdFrame } from './lower-third-motion';

describe('the existing alpha28 fade in the new lower-third lifecycle', () => {
  it('retains the exact native Calm fade curve for Standard and Calm Pro/Max', () => {
    for (const options of [
      { tier: 'standard', movement: 'bold' },
      { tier: 'pro', movement: 'calm' },
      { tier: 'max', movement: 'calm' },
    ] as const)
      for (const phase of ['in', 'out'] as const)
        for (const at of [0, 30, 90, 125, 180, 250])
          expect(
            lowerThirdLiveFrame(animationById('ribbon-gl'), phase, at, 2, options).frame.box.opacity,
            `${options.tier}/${options.movement} ${phase}@${at}`,
          ).toBeCloseTo(lowerThirdFrame(phase, 'calm', at).whole, 6);
  });

  it('uses effective250/180 timing in the studio cycle for native Standard and Calm legacy Pro', () => {
    const phaseLength = Studio.previewPhaseLength;
    expect(phaseLength, 'the preview cycle must use the same effective phase deadlines as output').toBeTypeOf(
      'function',
    );
    const animation = 'fade-steady';
    const input = {
      animation,
      where: 'both' as const,
      lines: ['Placeholder name'],
      look: DEFAULT_LOWER_THIRD_LOOK,
    };
    const calculate = phaseLength;
    expect(calculate(input, 'in', 'bold')).toBe(250);
    expect(calculate(input, 'out', 'bold')).toBe(180);
    const slide = 'slide-left-steady';
    expect(calculate({ ...input, animation: slide }, 'in', 'calm')).toBe(250);
    expect(calculate({ ...input, animation: slide }, 'out', 'calm')).toBe(180);
  });
});
