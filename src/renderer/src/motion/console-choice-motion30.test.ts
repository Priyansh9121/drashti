import { expect, it, vi } from 'vitest';
import {
  around31,
  choicePlan30,
  cutTo31,
  foldFrames31,
  growMenu31,
  insetOf31,
  menuSource31,
  outsetOf31,
  rowDelay31,
  knobFrames31,
  pillFrames30,
  searchFrames30,
  toggleFrames30,
  type Key31,
} from './console-choice-motion30';
import { inset31 } from './cut31';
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
// alpha.31: a menu grew by scale from .94 at its opener's middle, a movement nobody saw. It grows out of the opener's
// own rectangle now (the owner's twenty small movements), so that rectangle is what is held here.
it('menu grows from the real opener even when final placement is clamped above or beside it', () => {
  const opener = { left: 200, top: 300, width: 40, height: 30 };
  const above = { left: 180, top: 100, width: 192, height: 196 };
  expect(menuSource31(above, { x: 180, y: 334 }, opener)).toEqual(opener);
  const beside = { left: 244, top: 200, width: 192, height: 196 };
  expect(menuSource31(beside, { x: 244, y: 334 }, opener)).toEqual(opener);
});
it('a menu asked for with the right button grows from the pointer, not from the row under it', () => {
  const row = { left: 0, top: 80, width: 300, height: 40 };
  const menu = { left: 120, top: 100, width: 192, height: 196 };
  const pointed = { left: 112, top: 92, width: 16, height: 16 };
  expect(menuSource31(menu, { x: 120, y: 100 }, row)).toEqual(pointed);
  // Nor from what has the keyboard somewhere else in the window.
  expect(menuSource31(menu, { x: 120, y: 100 }, { left: 900, top: 600, width: 80, height: 30 })).toEqual(
    pointed,
  );
  expect(menuSource31(menu, { x: 120, y: 100 }, null)).toEqual(pointed);
});
it('a menu’s face starts as the button’s own rectangle and ends as the menu’s', () => {
  const whole = { left: 100, top: 50, width: 200, height: 250 };
  expect(cutTo31(whole, { left: 220, top: 50, width: 80, height: 30 }, 10)).toBe(
    inset31(whole, [0, 0, 220, 120], '10px'),
  );
  expect(cutTo31(whole, { left: 100, top: 84, width: 200, height: 216 }, 10, 1)).toBe(
    inset31(whole, [35, 1, 1, 1], '9px'),
  );
});
it('the glass edge is there while a menu opens: its face carries the lights that lie within, a plain menu’s none', () => {
  // As the browser gives them back: the colour first, `inset` last.
  const [light, line, shadow] = [
    'rgba(255, 255, 255, 0.58) 0px 1px 0px 0px inset',
    'color(srgb 1 1 1 / 0.09) 0px 0px 0px 1px inset',
    'rgba(0, 0, 0, 0.6) 0px 24px 48px -12px',
  ];
  expect(insetOf31([light, line, shadow].join(', '))).toBe([light, line].join(', '));
  expect(insetOf31(shadow)).toBe('none');
  expect(insetOf31('none')).toBe('none');
  // Its shadow comes at the menu's own place, before the face is there: with no light of the edge in it.
  expect(outsetOf31([light, line, shadow].join(', '))).toBe(shadow);
  expect(outsetOf31('none')).toBe('none');
});
const LIGHT = 'rgba(255, 255, 255, 0.58) 0px 1px 0px 0px inset';
const SHADOW = 'rgba(0, 0, 0, 0.6) 0px 24px 48px -12px';
const MENU = { left: 100, top: 84, width: 200, height: 216 };
const BUTTON = { left: 100, top: 50, width: 80, height: 30 };
/** What a menu of no rows is drawn with as it grows out of `BUTTON`: each part's style, and what plays on it. */
function grown(key?: Key31) {
  const made: Paint[] = [];
  class Paint {
    style: Record<string, string> = {};
    children = [];
    played: Keyframe[][] = [];
    ownerDocument = { createElement: () => new Paint() };
    append = () => undefined;
    prepend = () => undefined;
    replaceChildren = () => undefined;
    querySelectorAll = () => [];
    getBoundingClientRect = () => MENU;
    constructor() {
      made.push(this);
    }
    animate(frames: Keyframe[]) {
      this.played.push(frames);
    }
  }
  vi.stubGlobal('getComputedStyle', () => ({
    borderTopLeftRadius: '10px',
    borderTopWidth: '1px',
    overflowY: 'visible',
    boxShadow: `${LIGHT}, ${SHADOW}`,
  }));
  const [menu, face, rows] = [new Paint(), new Paint(), new Paint()].map((part) => part as unknown);
  growMenu31(menu as HTMLElement, face as HTMLElement, rows as HTMLElement, BUTTON, key ? { key } : {});
  vi.unstubAllGlobals();
  return { made, face: face as Paint };
}
it('the light along a menu’s edge comes with its shadow, when the face is there: before, it was a second edge across it', () => {
  const { made } = grown();
  const seen = (boxShadow: string) => made.find((part) => part.style['boxShadow'] === boxShadow)?.played;
  expect(seen(LIGHT)).toEqual([[{ opacity: 0 }, { opacity: 0, offset: 0.4 }, { opacity: 1 }]]);
  expect(seen(SHADOW)).toEqual(seen(LIGHT));
});
it('a menu begins as its button: its place, its corners and its colour, which is gone in a third of the way; from a pointer it has none', () => {
  const whole = around31(BUTTON, MENU);
  const { made, face } = grown({ ground: 'rgb(10, 20, 30)', round: 15 });
  expect(face.played[0]).toEqual([
    { clipPath: cutTo31(whole, BUTTON, 15) },
    { clipPath: cutTo31(whole, MENU, 10) },
  ]);
  const worn = made.filter((part) => part.style['background'] === 'rgb(10, 20, 30)');
  expect(worn.map((part) => part.played)).toEqual([
    [[{ opacity: 1 }, { opacity: 0, offset: 0.35 }, { opacity: 0 }]],
  ]);
  expect(grown().face.played[0]?.[0]).toEqual({ clipPath: cutTo31(whole, BUTTON, 10) });
  // A quiet button has no colour to bring along: the menu's own ground is there from the start.
  expect(grown({ ground: null, round: 15 }).made.some((part) => part.style['background'])).toBe(false);
});
it('its first eight rows follow one after another, and no row waits longer', () => {
  expect([0, 1, 7, 8, 30].map(rowDelay31)).toEqual([54, 72, 180, 180, 180]);
});
it('a menu folds back towards what it came out of, inside its own box, and from as far as it had grown', () => {
  const menu = { left: 100, top: 84, width: 200, height: 216 };
  const button = { left: 220, top: 50, width: 80, height: 30 };
  expect(foldFrames31(menu, button, 10)).toEqual([
    { clipPath: inset31(menu, [0, 0, 0, 0], '10px') },
    { clipPath: inset31(menu, [0, 0, 188, 120], '10px') },
  ]);
  // Inside its line of 1 px.
  expect(foldFrames31(menu, button, 10, 1, 1)[1]).toEqual({
    clipPath: inset31(menu, [1, 1, 189, 121], '9px'),
  });
  expect(foldFrames31(menu, button, 10, 0)[0]).toEqual({
    clipPath: inset31(menu, [-34, 0, 220, 120], '10px'),
  });
});
it('search animates only paint transform and opacity, leaving input focus immediately usable', () => {
  expect(
    searchFrames30(true).every((f) => Object.keys(f).every((k) => ['transform', 'opacity'].includes(k))),
  ).toBe(true);
  expect(searchFrames30(true)[0]).toEqual({ transform: 'scaleX(0.176)', opacity: 0 });
});
