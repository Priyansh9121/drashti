import { afterEach, describe, expect, it, vi } from 'vitest';
import { forgetMovements31, movementSeen31, paced31 } from './brisk';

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
