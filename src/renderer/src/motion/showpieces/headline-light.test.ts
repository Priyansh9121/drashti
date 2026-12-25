import { expect, it, vi } from 'vitest';
import { APPROVED_COLOURS_30, metalWords31 } from '../../../../shared/appearance/colours/approved-look';
import { GLASS_COUNT } from '../../../../shared/appearance/colours/colour-count.fixture';
import { headlineLight31, LIGHTS31, nearestLight31 } from './headline-light';

/** The metal as operator/today/layout-today.css lays it (tests/rules/look/top-bar-and-tools/today-big.test.ts holds it to this): in letters' heights. */
const WIDE = 7.6;
const HIGH = 1.7;
const TURN = (100 * Math.PI) / 180;
/** Where `share` of the gradient lies on the line through the middle of the letters. */
const alongLine = (share: number) => {
  const length = WIDE * Math.sin(TURN) + HIGH * Math.abs(Math.cos(TURN));
  return WIDE / 2 + ((share - 0.5) * length) / Math.sin(TURN);
};
const metals = APPROVED_COLOURS_30.map(({ id, t }) => [id, metalWords31(t)] as const).filter(([, metal]) =>
  metal.includes('%'),
);

it('knows where the two lights of every colour’s metal stand', () => {
  expect(metals.length).toBe(52 + GLASS_COUNT);
  for (const light of LIGHTS31)
    expect([22, 80].map((at) => alongLine(at / 100).toFixed(2))).toContain(light.toFixed(2));
  for (const [id, metal] of metals)
    for (const at of [22, 80]) expect(metal, id).toMatch(new RegExp(`#[0-9a-f]{6} ${String(at)}%`, 'u'));
});

it('shows no edge where the moved metal meets itself: one paint at both its ends, as far in as its slant reaches', () => {
  const slant = (HIGH * Math.abs(Math.cos(TURN))) / (WIDE * Math.sin(TURN) + HIGH * Math.abs(Math.cos(TURN)));
  for (const [id, metal] of metals) {
    const stops = metal.split(',').map((stop) => stop.split(' '));
    const paints = [stops[0], stops[1], stops.at(-2), stops.at(-1)].map((stop) => stop?.[0]);
    expect(new Set(paints).size, id).toBe(1);
    expect(Number.parseFloat(stops[1]?.[1] ?? '') / 100, id).toBeGreaterThan(slant);
    expect(1 - Number.parseFloat(stops.at(-2)?.[1] ?? '') / 100, id).toBeGreaterThan(slant);
  }
});

/** A page of one greeting, 100 px from the left with letters 50 px high, and a frame that comes when asked for. */
function page(unfolding = false) {
  const style = new Map<string, string>();
  const marks = new Set<string>();
  const frames: (() => void)[] = [];
  const set = vi.fn((name: string, value: string) => void style.set(name, value));
  const words = {
    querySelector: () => (unfolding ? {} : null),
    setAttribute: (name: string) => marks.add(name),
    removeAttribute: (name: string) => marks.delete(name),
    style: { setProperty: set, removeProperty: (name: string) => style.delete(name) },
  };
  const upper = { closest: () => ({ querySelector: () => words }) } as unknown as Element;
  const elsewhere = { closest: () => null } as unknown as Element;
  const win = {
    requestAnimationFrame: (draw: () => void) => frames.push(draw),
    cancelAnimationFrame: () => void frames.splice(0),
    getComputedStyle: () => ({ fontSize: '50px' }),
  } as unknown as Window;
  const light = headlineLight31(win, () => ({ left: 100 }));
  const frame = () => {
    for (const draw of frames.splice(0)) draw();
  };
  return { light, upper, elsewhere, style, marks, set, frame };
}

it('moves the metal once a frame, the light nearest to the hand under it, and keeps that light all the way', () => {
  expect(nearestLight31(0)).toBe(LIGHTS31[0]);
  expect(nearestLight31(7)).toBe(LIGHTS31[1]);
  const { light, upper, style, marks, set, frame } = page();
  light.follow(upper, 100);
  light.follow(upper, 120);
  light.follow(upper, 150);
  expect(set).not.toHaveBeenCalled();
  frame();
  expect(set).toHaveBeenCalledTimes(1);
  expect(style.get('--light31')).toBe(`${(1 - LIGHTS31[0]).toFixed(3)}em`);
  expect(marks.has('data-lit31')).toBe(true);
  // At the far end of the words: still the first light, which would else jump.
  light.follow(upper, 100 + 7 * 50);
  frame();
  expect(style.get('--light31')).toBe(`${(7 - LIGHTS31[0]).toFixed(3)}em`);
});

it('goes back to its still place as the mouse leaves, or as a flourish may play no more', () => {
  const { light, upper, elsewhere, style, marks, frame } = page();
  for (const leave of [
    () => light.follow(elsewhere, 400),
    () => light.follow(null, 150),
    () => light.back(),
  ]) {
    light.follow(upper, 150);
    frame();
    expect(style.size).toBe(1);
    // A place still to be drawn is not drawn after it left.
    light.follow(upper, 180);
    leave();
    frame();
    expect(style.size).toBe(0);
    expect(marks.size).toBe(0);
  }
});

it('waits while the words still unfold', () => {
  const { light, upper, set, frame } = page(true);
  light.follow(upper, 150);
  frame();
  expect(set).not.toHaveBeenCalled();
});
