import { arrangementGrid, type ArrangementColumn, type ArrangementGridGeometry } from '../arrangement-grid';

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
  readonly zone: 'left' | 'middle' | 'right' | 'side';
  readonly label: string;
  readonly boundaryIndex: number;
  readonly rowStart: number;
  readonly rowEnd: number;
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
  const { listIndex, liveIndex, sideIndex } = grid;
  const centralLive = grid.columns[liveIndex] === '1fr';
  const fixed = (columns: readonly ArrangementColumn[], excluding: readonly number[]) =>
    columns.reduce<number>(
      (sum, column, index) => sum + (typeof column === 'number' && !excluding.includes(index) ? column : 0),
      0,
    );
  const other = fixed(grid.columns, [listIndex, liveIndex]);
  const otherMinimum = fixed(narrow.columns, [listIndex, liveIndex]);
  const fixedMinimum = narrow.columns[liveIndex];
  if (!centralLive && typeof fixedMinimum !== 'number')
    throw new Error('LIVE needs a fixed or fractional column.');
  const minLive = centralLive ? grid.flexMinimum : Number(fixedMinimum);
  const side = sideIndex === null ? null : grid.columns[sideIndex];
  const narrowSide = sideIndex === null ? null : narrow.columns[sideIndex];
  if (centralLive && (typeof side !== 'number' || typeof narrowSide !== 'number'))
    throw new Error('Central LIVE needs its fixed side column.');
  // Extra fixed bays (T) keep their current width; only the original side bay gives up room.
  const centralOtherMinimum = centralLive ? other - Number(side) + Number(narrowSide) : otherMinimum;
  const minimumWidth = Math.max(
    960,
    narrow.listColumn + minLive + otherMinimum + (centralLive ? 0 : grid.flexMinimum),
  );
  const room = Math.max(minimumWidth, Number.isFinite(width) ? width : 1024);
  const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
  const finite = (value: number | null | undefined, fallback: number) =>
    typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  const liveDefault = centralLive ? room - grid.listColumn - other : Number(grid.columns[liveIndex]);
  const liveMax = centralLive
    ? room - narrow.listColumn - centralOtherMinimum
    : Math.min(620, room - narrow.listColumn - other - grid.flexMinimum);
  // As in the existing Columns: preserve LIVE's wanted width first, then give the list the remaining room.
  const live = clamp(finite(sizes.live, liveDefault), minLive, liveMax);
  const listMax = Math.min(520, room - live - (centralLive ? centralOtherMinimum : other + grid.flexMinimum));
  const list = clamp(finite(sizes.list, grid.listColumn), narrow.listColumn, listMax);
  const columns = [...grid.columns];
  columns[listIndex] = list;
  if (centralLive) {
    const side = sideIndex === null ? null : columns[sideIndex];
    if (sideIndex === null || typeof side !== 'number')
      throw new Error('Central LIVE needs its fixed side column.');
    columns[sideIndex] = room - list - live - (other - side);
  } else columns[liveIndex] = live;
  const firstColumn = columns[0];
  if (typeof firstColumn !== 'number')
    throw new Error('The first column must retain Wallpaper/Clear all width.');
  const fraction = room - fixed(columns, []);
  const position = (boundary: number) =>
    columns
      .slice(0, boundary)
      .reduce<number>((sum, column) => sum + (column === '1fr' ? fraction : column), 0);
  const rows = grid.areas.map((row) => row.split(' '));
  const divider = (column: ArrangementResizableColumn): ArrangementColumnDivider => {
    const index = column === 'list' ? listIndex : liveIndex;
    const rightmostLive = centralLive && liveIndex === columns.length - 1;
    const grow: 1 | -1 =
      column === 'list'
        ? index === columns.length - 1 || (rightmostLive && index + 1 === liveIndex)
          ? -1
          : 1
        : rightmostLive
          ? -1
          : centralLive || index === 0
            ? 1
            : -1;
    const boundaryIndex = index + (grow === 1 ? 1 : 0);
    const divided = rows.flatMap((row, at) => {
      const before = row[boundaryIndex - 1];
      const after = row[boundaryIndex];
      return before !== after && before !== 'wall' && after !== 'wall' ? [at] : [];
    });
    const first = divided[0];
    const last = divided.at(-1);
    if (first === undefined || last === undefined)
      throw new Error('A splitter needs an actual region boundary.');
    const before = rows[first]?.[boundaryIndex - 1];
    const zone =
      before === 'left' ? 'left' : before === 'side' ? 'side' : before === 'middle' ? 'middle' : 'right';
    return {
      column,
      value: column === 'list' ? list : live,
      min: column === 'list' ? narrow.listColumn : minLive,
      max: column === 'list' ? listMax : liveMax,
      defaultValue: column === 'list' ? grid.listColumn : liveDefault,
      position: position(boundaryIndex),
      grow,
      zone,
      label: column === 'list' ? 'Resize the playlists' : 'Resize the live column',
      boundaryIndex,
      rowStart: first + 1,
      rowEnd: last + 2,
    };
  };
  return {
    columns,
    firstColumn,
    listColumn: list,
    liveColumn: live,
    minimumWidth,
    dividers: [divider('list'), divider('live')],
  };
}
