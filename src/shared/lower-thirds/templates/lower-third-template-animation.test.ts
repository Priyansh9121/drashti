import { describe, expect, it } from 'vitest';
import { animationById, animationLength } from '../designs/lower-third-animations';
import { lowerThirdLiveLength } from '../lifecycle/lower-third-live';
import { TEMPLATE_DESIGNS_29 } from './lower-third-template-data';
import { TEMPLATE_ANIMATION_ROWS_29, templateAnimation29 } from './lower-third-template-animation';
import { TEMPLATE_ANIMATION_KEYS_29 } from './lower-third-template-registration';

describe('the reviewed template animations: a light projection of the template sources, exactly', () => {
  it('has each registered template animation once, as its template sources give it', () => {
    const derived = new Map<string, unknown>();
    for (const design of TEMPLATE_DESIGNS_29) {
      const id = design.template.input.animation;
      const row = {
        id,
        name: id === 'lt29-still' ? 'Still' : design.template.name,
        speed: design.template.speed,
        inMs: design.motion.plan.in.ms,
        outMs: design.motion.plan.out.ms,
        wordsReadableByMs: design.motion.wordsReadableByMs,
      };
      // A shared animation (lt29-still) is the same plan in every template that uses it.
      if (derived.has(id)) expect(derived.get(id), id).toEqual(row);
      derived.set(id, row);
    }
    expect(TEMPLATE_ANIMATION_ROWS_29).toEqual([...derived.values()]);
    expect(TEMPLATE_ANIMATION_ROWS_29.map((row) => row.id)).toEqual([...TEMPLATE_ANIMATION_KEYS_29]);
    expect(new Set(TEMPLATE_ANIMATION_ROWS_29.map((row) => row.name)).size).toBe(
      TEMPLATE_ANIMATION_ROWS_29.length,
    );
  });

  it('gives each its own timing, and words that never travel and are readable by its own time', () => {
    for (const row of TEMPLATE_ANIMATION_ROWS_29) {
      const animation = animationById(row.id);
      expect(animation).toBe(templateAnimation29(row.id));
      expect([animation.name, animation.unit, animation.timing.box]).toEqual([row.name, 'box', row.inMs]);
      expect(animation.pose(0).opacity, row.id).toBe(0);
      const readable = Math.min(row.inMs, row.wordsReadableByMs);
      expect(animation.pose(readable / row.inMs).opacity, row.id).toBeCloseTo(1, 9);
      expect(animation.pose((readable / row.inMs) * 0.5).opacity, row.id).toBeCloseTo(0.5, 9);
      expect(animation.pose(1)).toEqual({ opacity: 1, transform: '', clip: '', origin: '' });
      for (const p of [0, 0.25, 0.5, 1]) expect(animation.pose(p).transform, row.id).toBe('');
    }
  });

  it('is null for any id that is not a registered template animation', () => {
    for (const id of ['', 'lt29-', 'lt29-motion-', 'lt29-motion-not-a-template', 'slide-left-steady'])
      expect(templateAnimation29(id), id).toBeNull();
  });

  it('goes in and out in its own plan lengths, and in 250 and 180 ms where the movement is calm', () => {
    for (const row of TEMPLATE_ANIMATION_ROWS_29) {
      const animation = animationById(row.id);
      expect([animationLength(animation, 'in', 3), animationLength(animation, 'out', 3)], row.id).toEqual([
        row.inMs,
        row.outMs,
      ]);
      const bold = { movement: 'bold', tier: 'pro', reduced: false } as const;
      expect(
        [lowerThirdLiveLength(animation, 'in', 3, bold), lowerThirdLiveLength(animation, 'out', 3, bold)],
        row.id,
      ).toEqual([row.inMs, row.outMs]);
      const calm = { ...bold, movement: 'calm' } as const;
      expect(
        [lowerThirdLiveLength(animation, 'in', 3, calm), lowerThirdLiveLength(animation, 'out', 3, calm)],
        row.id,
      ).toEqual([250, 180]);
    }
  });
});
