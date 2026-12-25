import { describe, expect, it } from 'vitest';
import { REVIEWED_LOWER_THIRDS } from '../../../src/shared/lower-thirds/lower-third';
import {
  animationById,
  cutIntoUnits,
  type AnimationFrame,
} from '../../../src/shared/lower-thirds/designs/lower-third-animations';
import { lowerThirdLiveFrame } from '../../../src/shared/lower-thirds/lifecycle/lower-third-live';

const languages = [
  {
    language: 'en',
    lines: ['Placeholder name with some longer words', 'Placeholder role with some longer words'],
  },
  { language: 'gu', lines: ['નમૂના નામ અને સાથેનાં વધારાના શબ્દો', 'નમૂના ભૂમિકા અને વધારાના શબ્દો'] },
] as const;
const cases = REVIEWED_LOWER_THIRDS.flatMap((item) =>
  languages.map((language) => ({ ...item, ...language })),
);

describe('canonical reviewed frame API: necessary source readability, not a pixel/contrast verdict', () => {
  it.each(cases)('$id/$language exposes EVERY word/grapheme by the actual600ms entry frame', (item) => {
    const animation = animationById(item.id);
    const { pieces, units } = cutIntoUnits([...item.lines], animation);
    const frame = lowerThirdLiveFrame(animation, 'in', 600, units, {
      tier: item.tier,
      movement: 'bold',
    }).frame;
    expect(frame.reviewed, 'actual reviewed drawing must exist').toBeDefined();
    for (const [line, parts] of pieces.entries()) {
      const active = parts.filter((part) => part.unit !== null);
      const words = frame.reviewed?.words(line);
      expect(words).toBeDefined();
      expect(frame.box.opacity * (words?.opacity ?? Number.NaN), `line${line} must not still be hidden`).toBe(
        1,
      );
      for (const [index, part] of active.entries()) {
        const pose = frame.unit(part.unit ?? 0, { line, index, count: active.length });
        expect(
          frame.box.opacity * (words?.opacity ?? Number.NaN) * pose.opacity,
          `line${line}, grapheme/unit${index}: ${part.text}`,
        ).toBe(1);
      }
    }
    // Clipping, percentage travel and real font/ground contrast still require actual output bounds and the sole checker.
  });
  it.each(cases)('$id/$language keeps held word poses fixed in Bold AND Calm', (item) => {
    const animation = animationById(item.id);
    const { pieces, units } = cutIntoUnits([...item.lines], animation);
    const wordPoses = (frame: AnimationFrame | null) => {
      expect(frame?.reviewed).toBeDefined();
      return pieces.map((parts, line) => {
        const active = parts.filter((part) => part.unit !== null);
        return {
          box: frame?.box,
          words: frame?.reviewed?.words(line),
          units: active.map((part, index) =>
            frame?.unit(part.unit ?? 0, { line, index, count: active.length }),
          ),
        };
      });
    };
    for (const comfort of ['bold', 'calm'] as const) {
      const period = item.idle?.periodMs ?? 8000;
      const options = { tier: item.tier, movement: comfort };
      const rest = wordPoses(lowerThirdLiveFrame(animation, 'still', 0, units, options).frame);
      for (const at of [period * 0.25, period * 0.5, period, period * 1.25, period * 2])
        expect(wordPoses(lowerThirdLiveFrame(animation, 'still', at, units, options).frame)).toEqual(rest);
    }
  });
});
