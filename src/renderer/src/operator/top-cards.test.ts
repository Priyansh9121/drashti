import { describe, expect, it } from 'vitest';
import { cardPlace } from './TopCards';

describe('where the card of a bar’s key stands', () => {
  const middle = { left: 280, top: 56, width: 704, height: 790 };
  const key = (left: number, width = 90) => ({ left, top: 12, width, height: 32 });

  it('is under its key where the middle reaches so far', () => {
    const { left } = cardPlace(key(660), middle, 200);
    expect(left + 100).toBe(705);
  });

  it('is over the middle alone, its line going on to the key', () => {
    for (let at = 200; at < 1300; at += 10)
      for (const width of [140, 304]) {
        const { left, tie } = cardPlace(key(at), middle, width);
        expect(left).toBeGreaterThanOrEqual(middle.left);
        expect(left + width).toBeLessThanOrEqual(middle.left + middle.width);
        // From the card to all of its key.
        expect(left + tie.left).toBeLessThanOrEqual(at);
        expect(left + tie.left + tie.width).toBeGreaterThanOrEqual(at + 90);
      }
  });
});
