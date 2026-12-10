import { describe, expect, it } from 'vitest';
import {
  LOWER_THIRD_MOTIONS,
  MOTION_PERIOD_MS,
  motionAt,
  motionPieces,
} from '../../../shared/lower-third-styles';
import { animationById, animationFrame } from '../../../shared/lower-third-animations';
import { CHOREOGRAPHIES, CHOREOGRAPHY_IDS } from '../../../shared/lower-third-choreographies';
import { DEFAULT_LOWER_THIRD_LOOK } from '../../../shared/lower-thirds';
import { WARM_BACKGROUNDS, WARM_BACKGROUNDS_SCENE, WARM_FLARES, warmScenes } from './WarmUp';

/*
 * The warm-up draws every moving background of the Lower Thirds studio (Session 58, Q58-18). Until now none was drawn
 * in it (its lower thirds all have the default look, no moving background), so a screen with a graphics chip made
 * what a background draws the first time one went up in a show. One scene now draws them all, from the registry (one
 * added there is warmed too), each a small lower third at two moments of its loop; on the hall's screens and the
 * stream's page, never the LIVE picture (the operator's own, and the opening waits for its warm-up).
 */

const BEFORE = 1_800_000_000_000;
const ALL = LOWER_THIRD_MOTIONS.filter((m) => m !== 'none');

describe('the warm-up’s moving backgrounds', () => {
  it('one scene draws every moving background in the registry, each at two moments or more, on the hall’s screens and the stream’s page only, nothing of the show under it', () => {
    const scenes = warmScenes().filter((s) => s.key === WARM_BACKGROUNDS_SCENE);
    expect(scenes).toHaveLength(1);
    const scene = scenes[0];
    expect(scene?.pages).toEqual(['output', 'stream']);
    const canvas = { width: 1920, height: 1080 };
    expect(scene?.draw?.(false, BEFORE, canvas, null) ?? null).toBeNull();
    expect(scene?.draw?.(true, BEFORE, canvas, null)).toBeTruthy();
    // A key and fill pair's key page draws them as Scene draws its picture there: white, under the key's filter.
    const keyed = scene?.draw?.(true, BEFORE, canvas, 'key') as { props?: { matte?: unknown } } | null;
    expect(keyed?.props?.matte).toBe('key');
    const state = scene?.state(true, BEFORE);
    expect(state?.layers.slide).toBeNull();
    expect(state?.layers.lowerThird).toBeNull();
    expect(ALL.length).toBeGreaterThanOrEqual(8);
    for (const motion of ALL) {
      const parts = WARM_BACKGROUNDS.filter((b) => b.motion === motion).map((b) => b.part);
      expect(parts.length, motion).toBeGreaterThanOrEqual(2);
      expect(new Set(parts).size, motion).toBe(parts.length);
      for (const part of parts) expect(part > 0 && part < 1, `${motion} at ${String(part)}`).toBe(true);
    }
    expect(new Set(WARM_BACKGROUNDS.map((b) => b.motion))).toEqual(new Set(ALL));
    // Two moments each, a third only where a piece showed at neither (one of the twelve's confetti, 14 Nov).
    expect(WARM_BACKGROUNDS.length).toBeLessThanOrEqual(3 * ALL.length);
    // Every other scene is every page's, as before.
    for (const s of warmScenes())
      if (s.key !== WARM_BACKGROUNDS_SCENE) expect(s.pages, s.key).toBeUndefined();
  });

  it('every piece of every background shows at one of its moments, so the warm-up draws each', () => {
    for (const motion of ALL) {
      const count = motionPieces(motion, { ...DEFAULT_LOWER_THIRD_LOOK, motion }).length;
      const parts = WARM_BACKGROUNDS.filter((b) => b.motion === motion).map((b) => b.part);
      const period = MOTION_PERIOD_MS[motion];
      for (let i = 0; i < count; i += 1) {
        const most = Math.max(
          ...parts.map((part) => motionAt(motion, period * (10 + part), count)[i]?.opacity ?? 0),
        );
        expect(most, `${motion} piece ${String(i)}`).toBeGreaterThan(0.05);
      }
    }
  });

  it('draws each kind of alpha.28 flare (a glint, a block, a frame) once, at a moment of its in where it shows', () => {
    const kinds = new Set(CHOREOGRAPHY_IDS.map((id) => CHOREOGRAPHIES[id].flare).filter(Boolean));
    expect(new Set(WARM_FLARES.map((f) => CHOREOGRAPHIES[f.choreography].flare))).toEqual(kinds);
    expect(WARM_FLARES).toHaveLength(kinds.size);
    for (const { choreography, part } of WARM_FLARES) {
      const c = CHOREOGRAPHIES[choreography];
      const frame = animationFrame(animationById(choreography), 'in', c.inMs * part, 2);
      expect(frame.flare?.opacity ?? 0, choreography).toBeGreaterThan(0.5);
    }
  });
});
