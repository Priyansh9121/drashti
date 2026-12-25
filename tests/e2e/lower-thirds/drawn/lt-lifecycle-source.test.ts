import { describe, expect, it } from 'vitest';
import saved from '../../../../src/shared/__fixtures__/lower-third-legacy-inputs-29.json';
import { REVIEWED_LOWER_THIRDS } from '../../../../src/shared/lower-thirds/lower-third';
import {
  animationById,
  cutIntoUnits,
  type AnimationFrame,
} from '../../../../src/shared/lower-thirds/designs/lower-third-animations';
import {
  lowerThirdLiveFrame,
  lowerThirdLiveLength,
  lowerThirdTakeoverFrame,
  lowerThirdTakeoverLength,
  type LowerThirdLiveOptions,
} from '../../../../src/shared/lower-thirds/lifecycle/lower-third-live';
import { lowerThirdInputSchema, NEW_LOWER_THIRD } from '../../../../src/shared/lower-thirds/lower-thirds';
import { shownLines } from '../../../../src/shared/lower-thirds/lower-third-words';
import { z } from 'zod';
import retier from '../ui29-lt-retier-oracle.json';

const tierSchema = z.enum(['standard', 'pro', 'max']);
const cases = [
  ...saved.map((row) => ({
    id: row.id,
    input: lowerThirdInputSchema.parse(row.input),
    tier: tierSchema.parse(retier.rows.find((item) => item.id === row.id)?.newTier),
  })),
  ...REVIEWED_LOWER_THIRDS.map((item) => ({
    id: `reviewed-${item.id}`,
    tier: item.tier,
    input: lowerThirdInputSchema.parse({
      ...NEW_LOWER_THIRD,
      animation: item.id,
      lines: ['Placeholder name', 'નમૂના ભૂમિકા', ''],
    }),
  })),
];
const comforts = [
  { name: 'Bold', movement: 'bold', reduced: false },
  { name: 'Calm', movement: 'calm', reduced: false },
  { name: 'Reduced', movement: 'bold', reduced: true },
] as const;

