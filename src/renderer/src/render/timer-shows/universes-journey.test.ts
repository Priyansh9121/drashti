import { describe, expect, it } from 'vitest';
import type { View } from './universes-gl';
import { forever, journey, mostly, STILL, throwAt } from './universes-journey';

/*
 * The way through the worlds (alpha.31): a world a minute, one with each of the last ten seconds, and rest at zero; and
 * what keeps a hall well meanwhile: no two turns at once, none fast, and the light held back while worlds change.
 */

const HD = 16 / 9;
/** Every whole number of minutes up to twenty, for each ends in a world of its own, and the shortest and the longest. */
const TOTALS = [
  ...[3_000, 10_000, 15_000, 90_000, 3_900_000, 86_400_000],
  ...Array.from({ length: 20 }, (_, i) => (i + 1) * 60_000),
];
/** The view on every frame of a hall's screen from `left` ms before the end, for `ms`. */
const frames = (left: number, ms: number, total: number): View[] =>
  Array.from({ length: Math.floor((ms * 60) / 1000) }, (_, i) => journey(left - (i * 1000) / 60, total, HD));

describe('the journey through universes', () => {
  it('is the same view for the same moment, whatever was asked before', () => {
    const ask = [299_000, 242_100, 9_700, 4_050, 1, 0, -400, -3200];
    const first = ask.map((left) => journey(left, 300_000, HD));
    frames(12_000, 3000, 300_000);
    expect(ask.map((left) => journey(left, 300_000, HD))).toEqual(first);
    expect(forever(70_000, HD)).toEqual(forever(70_000, HD));
  });

  it('begins in the clouds, leaves the Earth, and never goes from a world into the same one', () => {
    for (const total of TOTALS) {
      const seen: string[] = [];
      for (let left = total; left > -2000; left -= Math.min(500, total / 400)) {
        const { world } = mostly(journey(left, total, HD));
        if (seen.at(-1) !== world) seen.push(world);
        const { from, to } = journey(left, total, HD);
        expect(to?.world, `${String(left)} ms left of ${String(total)}`).not.toBe(from.world);
      }
      if (total >= 60_000) expect(seen[0]).toBe('clouds');
      if (total >= 180_000) expect(seen[1]).toBe('earth');
      expect(seen.at(-1)).toBe('rest');
    }
  });

  it('throws the hall about once a minute, and in the last ten seconds with every one', () => {
    /** The moments in which the skin has just given way, in ms before the end. */
    const gives = (total: number): number[] => {
      const all: number[] = [];
      let open = 0;
      for (let left = total; left > -1000; left -= 20) {
        const now = journey(left, total, HD).through?.open ?? 0;
        if (now > 0 && open === 0) all.push(Math.round(Math.max(0, left) / 1000));
        open = now;
      }
      return all;
    };
    expect(gives(300_000)).toEqual([242, 184, 126, 68, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0]);
    for (const total of [90_000, 600_000]) {
      const before = gives(total).filter((left) => left >= 10);
      const stays = [total / 1000, ...before].slice(0, -1).map((left, i) => left - (before[i] ?? 0));
      for (const stay of stays) expect(stay).toBeGreaterThan(39);
      for (const stay of stays) expect(stay).toBeLessThan(81);
    }
  });

  it('turns no faster than ninety degrees a second, and holds what is bright back while worlds change', () => {
    for (const from of [300_000, 243_000, 69_000, 12_000, 2_000]) {
      const all = frames(from, 5000, 300_000);
      for (const [i, view] of all.entries()) {
        const before = all[i - 1];
        for (const one of [view.from, view.to]) {
          const was = [before?.from, before?.to].find((other) => other?.world === one?.world);
          if (one && was) expect(Math.abs(one.roll - was.roll) * 60).toBeLessThan(Math.PI / 2);
        }
        if (view.to && (view.through?.open ?? 0) > 0 && (view.through?.open ?? 0) < 0.6)
          expect(view.calm, `${String(from - (i * 1000) / 60)} ms left`).toBeGreaterThan(0.5);
      }
    }
    for (const view of frames(9_900, 9_800, 300_000)) expect(view.calm).toBe(1);
  });

  it('comes to rest at zero and stays there; one that does not move stands on a still', () => {
    const last = journey(-3000, 60_000, HD);
    expect(last).toMatchObject({ from: { world: 'rest', at: 1, roll: 0 }, to: null, through: null, calm: 0 });
    expect({ ...journey(-60_000, 60_000, HD), grain: 0 }).toEqual({ ...last, grain: 0 });
    expect(STILL).toMatchObject({ to: null, through: null });
  });

  it('a throw begins and ends with nothing of itself on the picture, on a wall of any shape', () => {
    for (const aspect of [9 / 16, 4 / 3, HD, 4]) {
      const [first, last] = [throwAt(0, 3, aspect, 1700), throwAt(1, 3, aspect, 1700)];
      expect(first.press).toBe(0);
      expect(first.open).toBe(0);
      expect(last.press).toBeCloseTo(0);
      expect(last.shine).toBe(0);
      expect(last.after).toEqual([0, 0, 1].map((v) => expect.closeTo(v, 2) as number));
      // The world before is behind every corner.
      expect(last.open).toBeGreaterThan(1.3 * (Math.hypot(aspect, 1) / 2));
    }
  });

  it('goes on for as long as a clock is up, a world a minute', () => {
    const worlds = Array.from({ length: 40 }, (_, i) => mostly(forever(i * 60_000 + 30_000, HD)).world);
    for (const [i, world] of worlds.entries()) expect(world).not.toBe(worlds[i + 1]);
    expect(new Set(worlds.slice(7))).toEqual(new Set(['tunnel', 'land', 'giant', 'folded', 'drop']));
  });
});
