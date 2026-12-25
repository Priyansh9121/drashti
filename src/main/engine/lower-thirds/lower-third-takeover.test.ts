import { describe, expect, it } from 'vitest';
import { initialEngineState, type EngineState, type LowerThirdLayer } from '../../../shared/engine/state';
import { DEFAULT_LOWER_THIRD_LOOK } from '../../../shared/lower-thirds/lower-thirds';
import { reduce } from '../show/reducer';
import { deepFreeze } from '../show/testing';

const layer = (id: string, shownAt: number): LowerThirdLayer => ({
  id,
  shownAt,
  lines: ['શ્રી સ્વામિનારાયણ', 'Placeholder title'],
  look: DEFAULT_LOWER_THIRD_LOOK,
  animation: 'slide-left-steady',
  where: 'both',
});
const take = (state: EngineState, incoming: LowerThirdLayer) =>
  reduce(state, { type: 'lowerThird/show', layer: incoming });
const predecessor = (state: EngineState) => Reflect.get(state, 'lowerThirdTakeover');

describe('the native lowerThird/show action’s bounded takeover snapshot', () => {
  it('retains exact saved source look/words and the destination’s engine timestamp', () => {
    const first = layer('first', 1000);
    const before = deepFreeze(take(initialEngineState(), first));
    const second = layer('second', 2000);
    const next = take(before, second);
    expect(predecessor(next)).toEqual({ from: first, at: 2000, toId: 'second' });
    expect(next.layers.lowerThird).toBe(second);
    expect(before.layers.lowerThird).toBe(first);
    expect(next.lowerThirdOff).toBeNull();
  });

  it('keeps one immediate predecessor on rapid Take, with no recursive history', () => {
    const first = layer('first', 1000),
      second = layer('second', 1100),
      third = layer('third', 1150);
    const next = take(take(take(initialEngineState(), first), second), third);
    expect(predecessor(next)).toEqual({ from: second, at: 1150, toId: 'third' });
    expect(JSON.stringify(predecessor(next))).not.toContain('first');
  });

  it('preserves same-ID edit time and the existing takeover without replay', () => {
    const state = take(take(initialEngineState(), layer('first', 1000)), layer('second', 2000));
    const edited = take(state, { ...layer('second', 9000), lines: ['Changed words'] });
    expect(edited.layers.lowerThird?.shownAt).toBe(2000);
    expect(predecessor(edited)).toEqual({ from: layer('first', 1000), at: 2000, toId: 'second' });
    expect(edited.layers.lowerThird?.lines).toEqual(['Changed words']);
  });

  it('releases the predecessor immediately on hide, clear, Clear all and Put it back', () => {
    const state = take(take(initialEngineState(), layer('first', 1000)), layer('second', 2000));
    for (const action of [
      { type: 'lowerThird/hide', at: 2100 },
      { type: 'layer/clear', layer: 'lowerThird', at: 2100 },
      { type: 'layer/clear', layer: 'lowerThird' },
      { type: 'layers/clearAll' },
      {
        type: 'show/put',
        live: state.live,
        layers: { ...state.layers, lowerThird: layer('restored', 9000) },
      },
    ] as const)
      expect(predecessor(reduce(state, action))).toBeNull();
  });
});
