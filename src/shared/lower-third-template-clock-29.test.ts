import { describe, expect, it } from 'vitest';
import { lowerThirdFadeEase } from './lower-third-29-frame';
import { templatePhaseClock29, type TemplateClockSource29 } from './lower-third-template-clock-29';

const motion: TemplateClockSource29 = {
  wordsReadableByMs: 560,
  plan: {
    in: { kind: 'custom-tracks', ms: 900, idea: 'synthetic paint fixture', tracks: [] },
    out: { kind: 'custom-tracks', ms: 420, idea: 'independent synthetic exit', tracks: [] },
    loop: {
      periodMs: 1200,
      activeFraction: 0.25,
      kind: 'paint',
      words: 'static',
      idea: 'synthetic loop',
      tracks: [],
    },
    takeover: {
      kind: 'paint',
      ms: 760,
      idea: 'synthetic overlap',
      tracks: [],
      oldWordsFade: { start: 0.1, end: 0.9 },
      readingGrounds: 'retained',
    },
  },
};
const pro = { tier: 'pro', movement: 'bold' } as const;

describe('template phase clock without template or resource activation', () => {
  it('uses independent authored in/out/takeover lengths and a separate word deadline', () => {
    expect(templatePhaseClock29(motion, 'in', 280, pro)).toMatchObject({
      lengthMs: 900,
      wordProgress: 0.5,
      needsFrame: true,
    });
    expect(templatePhaseClock29(motion, 'in', 600, pro)?.wordProgress).toBe(1);
    expect(templatePhaseClock29(motion, 'out', 210, pro)).toMatchObject({ lengthMs: 420, progress: 0.5 });
    expect(templatePhaseClock29(motion, 'takeover', 380, pro)).toMatchObject({
      lengthMs: 760,
      progress: 0.5,
      oldWordOpacity: 0.5,
    });
    expect(templatePhaseClock29(motion, 'out', 420, pro)).toMatchObject({ alpha: 0, needsFrame: false });
  });

  it('gives Standard only native250/180 fades with landed paint and no ambient/takeover', () => {
    const options = { ...pro, tier: 'standard' } as const;
    expect(templatePhaseClock29(motion, 'in', 125, options)).toMatchObject({
      lengthMs: 250,
      progress: 1,
      wordProgress: 1,
      alpha: lowerThirdFadeEase(0.5),
    });
    expect(templatePhaseClock29(motion, 'out', 180, options)).toMatchObject({
      lengthMs: 180,
      alpha: 0,
      needsFrame: false,
    });
    expect(templatePhaseClock29(motion, 'hold', 3000, options)).toMatchObject({
      loopProgress: null,
      needsFrame: false,
    });
    expect(templatePhaseClock29(motion, 'takeover', 0, options)).toMatchObject({
      lengthMs: 0,
      progress: 1,
      oldWordOpacity: 0,
      needsFrame: false,
    });
  });

  it('keeps loops seekable through active/rest intervals and makes Calm slower/subtle', () => {
    expect(templatePhaseClock29(motion, 'hold', 150, pro)).toMatchObject({
      loopProgress: 0.5,
      loopScale: 1,
      needsFrame: true,
    });
    expect(templatePhaseClock29(motion, 'hold', 500, pro)?.loopProgress).toBe(1);
    expect(templatePhaseClock29(motion, 'hold', 1350, pro)?.loopProgress).toBe(0.5);
    const calm = { ...pro, movement: 'calm' } as const;
    expect(templatePhaseClock29(motion, 'hold', 300, calm)).toMatchObject({
      loopProgress: 0.25,
      loopScale: 0.03,
    });
    expect(templatePhaseClock29(motion, 'takeover', 125, calm)).toMatchObject({
      lengthMs: 250,
      progress: 1,
      wordProgress: 0.5,
      oldWordOpacity: 0.5,
    });
  });

  it('cuts Reduced with no loop or requested frames and rejects missing time', () => {
    for (const phase of ['in', 'hold', 'takeover', 'out'] as const)
      expect(templatePhaseClock29(motion, phase, 100, { ...pro, reduced: true })).toMatchObject({
        lengthMs: 0,
        loopProgress: null,
        needsFrame: false,
        alpha: phase === 'out' ? 0 : 1,
      });
    expect(templatePhaseClock29(motion, 'hold', Number.NaN, pro)).toBeNull();
  });

  it('follows the typed Calm source: opacity only, at most0.03 over1.2s of10s', () => {
    const options = { ...pro, movement: 'calm' } as const;
    expect(templatePhaseClock29(motion, 'hold', 600, options)).toMatchObject({
      loopMode: 'opacity',
      loopScale: 0.03,
      loopProgress: 0.5,
    });
    expect(templatePhaseClock29(motion, 'hold', 1200, options)?.loopProgress).toBe(1);
    expect(templatePhaseClock29(motion, 'hold', 9999, options)?.loopProgress).toBe(1);
    expect(templatePhaseClock29(motion, 'hold', 10000, options)?.loopProgress).toBe(0);
  });
});
