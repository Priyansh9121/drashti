import { describe, expect, it } from 'vitest';
import {
  initialEngineState,
  LOWER_THIRD_TAKEOVER_CHAIN_MAX,
  LOWER_THIRD_TAKEOVER_CHAIN_MS,
  type EngineState,
  type LowerThirdLayer,
} from '../../../shared/engine/state';
import { DEFAULT_LOWER_THIRD_LOOK } from '../../../shared/lower-thirds/lower-thirds';
import { lowerThirdTakeoverLength } from '../../../shared/lower-thirds/lifecycle/lower-third-live';
import { ltMotion29, ltMotionIds29 } from '../../../shared/lower-thirds/motion/kit/index';
import { reduce } from '../show/reducer';
import { deepFreeze } from '../show/testing';

const layer = (id: string, shownAt: number): LowerThirdLayer => ({
  id,
  shownAt,
  lines: ['Placeholder name', 'Placeholder role'],
  look: DEFAULT_LOWER_THIRD_LOOK,
  animation: 'slide-left-steady',
  where: 'both',
});
const take = (state: EngineState, incoming: LowerThirdLayer) =>
  reduce(deepFreeze(state), { type: 'lowerThird/show', layer: incoming });
const takes = (...layers: LowerThirdLayer[]) => layers.reduce(take, initialEngineState());

