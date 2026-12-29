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
  const root: { dataset: Record<string, string> } = { dataset: {} };
  beforeEach(() => {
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

  it('has no more large ones from the first on, and none at all from the third start', () => {
    expect(plain31()).toBe(false);
    picturesSeen31(jumps);
    expect(plain31()).toBe(true);
    expect(root.dataset['plain']).toBe('true');
    // The next start tries once more; the one after that knows.
    forgetMovements31();
    expect(plain31()).toBe(false);
    movementSeen31(jumps);
    expect(plain31()).toBe(true);
    forgetMovements31();
    expect(plain31()).toBe(true);
  });

  it('is tried again after a month, and is told no more once it draws them well', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    for (let start = 0; start < 2; start++) {
      forgetMovements31();
      picturesSeen31(jumps);
    }
    vi.setSystemTime(Date.now() + 31 * 86_400_000);
    forgetMovements31();
    expect(plain31()).toBe(false);
    picturesSeen31(smooth);
    forgetMovements31();
    picturesSeen31(jumps);
    forgetMovements31();
    expect(plain31(), 'once is not known yet').toBe(false);
  });

  it('is no quick one that had to wait once or twice, nor one whose movement was cut short', () => {
    picturesSeen31(stutters);
    picturesSeen31([300, ...smooth.slice(0, 8), 236, 180]);
    picturesSeen31([16.7, 60, 60]);
    expect(plain31()).toBe(false);
  });
});
