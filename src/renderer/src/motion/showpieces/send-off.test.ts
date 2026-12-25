// eslint-disable-next-line no-restricted-imports -- only this test: a style sheet comes empty to a unit test any other way
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { arcOf, nearestOn, PLANE, planeFrames } from './send-off';

/** A frame's place and lean. */
function at(frame: Keyframe | undefined) {
  const [x = NaN, y = NaN, lean = NaN] = (
    String(frame?.['transform']).match(/-?[\d.]+(?=px|deg)/gu) ?? []
  ).map(Number);
  return { x, y, lean };
}
const key = { x: 400, y: 500 };

describe('the paper plane', () => {
  it('leaves the middle of its key and lands where what was sent stands, over an arc', () => {
    const message = { x: 260, y: 360 };
    const frames = planeFrames(key, message, true);
    expect(frames).toHaveLength(PLANE.steps + 1);
    expect(at(frames[0])).toMatchObject(key);
    expect(at(frames.at(-1))).toMatchObject(message);
    // Off the straight line between the two: an arc.
    const { x, y } = at(frames[PLANE.steps / 2]);
    const straight = Math.abs((message.x - key.x) * (key.y - y) - (key.x - x) * (message.y - key.y));
    expect(straight / Math.hypot(message.x - key.x, message.y - key.y)).toBeGreaterThan(12);
  });

  it('is gone just off the nearest edge of what was sent, never over its words', () => {
    const sides = { left: 200, right: 420, width: 220, top: 250, bottom: 330 };
    const box = sides as DOMRectReadOnly;
    expect(nearestOn(box, key)).toEqual({ x: 400, y: 335 });
    expect(nearestOn(box, { x: 500, y: 500 })).toEqual({ x: 406, y: 335 });
    expect(nearestOn(box, { x: 100, y: 290 })).toEqual({ x: 214, y: 290 });
    // A badge narrower than twice the margin: its middle.
    expect(nearestOn({ ...sides, right: 220, width: 20 } as DOMRectReadOnly, key)).toEqual({
      x: 210,
      y: 335,
    });
  });

  it('goes over the higher of two places beside each other, its nose first up and then down', () => {
    const badge = { x: 700, y: 500 };
    expect(arcOf(key, badge).y).toBeLessThan(key.y - 60);
    const frames = planeFrames(key, badge, true);
    expect(at(frames[2]).lean).toBeLessThan(-10);
    expect(at(frames.at(-2)).lean).toBeGreaterThan(10);
  });

  it('turns back on its way when it was refused, and comes home', () => {
    const frames = planeFrames(key, { x: 476, y: 466 }, false);
    expect(at(frames.at(-1))).toMatchObject(key);
    const far = Math.max(...frames.map((frame) => at(frame).x));
    expect(far).toBeGreaterThan(key.x + 20);
    expect(far).toBeLessThan(476);
  });

  it('has no line drawing of the window styled again as something comes over it', () => {
    // A part found by its place among others, inside another found so: whatever comes last into the page (a menu, a
    // tip, a notice) makes the window itself no longer the last there, and every such part in it was looked at again.
    const css = readFileSync('src/renderer/src/motion/showpieces/send-off.css', 'utf8');
    expect(css).not.toMatch(/-child\)?\s*[ >+~]\s*[\w[.]/u);
  });

  it('is over in under 600 ms, seen in its middle, and moves nothing but its place and how clear it is', () => {
    expect(PLANE.away).toBeLessThan(600);
    for (const sent of [true, false]) {
      const frames = planeFrames(key, { x: 300, y: 300 }, sent);
      expect(frames[PLANE.steps / 2]?.['opacity']).toBe(1);
      expect(frames.at(-1)?.['opacity']).toBe(0);
      for (const frame of frames)
        expect(Object.keys(frame).sort()).toEqual(['offset', 'opacity', 'transform']);
    }
  });
});
