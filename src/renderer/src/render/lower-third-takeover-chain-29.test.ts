import { describe, expect, it } from 'vitest';
import type { LowerThirdLayer, LowerThirdTakeover } from '../../../shared/engine/state';
import { DEFAULT_LOWER_THIRD_LOOK } from '../../../shared/lower-thirds';
import { drawnTakeover29 } from './lower-third-takeover-chain-29';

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

  it('a list that is not joined is read from where it joins', () => {
    const broken: LowerThirdTakeover[] = [
      { from: b, at: 1200, toId: 'c' },
      { from: a, at: 1000, toId: 'elsewhere' },
    ];
    expect(drawnTakeover29(broken, c, all, ms(600))).toEqual({ from: b, at: 1200 });
    expect(drawnTakeover29([{ from: b, at: 1200, toId: 'x' }], c, all, ms(600))).toBeNull();
  });
});
