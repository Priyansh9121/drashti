/** A column's or a row's size in px, or all the room that is left. */
export type ArrangementTrack = number | '1fr';

/** Console, the operator window's one layout, as the Appearance window names it. */
export const CONSOLE_CHOICE = {
  id: 'console',
  name: 'Console',
  letter: 'A',
  words: 'Library, workspace and LIVE, with tools down the right.',
} as const;

export interface ArrangementGridGeometry {
  readonly columns: readonly ArrangementTrack[];
  readonly rows: readonly ArrangementTrack[];
  readonly areas: readonly string[];
  readonly topHeight: number;
  readonly wallHeight: number;
  readonly barHeight: number;
  /** The playlists' column, LIVE's and the tools'; the middle has the rest, `flexMinimum` at least. */
  readonly listColumn: number;
  readonly liveColumn: number;
  readonly railColumn: number;
  readonly flexMinimum: number;
}

/** Each column's width in a window 1024 px wide and in one of 1280 and more; between them it grows evenly. */
const LIST = [232, 280] as const;
const LIVE = [304, 372] as const;
const RAIL = [72, 84] as const;
const TOP = 56;
const WALL = 48;
const BAR = 54;

/** Console's columns and rows in a window this wide, before anyone drags a divider (arrangement-columns.ts). */
export function arrangementGrid(width: number): ArrangementGridGeometry {
  const fraction = Math.min(1, Math.max(0, ((Number.isFinite(width) ? width : 1024) - 1024) / 256));
  const wide = ([narrow, most]: readonly [number, number]) => narrow + (most - narrow) * fraction;
  const listColumn = wide(LIST);
  const liveColumn = wide(LIVE);
  const railColumn = wide(RAIL);
  return {
    columns: [listColumn, '1fr', liveColumn, railColumn],
    rows: [TOP, '1fr', WALL, BAR],
    areas: ['top top top top', 'left middle right rail', 'wall middle right rail', 'bar bar bar bar'],
    topHeight: TOP,
    wallHeight: WALL,
    barHeight: BAR,
    listColumn,
    liveColumn,
    railColumn,
    flexMinimum: 400,
  };
}
