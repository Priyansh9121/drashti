import { useCallback, useState, type CSSProperties } from 'react';
import { Field, Select } from '../ui/Field';
import { readPersisted, usePersistentState, writePersisted } from '../ui/persist';

export const PLAYLIST_LAYOUTS = ['list', 'grid', 'cards'] as const;
export type PlaylistLayout = (typeof PLAYLIST_LAYOUTS)[number];
export const isPlaylistLayout = (value: unknown): value is PlaylistLayout =>
  PLAYLIST_LAYOUTS.some((layout) => layout === value);
export const isPlaylistPreviewWidth = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 160 && value <= 320;

/** Display preferences only: never edits a playlist, its marks or the live engine. */
export function usePlaylistLayout(key: string) {
  const storedKey = `playlist.layout.${key}`;
  const [selection, setSelection] = useState(() => ({
    key: storedKey,
    layout: readPersisted<PlaylistLayout>(storedKey, 'list', isPlaylistLayout),
  }));
  let layout = selection.layout;
  // The same OpenPlaylist stays mounted on a direct playlist switch. Read its own preference
  // before rendering children, without writing a value inherited from the previous playlist.
  if (selection.key !== storedKey) {
    layout = readPersisted<PlaylistLayout>(storedKey, 'list', isPlaylistLayout);
    setSelection({ key: storedKey, layout });
  }
  const setLayout = useCallback(
    (layout: PlaylistLayout) => {
      setSelection({ key: storedKey, layout });
      writePersisted(storedKey, layout);
    },
    [storedKey],
  );
  const [width, setWidth] = usePersistentState('playlist.previewWidth', 208, isPlaylistPreviewWidth);
  const style = { '--playlist-preview-width': `${width}px` } as CSSProperties;
  return { layout, setLayout, width, setWidth, style };
}

export function PlaylistLayoutPicker({ view }: { view: ReturnType<typeof usePlaylistLayout> }) {
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-2" data-testid="playlist-layout-controls">
      <Field label="View" layout="inline">
        <Select
          aria-label="Playlist layout"
          value={view.layout}
          onChange={(event) => {
            if (isPlaylistLayout(event.target.value)) view.setLayout(event.target.value);
          }}
        >
          <option value="list">List</option>
          <option value="grid">Thumbnail grid</option>
          <option value="cards">Large preview cards</option>
        </Select>
      </Field>
      {view.layout !== 'list' && (
        <label className="flex items-center gap-2 text-xs text-muted">
          Preview size
          <input
            type="range"
            aria-label="Playlist preview size"
            min={160}
            max={320}
            step={16}
            value={view.width}
            className="w-20"
            onChange={(event) => {
              const width = Number(event.target.value);
              if (isPlaylistPreviewWidth(width)) view.setWidth(width);
            }}
          />
        </label>
      )}
    </div>
  );
}