describe('the Takes kept while a handover could still run (a rapid Take, a hide part-way through)', () => {
  it('keeps the Take before a rapid one, most recent first; the immediate predecessor is as before', () => {
    const [first, second, third] = [layer('first', 1000), layer('second', 1100), layer('third', 1300)];
    const next = takes(first, second, third);
    expect(next.lowerThirdTakeover).toEqual({ from: second, at: 1300, toId: 'third' });
    expect(next.lowerThirdTakeovers).toEqual([
      { from: second, at: 1300, toId: 'third' },
      { from: first, at: 1100, toId: 'second' },
    ]);
  });

  it('keeps none (and adds no field) when the Take before began long enough ago to have ended everywhere', () => {
    const next = takes(
      layer('first', 1000),
      layer('second', 2000),
      layer('third', 2000 + LOWER_THIRD_TAKEOVER_CHAIN_MS),
    );
    expect(next.lowerThirdTakeover).toEqual({ from: layer('second', 2000), at: 6000, toId: 'third' });
    expect(next).not.toHaveProperty('lowerThirdTakeovers');
    // A first Take over one shown on its own: one predecessor, nothing listed.
    expect(takes(layer('first', 1000), layer('second', 1100))).not.toHaveProperty('lowerThirdTakeovers');
  });

  it('lets go of a list once its Takes are old, rather than keeping a stale one', () => {
    const rapid = takes(layer('first', 1000), layer('second', 1100), layer('third', 1200));
    expect(rapid.lowerThirdTakeovers).toHaveLength(2);
    const later = take(rapid, layer('fourth', 1200 + LOWER_THIRD_TAKEOVER_CHAIN_MS));
    expect(later.lowerThirdTakeovers).toBeNull();
    expect(later.lowerThirdTakeover).toEqual({ from: layer('third', 1200), at: 5200, toId: 'fourth' });
  });

  it('is a joined chain, by time and in number at most LOWER_THIRD_TAKEOVER_CHAIN_MAX', () => {
    const shown = Array.from({ length: 14 }, (_, i) => layer(`take-${String(i)}`, 1000 + i * 100));
    const next = takes(...shown);
    const list = next.lowerThirdTakeovers ?? [];
    expect(list).toHaveLength(LOWER_THIRD_TAKEOVER_CHAIN_MAX);
    expect(list[0]).toEqual(next.lowerThirdTakeover);
    for (const [i, t] of list.entries()) {
      expect(t.toId).toBe(i === 0 ? 'take-13' : list[i - 1]?.from.id);
      expect(t.at).toBe(1000 + Number(t.toId.slice(5)) * 100);
    }
    // Spread over time: only those begun within LOWER_THIRD_TAKEOVER_CHAIN_MS of the newest.
    const spread = takes(...Array.from({ length: 6 }, (_, i) => layer(`slow-${String(i)}`, 1000 + i * 1500)));
    expect((spread.lowerThirdTakeovers ?? []).map((t) => t.at)).toEqual([8500, 7000, 5500]);
  });

  it('is flat: no Take listed carries a list or a predecessor of its own (no recursion, as for lowerThirdTakeover)', () => {
    const shown = Array.from({ length: 12 }, (_, i) => layer(`take-${String(i)}`, 1000 + i * 100));
    const states = shown.reduce<EngineState[]>(
      (all, next) => [...all, take(all.at(-1) ?? initialEngineState(), next)],
      [],
    );
    const last = states.at(-1) ?? initialEngineState();
    const hidden = reduce(deepFreeze(last), { type: 'lowerThird/hide', at: 2200 });
    const edited = take(last, { ...layer('take-11', 9000), lines: ['Changed words'] });
    for (const state of [...states, hidden, edited])
      for (const t of state.lowerThirdTakeovers ?? []) {
        // Exactly the one Take: what went, when, into which; and what went is a layer, nothing of the engine's.
        expect(Object.keys(t).sort()).toEqual(['at', 'from', 'toId']);
        expect(t.from).not.toHaveProperty('lowerThirdTakeovers');
        expect(t.from).not.toHaveProperty('lowerThirdTakeover');
        const json = JSON.stringify(t);
        expect(json).not.toContain('lowerThirdTakeover');
        // No Take nested in it anywhere: its own toId is the only one.
        expect(json.split('"toId"')).toHaveLength(2);
      }
    expect(last.lowerThirdTakeovers).toHaveLength(LOWER_THIRD_TAKEOVER_CHAIN_MAX);
    expect(hidden.lowerThirdTakeovers).toHaveLength(LOWER_THIRD_TAKEOVER_CHAIN_MAX);
  });

  it('after the wall clock steps back, may let a Take in the middle go (the screens read the list from where it joins)', () => {
    // Shown at 5000, then 100 (the clock stepped back), 6000 and 6100: the one at 100 began over 4 s before the
    // newest, so it goes, from the middle. render/lower-third/lower-third-takeover-chain.test.ts reads exactly this list.
    const [one, two, three, four, five] = [
      layer('one', 1000),
      layer('two', 5000),
      layer('three', 100),
      layer('four', 6000),
      layer('five', 6100),
    ];
    const next = takes(one, two, three, four, five);
    expect(next.lowerThirdTakeover).toEqual({ from: four, at: 6100, toId: 'five' });
    expect(next.lowerThirdTakeovers).toEqual([
      { from: four, at: 6100, toId: 'five' },
      { from: three, at: 6000, toId: 'four' },
      { from: one, at: 5000, toId: 'two' },
    ]);
  });

  it('keeps the Takes into one changed while up (the same one again)', () => {
    const rapid = takes(layer('first', 1000), layer('second', 1100), layer('third', 1200));
    const edited = take(rapid, { ...layer('third', 9000), lines: ['Changed words'] });
    expect(edited.lowerThirdTakeovers).toBe(rapid.lowerThirdTakeovers);
    expect(edited.lowerThirdTakeover).toBe(rapid.lowerThirdTakeover);
  });

  it('keeps the Takes into the one hidden through its hide (the predecessor itself is released, as before)', () => {
    const [first, second] = [layer('first', 1000), layer('second', 2000)];
    const hidden = reduce(deepFreeze(takes(first, second)), { type: 'lowerThird/hide', at: 2200 });
    expect(hidden.lowerThirdTakeover).toBeNull();
    expect(hidden.lowerThirdOff).toEqual({ layer: second, at: 2200 });
    expect(hidden.lowerThirdTakeovers).toEqual([{ from: first, at: 2000, toId: 'second' }]);
    // A rapid Take, then a hide: every Take into it.
    const rapid = takes(first, second, layer('third', 2100));
    const both = reduce(deepFreeze(rapid), { type: 'lowerThird/hide', at: 2300 });
    expect(both.lowerThirdTakeovers).toEqual(rapid.lowerThirdTakeovers);
  });

  it('keeps nothing through a hide long after the Take (its handover ended everywhere)', () => {
    const state = takes(layer('first', 1000), layer('second', 2000));
    const hidden = reduce(deepFreeze(state), {
      type: 'lowerThird/hide',
      at: 2000 + LOWER_THIRD_TAKEOVER_CHAIN_MS,
    });
    expect(hidden).not.toHaveProperty('lowerThirdTakeovers');
    const rapid = takes(layer('first', 1000), layer('second', 1100), layer('third', 1200));
    const late = reduce(deepFreeze(rapid), {
      type: 'lowerThird/hide',
      at: 1200 + LOWER_THIRD_TAKEOVER_CHAIN_MS,
    });
    expect(late.lowerThirdTakeovers).toBeNull();
  });

  it('lets them go on a Take after the hide, clear, Clear all and Put it back', () => {
    const rapid = takes(layer('first', 1000), layer('second', 1100), layer('third', 1200));
    const hidden = reduce(deepFreeze(rapid), { type: 'lowerThird/hide', at: 1300 });
    const again = take(hidden, layer('fourth', 1400));
    expect(again.lowerThirdTakeover).toBeNull();
    expect(again.lowerThirdTakeovers).toBeNull();
    for (const state of [rapid, hidden])
      for (const action of [
        { type: 'layer/clear', layer: 'lowerThird', at: 1500 },
        { type: 'layer/clear', layer: 'lowerThird' },
        { type: 'layers/clearAll' },
        {
          type: 'show/put',
          live: state.live,
          layers: { ...state.layers, lowerThird: layer('restored', 9000) },
        },
      ] as const) {
        const next = reduce(deepFreeze(state), action);
        expect(next.lowerThirdTakeovers, action.type).toBeNull();
        expect(next.lowerThirdTakeover, action.type).toBeNull();
      }
  });

  it('LOWER_THIRD_TAKEOVER_CHAIN_MS is over twice the longest handover, general or an item’s own', () => {
    const general = (['bold', 'calm'] as const).flatMap((movement) =>
      (['pro', 'max'] as const).map((tier) =>
        lowerThirdTakeoverLength({ movement, tier, reduced: false, drawing: 'tiered' }),
      ),
    );
    const own = ltMotionIds29().map((id) => ltMotion29(id)?.takeoverMs ?? Infinity);
    expect(ltMotionIds29().length).toBeGreaterThanOrEqual(48);
    expect(Math.max(...general, ...own) * 2).toBeLessThan(LOWER_THIRD_TAKEOVER_CHAIN_MS);
  });
});
