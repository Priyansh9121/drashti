import { describe, expect, it } from 'vitest';
import { animationById, animationLength } from '../designs/lower-third-animations';
import { LOWER_THIRD_29_IDS } from '../lower-third';
import { lowerThirdLiveFrame, lowerThirdLiveLength } from '../lifecycle/lower-third-live';
import { REVIEWED_PICKS_29 } from './lower-third-picker';
import { REVIEWED_LOWER_THIRD_TIERS_29 } from '../lifecycle/lower-third-tier-data';
import { resolveLowerThirdTier } from '../lifecycle/lower-third-tier';
import { lowerThirdInputSchema, NEW_LOWER_THIRD } from '../lower-thirds';
import { ltMotion29 } from '../motion/kit';
import { sampleLtContext29 } from '../motion/kit/conformance';
import type { LtMotion29, LtMotionFrame29, LtNodePaint29 } from '../motion/kit/contract';

/*
 * sc-picker (15 Dec 2026), the audit of the 48 reviewed lower thirds an operator can now choose: each saved one
 * resolves to its reviewed tier (Standard is the 250/180 fade, Pro and Max animated, Max GPU with a Pro fallback), and
 * a frozen, reduced preview (Reduce motion, Interface motion Off) draws its overlay where it lands. Checks only: no
 * source changed for these.
 */

const IDS = [...LOWER_THIRD_29_IDS];
const motionOf = (id: string): LtMotion29 => {
  const motion = ltMotion29(id);
  if (!motion) throw new Error(`${id}: no LtMotion29`);
  return motion;
};
const saved = (id: string) =>
  lowerThirdInputSchema.parse({
    ...NEW_LOWER_THIRD,
    lines: ['Placeholder name', 'Placeholder title'],
    animation: id,
  });

describe('the 48: each tier as the owner set it', () => {
  it.each(IDS)('%s: Pro or Max as reviewed; Max is GPU with its flat Pro version', (id) => {
    const tier = REVIEWED_LOWER_THIRD_TIERS_29[id];
    expect(tier === 'pro' || tier === 'max', String(tier)).toBe(true);
    const policy = resolveLowerThirdTier(saved(id));
    expect(policy).toEqual({
      tier,
      loop: true,
      takeover: 'morph',
      gpuFallback: tier === 'max' ? 'pro' : null,
      drawing: 'tiered',
    });
    // An out of its own changes nothing.
    expect(resolveLowerThirdTier({ ...saved(id), outAnimation: id }).tier).toBe(tier);
    expect(REVIEWED_PICKS_29.find((p) => p.animation.id === id)?.tier).toBe(tier);
    const motion = motionOf(id);
    const ctx = sampleLtContext29();
    // Max: a GPU scene graph, and every Max item has its automatic Pro flat twin (scene and frame).
    if (tier === 'max') expect(motion.gpu?.length ?? 0, `${id}: GPU scene`).toBeGreaterThan(0);
    else expect(motion.gpu, `${id}: Pro draws no GPU scene`).toBeUndefined();
    expect(motion.scene(ctx).length, `${id}: flat scene`).toBeGreaterThan(0);
  });

  it.each(IDS)(
    '%s: Bold plays its own lengths; Calm and Standard the 250/180 fade only; Reduced nothing',
    (id) => {
      const animation = animationById(id);
      const tier = REVIEWED_LOWER_THIRD_TIERS_29[id] ?? 'pro';
      const units = 2;
      const length = (movement: 'calm' | 'bold', t: typeof tier | 'standard', phase: 'in' | 'out') =>
        lowerThirdLiveLength(animation, phase, units, { tier: t, movement, drawing: 'tiered' });
      expect(length('bold', tier, 'in')).toBe(animationLength(animation, 'in', units, 'bold'));
      expect(length('bold', tier, 'in')).toBeGreaterThan(250);
      for (const [movement, t] of [
        ['calm', tier],
        ['bold', 'standard'],
        ['calm', 'standard'],
      ] as const) {
        expect(length(movement, t, 'in'), `${movement} ${t}`).toBe(250);
        expect(length(movement, t, 'out'), `${movement} ${t}`).toBe(180);
      }
      expect(
        lowerThirdLiveLength(animation, 'in', units, {
          tier,
          movement: 'bold',
          reduced: true,
          drawing: 'tiered',
        }),
      ).toBe(0);
      // A Standard room: the whole lower third fades, landed, with no part of its own moving and no loop.
      const options = { tier: 'standard' as const, movement: 'bold' as const, drawing: 'tiered' as const };
      const half = lowerThirdLiveFrame(animation, 'in', 125, units, options);
      expect(half.frame.box.opacity).toBeGreaterThan(0);
      expect(half.frame.box.opacity).toBeLessThan(1);
      expect(half.frame.box.transform).toBe('');
      expect(half.ornament).toBeNull();
      const parts = half.frame.reviewed?.parts;
      expect(parts?.gl).toBeUndefined();
      expect(parts?.lottie).toBeUndefined();
      expect(parts?.caret).toBeUndefined();
      const landed = lowerThirdLiveFrame(animation, 'still', 9000, units, options);
      expect(landed.needsFrame).toBe(false);
      expect(landed.frame.box.opacity).toBe(1);
    },
  );
});

