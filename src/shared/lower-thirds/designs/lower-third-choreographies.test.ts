import { describe, expect, it } from 'vitest';
import {
  type AnimationFrame,
  animationById,
  animationFrame,
  animationLength,
  cutIntoUnits,
  heldFrame,
  isLowerThirdAnimation,
  type Pose,
  REST,
} from './lower-third-animations';
import { CHOREOGRAPHIES, CHOREOGRAPHY_IDS, flareCss, isChoreography } from './lower-third-choreographies';
import { isDesignMotion } from './lower-third-design-motions';
import { DEFAULT_LOWER_THIRD_LOOK } from '../lower-thirds';

/*
 * alpha.28's choreographies (the owner, 10 Dec 2026: "the best ones, the most animated ones… standard templates and
 * pro templates, and max templates"): each moves its panel, accent, a flare (Pro and Max) and its lines or words on
 * its own beat, comes in its own way, goes out its OWN way (not its in played backwards), and, while it is up, may
 * move gently on its own (its idle). Every frame is a pure function of the time, so every screen draws the same one.
 */

const UNITS = [1, 2, 3, 7];
const STEPS = Array.from({ length: 41 }, (_, i) => i / 40);
const range = (n: number) => Array.from({ length: n }, (_, i) => i);

/** Every pose a frame paints for so many units: the box, the panel, the accent, the flare, units and lines. */
function poses(f: AnimationFrame, units: number): Pose[] {
  return [
    f.box,
    f.panel ?? REST,
    f.accent ?? REST,
    ...(f.flare ? [f.flare] : []),
    ...range(units).map((i) => f.unit(i)),
    ...(f.line ? range(Math.min(units, 3)).map((i) => f.line?.(i) ?? REST) : []),
  ];
}

/** Closed: as good as nothing shows of it (no opacity, or a clip closed one way or the other). */
function closed(p: Pose): boolean {
  if (p.opacity === 0) return true;
  const m = /^inset\(([-\d.]+)% ([-\d.]+)% ([-\d.]+)% ([-\d.]+)%\)$/u.exec(p.clip);
  if (!m) return false;
  const [t, r, b, l] = m.slice(1).map(Number) as [number, number, number, number];
  return t + b >= 99.9 || l + r >= 99.9;
}

const hidden = (f: AnimationFrame, units: number) =>
  f.box.opacity === 0 || poses(f, units).slice(1).every(closed);

