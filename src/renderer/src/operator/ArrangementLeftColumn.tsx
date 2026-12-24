import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { PlaylistFolders, usePlaylistFolders } from '../playlists/PlaylistFolders';
import { PlaylistPanel } from '../playlists/PlaylistPanel';
import { PlaylistQueue } from '../playlists/PlaylistQueue';
import { useDragging } from '../playlists/drag';
import { usePlaylists } from '../playlists/playlist-store';
import { SabhaFlowPanel } from '../sabha-flow/SabhaFlowPanel';
import { useFlowPanel } from '../sabha-flow/flow-store';
import { useLibraryTab } from '../library/library-store';
import { LeftColumn } from './Layout';
import { LeftRail } from './LeftRail';
import { connectLeftFold31, useLeftFolded31 } from './left-fold31';
import { useLeftFoldMotion31 } from './left-fold-motion31';
import { LibrarySheet, SpaceButtons } from './LibrarySheet';
import './arrangement-left.css';

export interface ArrangementListColumnProps {
  platform: string;
  foot: ReactNode;
  /** Optional existing wallpaper content for callers that still provide it in the list column. */
  legacyWallpapers?: ReactNode;
}

/** One body for every arrangement. Geometry alone mirrors the list column in D. */
export function ArrangementListColumn({
  platform,
  foot,
  legacyWallpapers = null,
}: ArrangementListColumnProps) {
  const byFolder = usePlaylistFolders();
  const libraryOpen = useLibraryTab((state) => state.open);
  // The library's sheet over the playlists, unless it stands aside for a drag from it (Session 44): then a playlist
  // in the list takes the drop, as in alpha.28's left column.
  const libraryAside = useDragging((state) => state.aside);
  const flowOpen = useFlowPanel((state) => state.open);
  const openId = usePlaylists((state) => state.openId);
  // Folded to its rail (alpha.31), the list stays as it is, unseen: where it was scrolled to, what was marked, and the
  // questions it asks.
  const folded = useLeftFolded31();
  const column = useRef<HTMLDivElement>(null);
  useLeftFoldMotion31(column, folded);
  useLayoutEffect(connectLeftFold31, []);
  return (
    <>
      <div ref={column} className="arrangement-list-column">
        <LeftColumn
          head={<SpaceButtons library flow arrangement calendar={false} />}
          top={
            <div className="arrangement-list-lists" data-queue-open={openId === null ? undefined : ''}>
              <PlaylistPanel platform={platform} />
              <PlaylistQueue platform={platform} />
            </div>
          }
          bottom={byFolder ? <PlaylistFolders /> : null}
          wallpapers={legacyWallpapers}
          over={
            <>
              <LibrarySheet platform={platform} />
              <SabhaFlowPanel />
            </>
          }
          covered={(libraryOpen && !libraryAside) || flowOpen}
          foot={folded ? null : foot}
        />
      </div>
      {folded && <LeftRail foot={foot} />}
    </>
  );
}
