import { expect, it } from 'vitest';
import {
  choicePlan30,
  menuOrigin30,
  knobFrames31,
  pillFrames30,
  searchFrames30,
  toggleFrames30,
} from './console-choice-motion30';
it.each(['toggle', 'pill', 'menu', 'search'] as const)(
  '%s has no animation with reduced or Off eligibility',
  (kind) => {
    expect(choicePlan30(kind, false)).toBeNull();
  },
);
it('uses only the approved choice timings and sample curves', () => {
  for (const kind of ['toggle', 'pill', 'menu', 'search'] as const)
    expect(choicePlan30(kind, true)?.duration).toBe(240);
  expect(String(choicePlan30('pill', true)?.easing).replace(/\s+/gu, '')).toBe(
    'cubic-bezier(0.77,0,0.175,1)',
  );
});
it('toggle paints squash at40percent with only transform and keeps its target stationary', () => {
  const frames = toggleFrames30(-20);
  expect(frames.map((f) => f.offset)).toEqual([0, 0.4, 1]);
  expect(frames[0]?.easing).toBe('cubic-bezier(0.23, 1, 0.32, 1)');
  expect(frames[1]?.['transform']).toContain('scale(1.3333333333333333, 0.875)');
  expect(frames[2]?.['transform']).toContain('translateX(0px)');
  expect(
    frames.every((f) => Object.keys(f).every((k) => ['transform', 'offset', 'easing'].includes(k))),
  ).toBe(true);
});
it('one pill uses transform FLIP including its width, never layout-width animation', () => {
  expect(
    pillFrames30({ left: 10, top: 20, width: 40 }, { left: 70, top: 20, width: 80 })[0]?.['transform'],
  ).toBe('translate(-60px, 0px) scaleX(0.5)');
});
it('the mode’s knob goes the same way as a pill, longer in the middle and past neither end', () => {
  const from = { left: 10, top: 20, width: 40 };
  const to = { left: 50, top: 20, width: 60 };
  const frames = knobFrames31(from, to);
  expect(frames.map((f) => f.offset)).toEqual([0, 0.5, 1]);
  expect(frames[0]?.['transform']).toBe(pillFrames30(from, to)[0]?.['transform']);
  expect(frames[2]?.['transform']).toBe('translate(0px, 0px) scaleX(1)');
  const [x = NaN, wide = NaN] = (
    /translate\((.+?)px.*scaleX\((.+?)\)/u.exec(String(frames[1]?.['transform'])) ?? []
  )
    .slice(1)
    .map(Number);
  expect(wide * to.width).toBeCloseTo(67.2);
  expect(to.left + x).toBeGreaterThanOrEqual(from.left);
  expect(to.left + x + wide * to.width).toBeLessThanOrEqual(to.left + to.width);
});
it('menu grows from the real opener even when final placement is clamped above or beside it', () => {
  expect(menuOrigin30({ left: 200, top: 300, width: 40, height: 30 }, { left: 180, top: 100 })).toBe(
    '40px 215px',
  );
});
it('search animates only paint transform and opacity, leaving input focus immediately usable', () => {
  expect(
    searchFrames30(true).every((f) => Object.keys(f).every((k) => ['transform', 'opacity'].includes(k))),
  ).toBe(true);
  expect(searchFrames30(true)[0]).toEqual({ transform: 'scaleX(0.176)', opacity: 0 });
});
