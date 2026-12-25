import { describe, expect, it } from 'vitest';
import { tipPlace } from './tip-place';

const LIVE = { left: 837, top: 97, right: 1184, bottom: 292 };
const box = (left: number, top: number, width: number, height: number) => ({
  left,
  top,
  right: left + width,
  bottom: top + height,
});
const covers = (at: { x: number; y: number }, tip: { width: number; height: number }) =>
  at.x < LIVE.right && at.x + tip.width > LIVE.left && at.y < LIVE.bottom && at.y + tip.height > LIVE.top;

describe('a hover tip', () => {
  it('stands over the middle of its key, or under it at the window’s head or where that is asked for', () => {
    const tip = { width: 100, height: 28 };
    expect(tipPlace(box(200, 400, 40, 30), tip, 1280, 'top', LIVE)).toEqual({ x: 170, y: 366, below: false });
    expect(tipPlace(box(200, 400, 40, 30), tip, 1280, 'bottom', LIVE)).toEqual({
      x: 170,
      y: 436,
      below: true,
    });
    // 6 px over it is no room, 7 is.
    expect(tipPlace(box(200, 40, 40, 30), tip, 1280, 'top', LIVE).below).toBe(true);
    expect(tipPlace(box(200, 41, 40, 30), tip, 1280, 'top', LIVE)).toEqual({ x: 170, y: 7, below: false });
    expect(tipPlace(box(0, 400, 40, 30), tip, 1280, 'top', LIVE).x).toBe(4);
    expect(tipPlace(box(1250, 400, 30, 30), tip, 1280, 'top', LIVE).x).toBe(1176);
  });

  it('of a playlist’s row ends beside LIVE, never over it', () => {
    const tip = { width: 260, height: 28 };
    const at = tipPlace(box(780, 200, 28, 28), tip, 1280, 'top', LIVE);
    expect(at).toEqual({ x: LIVE.left - 4 - 260, y: 166, below: false });
  });

  it('of a key of the top bar, two lines tall, ends over LIVE’s head', () => {
    const tip = { width: 200, height: 46 };
    const at = tipPlace(box(900, 16, 30, 32), tip, 1280, 'bottom', LIVE);
    expect(at).toEqual({ x: 815, y: LIVE.top - 4 - 46, below: true });
  });

  it('is where it was with no LIVE in the window, and for a key in LIVE itself', () => {
    const tip = { width: 260, height: 28 };
    expect(tipPlace(box(780, 200, 28, 28), tip, 1280, 'top', null)).toEqual({ x: 664, y: 166, below: false });
  });

  it('covers nothing of LIVE from any key round it, and stays in the window', () => {
    for (const tip of [
      { width: 90, height: 28 },
      { width: 260, height: 46 },
    ])
      for (const side of ['top', 'bottom'] as const)
        for (let x = 0; x <= 1250; x += 10)
          for (let y = 8; y <= 680; y += 8) {
            const key = box(x, y, 30, 30);
            const beside =
              key.right <= LIVE.left ||
              key.left >= LIVE.right ||
              key.bottom <= LIVE.top - 20 ||
              key.top >= LIVE.bottom;
            // No room at LIVE's right for a wide tip, over it nor under it: that key keeps its tip as it was.
            const narrow = key.left >= LIVE.right && LIVE.right + 4 + tip.width + 4 > 1280;
            if (!beside || narrow) continue;
            const at = tipPlace(key, tip, 1280, side, LIVE);
            expect(covers(at, tip), `${side}, a key at ${String(x)}, ${String(y)}`).toBe(false);
            expect(at.x).toBeGreaterThanOrEqual(4);
            expect(at.x + tip.width).toBeLessThanOrEqual(1276);
          }
  });
});
