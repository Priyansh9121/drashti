import { arrangementGrid, type ArrangementColumn, type ArrangementGridGeometry } from './arrangement-grid';

export type ArrangementResizableColumn = 'list' | 'live';

/** Existing local UI widths, supplied by App; null means the arrangement's current default. */
export interface ArrangementColumnSizes {
  readonly list?: number | null;
  readonly live?: number | null;
}

export interface ArrangementColumnDivider {
  readonly column: ArrangementResizableColumn;
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly defaultValue: number;
  readonly position: number;
  readonly grow: 1 | -1;
  readonly zone: 'left' | 'middle' | 'right';
  readonly label: string;
}

export interface ArrangementColumnsGeometry {
  readonly columns: readonly ArrangementColumn[];
  readonly firstColumn: number;
  readonly listColumn: number;
  readonly liveColumn: number;
  readonly minimumWidth: number;
  readonly dividers: readonly ArrangementColumnDivider[];
}

/** Pure controlled sizing; no new saved key or appearance state. */
export function arrangementColumns(
  grid: ArrangementGridGeometry,
  width: number,
  sizes: ArrangementColumnSizes = {},
): ArrangementColumnsGeometry {
  const narrow = arrangementGrid(grid.id, 1024);
  const mirror = grid.id === 'mirror';
  const rail = typeof grid.columns[3] === 'number' ? grid.columns[3] : 0;
  const liveIndex = mirror ? 0 : 2;
  const fixedLive = grid.columns[liveIndex];
  const fixedMinimum = narrow.columns[liveIndex];
  const side = grid.columns[2];
  const sideMinimum = narrow.columns[2];
  if (
    typeof fixedLive !== 'number' ||
    typeof fixedMinimum !== 'number' ||
    typeof side !== 'number' ||
    typeof sideMinimum !== 'number'
  )
    throw new Error('An arrangement needs fixed outside columns.');
  const minLive = grid.side ? 400 : fixedMinimum;
  const minimumWidth = Math.max(
    960,
    narrow.listColumn + rail + (grid.side ? minLive + sideMinimum : minLive + 400),
  );
  const room = Math.max(minimumWidth, Number.isFinite(width) ? width : 1024);
  const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
  const finite = (value: number | null | undefined, fallback: number) =>
    typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  const liveDefault = grid.side ? room - grid.listColumn - side - rail : fixedLive;
  const liveMax = grid.side
    ? room - narrow.listColumn - sideMinimum - rail
    : Math.min(620, room - narrow.listColumn - rail - 400);
  // As in the existing Columns: preserve LIVE's wanted width first, then give the list the remaining room.
  const live = clamp(finite(sizes.live, liveDefault), minLive, liveMax);
  const listMax = Math.min(520, room - live - rail - (grid.side ? sideMinimum : 400));
  const list = clamp(finite(sizes.list, grid.listColumn), narrow.listColumn, listMax);
  const columns = [...grid.columns];
  columns[mirror ? 2 : 0] = list;
  columns[liveIndex] = grid.side ? room - list - live - rail : live;
  return {
    columns,
    firstColumn: mirror ? live : list,
    listColumn: list,
    liveColumn: live,
    minimumWidth,
    dividers: [
      {
        column: 'list',
        value: list,
        min: narrow.listColumn,
        max: listMax,
        defaultValue: grid.listColumn,
        position: mirror ? room - list : list,
        grow: mirror ? -1 : 1,
        zone: mirror ? 'middle' : 'left',
        label: 'Resize the playlists',
      },
      {
        column: 'live',
        value: live,
        min: minLive,
        max: liveMax,
        defaultValue: liveDefault,
        position: mirror ? live : grid.side ? list + live : room - rail - live,
        grow: mirror || grid.side ? 1 : -1,
        zone: mirror || grid.side ? 'right' : 'middle',
        label: 'Resize the live column',
      },
    ],
  };
}