describe('alpha.28 choreographies', () => {
  it('are kept by id with a lower third, and are neither an animation of the library nor an older design', () => {
    expect(CHOREOGRAPHY_IDS.length).toBeGreaterThanOrEqual(8);
    for (const id of CHOREOGRAPHY_IDS) {
      expect(id, id).toMatch(/^lt28-[a-z0-9-]+$/u);
      expect(isChoreography(id), id).toBe(true);
      expect(isLowerThirdAnimation(id), id).toBe(true);
      expect(isDesignMotion(id), id).toBe(false);
      const a = animationById(id);
      expect(a.id, id).toBe(id);
      expect(a.name, id).toBe(CHOREOGRAPHIES[id].name);
      expect(a.choreography?.tier, id).toBe(CHOREOGRAPHIES[id].tier);
      // A design: the studio keeps its layout (panel, accent, lines) as it does for the designs before it.
      expect(a.composition, id).toBeDefined();
    }
    expect(isChoreography('slide-left-steady')).toBe(false);
    expect(isChoreography('design-lift')).toBe(false);
  });

  it('take their own time in and a shorter time out (exits 30 to 50% quicker), whatever the number of lines', () => {
    for (const id of CHOREOGRAPHY_IDS) {
      const c = CHOREOGRAPHIES[id];
      const a = animationById(id);
      for (const u of UNITS) {
        expect(animationLength(a, 'in', u), id).toBe(c.inMs);
        expect(animationLength(a, 'out', u), id).toBe(c.outMs);
      }
      expect(c.inMs, id).toBeGreaterThanOrEqual(400);
      expect(c.inMs, id).toBeLessThanOrEqual(1600);
      expect(c.outMs / c.inMs, id).toBeGreaterThanOrEqual(0.5);
      expect(c.outMs / c.inMs, id).toBeLessThanOrEqual(0.72);
    }
  });

  it('begin hidden, end at rest with no clip (the flare as it rests), and go out from there to hidden', () => {
    for (const id of CHOREOGRAPHY_IDS) {
      const a = animationById(id);
      const c = CHOREOGRAPHIES[id];
      for (const u of UNITS) {
        const first = animationFrame(a, 'in', 0, u);
        expect(hidden(first, u), `${id} in at 0, ${String(u)}`).toBe(true);
        const last = animationFrame(a, 'in', c.inMs, u);
        const rest = poses(last, u);
        for (const [i, p] of rest.entries()) {
          if (last.flare && p === last.flare) {
            if (c.flare === 'frame') expect(p, `${id} flare`).toEqual(REST);
            else expect(p.opacity, `${id} flare`).toBe(0);
          } else expect(p, `${id} part ${String(i)} at rest, ${String(u)}`).toEqual(REST);
        }
        // Its out starts where its in ended, and ends hidden.
        expect(JSON.stringify(poses(animationFrame(a, 'out', 0, u), u)), id).toBe(JSON.stringify(rest));
        expect(hidden(animationFrame(a, 'out', c.outMs, u), u), `${id} out at end, ${String(u)}`).toBe(true);
      }
    }
  });

  it('bring a logo in (alpha.28): hidden at first, at rest once in, gone once out; Pro and Max pop it on its own beat', () => {
    for (const id of CHOREOGRAPHY_IDS) {
      const a = animationById(id);
      const c = CHOREOGRAPHIES[id];
      for (const u of UNITS) {
        const first = animationFrame(a, 'in', 0, u);
        const gone = animationFrame(a, 'out', c.outMs, u);
        expect(first.logo, `${id} in at 0`).toBeDefined();
        expect(first.box.opacity === 0 || closed(first.logo ?? REST), `${id} in at 0, ${String(u)}`).toBe(
          true,
        );
        expect(animationFrame(a, 'in', c.inMs, u).logo, `${id} in at end`).toEqual(REST);
        expect(animationFrame(a, 'out', 0, u).logo, `${id} out at 0`).toEqual(REST);
        expect(gone.box.opacity === 0 || closed(gone.logo ?? REST), `${id} out at end, ${String(u)}`).toBe(
          true,
        );
      }
      // Standard: with its panel. Pro and Max: a pop of its own, after the panel has begun to open.
      const mid = animationFrame(a, 'in', c.inMs * 0.5, 2);
      if (c.tier === 'standard') expect(mid.logo, id).toEqual(mid.panel ?? REST);
      else
        expect(
          STEPS.some((s) =>
            (animationFrame(a, 'in', s * c.inMs, 2).logo?.transform ?? '').includes('scale('),
          ),
          id,
        ).toBe(true);
    }
  });

  it('go out their own way: an out frame is not the in played backwards', () => {
    for (const id of CHOREOGRAPHY_IDS) {
      const a = animationById(id);
      const c = CHOREOGRAPHIES[id];
      const differs = STEPS.some((s) => {
        const out = animationFrame(a, 'out', s * c.outMs, 2);
        const back = animationFrame(a, 'in', (1 - s) * c.inMs, 2);
        return JSON.stringify(poses(out, 2)) !== JSON.stringify(poses(back, 2));
      });
      expect(differs, id).toBe(true);
    }
  });

  it('draw every frame from the time alone, with opacity, transform and an inset clip only: no blur, no filter', () => {
    for (const id of CHOREOGRAPHY_IDS) {
      const a = animationById(id);
      const c = CHOREOGRAPHIES[id];
      for (const phase of ['in', 'out'] as const)
        for (const s of STEPS) {
          const t = s * (phase === 'in' ? c.inMs : c.outMs);
          const once = JSON.stringify(poses(animationFrame(a, phase, t, 3), 3));
          expect(JSON.stringify(poses(animationFrame(a, phase, t, 3), 3)), id).toBe(once);
          for (const p of poses(animationFrame(a, phase, t, 3), 3)) {
            expect(p.filter, id).toBeUndefined();
            expect(p.opacity >= 0 && p.opacity <= 1, id).toBe(true);
            expect(p.transform, id).not.toMatch(/NaN|Infinity/u);
            expect(p.clip === '' || p.clip.startsWith('inset('), id).toBe(true);
          }
        }
    }
  });

  it('Standard ones move at most their panel, accent and lines; Pro and Max may add one flare', () => {
    for (const id of CHOREOGRAPHY_IDS) {
      const c = CHOREOGRAPHIES[id];
      if (c.tier === 'standard') expect(c.flare, id).toBeUndefined();
      const f = animationFrame(animationById(id), 'in', c.inMs / 2, 2);
      expect(f.flare !== undefined, id).toBe(c.flare !== undefined);
    }
  });

  it('while up: still at rest, or an idle that starts and ends at rest and comes round without a jump', () => {
    for (const id of CHOREOGRAPHY_IDS) {
      const a = animationById(id);
      const c = CHOREOGRAPHIES[id];
      const rest = JSON.stringify(poses(animationFrame(a, 'in', c.inMs, 2), 2));
      const held = (since: number) => {
        const f = heldFrame(a, since, 2);
        expect(f, id).not.toBeNull();
        return JSON.stringify(poses(f ?? animationFrame(a, 'in', c.inMs, 2), 2));
      };
      expect(held(0), id).toBe(rest);
      if (!c.idle) {
        expect(held(12_345), id).toBe(rest);
        continue;
      }
      expect(c.idle.periodMs, id).toBeGreaterThanOrEqual(3000);
      expect(held(c.idle.periodMs), id).toBe(rest);
      expect(held(c.idle.periodMs * 3 + 250), id).toBe(held(250));
    }
    expect(heldFrame(animationById('slide-left-steady'), 1000, 2)).toBeNull();
  });

  it('never split a Gujarati or Hindi letter: their lines and words are cut as the language cuts them', () => {
    const lines = ['નમૂના નામ શ્રી', 'नमूना भूमिका क्षेत्र'];
    for (const id of CHOREOGRAPHY_IDS) {
      const a = animationById(id);
      const { pieces, units } = cutIntoUnits(lines, a);
      expect(
        pieces.map((l) => l.map((p) => p.text).join('')),
        id,
      ).toEqual(lines);
      expect(units, id).toBe(a.unit === 'word' ? 6 : 2);
    }
  });

  it('draw their flare as one piece of colour or light, in the look’s own colours, at most one gradient', () => {
    const look = { ...DEFAULT_LOWER_THIRD_LOOK, accent: '#e11d48' };
    for (const id of CHOREOGRAPHY_IDS) {
      const kind = CHOREOGRAPHIES[id].flare;
      if (!kind) continue;
      const css = flareCss(kind, look);
      expect(css['position'], id).toBe('absolute');
      const gradients = JSON.stringify(css).match(/gradient\(/gu) ?? [];
      expect(gradients.length, id).toBeLessThanOrEqual(1);
      expect(JSON.stringify(css), id).not.toMatch(/filter|shadow|backdrop/iu);
      if (kind === 'block' || kind === 'frame') expect(JSON.stringify(css), id).toContain('#e11d48');
    }
  });
});
