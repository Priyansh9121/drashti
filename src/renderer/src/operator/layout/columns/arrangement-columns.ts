import { arrangementGrid, type ArrangementGridGeometry, type ArrangementTrack } from '../arrangement-grid';

export type ArrangementResizableColumn = 'list' | 'live';

/** Existing local UI widths, supplied by App; null means the layout's own default. */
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
  /** The column before its line, whose colours it is drawn in. */
  readonly zone: 'left' | 'middle';
  readonly label: string;
  readonly boundaryIndex: number;
  readonly rowStart: number;
  readonly rowEnd: number;
}

export interface ArrangementColumnsGeometry {
  readonly columns: readonly ArrangementTrack[];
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
  const narrow = arrangementGrid(1024);
  const { railColumn, flexMinimum } = grid;
  const minimumWidth = narrow.listColumn + narrow.liveColumn + narrow.railColumn + flexMinimum;
  const room = Math.max(minimumWidth, Number.isFinite(width) ? width : 1024);
  const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
  const finite = (value: number | null | undefined, fallback: number) =>
    typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  // LIVE keeps its wanted width first, then the list has the remaining room.
  const liveMax = Math.min(620, room - narrow.listColumn - railColumn - flexMinimum);
  const live = clamp(finite(sizes.live, grid.liveColumn), narrow.liveColumn, liveMax);
  const listMax = Math.min(520, room - live - railColumn - flexMinimum);
  const list = clamp(finite(sizes.list, grid.listColumn), narrow.listColumn, listMax);
  return {
    columns: [list, '1fr', live, railColumn],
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
        position: list,
        grow: 1,
        zone: 'left',
        label: 'Resize the playlists',
        // Its foot is the Wallpaper row's top.
        boundaryIndex: 1,
        rowStart: 2,
        rowEnd: 3,
      },
      {
        column: 'live',
        value: live,
        min: narrow.liveColumn,
        max: liveMax,
        defaultValue: grid.liveColumn,
        position: room - live - railColumn,
        grow: -1,
        zone: 'middle',
        label: 'Resize the live column',
        boundaryIndex: 2,
        rowStart: 2,
        rowEnd: 4,
      },
    ],
  };
}
