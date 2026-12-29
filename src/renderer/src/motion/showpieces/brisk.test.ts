import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetMovements31, movementSeen31, paced31, picturesSeen31, plain31 } from './brisk';

const smooth = Array.from({ length: 30 }, () => 16.7);
const stutters = [16.7, 90, 16.7, 120, 16.7, 80, 16.7];

describe('movements at half their time', () => {
  afterEach(() => {
    forgetMovements31();
    vi.unstubAllGlobals();
  });

  it('are for a computer Main names, and for no other', () => {
    const dataset: Record<string, string> = {};
    vi.stubGlobal('document', { documentElement: { dataset } });
    expect(paced31(520)).toBe(520);
    dataset['brisk'] = 'true';
    expect(paced31(520)).toBe(260);
    dataset['brisk'] = 'false';
    expect(paced31(520)).toBe(520);
  });

  it('are for one whose movements stutter again and again, never after one busy moment', () => {
    movementSeen31(stutters);
    movementSeen31(smooth);
    movementSeen31(smooth);
    movementSeen31(stutters);
    expect(paced31(400)).toBe(400);
    movementSeen31(stutters);
    movementSeen31(stutters);
    expect(paced31(400)).toBe(200);
    for (let i = 0; i < 10; i++) movementSeen31(smooth);
    expect(paced31(400), 'it does not go to and fro').toBe(200);
  });

  it('the press’s own first frame, and a movement ended at once, say nothing', () => {
    for (let i = 0; i < 6; i++) {
      movementSeen31([300, ...smooth]);
      movementSeen31([16.7, 60]);
      movementSeen31([]);
    }
    expect(paced31(400)).toBe(400);
  });
});

describe('a computer that draws a movement in jumps (alpha.33)', () => {
  let kept: Record<string, string> = {};
  let clock = 0;
  const root: { dataset: Record<string, string> } = { dataset: {} };
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.stubGlobal('performance', { now: () => clock });
    kept = {};
    root.dataset = {};
    vi.stubGlobal('document', { documentElement: root });
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (key: string) => kept[key] ?? null,
        setItem: (key: string, value: string) => (kept[key] = value),
      },
    });
    forgetMovements31();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    forgetMovements31();
  });
  const jumps = [160, 55, 55, 73, 55, 90];
  /** One movement after another, `apart` ms between them. */
  const plays = (apart: number, ...movements: number[][]) => {
    for (const frames of movements) {
      picturesSeen31(frames);
      clock += apart;
    }
  };
  const start = () => {
    delete root.dataset['plain'];
    forgetMovements31();
  };

  it('has no more large ones from the third on, and none at all from the third start', () => {
    plays(6000, jumps, jumps);
    expect(plain31()).toBe(false);
    movementSeen31(jumps);
    expect(plain31()).toBe(true);
    expect(root.dataset['plain']).toBe('true');
    // The next start tries once more; the one after that knows.
    start();
    expect(plain31()).toBe(false);
    plays(6000, jumps, jumps, jumps);
    start();
    expect(plain31()).toBe(true);
    expect(root.dataset['plain']).toBe('true');
  });

  it('is known by its large movements though small ones between them are even', () => {
    plays(4000, smooth, jumps, smooth, jumps, jumps);
    expect(plain31()).toBe(true);
  });

  it('is no quick one that was busy for a moment, however often it was pressed then', () => {
    plays(
      1000,
      smooth,
      ...Array.from({ length: 8 }, () => jumps),
      ...Array.from({ length: 5 }, () => smooth),
    );
    expect(plain31()).toBe(false);
    // Nor one that is busy now and then.
    for (let hour = 0; hour < 6; hour++) plays(600_000, jumps, smooth, smooth, smooth);
    expect(plain31()).toBe(false);
    expect(kept).toEqual({});
  });

  it('is no quick one that had to wait once or twice, nor one whose movement was cut short', () => {
    for (let n = 0; n < 5; n++) {
      plays(10_000, stutters, [300, ...smooth.slice(0, 8), 236, 180], [16.7, 60, 60]);
      // A screen of 30 pictures a second, or a laptop that saves its battery.
      plays(
        10_000,
        Array.from({ length: 12 }, () => 33.4),
      );
    }
    expect(plain31()).toBe(false);
  });

  it('is tried again after a week, and is told no more once it draws them well', () => {
    for (let n = 0; n < 2; n++) {
      start();
      plays(6000, jumps, jumps, jumps);
    }
    start();
    expect(plain31()).toBe(true);
    vi.setSystemTime(Date.now() + 8 * 86_400_000);
    start();
    expect(plain31()).toBe(false);
    plays(6000, smooth, smooth, smooth, smooth, smooth);
    start();
    plays(6000, jumps, jumps, jumps);
    start();
    expect(plain31(), 'one start is not known yet').toBe(false);
  });

  it('is not known by a clock that was set back, nor by words that are none of ours', () => {
    kept['drashti.ui.movements-apart'] = JSON.stringify({ starts: 2, at: Date.now() + 86_400_000 });
    expect(plain31()).toBe(false);
    kept['drashti.ui.movements-apart'] = JSON.stringify({ starts: 'many', at: Date.now() });
    start();
    expect(plain31()).toBe(false);
  });
});
