import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  LOWER_THIRD_MOTIONS,
  MOTION_PERIOD_MS,
  motionAt,
  motionPieces,
} from '../../../../shared/lower-thirds/templates/lower-third-styles';
import {
  animationById,
  animationFrame,
} from '../../../../shared/lower-thirds/designs/lower-third-animations';
import {
  CHOREOGRAPHIES,
  CHOREOGRAPHY_IDS,
} from '../../../../shared/lower-thirds/designs/lower-third-choreographies';
import { LOWER_THIRD_FONT_CHOICES } from '../../../../shared/lower-thirds/templates/lower-third-fonts';
import { DEFAULT_LOWER_THIRD_LOOK } from '../../../../shared/lower-thirds/lower-thirds';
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
/** The scene of alpha.28's flares, a scene of its own (12 Dec: F25, they had been drawn among the backgrounds). */
const FLARES_SCENE = 'lower-third-flares';
/** The families only the Lower Thirds studio uses: none is asked for while a page starts (Session 55). */
const STUDIO = LOWER_THIRD_FONT_CHOICES.filter((c) => c.bundled === 'studio').flatMap((c) => c.families);
const CANVAS = { width: 1920, height: 1080 };
/** What a warm-up scene draws part-way on a page, as markup ('' when it draws nothing of its own). */
const markupOf = (key: string): string => {
  const node = warmScenes()
    .find((s) => s.key === key)
    ?.draw?.(true, BEFORE, CANVAS, null);
  return node ? renderToStaticMarkup(node as ReactElement) : '';
};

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
      if (s.key !== WARM_BACKGROUNDS_SCENE && s.key !== FLARES_SCENE) expect(s.pages, s.key).toBeUndefined();
  });

  it('the backgrounds’ scene draws the moving backgrounds alone, each a lower third of its own, no flare among them', () => {
    const drawn = markupOf(WARM_BACKGROUNDS_SCENE);
    const motions = [...drawn.matchAll(/data-lt-motion="([^"]*)"/gu)].map((m) => m[1]);
    expect(motions).toEqual(WARM_BACKGROUNDS.map((b) => b.motion));
    expect(drawn).not.toContain('data-lt-flare');
  });

  it('the flares draw in a scene of their own, on the hall’s screens and the stream’s page only: each kind once, nothing else', () => {
    const scenes = warmScenes().filter((s) => s.key === FLARES_SCENE);
    expect(scenes).toHaveLength(1);
    const scene = scenes[0];
    expect(scene?.pages).toEqual(['output', 'stream']);
    expect(scene?.draw?.(false, BEFORE, CANVAS, null) ?? null).toBeNull();
    const keyed = scene?.draw?.(true, BEFORE, CANVAS, 'key') as { props?: { matte?: unknown } } | null;
    expect(keyed?.props?.matte).toBe('key');
    expect(scene?.state(true, BEFORE).layers.lowerThird).toBeNull();
    const drawn = markupOf(FLARES_SCENE);
    expect([...drawn.matchAll(/data-lt-animation="([^"]*)"/gu)].map((m) => m[1])).toEqual(
      WARM_FLARES.map((f) => f.choreography),
    );
    expect([...drawn.matchAll(/data-lt-motion="([^"]*)"/gu)].map((m) => m[1])).toEqual(
      WARM_FLARES.map(() => 'none'),
    );
    expect(drawn.match(/data-lt-flare=/gu) ?? []).toHaveLength(WARM_FLARES.length);
  });

  it('no warm-up scene asks for a studio font: every lower third it draws has its words in Noto Sans (Session 55)', () => {
    expect(STUDIO.length).toBeGreaterThan(0);
    for (const s of warmScenes()) {
      const drawn = markupOf(s.key);
      for (const font of [...drawn.matchAll(/data-lt-font="([^"]*)"/gu)].map((m) => m[1]))
        expect(font, s.key).toBe(DEFAULT_LOWER_THIRD_LOOK.font);
      for (const family of STUDIO) expect(drawn.includes(family), `${s.key}: ${family}`).toBe(false);
    }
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
