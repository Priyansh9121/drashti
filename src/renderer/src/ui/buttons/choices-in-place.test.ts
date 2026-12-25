import { describe, expect, it } from 'vitest';
import { shutRow } from './ChoicesInPlace';
import { opensInPlace } from '../panels/Field';

const box = (left: number, width: number) => ({ left, top: 100, width, height: 32 });
/** How far it is moved, and what is cut off its right and left, in px. */
function read(frame: Keyframe, wide: number) {
  const by = Number(/translateX\((-?[\d.]+)px\)/u.exec(String(frame['transform']))?.[1]);
  const [, right = NaN, , left = NaN] = (String(frame['clipPath']).match(/-?[\d.]+(?=%)/gu) ?? []).map(
    (share) => (Number(share) * wide) / 100,
  );
  return { by, left, right };
}

describe('a dropdown with a few choices', () => {
  it('opens in its own key with two to four, has a search line past ten, and is the system’s own between', () => {
    expect([2, 3, 4, 11, 40].every(opensInPlace)).toBe(true);
    expect([0, 1, 5, 8, 10].some(opensInPlace)).toBe(false);
  });

  it('is cut to its key as it starts, the chosen words where the key had them', () => {
    // The third choice stands 140 px into a row of 220 over a key of 90.
    const { by, left, right } = read(shutRow(box(300, 90), box(300, 220), 440), 220);
    expect(by).toBeCloseTo(-130, 0);
    expect(300 + by + left).toBeCloseTo(300, 0);
    expect(300 + by + 220 - right).toBeCloseTo(390, 0);
  });

  it('never leaves a part of its key bare on the way there', () => {
    // As wide as its key: it cannot move at all.
    expect(read(shutRow(box(300, 220), box(300, 220), 440), 220)).toEqual({ by: 0, left: 0, right: 0 });
    // To the left of a key at the window's edge.
    const { by, left, right } = read(shutRow(box(430, 90), box(300, 220), 310), 220);
    expect(300 + by + left).toBeCloseTo(430, 0);
    expect(300 + by + 220 - right).toBeCloseTo(520, 0);
  });
});
