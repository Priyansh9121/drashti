import { useRef, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
import { Splitter } from '../../ui/panels/Splitter';
import {
  arrangementColumns,
  type ArrangementColumnSizes,
  type ArrangementResizableColumn,
} from './columns/arrangement-columns';
import { arrangementGrid, type ArrangementTrack } from './arrangement-grid';
import { popPlaceRef } from './pop-place';
import { useLiveToolSplit } from '../live/use-live-tool-split';
import './arrangement-grid.css';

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
  slots,
  columnSizes,
  onColumnResize,
  leftFolded = false,
  leftEdge,
}: ArrangementGridProps) {
  const width = useSyncExternalStore(hearWidth, currentWidth, currentWidth);
  const grid = arrangementGrid(width);
  const columns = arrangementColumns(grid, width, columnSizes);
  const hasAlerts = slots.alerts !== undefined && slots.alerts !== null;
  const hasQuickBar = slots.quickBar !== undefined && slots.quickBar !== null;
  const rowTracks: (ArrangementTrack | 'auto')[] = [...grid.rows];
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
  /**
   * With dividers, the playlists' column keeps no room for its own: that divider's target lies across its line, 8 px back
   * over the list's body and 16 px on, over the middle, which keeps its start clear (arrangement-grid.css,
   * arrangement-left.css). LIVE's divider lies in the room the middle keeps at its end.
   */
  const middleRoom = onColumnResize
    ? { 'data-arrangement-gutter': 'end', 'data-arrangement-after-list': '' }
    : {};
  const style: CSSProperties = {
    gridTemplateColumns: columns.columns
      .map((column, index) => (leftFolded && index === 0 ? RAIL_WIDTH : column))
      .map((column) => (column === '1fr' ? 'minmax(0, 1fr)' : `${column}px`))
      .join(' '),
    gridTemplateRows: rows,
    gridTemplateAreas: areaRows.map((row) => `"${row}"`).join(' '),
    minWidth: columns.minimumWidth,
  };
  // Here and not on the grid: every part of the window under the grid was styled again at each step of a divider's drag.
  const barStyle: CSSProperties & Record<`--arrangement-${string}`, string> = {
    gridArea: 'bar',
    '--arrangement-first-column': `${columns.listColumn}px`,
  };
  // Folded, the list keeps the width it has open, so nothing in it is laid out anew.
  const leftStyle: CSSProperties & Record<`--left-${string}`, string> = {
    gridArea: 'left',
    '--left-open': `${columns.listColumn}px`,
  };
  return (
    <div
      className="arrangement-grid"
      data-testid="arrangement-grid"
      data-arrangement="console"
      data-window-width={width}
      data-arrangement-resizable={onColumnResize ? 'true' : undefined}
      data-tool-placement="rail"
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
          {...middleRoom}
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
          style={{ gridColumnStart: 2, gridRowStart: 2 }}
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
        data-arrangement-before-line={onColumnResize ? '' : undefined}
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
        {...middleRoom}
        style={{ gridArea: 'middle' }}
      >
        {slots.middle}
        <div
          ref={popPlaceRef}
          className="relative h-0 shrink-0"
          data-testid="pop-place"
          // The middle's clear start after the list's divider, given back (as its end is, arrangement-grid.css), so the
          // chat card stays centred on the whole middle.
          style={onColumnResize ? { marginInlineStart: -AFTER_LIST_START } : undefined}
        />
      </div>
      <div
        className="arrangement-right"
        data-testid="column-right"
        data-zone="right"
        style={{ gridArea: 'right' }}
      >
        <div className="arrangement-slot" data-arrangement-slot="live" data-zone="right">
          {slots.live}
        </div>
        <div className="arrangement-side" data-zone="right">
          <div className="arrangement-slot" data-arrangement-slot="tool" data-zone="right">
            {slots.tool}
          </div>
          <div className="arrangement-slot" data-arrangement-slot="desk" data-zone="desk">
            {slots.desk}
          </div>
        </div>
        {/* LIVE over the tool slot in this one column: the lead's split of their room (live-tool-split.ts). */}
        <LiveToolSplit />
      </div>
      <div
        className="arrangement-slot"
        data-arrangement-slot="wallpaper"
        data-zone="left"
        style={{ gridArea: 'wall' }}
      >
        {slots.wallpaper}
      </div>
      <div
        className="arrangement-slot"
        data-arrangement-slot="rail"
        data-zone="top"
        style={{ gridArea: 'rail' }}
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
              data-arrangement-past-line={divider.column === 'list' ? '' : undefined}
              data-below-left-edge={leftEdge && divider.column === 'list' ? '' : undefined}
              style={{
                // This overlay stays outside the grid's tracks.
                position: 'absolute',
                // On its column's line in every frame, as the grid draws it (sc-a11y-2, a11y-display:72 on reh1's Mac):
                // its own grid line starts it, never a width in pixels from the window's last resize event, which a
                // busy page gets a frame or more late, while the grid's lines move at once. The LIVE divider's target
                // stayed where the line had been, over Oops (F9) and the levels' Sound on, as the window was zoomed.
                gridColumnStart: divider.boundaryIndex + 1,
                left: 0,
                ...(!hasAlerts && !hasQuickBar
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
