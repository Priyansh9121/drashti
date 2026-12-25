import { describe, expect, it } from 'vitest';
import { arrangementGrid, CONSOLE_CHOICE } from './arrangement-grid';

const AREAS = ['top top top top', 'left middle right rail', 'wall middle right rail', 'bar bar bar bar'];
const NARROW = [232, '1fr', 304, 72];
const WIDE = [280, '1fr', 372, 84];

describe('Console, the operator window’s one layout', () => {
  it('has both approved widths’ columns, its areas and its bars', () => {
    for (const [width, columns] of [
      [1024, NARROW],
      [1280, WIDE],
    ] as const) {
      const grid = arrangementGrid(width);
      expect(grid.columns).toEqual(columns);
      expect(grid.areas).toEqual(AREAS);
      expect(grid.rows).toEqual([56, '1fr', 48, 54]);
      expect([grid.topHeight, grid.wallHeight, grid.barHeight]).toEqual([56, 48, 54]);
      expect([grid.listColumn, '1fr', grid.liveColumn, grid.railColumn]).toEqual(columns);
    }
  });

  it('grows evenly between them, with room for the slides at the narrowest', () => {
    expect(arrangementGrid(1152).columns).toEqual([256, '1fr', 338, 78]);
    expect(1024 - 232 - 304 - 72).toBeGreaterThanOrEqual(arrangementGrid(1024).flexMinimum);
  });

  it('keeps the approved ends outside them and never gives a length that is no number', () => {
    expect(arrangementGrid(960).columns).toEqual(NARROW);
    expect(arrangementGrid(1600).columns).toEqual(WIDE);
    expect(arrangementGrid(Number.NaN).columns).toEqual(NARROW);
  });

  it('leaves the Sabha flow at least 513 px in the smallest window', () => {
    const grid = arrangementGrid(1024);
    expect(700 - grid.topHeight - grid.barHeight - grid.wallHeight).toBeGreaterThanOrEqual(513);
  });

  it('is named as the owner approved it', () => {
    expect(CONSOLE_CHOICE).toMatchObject({ id: 'console', name: 'Console', letter: 'A' });
  });
});