/** Every node's paint after these frames, over its rest (LtNode29.rest: where it lands). */
function painted(motion: LtMotion29, frames: readonly LtMotionFrame29[]): Record<string, LtNodePaint29> {
  const ctx = sampleLtContext29();
  const out: Record<string, LtNodePaint29> = {};
  for (const node of motion.scene(ctx)) out[node.id] = { ...node.rest };
  for (const frame of frames)
    for (const { id, ...paint } of frame.nodes ?? []) out[id] = { ...(out[id] ?? {}), ...paint };
  return out;
}
// Rounded to a thousandth of a band pixel; -0 and 0 paint the same.
const round = (value: unknown): unknown =>
  typeof value === 'number' ? Math.round(value * 1000) / 1000 || 0 : value;
/** Not seen: transparent, or scaled to nothing (then its other paint does not show). */
const hidden = (paint: LtNodePaint29): boolean =>
  paint.opacity === 0 || /\bscale[XY]?\(0(?:\.0+)?[,)]/u.test(paint.transform ?? '');
/** What each node shows, rounded: its paint, or hidden. */
const rounded = (paints: Record<string, LtNodePaint29>) =>
  Object.fromEntries(
    Object.entries(paints).map(([id, paint]) => [
      id,
      hidden(paint)
        ? { hidden: true }
        : Object.fromEntries(Object.entries(paint).map(([k, v]) => [k, round(v)])),
    ]),
  );

describe('the 48 in the Studio: a frozen, reduced preview shows where each lands', () => {
  it.each(IDS)(
    '%s: its overlay held still (Reduce motion, Interface motion Off) is its landed frame',
    (id) => {
      const motion = motionOf(id);
      const bold = sampleLtContext29();
      const reduced = sampleLtContext29({ reduced: true });
      // Landed: its rest, after the end of its own in where it draws one.
      const landed = rounded(
        painted(motion, motion.owns.includes('in') ? [motion.frame('in', motion.inMs, bold)] : []),
      );
      // The view holds a frozen preview at the moment it landed: 'still', 0 ms since landing, reduced (LowerThirdView).
      expect(motion.owns, id).toContain('still');
      const held = motion.frame('still', 0, reduced);
      expect(rounded(painted(motion, [held])), `${id}: held still`).toEqual(landed);
      // Held anywhere later: the same frame (no loop under Reduce motion).
      expect(JSON.stringify(motion.frame('still', 4321, reduced))).toBe(JSON.stringify(held));
      // Its in under Reduce motion lands at once, wherever it is asked.
      if (motion.owns.includes('in'))
        expect(rounded(painted(motion, [motion.frame('in', 0, reduced)])), `${id}: reduced in`).toEqual(
          landed,
        );
    },
  );
});