/** Actual pure producer APIs with canonical expected tier arguments. This cannot prove the renderer resolves/binds them. */
describe('published output lifecycle across108 saved inputs and48 reviewed animations', () => {
  it('contains every original identity and every actual reviewed animation', () => {
    expect(cases).toHaveLength(156);
    expect(new Set(cases.map((item) => item.id)).size).toBe(156);
    expect(cases.filter((item) => item.tier === 'standard').map((item) => item.id)).toEqual(['glass']);
  });
  it.each(cases)(
    '$id keeps held words/logo/plate fixed while applying each output comfort policy',
    (item) => {
      const animation = animationById(item.input.animation);
      const leaving = animationById(item.input.outAnimation ?? item.input.animation);
      const { pieces, units } = cutIntoUnits(shownLines(item.input.lines), animation);
      const words = (frame: AnimationFrame) => ({
        box: frame.box,
        panel: frame.panel,
        logo: frame.logo,
        lines: pieces.map((line, lineIndex) => {
          const active = line.filter((part) => part.unit !== null);
          return {
            line: frame.line?.(lineIndex),
            reviewed: frame.reviewed?.words(lineIndex),
            units: active.map((part, index) =>
              frame.unit(part.unit ?? 0, { line: lineIndex, index, count: active.length }),
            ),
          };
        }),
      });
      for (const comfort of comforts) {
        const options: LowerThirdLiveOptions = {
          tier: item.tier,
          movement: comfort.movement,
          reduced: comfort.reduced,
        };
        const entry = lowerThirdLiveLength(animation, 'in', units, options);
        const exit = lowerThirdLiveLength(leaving, 'out', units, options);
        const rest = lowerThirdLiveFrame(animation, 'still', 0, units, options);
        const held = [0, 4000, 8000, 12000, 16000, 20000, 24000, 28000, 32000].map((at) =>
          lowerThirdLiveFrame(animation, 'still', at, units, options),
        );
        for (const frame of held) expect(words(frame.frame), comfort.name).toEqual(words(rest.frame));
        if (comfort.reduced) {
          expect([entry, exit, lowerThirdTakeoverLength(options)]).toEqual([0, 0, 0]);
          expect(held.every((frame) => !frame.needsFrame && frame.ornament === null)).toBe(true);
          expect(lowerThirdLiveFrame(animation, 'in', 0, units, options).frame.box.opacity).toBe(1);
          expect(lowerThirdLiveFrame(leaving, 'out', 0, units, options).frame.box.opacity).toBe(0);
          for (const sample of held) {
            expect(sample.frame.reviewed?.parts.gl).toBeUndefined();
            expect(sample.frame.reviewed?.parts.lottie).toBeUndefined();
            expect(sample.frame.reviewed?.parts.caret).toBeUndefined();
          }
        } else if (item.tier === 'standard') {
          expect([entry, exit]).toEqual([250, 180]);
          expect(lowerThirdTakeoverLength(options)).toBe(0);
          expect(held.every((frame) => !frame.needsFrame && frame.ornament === null)).toBe(true);
          const middle = lowerThirdLiveFrame(animation, 'in', 125, units, options).frame;
          // Half-way in time the band is nearly whole: the fade slows down as it ends (alpha.28's own --ease-out).
          expect(middle.box).toMatchObject({ transform: '', clip: '' });
          expect(middle.box.opacity).toBeCloseTo(0.966, 3);
        } else {
          expect(entry).toBeGreaterThan(0);
          expect(exit).toBeGreaterThan(0);
          expect(held.every((frame) => frame.needsFrame && frame.ornament !== null)).toBe(true);
          // Continuous scaffold motion is observed beyond arrival, over both documented Calm periods.
          expect(
            new Set(held.slice(0, 5).map((frame) => JSON.stringify(frame.ornament))).size,
          ).toBeGreaterThan(1);
          expect(new Set(held.slice(4).map((frame) => JSON.stringify(frame.ornament))).size).toBeGreaterThan(
            1,
          );
        }
      }
    },
  );
  it.each(tierSchema.options)(
    '%s takeover is seeked, has no empty word interval and obeys Reduced/Calm policy',
    (tier) => {
      for (const comfort of comforts) {
        const options: LowerThirdLiveOptions = { tier, movement: comfort.movement, reduced: comfort.reduced };
        const length = lowerThirdTakeoverLength(options);
        const end = lowerThirdTakeoverFrame(length, options);
        expect(end).toEqual({
          from: { plate: 0, ornament: 0, words: 0 },
          to: { plate: 1, ornament: 1, words: 1 },
          done: true,
        });
        if (tier === 'standard' || comfort.reduced) {
          expect(length).toBe(0);
          continue;
        }
        expect(length).toBeGreaterThan(0);
        const middle = lowerThirdTakeoverFrame(length / 2, options);
        for (const at of [0, length * 0.25, length * 0.5, length * 0.75, length]) {
          const frame = lowerThirdTakeoverFrame(at, options);
          for (const part of ['ornament', 'words'] as const)
            expect(frame.from[part] + frame.to[part]).toBe(1);
          for (const part of ['plate', 'ornament', 'words'] as const) {
            expect(frame.from[part]).toBeGreaterThanOrEqual(0);
            expect(frame.to[part]).toBeGreaterThanOrEqual(0);
          }
          // The old band never goes before its own words do. In Calm it stays whole until the new one is in: two bands
          // fading at once let a bright picture flash between them (16 Dec 2026).
          expect(frame.from.plate).toBe(
            comfort.movement === 'calm'
              ? at < length
                ? 1
                : 0
              : Math.max(1 - frame.to.plate, frame.from.words),
          );
        }
        if (comfort.movement === 'calm') {
          expect(middle.to.words).toBeGreaterThan(0);
          expect(middle.from.words).toBeGreaterThan(0);
          expect(middle.to.plate).toBe(middle.to.words);
        }
        lowerThirdTakeoverFrame(length * 0.9, options);
        expect(lowerThirdTakeoverFrame(length / 2, options)).toEqual(middle);
      }
    },
  );
});
