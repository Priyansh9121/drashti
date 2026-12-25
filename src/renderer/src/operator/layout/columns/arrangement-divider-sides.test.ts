import { describe, expect, it } from 'vitest';
import { DRAFT_ARRANGEMENTS } from '../../../../../shared/appearance/combinations/combination-manifest';
import { DIVIDER_COLUMNS, DIVIDER_SIDES } from '../../../../../shared/appearance/colours/set-words';
import { arrangementColumns } from './arrangement-columns';
import { arrangementGrid } from '../arrangement-grid';

/*
 * A colour set fits each line between the columns to the columns it stands between (shared/appearance/colours/set-words.ts,
 * DIVIDER_SIDES). This holds that table to the grid: in every arrangement and width, the zone each line is drawn in
 * (ArrangementGrid.tsx's `data-zone`) and the two columns' zones on each part of its length.
 */
describe('the lines between the columns, as a colour set fits them', () => {
  it('stand between the zones DIVIDER_SIDES names, in every arrangement and width', () => {
    for (const id of DRAFT_ARRANGEMENTS)
      for (const width of [960, 1024, 1280, 1440, 1920, 2560]) {
        const grid = arrangementGrid(id, width);
        // ArrangementGrid.tsx: each area's slot and its zone.
        const zoneOf = (area: string | undefined) => {
          if (area === grid.liveArea || area === 'right') return 'right';
          if (area === 'side') return grid.side ? 'side' : 'right';
          if (area === 'rail' || area === 'top') return 'top';
          if (area === 'wall') return grid.wallZone;
          if (area === 'left' || area === 'middle' || area === 'desk' || area === 'bar') return area;
          throw new Error(`${id}: an area ${String(area)} with no zone`);
        };
        const rows = grid.areas.map((row) => row.split(' '));
        const columns = arrangementColumns(grid, width);
        for (const column of DIVIDER_COLUMNS) {
          const divider = columns.dividers.find((one) => one.column === column);
          if (!divider) throw new Error(`${id}: no ${column} line`);
          const beside = new Set<string>();
          for (let at = divider.rowStart - 1; at < divider.rowEnd - 1; at++)
            beside.add(
              `${zoneOf(rows[at]?.[divider.boundaryIndex - 1])}|${zoneOf(rows[at]?.[divider.boundaryIndex])}`,
            );
          const side = DIVIDER_SIDES[id]?.[column];
          expect(side?.zone, `${id} ${String(width)}: the ${column} line's zone`).toBe(divider.zone);
          expect([...beside].sort(), `${id} ${String(width)}: the ${column} line runs beside`).toEqual(
            (side?.between ?? []).map(([a, b]) => `${a}|${b}`).sort(),
          );
        }
      }
  });
});
