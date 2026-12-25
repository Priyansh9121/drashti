import { createContext, useCallback, useContext, useState, type CSSProperties, type ReactNode } from 'react';
import type { Icon } from '../../ui/drawing/icons';
import { LayoutGrid, LayoutList, List } from '../../ui/drawing/icons';
import type { MenuEntry } from '../../ui/dialogs/Menu';
import { MenuButton } from '../../ui/dialogs/Menu';
import { readPersisted, usePersistentState, writePersisted } from '../../ui/panels/persist';
import type { FilmstripPresentation } from '../rows/filmstrip';

import { PLAYLIST_LAYOUTS, type PlaylistLayout } from './playlist-layout-geometry';

export { PLAYLIST_LAYOUTS, type PlaylistLayout };
const DefaultLayout = createContext<PlaylistLayout>('list');
const DefaultPreviewWidth = createContext(208);
const DefaultFilmstrip = createContext<FilmstripPresentation>(null);

/** A middle-column default only; a playlist's explicit View choice always takes precedence. */
export function PlaylistLayoutDefault({
  layout,
  previewWidth = 208,
  filmstrip = null,
  children,
}: {
  layout: PlaylistLayout;
  previewWidth?: number;
  filmstrip?: FilmstripPresentation;
  children: ReactNode;
}) {
  return (
    <DefaultLayout value={layout}>
      <DefaultPreviewWidth value={isPlaylistPreviewWidth(previewWidth) ? previewWidth : 208}>
        <DefaultFilmstrip value={filmstrip}>{children}</DefaultFilmstrip>
      </DefaultPreviewWidth>
    </DefaultLayout>
  );
}

export const isPlaylistLayout = (value: unknown): value is PlaylistLayout =>
  PLAYLIST_LAYOUTS.some((layout) => layout === value);
export const isPlaylistPreviewWidth = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 160 && value <= 320;

/** Display preferences only: never edits a playlist, its marks or the live engine. */
export function usePlaylistLayout(key: string) {
  const defaultLayout = useContext(DefaultLayout);
  const defaultWidth = useContext(DefaultPreviewWidth);
  const defaultFilmstrip = useContext(DefaultFilmstrip);
  const storedKey = `playlist.layout.${key}`;
  const [selection, setSelection] = useState(() => ({
    key: storedKey,
    layout: readPersisted<PlaylistLayout | null>(storedKey, null, isPlaylistLayout),
  }));
  let layout = selection.layout;
  // The same OpenPlaylist stays mounted on a direct playlist switch. Read its own preference
  // before rendering children, without writing a value inherited from the previous playlist.
  if (selection.key !== storedKey) {
    layout = readPersisted<PlaylistLayout | null>(storedKey, null, isPlaylistLayout);
    setSelection({ key: storedKey, layout });
  }
  const setLayout = useCallback(
    (layout: PlaylistLayout) => {
      setSelection({ key: storedKey, layout });
      writePersisted(storedKey, layout);
    },
    [storedKey],
  );
  const [storedWidth, setStoredWidth] = usePersistentState<number | null>(
    'playlist.previewWidth',
    null,
    isPlaylistPreviewWidth,
  );
  const width = storedWidth ?? defaultWidth;
  const setWidth = useCallback((next: number) => setStoredWidth(next), [setStoredWidth]);
  const style = { '--playlist-preview-width': `${width}px` } as CSSProperties;
  const shownLayout = layout ?? defaultLayout;
  return {
    layout: shownLayout,
    setLayout,
    width,
    setWidth,
    style,
    filmstrip: shownLayout === 'grid' ? defaultFilmstrip : null,
  };
}

/** Each view's name, as its menu choice says it and the button's name and tooltip do. */
const LAYOUT_NAMES: Record<PlaylistLayout, string> = {
  list: 'List',
  grid: 'Thumbnail grid',
  cards: 'Large preview cards',
};
/** The button shows the view in use. */
const LAYOUT_ICONS: Record<PlaylistLayout, Icon> = { list: List, grid: LayoutGrid, cards: LayoutList };

/**
 * The preview sizes offered for the grid and the cards (J1, 8 Dec 2026: a menu has no room for the earlier slider), the
 * default (208) among them. A size stored by the earlier slider between two of them (any whole 160–320) is kept as it
 * is; no size is ticked for it until another is chosen.
 */
export const PLAYLIST_PREVIEW_SIZES = [
  { width: 160, name: 'Small' },
  { width: 208, name: 'Medium' },
  { width: 256, name: 'Large' },
  { width: 320, name: 'Extra large' },
] as const;

type PlaylistView = Pick<ReturnType<typeof usePlaylistLayout>, 'layout' | 'setLayout' | 'width' | 'setWidth'>;

/**
 * The View button's name and tooltip: it shows its icon alone, so it begins with its name (the header's rule, uitop's
 * for the top bar), then says the view in use and, in the grid and cards, the preview size.
 */
export function playlistViewTitle(layout: PlaylistLayout, width: number): string {
  const name = `View: ${LAYOUT_NAMES[layout]}`;
  if (layout === 'list') return name;
  const size = PLAYLIST_PREVIEW_SIZES.find((s) => s.width === width);
  return size ? `${name}, ${size.name.toLowerCase()} previews` : name;
}

/**
 * The View menu: the three views, then (in the grid and cards, after a line) the preview sizes, each a radio choice
 * ticked when it is the one in use.
 */
export function playlistViewEntries(view: PlaylistView): MenuEntry[] {
  return [
    ...PLAYLIST_LAYOUTS.map((layout) => ({
      label: LAYOUT_NAMES[layout],
      checked: view.layout === layout,
      radio: true as const,
      onSelect: () => {
        view.setLayout(layout);
      },
    })),
    ...(view.layout === 'list'
      ? []
      : PLAYLIST_PREVIEW_SIZES.map((size, index) => ({
          label: `Preview size: ${size.name}`,
          checked: view.width === size.width,
          radio: true as const,
          separatorBefore: index === 0,
          onSelect: () => {
            view.setWidth(size.width);
          },
        }))),
  ];
}

/**
 * View, in the open playlist's header and a presentation's slides' heading: one icon button, as wide as the header's
 * others (J1, the owner's "Compact icons, same row", 8 Dec 2026: the earlier "View" list and Preview size slider, 205 px
 * and more, had put both rows on two at CI's 1024 × 645). Its menu holds the views and sizes; its name and tooltip say
 * the view in use; the arrow keys, Enter and Esc work it as every menu's (ui/dialogs/Menu.tsx).
 */
export function PlaylistLayoutPicker({ view }: { view: ReturnType<typeof usePlaylistLayout> }) {
  return (
    <MenuButton
      label="View"
      title={playlistViewTitle(view.layout, view.width)}
      icon={LAYOUT_ICONS[view.layout]}
      testId="playlist-view"
      className="shrink-0"
      entries={playlistViewEntries(view)}
    />
  );
}
