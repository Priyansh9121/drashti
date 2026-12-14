import { useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
import type { ArrangementId } from '../../../shared/appearance/arrangements';
import { PlaylistLayoutDefault } from '../playlists/PlaylistLayout';
import { Splitter } from '../ui/Splitter';
import {
  arrangementColumns,
  type ArrangementColumnSizes,
  type ArrangementResizableColumn,
} from './arrangement-columns';
import { arrangementGrid } from './arrangement-grid';
import { popPlaceRef } from './pop-place';
import './arrangement-grid.css';
import './arrangement-playlists.css';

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
}

export interface ArrangementGridProps {
  readonly arrangement: ArrangementId;
  readonly slots: ArrangementSlots;
  readonly columnSizes?: ArrangementColumnSizes;
  readonly onColumnResize?: (column: ArrangementResizableColumn, width: number | null) => void;
}

function currentWidth(): number {
  return typeof window === 'undefined' ? 1024 : window.innerWidth;
}

function hearWidth(changed: () => void): () => void {
  if (typeof window === 'undefined') return () => undefined;
  window.addEventListener('resize', changed);
  return () => window.removeEventListener('resize', changed);
}

/** Stable region hosts; region bodies, tool state and palette application remain with their owners. */
export function ArrangementGrid({ arrangement, slots, columnSizes, onColumnResize }: ArrangementGridProps) {
  const width = useSyncExternalStore(hearWidth, currentWidth, currentWidth);
  const grid = arrangementGrid(arrangement, width);
  const columns = arrangementColumns(grid, width, columnSizes);
  const rows = [
    `${grid.topHeight}px`,
    ...(grid.side ? ['auto'] : []),
    'minmax(0, 1fr)',
    `${grid.wallHeight}px`,
    `${grid.barHeight}px`,
  ].join(' ');
  const style: CSSProperties & Record<`--arrangement-${string}`, string> = {
    gridTemplateColumns: columns.columns
      .map((column) => (column === '1fr' ? 'minmax(0, 1fr)' : `${column}px`))
      .join(' '),
    gridTemplateRows: rows,
    gridTemplateAreas: grid.areas.map((row) => `"${row}"`).join(' '),
    minWidth: columns.minimumWidth,
    '--arrangement-first-column': `${columns.firstColumn}px`,
    '--arrangement-list-column': `${columns.listColumn}px`,
    '--arrangement-preview-max': grid.previewMax === null ? 'none' : `${grid.previewMax}px`,
  };
  const toolZone = grid.side ? 'side' : 'right';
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
      style={style}
    >
      <div
        className="arrangement-slot"
        data-arrangement-slot="top"
        data-zone="top"
        style={{ gridArea: 'top' }}
      >
        {slots.top}
      </div>
      <div
        className="arrangement-slot"
        data-arrangement-slot="left"
        data-zone="left"
        data-testid="column-left"
        style={{ gridArea: 'left' }}
      >
        {slots.left}
      </div>
      <div
        className="arrangement-slot"
        data-arrangement-slot="middle"
        data-zone="middle"
        data-testid="column-middle"
        style={{ gridArea: 'middle' }}
      >
        <PlaylistLayoutDefault layout={arrangement === 'big-live' ? 'grid' : 'list'}>
          {slots.middle}
        </PlaylistLayoutDefault>
        <div ref={popPlaceRef} className="relative h-0 shrink-0" data-testid="pop-place" />
      </div>
      <div
        className="arrangement-right"
        data-testid="column-right"
        data-zone="right"
        style={{ gridArea: 'right' }}
      >
        <div
          className="arrangement-slot"
          data-arrangement-slot="live"
          data-zone="right"
          style={{ gridArea: grid.liveArea }}
        >
          {slots.live}
        </div>
        <div className="arrangement-side" data-zone={toolZone} style={{ gridArea: 'side' }}>
          <div className="arrangement-slot" data-arrangement-slot="tool" data-zone={toolZone}>
            {slots.tool}
          </div>
          <div className="arrangement-slot" data-arrangement-slot="desk" data-zone="desk">
            {slots.desk}
          </div>
        </div>
      </div>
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
      <div
        className="arrangement-slot"
        data-arrangement-slot="bar"
        data-zone="bar"
        style={{ gridArea: 'bar' }}
      >
        {slots.bar}
      </div>
      {onColumnResize &&
        columns.dividers.map((divider) => (
          <div
            key={divider.column}
            className="arrangement-divider"
            data-arrangement-divider={divider.column}
            data-zone={divider.zone}
            style={{
              left: divider.position,
              top: grid.topHeight,
              bottom:
                grid.barHeight +
                (divider.column === (arrangement === 'mirror' ? 'live' : 'list') ? grid.wallHeight : 0),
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
        ))}
    </div>
  );
}
