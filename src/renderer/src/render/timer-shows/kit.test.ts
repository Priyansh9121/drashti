import { describe, expect, it } from 'vitest';
import { kept, remembered } from './kit';

const canvas = (width: number, height: number) => ({ width, height, getContext: () => null });

describe('what an animated timer keeps', () => {
  /** Every size in turn asks for the same digits, as LIVE, the small screens and a picture do in each frame. */
  const madeInAFrame = (sizes: number, digits: number, wide: number, most: number): number => {
    const all = new Map<string, object>();
    let made = 0;
    const frame = () => {
      for (let s = 0; s < sizes; s++)
        for (let d = 0; d < digits; d++)
          kept(all, `${String(s)} ${String(d)}`, most, () => {
            made++;
            return { pics: [canvas(wide, wide), canvas(wide, wide)], at: [[0, 1]] };
          });
    };
    frame();
    made = 0;
    frame();
    return made;
  };

  it('is made once for all the sizes on one page, however many there are', () => {
    expect(madeInAFrame(2, 5, 100, 14)).toBe(0);
    expect(madeInAFrame(6, 6, 100, 14)).toBe(0);
  });

  it('stays small: large pictures are no more than it says, and small ones have an end too', () => {
    const large = remembered<object>(3);
    const small = remembered<object>(3);
    let again = 0;
    const count = () => {
      again++;
      return canvas(4000, 2000);
    };
    for (const key of ['a', 'b', 'c', 'd']) large(key, count);
    // The last three are there; the first, longest unused, has gone.
    for (const key of ['d', 'c', 'b']) large(key, count);
    expect(again).toBe(4);
    large('a', count);
    expect(again).toBe(5);
    // 'd' was used before 'c' and 'b' since: it went for 'a'.
    large('c', count);
    large('b', count);
    expect(again).toBe(5);
    let made = 0;
    const tiny = () => {
      made++;
      return canvas(1, 1);
    };
    for (let i = 0; i < 1000; i++) small(String(i), tiny);
    for (let i = 999; i > 999 - 24; i--) small(String(i), tiny);
    expect(made).toBe(1000);
    small('0', tiny);
    expect(made).toBe(1001);
  });
});
