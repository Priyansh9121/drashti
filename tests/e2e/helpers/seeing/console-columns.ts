import { arrangementGrid } from '../../../../src/renderer/src/operator/layout/arrangement-grid';
import { arrangementColumns } from '../../../../src/renderer/src/operator/layout/columns/arrangement-columns';

/** E8: the owner-approved Console includes its side rail; Simple keeps its legacy geometry. */
export function consoleColumn(
  width: number,
  column: 'list' | 'live',
  sizes: { list?: number; live?: number } = {},
) {
  const bounds = arrangementColumns(arrangementGrid('console', width), width, sizes).dividers.find(
    (d) => d.column === column,
  );
  if (!bounds) throw new Error(`Missing Console ${column} bounds`);
  return bounds;
}

export function consoleRailWidth(width: number): number {
  const grid = arrangementGrid('console', width);
  const rail = grid.railIndex === null ? 0 : grid.columns[grid.railIndex];
  if (typeof rail !== 'number') throw new Error('Console rail needs a fixed width');
  return rail;
}
