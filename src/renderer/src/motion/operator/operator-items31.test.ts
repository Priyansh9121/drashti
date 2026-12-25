import { describe, expect, it } from 'vitest';
import { APPROVED_OPERATOR_ITEMS, type ApprovedOperatorItem } from './operator-items';

/*
 * alpha.31: LIVE's dot breathes three times after a change and then rests. Until then it breathed for as long as anything
 * was live, and the screen was drawn anew 60 times a second for it, all sabha long. The window itself is watched in
 * tests/e2e/live-column/live-dot.spec.ts.
 */
const items = Object.entries(APPROVED_OPERATOR_ITEMS as Record<string, ApprovedOperatorItem>);

describe('the operator window’s own movements', () => {
  it('LIVE’s dot breathes three times, and only in Lively', () => {
    const aura = items.find(([id]) => id === 'M1-11')?.[1];
    expect(aura?.bold.map((c) => [c.property, c.durationToken, c.repeat])).toEqual([
      ['transform', '--dur-breath', 2],
      ['opacity', '--dur-breath', 2],
    ]);
    // The breath ends where it began, so that resting looks no different.
    for (const { keyframes } of aura?.bold ?? []) expect(keyframes.at(-1)?.value).toBe(keyframes[0]?.value);
    expect(aura?.calm).toEqual([]);
  });

  it('nothing else is played twice, and nothing goes on for ever', () => {
    for (const [id, { bold, calm }] of items)
      if (id !== 'M1-11')
        for (const { target, repeat } of [...bold, ...calm]) expect(repeat, `${id} ${target}`).toBe(0);
  });
});
