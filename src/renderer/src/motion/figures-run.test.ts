import { afterEach, describe, expect, it, vi } from 'vitest';
import { passing, RUN, runFigures, stopsAt } from './figures-run';

describe('a new code’s figures', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('stop one after another from left to right, the last at 300 ms', () => {
    const stops = [0, 1, 2, 3, 4, 5].map((place) => stopsAt(place, 6));
    expect(stops).toEqual([...stops].sort((a, b) => a - b));
    expect(new Set(stops).size).toBe(6);
    expect(stops[0]).toBeGreaterThan(80);
    expect(stops.at(-1)).toBe(300);
  });

  it('pass through others: never the one it will be, and another at each turn', () => {
    for (const last of '0123456789')
      for (let turn = 0; turn < 8; turn += 1) {
        const at = (turn + 0.5) * RUN.turn;
        expect(passing(last, 2, at)).toMatch(/^\d$/u);
        expect(passing(last, 2, at)).not.toBe(last);
        expect(passing(last, 2, at)).not.toBe(passing(last, 2, at + RUN.turn));
      }
  });

  it('are the final ones once each has stopped, and at once when they are asked to', () => {
    const cells = Array.from('482917', (letter): { dataset: Record<string, string> } => ({
      dataset: { letter },
    }));
    let now = 0;
    let next: (() => void) | undefined;
    vi.stubGlobal('performance', { now: () => now });
    vi.stubGlobal('requestAnimationFrame', (does: () => void) => ((next = does), 1));
    vi.stubGlobal('cancelAnimationFrame', () => (next = undefined));
    const running = () => cells.filter(({ dataset }) => 'runs' in dataset).length;
    const row = { querySelectorAll: () => cells } as unknown as HTMLElement;
    runFigures(row);
    expect(running()).toBe(6);
    now = 200;
    next?.();
    expect(cells.map(({ dataset }) => 'runs' in dataset)).toEqual([false, false, false, true, true, true]);
    now = 301;
    next?.();
    expect(running()).toBe(0);
    now = 1000;
    const there = runFigures(row);
    expect(running()).toBe(6);
    there();
    expect(running()).toBe(0);
    expect(next).toBeUndefined();
    // What it is was never touched.
    expect(cells.map(({ dataset }) => dataset['letter']).join('')).toBe('482917');
  });
});
