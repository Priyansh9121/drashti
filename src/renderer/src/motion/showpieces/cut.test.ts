import { describe, expect, it } from 'vitest';
import { cutTo31, foldFrames31 } from '../console/console-choice-motion';
import { inset31, share31 } from './cut';
import { drawnFrames31, round31 } from '../cards/edge-light';
import { pourFrames31 } from './pour';
import { pulledFrame31 } from '../cards/rubber';
import { slideFrames31 } from '../cards/slide-beside';

/** As the browser works it out in a box of this size: the four sides, then the corners across and down, all in px. */
function pxOf(cut: string, box: { width: number; height: number }) {
  const [, sides = '', across = '', down = ''] = /^inset\((.+?)(?: round (.+) \/ (.+))?\)$/u.exec(cut) ?? [];
  const of = (words: string, whole: (i: number) => number) =>
    [...words.matchAll(/(-?[\d.]+)%/gu)].map(([, n], i) => (Number(n) * whole(i)) / 100);
  return {
    sides: of(sides, (i) => (i % 2 ? box.width : box.height)),
    across: of(across, () => box.width),
    down: of(down, () => box.height),
  };
}

/*
 * On a Mac's screen (2 px to the point) Chromium 152 paints the px of a moving clip-path at half: a menu began at twice
 * its button's size, a notice's pill was twice as wide, and each jumped to its place at the end (23 Dec).
 */
describe('a cut that moves is written in shares of its box', () => {
  const box = { left: 100, top: 50, width: 240, height: 80 };

  it('says the same cut as the px it is asked for in, its corners as round both ways', () => {
    const { sides, across, down } = pxOf(inset31(box, [8, 24, -6, -2], '12px'), box);
    [8, 24, -6, -2].forEach((px, i) => {
      expect(sides[i]).toBeCloseTo(px, 3);
    });
    expect(across[0]).toBeCloseTo(12, 3);
    expect(down[0]).toBeCloseTo(12, 3);
  });

  it('takes a border’s own words: four corners, and those that are not round alike both ways', () => {
    const four = pxOf(inset31(box, [0, 0, 0, 0], '8px 8px 0px 4px'), box);
    [8, 8, 0, 4].forEach((px, i) => {
      expect(four.across[i]).toBeCloseTo(px, 3);
      expect(four.down[i]).toBeCloseTo(px, 3);
    });
    const oval = pxOf(inset31(box, [0, 0, 0, 0], '9px 11px / 10px'), box);
    expect(oval.across.map(Math.round)).toEqual([9, 11]);
    expect(oval.down.map(Math.round)).toEqual([10]);
    expect(inset31(box, [0, 0, 0, 0], '50%')).toBe('inset(0% 0% 0% 0% round 50% / 50%)');
  });

  it('keeps the round ends of a pill, whose radius the browser gives as a very large number', () => {
    const { across, down } = pxOf(inset31(box, [0, 0, 0, 0], '3.35544e+07px'), box);
    expect(across[0]).toBeCloseTo(3.35544e7, 0);
    expect(down[0]).toBeCloseTo(3.35544e7, 0);
  });

  it('is a cut the browser takes, whatever the box: of no size, or a number that is all but nothing', () => {
    expect(share31(4, 0)).toBe('0%');
    expect(inset31({ width: 0, height: 0 }, [1, 1, 1, 1], '3px')).toBe('inset(0% 0% 0% 0% round 0% / 0%)');
    expect(inset31(box, [1e-9, 0, 0, 0], '1.5e-7px')).toBe('inset(0% 0% 0% 0% round 0% / 0%)');
  });

  it('is used by all that moves by a cut alone, or with a transform: no px in any', () => {
    const button = { left: 120, top: 20, width: 60, height: 30 };
    const cuts = [
      cutTo31(box, button, 10),
      ...foldFrames31(box, button, 10, 0.5, 1).map((frame) => frame['clipPath']),
      ...pourFrames31(button, box, { from: 8, to: 12 }).map((frame) => frame['clipPath']),
      ...slideFrames31({ by: 84, foot: 36, box }).map((frame) => frame['clipPath']),
      ...drawnFrames31(round31(200, 30, 50), 200, 30).map((frame) => frame['clipPath']),
      pulledFrame31('y', 12, box).clipPath,
    ];
    expect(cuts).toHaveLength(14);
    for (const cut of cuts) expect(cut).toMatch(/^(?:inset|polygon)\((?:-?[\d.]+%|round|\/|[ ,])+\)$/u);
  });
});
