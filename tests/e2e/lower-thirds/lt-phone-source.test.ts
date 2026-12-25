import { describe, expect, it } from 'vitest';
import saved from '../../../src/shared/__fixtures__/lower-third-legacy-inputs-29.json';
import { engineForAlpha17Phone } from '../../../src/main/network/phones/phone-lower-third-motion';
import { initialEngineState, type EngineState, type LowerThirdLayer } from '../../../src/shared/engine/state';
import type { EngineMessage } from '../../../src/shared/engine/protocol';
import { REVIEWED_LOWER_THIRDS } from '../../../src/shared/lower-thirds/lower-third';
import { lowerThirdSchema, NEW_LOWER_THIRD } from '../../../src/shared/lower-thirds/lower-thirds';
import baseline from './drawn/ui29-lt-legacy-phone-baseline.json';

const snapshot = (layer: LowerThirdLayer): Extract<EngineMessage, { kind: 'snapshot' }> => {
  const initial = initialEngineState();
  const state: EngineState = {
    ...initial,
    layers: { ...initial.layers, lowerThird: layer },
    lowerThirdOff: { layer, at: 2000 },
  };
  return { kind: 'snapshot', version: 1, rev: 17, state, sentAt: 100 };
};
const layerOf = (input: unknown): LowerThirdLayer => ({ ...lowerThirdSchema.parse(input), shownAt: 1000 });
const wordsAndLook = (
  layer: {
    id: string;
    lines: string[];
    look: object;
    where: string;
    logo?: unknown;
    seconds?: number;
  } | null,
) =>
  layer && {
    id: layer.id,
    lines: layer.lines,
    look: layer.look,
    where: layer.where,
    logo: layer.logo,
    seconds: layer.seconds,
  };

/** Actual Main projection, without starting Main, transport or a phone. No security-boundary code is edited. */
describe('legacy phone compatibility keeps words, own logos and a recognized animation', () => {
  it('pins108 originals and the actual old client’s recognized animation IDs', () => {
    expect(baseline.baseline).toBe('d516cc4d0a39c50de81651aee58fbd55379af1d5');
    expect(baseline.rows).toHaveLength(108);
    expect(baseline.recognizedAnimations).toContain('design-lift');
    expect(baseline.recognizedAnimations).toContain('slide-left-steady');
    expect(
      baseline.sources.some((s) => s.file === 'src/main/network/phones/phone-lower-third-motion.ts'),
    ).toBe(true);
  });
  it.each(baseline.rows)('$id retains the original projected look/words while live and leaving', (row) => {
    const originalInput = saved.find((r) => r.id === row.id)?.input;
    const layer = layerOf({ id: `legacy-${row.id}`, ...originalInput });
    const original = snapshot(layer);
    const sent = engineForAlpha17Phone(original, original.state);
    expect(sent.kind).toBe('snapshot');
    if (sent.kind !== 'snapshot') throw new Error('Expected snapshot');
    expect(sent.rev).toBe(original.rev);
    expect(wordsAndLook(sent.state.layers.lowerThird)).toEqual(wordsAndLook(row.live));
    expect(wordsAndLook(sent.state.lowerThirdOff?.layer ?? null)).toEqual(wordsAndLook(row.leaving.layer));
    expect(baseline.recognizedAnimations).toContain(sent.state.layers.lowerThird?.animation);
    expect(baseline.recognizedAnimations).toContain(sent.state.lowerThirdOff?.layer.animation);
  });
  it.each(baseline.rows)(
    '$id preserves saved user words and user logo through the real patch projector',
    (row) => {
      const originalInput = saved.find((r) => r.id === row.id)?.input;
      const layer = layerOf({
        id: `legacy-${row.id}`,
        ...originalInput,
        lines: ['User’s saved words', 'મારા સાચવેલ શબ્દો', 'Third saved line'],
        logo: { media: 'user-owned-picture-28', fit: 'contain' },
        seconds: 37,
      });
      const state = snapshot(layer).state;
      const patch: Extract<EngineMessage, { kind: 'patch' }> = {
        kind: 'patch',
        version: 1,
        baseRev: 16,
        rev: 17,
        sentAt: 100,
        ops: [
          { path: ['layers', 'lowerThird'], value: layer },
          { path: ['lowerThirdOff'], value: state.lowerThirdOff },
        ],
      };
      const sent = engineForAlpha17Phone(patch, state);
      expect(sent.kind).toBe('patch');
      if (sent.kind !== 'patch') throw new Error('Expected patch');
      expect(sent.baseRev).toBe(16);
      expect(sent.rev).toBe(17);
      expect(sent.ops[0]?.value).toMatchObject({ lines: layer.lines, logo: layer.logo, seconds: 37 });
      expect(sent.ops[1]?.value).toMatchObject({
        layer: { lines: layer.lines, logo: layer.logo, seconds: 37 },
      });
    },
  );
});

describe('new reviewed animations must also work on an older connected phone', () => {
  it.each(REVIEWED_LOWER_THIRDS)(
    '$id projects to an animation the old client can draw, retaining its words',
    (item) => {
      const layer = layerOf({
        id: `reviewed-${item.id}`,
        ...NEW_LOWER_THIRD,
        lines: ['Placeholder name', 'નમૂના ભૂમિકા', ''],
        animation: item.id,
      });
      const original = snapshot(layer);
      const sent = engineForAlpha17Phone(original, original.state);
      if (sent.kind !== 'snapshot') throw new Error('Expected snapshot');
      expect(sent.state.layers.lowerThird?.lines).toEqual(layer.lines);
      expect(baseline.recognizedAnimations).toContain(sent.state.layers.lowerThird?.animation);
      expect(baseline.recognizedAnimations).toContain(sent.state.lowerThirdOff?.layer.animation);
    },
  );
});
