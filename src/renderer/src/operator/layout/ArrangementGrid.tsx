import { useRef, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
import type { ArrangementId } from '../../../../shared/appearance/arrangements/arrangements';
import { PlaylistLayoutDefault } from '../../playlists/panel/PlaylistLayout';
import { Splitter } from '../../ui/panels/Splitter';
import {
  arrangementColumns,
  type ArrangementColumnSizes,
  type ArrangementResizableColumn,
} from './columns/arrangement-columns';
import { arrangementGrid } from './arrangement-grid';
import { popPlaceRef } from './pop-place';
import { useLiveToolSplit } from '../live/use-live-tool-split';
import './arrangement-grid.css';
import './columns/arrangement-playlists.css';

/** How much more than its own start a slot after the list's divider keeps clear (arrangement-grid.css). */
const AFTER_LIST_START = 4;

export interface ArrangementSlots {
  readonly top: ReactNode;
  readonly left: ReactNode;
  readonly middle: ReactNode;
  readonly live: ReactNode;
  readonly tool: ReactNode;
  readonly desk: ReactNode;
  readonly wallpaper: ReactNode;
  readonly rail?: ReactNode;
  readonly bar: ReactNode;
  /** Existing global banners, at the top of the middle column; an empty native fragment takes zero height. */
  readonly alerts?: ReactNode;
  /** Supplied only while the original Quick bar has pins. */
  readonly quickBar?: ReactNode;
}

export interface ArrangementGridProps {
  readonly arrangement: ArrangementId;
  readonly slots: ArrangementSlots;
  readonly columnSizes?: ArrangementColumnSizes;
  readonly onColumnResize?: (column: ArrangementResizableColumn, width: number | null) => void;
  /** The playlists' column is its slim rail (left-fold.ts): the middle has the room. */
  readonly leftFolded?: boolean;
  /** The round key on that column's edge, which folds it. */
  readonly leftEdge?: ReactNode;
}

/** The playlists' column folded. */
export const RAIL_WIDTH = 60;

function currentWidth(): number {
  return typeof window === 'undefined' ? 1024 : window.innerWidth;
}

function hearWidth(changed: () => void): () => void {
  if (typeof window === 'undefined') return () => undefined;
  window.addEventListener('resize', changed);
  return () => window.removeEventListener('resize', changed);
}

/** Stable region hosts; region bodies, tool state and palette application remain with their owners. */
export function ArrangementGrid({
  arrangement,
  slots,
  columnSizes,
  onColumnResize,
  leftFolded = false,
  leftEdge,
}: ArrangementGridProps) {
  const width = useSyncExternalStore(hearWidth, currentWidth, currentWidth);
  const grid = arrangementGrid(arrangement, width);
  const columns = arrangementColumns(grid, width, columnSizes);
  const hasAlerts = slots.alerts !== undefined && slots.alerts !== null;
  const hasQuickBar = slots.quickBar !== undefined && slots.quickBar !== null;
  const rowTracks = [...grid.rows];
  const areaRows = [...grid.areas];
  /**
   * The alerts' row, over the middle column alone (alpha.31): LIVE, Back, Next and Oops, the lists and the tools run
   * past it and keep their places; only the slides under it are that much shorter.
   */
  const alertsRow = hasAlerts ? grid.areas.findIndex((row) => row.split(' ').includes('middle')) : Infinity;
  if (hasAlerts) {
    rowTracks.splice(alertsRow, 0, 'auto');
    areaRows.splice(alertsRow, 0, (grid.areas[alertsRow] ?? '').replaceAll('middle', 'alerts'));
  }
  /** A grid line of the arrangement's own rows, with the alerts' row counted. */
  const line = (own: number) => (own > alertsRow + 1 ? own + 1 : own);
  if (hasQuickBar) rowTracks[rowTracks.length - 1] = 'auto';
  const rows = rowTracks
    .map((row) => (typeof row === 'number' ? `${row}px` : row === '1fr' ? 'minmax(0, 1fr)' : row))
    .join(' ');
  /** The areas just past a divider's line where the playlists' column meets it. */
  const afterLeft = (divider: (typeof columns.dividers)[number]) =>
    new Set(
      grid.areas.flatMap((row) => {
        const cells = row.split(' ');
        const next = cells[divider.boundaryIndex];
        return cells[divider.boundaryIndex - 1] === 'left' && next !== undefined ? [next] : [];
      }),
    );
  /**
   * A divider after the playlists' column keeps its target across its line, 8 px back over the list's body and 16 px
   * on, so the list is even at both ends (arrangement-grid.css, arrangement-left.css).
   * Not where the tool rail meets the line (R, T): its 58 px chips, the owner's approved geometry, leave no room past
   * the line, so the list keeps the divider's room at its end there (the lead's ruling of 16 Dec).
   */
  const pastLine = (divider: (typeof columns.dividers)[number]) => {
    const after = afterLeft(divider);
    return after.size > 0 && !after.has('rail');
  };
  /**
   * Where what follows a divider's line starts on the boundary's own pixel, the divider stands one back, on the last
   * pixel of the column before, its 24 px target wholly in the 24 px that column keeps empty there, so no control
   * past the line loses a pixel to it: the tool rail after the list (R, T), whose chips run across its whole width,
   * the playlists after a divider (D, O, Q), whose open playlist's rows run across theirs, and the column that starts
   * with the tools' grid (C, J), whose chips start on its first pixel (arrangement-grid.css).
   */
  const lineBack = (divider: (typeof columns.dividers)[number]) =>
    afterLeft(divider).has('rail') ||
    grid.areas.some((row) => {
      const cells = row.split(' ');
      const before = cells[divider.boundaryIndex - 1];
      const next = cells[divider.boundaryIndex];
      return (
        (before !== 'left' && next === 'left') ||
        (grid.tools === 'grid' && before !== 'right' && next === 'right')
      );
    });
  /** The list's body ends short of the line where a divider's target straddles it (arrangement-left.css). */
  const beforeLine = onColumnResize && columns.dividers.some(pastLine) ? '' : undefined;
  const gutter = (area: string) =>
    onColumnResize &&
    columns.dividers.some(
      (divider) =>
        !pastLine(divider) &&
        grid.areas.some((row) => {
          const cells = row.split(' ');
          return (
            cells[divider.boundaryIndex - 1] === area &&
            cells[divider.boundaryIndex] !== area &&
            cells[divider.boundaryIndex] !== 'wall'
          );
        }),
    )
      ? 'end'
      : undefined;
  /**
   * An area just after a divider that follows the playlists' column: it keeps its start clear for that divider's target,
   * which lies past the line, since the list keeps no divider room of its own (arrangement-grid.css).
   */
  const afterList = (area: string) =>
    onColumnResize && columns.dividers.some((divider) => pastLine(divider) && afterLeft(divider).has(area))
      ? ''
      : undefined;
  const style: CSSProperties & Record<`--arrangement-${string}`, string> = {
    gridTemplateColumns: columns.columns
      .map((column, index) => (leftFolded && index === grid.listIndex ? RAIL_WIDTH : column))
      .map((column) => (column === '1fr' ? 'minmax(0, 1fr)' : `${column}px`))
      .join(' '),
    gridTemplateRows: rows,
    gridTemplateAreas: areaRows.map((row) => `"${row}"`).join(' '),
    minWidth: columns.minimumWidth,
    '--arrangement-preview-max': grid.previewMax === null ? 'none' : `${grid.previewMax}px`,
  };
  // Here and not on the grid: every part of the window under the grid was styled again at each step of a divider's drag.
  const barStyle: CSSProperties & Record<`--arrangement-${string}`, string> = {
    gridArea: 'bar',
    '--arrangement-first-column': `${columns.firstColumn}px`,
  };
  // Folded, the list keeps the width it has open, so nothing in it is laid out anew.
  const leftStyle: CSSProperties & Record<`--left-${string}`, string> = {
    gridArea: 'left',
    '--left-open': `${columns.listColumn}px`,
  };
  const toolZone = grid.side ? 'side' : 'right';
  const desk = (
    <div
      className="arrangement-slot"
      data-arrangement-slot="desk"
      data-zone="desk"
      data-arrangement-after-list={afterList('desk')}
      style={grid.soundArea === 'desk' ? { gridArea: 'desk' } : undefined}
    >
      {slots.desk}
    </div>
  );
  return (
    <div
      className="arrangement-grid"
      data-testid="arrangement-grid"
      data-arrangement={arrangement}
      data-window-width={width}
      data-arrangement-side={grid.side ? 'true' : 'false'}
      data-arrangement-resizable={onColumnResize ? 'true' : undefined}
      data-tool-placement={grid.tools}
      data-slide-presentation={grid.slides}
      data-left-rail={leftFolded ? '' : undefined}
      style={style}
    >
      <div
        className="arrangement-slot"
        data-arrangement-slot="top"
        data-zone="top"
        style={{ gridArea: 'top' }}
      >
        {slots.top}
        <span className="arrangement-boundary" data-arrangement-boundary="top" aria-hidden="true" />
      </div>
      {hasAlerts && (
        <div
          className="arrangement-alerts"
          data-arrangement-alerts=""
          data-arrangement-gutter={gutter('middle')}
          data-arrangement-after-list={afterList('middle')}
          style={{ gridArea: 'alerts' }}
        >
          {slots.alerts}
        </div>
      )}
      {leftEdge && (
        // On the column's line, in the room its divider's target keeps clear, and before the list, as the keyboard goes.
        <section
          aria-label="Left column"
          className="arrangement-left-edge"
          data-left-edge=""
          style={{ gridColumnStart: grid.listIndex + 2, gridRowStart: 2 }}
        >
          {leftEdge}
        </section>
      )}
      <div
        className="arrangement-slot"
        data-arrangement-slot="left"
        data-zone="left"
        data-testid="column-left"
        id="playlists-column"
        data-arrangement-gutter={gutter('left')}
        data-arrangement-before-line={beforeLine}
        data-left-folded={leftFolded ? '' : undefined}
        style={leftStyle}
      >
        {slots.left}
      </div>
      <div
        className="arrangement-slot [anchor-name:--middle]"
        data-arrangement-slot="middle"
        data-zone="middle"
        data-testid="column-middle"
        data-arrangement-gutter={gutter('middle')}
        data-arrangement-after-list={afterList('middle')}
        style={{ gridArea: 'middle' }}
      >
        <PlaylistLayoutDefault
          layout={grid.playlistLayout}
          previewWidth={grid.playlistPreviewWidth}
          filmstrip={grid.slides === 'filmstrip' ? grid.filmstripLabels : null}
        >
          {slots.middle}
        </PlaylistLayoutDefault>
        <div
          ref={popPlaceRef}
          className="relative h-0 shrink-0"
          data-testid="pop-place"
          // The middle's clear start after the list's divider, given back (as its end is, arrangement-grid.css), so the
          // chat card stays centred on the whole middle.
          style={afterList('middle') === undefined ? undefined : { marginInlineStart: -AFTER_LIST_START }}
        />
      </div>
      <div
        className="arrangement-right"
        data-testid="column-right"
        data-zone="right"
        data-arrangement-gutter={grid.side ? undefined : gutter(grid.liveArea)}
        data-arrangement-after-list={grid.side ? undefined : afterList(grid.liveArea)}
        style={{ gridArea: 'right' }}
      >
        <div
          className="arrangement-slot"
          data-arrangement-slot="live"
          data-zone="right"
          data-arrangement-gutter={grid.side ? gutter(grid.liveArea) : undefined}
          data-arrangement-after-list={grid.side ? afterList(grid.liveArea) : undefined}
          style={{ gridArea: grid.liveArea }}
        >
          {slots.live}
        </div>
        <div
          className="arrangement-side"
          data-zone={toolZone}
          data-arrangement-gutter={gutter('side')}
          data-arrangement-after-list={afterList('side')}
          style={{ gridArea: 'side' }}
        >
          <div className="arrangement-slot" data-arrangement-slot="tool" data-zone={toolZone}>
            {slots.tool}
          </div>
          {grid.soundArea === 'desk' ? null : desk}
        </div>
        {/* LIVE over the tool slot in this one column: the lead's split of their room (live-tool-split.ts). */}
        {grid.side ? null : <LiveToolSplit />}
      </div>
      {grid.soundArea === 'desk' ? desk : null}
      <div
        className="arrangement-slot"
        data-arrangement-slot="wallpaper"
        data-zone={grid.wallZone}
        style={{ gridArea: 'wall' }}
      >
        {slots.wallpaper}
      </div>
      <div
        className="arrangement-slot"
        data-arrangement-slot="rail"
        data-zone="top"
        style={{ gridArea: 'rail' }}
        hidden={grid.tools !== 'rail'}
      >
        {slots.rail}
      </div>
      <div className="arrangement-slot" data-arrangement-slot="bar" data-zone="bar" style={barStyle}>
        {hasQuickBar && (
          <div className="arrangement-quick" data-arrangement-quick="">
            {slots.quickBar}
          </div>
        )}
        <div className="arrangement-clear-host">
          {slots.bar}
          <span className="arrangement-boundary" data-arrangement-boundary="bar" aria-hidden="true" />
        </div>
      </div>
      {onColumnResize &&
        columns.dividers.map((divider) =>
          leftFolded && divider.column === 'list' ? null : (
            <div
              key={divider.column}
              className="arrangement-divider"
              data-arrangement-divider={divider.column}
              data-zone={divider.zone}
              data-arrangement-past-line={pastLine(divider) ? '' : undefined}
              data-arrangement-line-back={lineBack(divider) ? '' : undefined}
              data-below-left-edge={leftEdge && divider.column === 'list' ? '' : undefined}
              style={{
                // This overlay stays outside the grid's tracks.
                position: 'absolute',
                // On its column's line in every frame, as the grid draws it (sc-a11y-2, a11y-display:72 on reh1's Mac):
                // its own grid line starts it, never a width in pixels from the window's last resize event, which a
                // busy page gets a frame or more late, while the grid's lines move at once. The LIVE divider's target
                // stayed where the line had been, over Oops (F9) and the levels' Sound on, as the window was zoomed.
                gridColumnStart: divider.boundaryIndex + 1,
                left: lineBack(divider) ? -1 : 0,
                ...(divider.rowStart === 2 && !hasAlerts && !hasQuickBar
                  ? {
                      top: grid.topHeight,
                      bottom: grid.barHeight + (divider.rowEnd < grid.rows.length ? grid.wallHeight : 0),
                    }
                  : {
                      top: 0,
                      bottom: 0,
                      gridRowStart: line(divider.rowStart),
                      gridRowEnd: line(divider.rowEnd),
                    }),
              }}
            >
              <Splitter
                value={divider.value}
                min={divider.min}
                max={divider.max}
                defaultValue={divider.defaultValue}
                label={divider.label}
                grow={divider.grow}
                variant="column"
                className="h-full"
                data-resize-column={divider.column}
                onChange={(value) => onColumnResize(divider.column, value)}
                onReset={() =>
                  onColumnResize(divider.column, divider.column === 'live' ? null : divider.defaultValue)
                }
              />
            </div>
          ),
        )}
    </div>
  );
}

/**
 * The lead's split of the right column between LIVE and the tool slot (use-live-tool-split.ts), heard from a hidden mark
 * in that column: the grid itself keeps no hooks of its own but the window's width.
 */
function LiveToolSplit() {
  const mark = useRef<HTMLSpanElement>(null);
  useLiveToolSplit(mark);
  return <span ref={mark} hidden data-live-tool-split="" />;
}
