import { describe, expect, it } from 'vitest';
import { ARM, armAt, playedShare, rollsAt, TAPE, turnRate } from './tape';

const at = (atMs: number, more: Partial<Parameters<typeof playedShare>[0]> = {}) =>
  playedShare({ atMs, durationMs: 120_000, startMs: 0, endMs: null, ...more });

describe('the player’s picture goes with the song', () => {
  it('counts what has been played between the song’s own points, in steps', () => {
    expect(at(0)).toBe(0);
    expect(at(60_000)).toBe(0.5);
    expect(at(120_000)).toBe(1);
    // A quarter of a second on, the picture is as it was.
    expect(at(60_250)).toBe(at(60_000));
    expect(at(40_000, { startMs: 20_000, endMs: 60_000 })).toBe(0.5);
    // Before its start point, past its end, and while its length is not known.
    expect(at(5_000, { startMs: 20_000 })).toBe(0);
    expect(at(90_000, { endMs: 60_000 })).toBe(1);
    expect(at(5_000, { durationMs: null })).toBe(0);
  });

  it('winds the tape from the left hub to the right one, and loses none of it', () => {
    expect(rollsAt(0)).toEqual({ left: TAPE.full, right: TAPE.bare });
    expect(rollsAt(1)).toEqual({ left: TAPE.bare, right: TAPE.full });
    for (const share of [0, 0.2, 0.5, 0.9, 1]) {
      const { left, right } = rollsAt(share);
      expect(left ** 2 + right ** 2).toBeCloseTo(TAPE.bare ** 2 + TAPE.full ** 2, 6);
    }
    expect(rollsAt(0.5).left).toBeCloseTo(rollsAt(0.5).right, 6);
  });

  it('turns the fuller hub more slowly', () => {
    const { left, right } = rollsAt(0.1);
    expect(turnRate(left)).toBeLessThan(turnRate(right));
    expect(turnRate(TAPE.bare)).toBe(1);
  });

  it('carries the arm inwards over the record', () => {
    expect(armAt(0)).toBe(ARM.first);
    expect(armAt(1)).toBe(ARM.last);
    expect(armAt(0.5)).toBeGreaterThan(armAt(0.4));
  });
});
