import { describe, expect, it } from 'vitest';
import { evening, MINUTE, slidesOf } from '../../../tests/soak/evening';
import { fitted, judged, type Point, warmed } from '../../../tests/soak/growth';
import { topMb } from '../../../tests/soak/meters';

/* The longest sabha's own arithmetic (tests/soak): what happens in it, and when growth is red. */

const every = (hours: number, at: (h: number) => number): Point[] =>
  Array.from({ length: Math.round(hours * 120) }, (_, i) => [i / 120, at(i / 120)]);

describe('the evening', () => {
  const all = evening();
  const many = (what: string) => all.filter((h) => h.what === what).length;

  it('has 800 slides, 60 songs, 40 videos with a timer each, a lower third every minute, in four hours', () => {
    expect(many('song') + many('next')).toBe(800);
    expect(many('song')).toBe(60);
    expect(many('video')).toBe(40);
    expect(many('timer')).toBe(40);
    expect(many('lowerThird')).toBe(240);
    expect(many('message')).toBe(48);
    expect(many('rest')).toBe(7);
    expect(all.at(-1)?.at).toBeLessThanOrEqual(240 * MINUTE);
  });

  it('is in its order, and shows each song whole', () => {
    expect(all.map((h) => h.at)).toEqual(all.map((h) => h.at).sort((a, b) => a - b));
    for (const [i, h] of all.entries()) {
      if (h.what !== 'song') continue;
      const end = all.findIndex((x, j) => j > i && (x.what === 'song' || x.what === 'video'));
      const nexts = all.slice(i, end === -1 ? undefined : end).filter((x) => x.what === 'next').length;
      expect(nexts, `song ${String(h.n)}`).toBe(slidesOf(h.n) - 1);
    }
  });

  it('takes everything once down that it puts up, but what the end cuts off', () => {
    expect(many('lowerThirdOff')).toBe(many('lowerThird'));
    expect(many('messageOff')).toBe(many('message'));
    expect(many('stageMessageOff')).toBe(many('stageMessage'));
  });
});

describe('growth', () => {
  it('finds a steady growth under waves, and says when it reaches the limit', () => {
    const points = every(4, (h) => 500 + 40 * h + 60 * Math.sin(h * 25));
    const g = fitted(points, warmed(4), 8);
    expect(g?.perHour).toBeGreaterThan(35);
    expect(g?.perHour).toBeLessThan(45);
    expect(judged('memory', 'MB', points, 1500, warmed(4), 8)).toMatchObject({ red: false, grows: true });
    expect(judged('memory', 'MB', points, 800, warmed(4), 8)).toMatchObject({ red: true });
  });

  it('does not take a warm-up, or waves alone, for growth', () => {
    const points = every(4, (h) => 900 - 500 * Math.exp(-h * 20) + 80 * Math.sin(h * 9));
    expect(judged('memory', 'MB', points, 1500, warmed(4), 8)).toMatchObject({ red: false, grows: false });
  });

  it('is red when the limit was reached before, whatever the line says', () => {
    const points = every(1, (h) => (h > 0.1 && h < 0.12 ? 2000 : 100));
    expect(judged('memory', 'MB', points, 1500, warmed(1), 8)).toMatchObject({ red: true });
  });

  it('says nothing of fewer than three points', () => {
    expect(fitted([[0, 1]], 0, 8)).toBeNull();
  });
});

it('reads memory as top writes it', () => {
  expect(['1234M', '1.5G', '512K', '80M+'].map(topMb)).toEqual([1234, 1536, 0.5, 80]);
});
