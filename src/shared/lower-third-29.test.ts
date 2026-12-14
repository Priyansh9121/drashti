import { describe, expect, it } from 'vitest';
import reference from './__fixtures__/ui29-lower-third-reference.json';
import {
  animationById,
  animationLength,
  cutIntoUnits,
  isLowerThirdAnimation,
} from './lower-third-animations';
import type { ReviewedPoseFrame } from './lower-third-29';
import { lowerThirdInputSchema, NEW_LOWER_THIRD } from './lower-thirds';

function sample(frame: ReviewedPoseFrame) {
  return {
    ...frame,
    nu: frame.nu
      ? reference.counts.map((count) => Array.from({ length: count }, (_, i) => frame.nu?.(i, count - 1)))
      : null,
    ru: frame.ru
      ? reference.counts.map((count) => Array.from({ length: count }, (_, i) => frame.ru?.(i, count - 1)))
      : null,
  };
}

describe('the48 reviewed lower-third animations', () => {
  it.each(reference.items)(
    '$id: retains the approved id, tier, timing and original pose signature',
    async (item) => {
      expect(isLowerThirdAnimation(item.id), `${item.id}: accepted animation id`).toBe(true);
      const animation = animationById(item.id);
      expect(animation.id).toBe(item.id);
      expect(animation.name).toBe(item.name);
      expect(animation.unit).toBe(item.unit);
      expect(animationLength(animation, 'in', 40)).toBe(item.inMs);
      expect(animationLength(animation, 'out', 40)).toBe(item.outMs);
      const reviewed = animation.reviewed;
      expect(reviewed, `${item.id}: actual approved pose source`).toBeDefined();
      if (!reviewed) throw new Error('A reviewed animation must retain its source pose');
      expect(reviewed.sourceTier).toBe(item.tier);
      expect(reviewed.tier).toBe(item.tier === 'standard' ? 'pro' : item.tier);
      expect(reviewed.idle?.periodMs ?? null).toBe(item.idleMs);
      const samples = [
        ...reference.progress.map((p) => sample(reviewed.pose(p, null))),
        ...reference.turns.map((turn) => sample(reviewed.pose(1, { turn }))),
      ];
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(samples)));
      expect(Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')).toBe(
        item.referenceDigest,
      );
      expect(
        lowerThirdInputSchema.safeParse({
          ...NEW_LOWER_THIRD,
          lines: ['Placeholder name', 'Placeholder title'],
          animation: item.id,
        }).success,
      ).toBe(true);
    },
  );

  it('keeps Gujarati and Devanagari vowel signs with their grapheme in reviewed letter animation', () => {
    const animation = animationById('letter-rise');
    expect(animation.id).toBe('letter-rise');
    const lines = ['શ્રી સ્વામિનારાયણ', 'श्री स्वामिनारायण'];
    const { pieces } = cutIntoUnits(lines, animation);
    expect(pieces.map((line) => line.map((piece) => piece.text).join(''))).toEqual(lines);
    for (const line of pieces)
      for (const piece of line.filter((p) => p.unit !== null))
        expect(piece.text, 'a vowel sign must not move separately from its base').not.toMatch(/^\p{Mark}/u);
  });
});
