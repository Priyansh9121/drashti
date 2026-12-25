import { describe, expect, it } from 'vitest';
import { gripAt, levelAt, type Wheel, wheeled } from './level-steps';

/** A turn of the wheel: each `[ms, px]` it was heard at and by; the pointer came at 0. The steps of each. */
function turned(...heard: readonly (readonly [number, number])[]): number[] {
  let wheel: Wheel | null = null;
  return heard.map(([now, px]) => {
    const next = wheeled(wheel, 0, now, px);
    wheel = next.wheel;
    return next.steps;
  });
}

describe('a hand on the rail', () => {
  it('has silence and full where the thumb stands at its two ends, and half in the middle', () => {
    expect([11, 61, 111].map((x) => levelAt(x, 122))).toEqual([0, 50, 100]);
  });

  it('keeps the thumb where it took it, anywhere on it, and goes to the hand beside it', () => {
    // The thumb stands at 61 of 122 px, 10 px to either side.
    expect([51, 61, 71].map((x) => levelAt(x, 122) - gripAt(x, 122, 50))).toEqual([50, 50, 50]);
    expect([31, 91].map((x) => levelAt(x, 122) - gripAt(x, 122, 50))).toEqual([20, 80]);
  });
});

describe('the wheel over a level', () => {
  it('goes one step a notch, up louder and down quieter, however long the system says a notch is', () => {
    expect(turned([1000, -100], [1300, -4], [1600, 120], [1650, 120], [1700, 400])).toEqual([
      1, 1, -1, -1, -1,
    ]);
  });

  it('goes by two fingers a step each 24 px, and none for fingers just laid down', () => {
    expect(turned([1000, -1])).toEqual([0]);
    const slow = turned(...Array.from({ length: 24 }, (_, i) => [1000 + i * 16, -2] as const));
    expect(slow.filter((step) => step === 1)).toHaveLength(2);
    expect(slow.filter((step) => step !== 0 && step !== 1)).toEqual([]);
    // Turned back, it starts afresh: nothing of the way up is still owed.
    expect(turned([1000, -5], [1016, -20], [1032, 20], [1048, 5])).toEqual([1, 0, 0, -1]);
  });

  it('is the list’s that was already running as the pointer came over, for as long as it runs', () => {
    expect(turned([50, 40], [100, 40], [280, 40], [470, 40])).toEqual([0, 0, 0, 0]);
    expect(turned([50, 40], [100, 40], [301, -40])).toEqual([0, 0, 1]);
  });
});
