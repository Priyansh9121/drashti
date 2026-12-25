import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { animationById, animationFrame } from '../../shared/lower-thirds/designs/lower-third-animations';
import {
  CHOREOGRAPHIES,
  CHOREOGRAPHY_IDS,
} from '../../shared/lower-thirds/designs/lower-third-choreographies';
import { ALPHA28_DESIGNS } from '../../shared/lower-thirds/designs/lower-third-designs-28';
import { MAX_LIGHT_IDS, MAX_LIGHTS } from '../../shared/lower-thirds/designs/lower-third-max';

// The clips ship with the renderer (render/lower-third/max/max-light.ts imports them); read here, where tests may read files.
const CLIPS = join(__dirname, '../../renderer/src/render/max');
const MB = 1024 * 1024;
const sizeOf = (dir: string): number =>
  readdirSync(dir).reduce((sum, name) => {
    const path = join(dir, name);
    return sum + (statSync(path).isDirectory() ? sizeOf(path) : statSync(path).size);
  }, 0);

interface Timing {
  fps: number;
  loopFps: number;
  inMs: number;
  outMs: number;
  loopMs: number;
  inHead: number[];
  outHead: number[];
}
const timingOf = (id: string) => JSON.parse(readFileSync(join(CLIPS, id, 'timing.json'), 'utf8')) as Timing;
const frames = (ms: number, fps: number) => Math.round((ms * fps) / 1000);
const MAX = CHOREOGRAPHY_IDS.filter((id) => CHOREOGRAPHIES[id].tier === 'max');
/** The two emblems: a saved lower third still plays their movement, and never their films, which are gone. */
const NO_FILM = ['diya-flame', 'golden-lotus'];
const FILMED = MAX_LIGHT_IDS.filter((id) => !NO_FILM.includes(id));

describe('the Max lights (alpha.28): Blender light over the live panel and words', () => {
  it('each ships its in, out and loop as VP9 WebM with its timing, small: 1.5 MB a template, 12 MB in all', () => {
    expect(FILMED).toHaveLength(4);
    for (const id of FILMED) {
      for (const clip of ['in', 'out', 'loop']) {
        const bytes = readFileSync(join(CLIPS, id, `${clip}.webm`));
        // An EBML header, and the WebM doc type.
        expect(bytes.subarray(0, 4).toString('hex'), `${id} ${clip}`).toBe('1a45dfa3');
        expect(bytes.subarray(0, 64).includes(Buffer.from('webm')), `${id} ${clip}`).toBe(true);
      }
      expect(sizeOf(join(CLIPS, id)), id).toBeLessThanOrEqual(1.5 * MB);
    }
    expect(sizeOf(CLIPS)).toBeLessThanOrEqual(12 * MB);
    expect(readdirSync(CLIPS).sort()).toEqual([...MAX_LIGHT_IDS].sort());
  });

  it('the diya and the lotus have no film, only their timing: no symbol is drawn by itself', () => {
    for (const id of NO_FILM) expect(readdirSync(join(CLIPS, id)), id).toEqual(['timing.json']);
  });

  it('are timed as their Blender scripts rendered them: the light is where the app says, frame by frame', () => {
    for (const id of MAX_LIGHT_IDS) {
      const light = MAX_LIGHTS[id];
      const t = timingOf(id);
      expect([t.fps, t.loopFps, t.inMs, t.outMs, t.loopMs], id).toEqual([
        light.fps,
        light.loopFps,
        light.inMs,
        light.outMs,
        light.loopMs,
      ]);
      expect(t.inHead, id).toHaveLength(frames(light.inMs, light.fps));
      expect(t.outHead, id).toHaveLength(frames(light.outMs, light.fps));
      for (const [f, head] of t.inHead.entries())
        expect(
          Math.abs(light.headIn(f / (t.inHead.length - 1)) - head),
          `${id} in ${String(f)}`,
        ).toBeLessThan(0.002);
      for (const [f, head] of t.outHead.entries())
        expect(
          Math.abs(light.headOut(f / (t.outHead.length - 1)) - head),
          `${id} out ${String(f)}`,
        ).toBeLessThan(0.002);
    }
  });

  it('each Max choreography has its light, a Pro flare to play without it, and its light’s lengths and loop', () => {
    expect(MAX.length).toBeGreaterThanOrEqual(1);
    for (const id of MAX) {
      const c = CHOREOGRAPHIES[id];
      expect(c.light, id).toBeDefined();
      if (!c.light) continue;
      const light = MAX_LIGHTS[c.light];
      expect(c.flare, id).toBeDefined();
      expect([c.inMs, c.outMs, c.idle?.periodMs], id).toEqual([light.inMs, light.outMs, light.loopMs]);
      expect(
        ALPHA28_DESIGNS.some((d) => d.animation === id && d.tier === 'max'),
        id,
      ).toBe(true);
    }
  });

  it('Golden streak: its panel opens behind the light and closes behind it going back', () => {
    const a = animationById('lt28-golden-streak');
    const light = MAX_LIGHTS['golden-streak'];
    const rightCut = (clip: string) => Number(/inset\([^ ]+ ([\d.]+)%/u.exec(clip)?.[1] ?? 0);
    for (let i = 1; i < 20; i++) {
      const p = i / 20;
      const into = animationFrame(a, 'in', p * light.inMs, 2).panel;
      const out = animationFrame(a, 'out', p * light.outMs, 2).panel;
      if (light.headIn(p) > 0 && light.headIn(p) < 1)
        expect(
          Math.abs(rightCut(into?.clip ?? '') - 100 * (1 - light.headIn(p))),
          `in ${String(p)}`,
        ).toBeLessThan(0.5);
      if (light.headOut(p) > 0 && light.headOut(p) < 1)
        expect(
          Math.abs(rightCut(out?.clip ?? '') - 100 * (1 - light.headOut(p))),
          `out ${String(p)}`,
        ).toBeLessThan(0.5);
    }
  });
});
