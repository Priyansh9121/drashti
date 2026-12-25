import { describe, expect, it } from 'vitest';
import type { LowerThirdLayer, LowerThirdTakeover } from '../../../../shared/engine/state';
import { DEFAULT_LOWER_THIRD_LOOK } from '../../../../shared/lower-thirds/lower-thirds';
import { drawnTakeover29 } from './lower-third-takeover-chain';

const layer = (id: string, shownAt = 0): LowerThirdLayer => ({
  id,
  shownAt,
  lines: ['Placeholder name'],
  look: DEFAULT_LOWER_THIRD_LOOK,
  animation: 'slide-left-steady',
  where: 'both',
});
const [a, b, c, d] = [layer('a'), layer('b', 1000), layer('c', 1200), layer('d', 1300)];
const all = () => true;
const ms = (n: number) => () => n;
/** The Takes into the last of `layers`, most recent first, each at its shownAt. */
const takes = (...layers: LowerThirdLayer[]): LowerThirdTakeover[] =>
  layers
    .slice(1)
    .map((to, i) => ({ from: layers[i] ?? to, at: to.shownAt, toId: to.id }))
    .reverse();

describe('the handover a screen draws from the Takes into a lower third', () => {
  it('one Take: the one it took over, from its time (as before)', () => {
    expect(drawnTakeover29(takes(a, b), b, all, ms(600))).toEqual({ from: a, at: 1000 });
  });

  it('a Take while that handover runs here: carried on, the same one going, on the same clock', () => {
    expect(drawnTakeover29(takes(a, b, c), c, all, ms(600))).toEqual({ from: a, at: 1000 });
    // And again: a third Take still inside it.
    expect(drawnTakeover29(takes(a, b, c, d), d, all, ms(600))).toEqual({ from: a, at: 1000 });
  });

  it('a Take after that handover ended here (a shorter one, Calm’s): the one taken over hands over, whole', () => {
    expect(drawnTakeover29(takes(a, b, c), c, all, ms(150))).toEqual({ from: b, at: 1200 });
  });

  it('carried on at the same share of it, over the new one’s length', () => {
    // 200 ms into a 600 ms handover is a third: a third into the new one's 300 ms is 100 ms before its Take.
    const lengths = new Map([
      ['b', 600],
      ['c', 300],
    ]);
    const drawn = drawnTakeover29(takes(a, b, c), c, all, (to) => lengths.get(to.id) ?? 0);
    expect(drawn?.from).toBe(a);
    expect(drawn?.at).toBeCloseTo(1100, 6);
  });

  it('none where the new one does not hand over here (a template, Standard): it plays its in', () => {
    expect(drawnTakeover29(takes(a, b, c), c, (_from, to) => to.id !== 'c', ms(600))).toBeNull();
  });

  it('where the one taken over did not hand over (it played its in), it is the one going', () => {
    expect(drawnTakeover29(takes(a, b, c), c, (_from, to) => to.id !== 'b', ms(600))).toEqual({
      from: b,
      at: 1200,
    });
  });

  it('never a time that is not a number or is infinite: a zero or infinite length, Takes at one ms, the clock stepped back', () => {
    const into = (b2: LowerThirdLayer, at2: number, at1: number): LowerThirdTakeover[] => [
      { from: b2, at: at2, toId: 'c' },
      { from: a, at: at1, toId: 'b' },
    ];
    const cases: [string, ReturnType<typeof drawnTakeover29>, ReturnType<typeof drawnTakeover29>][] = [
      // A zero-length handover is never running: the one taken over hands over from its Take.
      [
        'zero length, the clock stepped back',
        drawnTakeover29(into(b, 900, 1000), c, all, ms(0)),
        { from: b, at: 900 },
      ],
      ['zero length, one ms', drawnTakeover29(into(b, 1000, 1000), c, all, ms(0)), { from: b, at: 1000 }],
      // Nor is an infinite one (no length at all).
      ['infinite length', drawnTakeover29(takes(a, b, c), c, all, ms(Infinity)), { from: b, at: 1200 }],
      // A running one carried into a new one of zero length: it ends at once, at that Take.
      [
        'into a zero length',
        drawnTakeover29(takes(a, b, c), c, all, (to) => (to.id === 'c' ? 0 : 600)),
        { from: a, at: 1200 },
      ],
      ['one ms', drawnTakeover29(into(b, 1000, 1000), c, all, ms(600)), { from: a, at: 1000 }],
      ['the clock stepped back', drawnTakeover29(into(b, 700, 1000), c, all, ms(600)), { from: a, at: 700 }],
    ];
    for (const [what, drawn, expected] of cases) {
      expect(Number.isFinite(drawn?.at), what).toBe(true);
      expect(drawn, what).toEqual(expected);
    }
  });

  it('a list the wall clock broke (a Take in the middle let go) is read from where it joins, as with every Take', () => {
    // Shown at 5000, 100 (the clock stepped back), 6000 and 6100: the engine keeps those begun within 4 s of the
    // newest, so the one at 100 goes from the middle (lower-third-takeover-chain.test.ts, in Main).
    const [one, two, three, four, five] = [
      layer('one'),
      layer('two'),
      layer('three'),
      layer('four'),
      layer('five'),
    ];
    const t5: LowerThirdTakeover = { from: four, at: 6100, toId: 'five' };
    const t4: LowerThirdTakeover = { from: three, at: 6000, toId: 'four' };
    const t2: LowerThirdTakeover = { from: one, at: 5000, toId: 'two' };
    const broken = [t5, t4, t2];
    const whole = [t5, t4, { from: two, at: 100, toId: 'three' }, t2];
    for (const lengths of [600, 250, 0]) {
      const drawn = drawnTakeover29(broken, five, all, ms(lengths));
      expect(Number.isFinite(drawn?.at ?? 0), String(lengths)).toBe(true);
      // The same as the whole list would draw: the Take at 100 had ended long before 6000.
      expect(drawn, String(lengths)).toEqual(drawnTakeover29(whole, five, all, ms(lengths)));
    }
    expect(drawnTakeover29(broken, five, all, ms(600))).toEqual({ from: three, at: 6000 });
  });

  it('a list that is not joined is read from where it joins', () => {
    const broken: LowerThirdTakeover[] = [
      { from: b, at: 1200, toId: 'c' },
      { from: a, at: 1000, toId: 'elsewhere' },
    ];
    expect(drawnTakeover29(broken, c, all, ms(600))).toEqual({ from: b, at: 1200 });
    expect(drawnTakeover29([{ from: b, at: 1200, toId: 'x' }], c, all, ms(600))).toBeNull();
  });
});
