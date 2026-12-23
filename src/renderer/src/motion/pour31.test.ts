import { describe, expect, it } from 'vitest';
import { CONSOLE_MOTION30 } from './console-motion30';
import { clearFrames31, nearest31, POUR31, pourFrames31, risingFrames31 } from './pour31';
import { holedCut31, STAGE31 } from './stage31';

interface Place {
  left: number;
  top: number;
  width: number;
  height: number;
}
const pixels = (words: unknown): number[] =>
  [...String(words).matchAll(/(-?[\d.]+)px/gu)].map((match) => Number(match[1]));

/** Where a frame draws the part of the panel that is seen: its transform, then its cut, as the browser puts them. */
function seen(frame: Keyframe | undefined, to: Place): Place & { size: number } {
  const [x = 0, y = 0] = pixels(frame?.['transform']);
  const size = Number(/scale\(([\d.]+)\)/u.exec(String(frame?.['transform']))?.[1] ?? 1);
  const [top = 0, side = 0] = pixels(frame?.['clipPath']);
  const width = (to.width - 2 * side) * size;
  const height = (to.height - 2 * top) * size;
  const middle = { x: to.left + to.width / 2 + x, y: to.top + to.height / 2 + y };
  return { left: middle.x - width / 2, top: middle.y - height / 2, width, height, size };
}

describe('what a press opens grows out of what was pressed (the owner’s nine rules, 2)', () => {
  const button: Place = { left: 40, top: 120, width: 120, height: 32 };
  const panel: Place = { left: 400, top: 200, width: 560, height: 420 };

  it('starts as the button itself, its place and its shape, and ends in its own place with its shadow', () => {
    const [first, last] = pourFrames31(button, panel, { from: 8, to: 12 });
    const start = seen(first, panel);
    expect(start.left).toBeCloseTo(button.left, 3);
    expect(start.top).toBeCloseTo(button.top, 3);
    expect(start.width).toBeCloseTo(button.width, 3);
    expect(start.height).toBeCloseTo(button.height, 3);
    const end = seen(last, panel);
    expect(end.size).toBe(1);
    expect(end.left).toBeLessThanOrEqual(panel.left);
    expect(end.width).toBeGreaterThanOrEqual(panel.width + 2 * 48);
  });

  it('is never larger than itself, nor squashed, nor a point', () => {
    const places = [button, { ...button, width: 900, height: 500 }, { ...button, width: 16, height: 16 }];
    for (const from of places) {
      const [first] = pourFrames31(from, panel, { from: 8, to: 12 });
      const { size } = seen(first, panel);
      expect(size).toBeLessThanOrEqual(1);
      expect(size).toBeGreaterThanOrEqual(POUR31.least);
      expect(String(first?.['transform'])).toMatch(/scale\([\d.]+\)$/u);
    }
  });

  it('only clears away what lies over a page that may not move, from the part of it nearest the button', () => {
    expect(nearest31(button, panel)).toEqual({ left: 400, top: 200, width: 120, height: 32 });
    expect(nearest31({ ...button, left: 500, top: 300 }, panel)).toEqual({ ...button, left: 500, top: 300 });
    const [first, last] = clearFrames31(button, panel).map((frame) => String(frame['clipPath']));
    // The same drawing with other numbers, or the browser would jump from the one to the other.
    const shape = (cut: string | undefined) => cut?.replace(/-?[\d.]+/gu, '#');
    expect(shape(first)).toBe(shape(last));
    expect(first).toContain('evenodd');
    expect(first).not.toContain('NaN');
    for (const frame of clearFrames31(button, panel)) expect(Object.keys(frame)).toEqual(['clipPath']);
  });

  it('is short: a dialog in a third of a second, a card’s page in 420 ms, and away more quickly than it came', () => {
    expect(POUR31.open).toBeLessThanOrEqual(360);
    expect(POUR31.page).toBeLessThanOrEqual(420);
    expect(POUR31.fold).toBeLessThan(POUR31.open);
    expect(risingFrames31(true)[0]?.['transform']).toBe('translateX(100%)');
    expect(CONSOLE_MOTION30.page).toBeLessThan(POUR31.page);
  });
});

describe('the focus staged (the nine rules, 6): LIVE and the warnings stay in the light', () => {
  const holes = (cut: string): number => (cut.match(/z/gu)?.length ?? 1) - 1;
  const live: Place = { left: 1000, top: 60, width: 400, height: 600 };

  it('cuts a hole for LIVE, one for each that stands apart, and none twice', () => {
    expect(holedCut31(1440, 900, [])).toBe('none');
    const next: Place = { left: 1100, top: 500, width: 90, height: 40 };
    const bar: Place = { left: 0, top: 850, width: 900, height: 50 };
    expect(holes(holedCut31(1440, 900, [live]))).toBe(1);
    // Next is in LIVE: a hole in a hole would be dark again.
    expect(holes(holedCut31(1440, 900, [live, next, bar]))).toBe(2);
    expect(holes(holedCut31(1440, 900, [next, live, live]))).toBe(1);
    // One that crosses LIVE's edge, the same.
    expect(holes(holedCut31(1440, 900, [live, { left: 900, top: 600, width: 200, height: 40 }]))).toBe(1);
    expect(holes(holedCut31(1440, 900, [{ ...live, width: 0 }, bar]))).toBe(1);
  });

  it('dims little enough round a menu for every word to be read', () => {
    expect(STAGE31.menu * 1.6).toBeLessThanOrEqual(0.3);
    expect(STAGE31.drag * 1.6).toBeLessThanOrEqual(0.35);
  });
});
