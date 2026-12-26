import type { DragEvent } from 'react';
import { formatDuration } from '../../../../shared/words/format';
import { actionFor, LIBRARY_KEYMAP } from '../../../../shared/controls/keymap';
import { fileMenuProps } from '../../files/FileMenu';
import { playlistRow } from '../../files/targets';
import { useLibrary } from '../../library/list/library-store';
import { PlaylistIdentityDot } from '../../ui/drawing/Identity';
import { playlistIdentity } from '../../ui/drawing/identity-colours';
import { plural } from '../../ui/drawing/text';
import { afterDrag, dragKind, dragsOver, droppedIds, droppedPaths, hasFiles, startDrag } from '../rows/drag';
import { clickCard } from '../rows/one-click';
import { droppedItems, isRemoveKey } from './playlist-shared';
import {
  addFromLibrary,
  clickItem,
  importIntoPlaylist,
  itemName,
  markedItems,
  moveItemBy,
  moveItems,
  requestRemoveMarkedItems,
  usePlaylists,
} from './playlist-store';

const takes = (event: DragEvent): boolean => {
  const kind = dragKind(event);
  return hasFiles(event) || (kind !== null && kind !== 'slide');
};

/** An added view of the same open playlist; the middle keeps its complete commands and slide surface. */
export function PlaylistQueue({ platform }: { platform: string }) {
  const openId = usePlaylists((state) => state.openId);
  const node = usePlaylists((state) =>
    [...state.tree, ...state.templates].find((item) => item.id === openId),
  );
  const items = usePlaylists((state) => state.items);
  const marked = usePlaylists((state) => state.marked);
  const selected = useLibrary((state) => (state.item?.playlistId === openId ? state.item.id : null));
  if (openId === null) return null;

  const markBeforeMenu = (id: string) => {
    if (!usePlaylists.getState().marked.includes(id)) clickItem(id, { toggle: false, range: false });
  };
  const dropAt = (event: DragEvent, at: number | null) => {
    if (!takes(event)) return;
    event.preventDefault();
    event.stopPropagation();
    if (hasFiles(event)) {
      void importIntoPlaylist(openId, at, droppedPaths(event));
    } else if (dragKind(event) === 'items') {
      void moveItems(droppedIds(event, 'items'), at ?? items.length);
    } else {
      void addFromLibrary(openId, at, droppedItems(event));
    }
  };

  return (
    <section
      aria-label={`Playlist: ${node?.name ?? ''}`}
      className="arrangement-playlist-queue"
      data-testid="playlist-queue"
      {...dragsOver((event) => {
        if (!takes(event)) return;
        event.preventDefault();
        event.stopPropagation();
      })}
      onDrop={(event) => {
        dropAt(event, null);
      }}
    >
      <div data-list-band="playlist" className="arrangement-list-band sr-only">
        <h2 title={node?.name}>
          Playlist
          {node && (
            <>
              {' '}
              · <bdi>{node.name}</bdi>
            </>
          )}
        </h2>
        <span>{plural(items.length, 'item')}</span>
      </div>
      <ul aria-label={`Items in ${node?.name ?? 'the playlist'}`}>
        {items.map((item, index) => {
          const identity = playlistIdentity(item);
          const duration = item.kind === 'media' ? (item.playingMs ?? item.durationMs) : null;
          const description =
            item.kind === 'presentation'
              ? `${item.deck ? 'Deck' : 'Presentation'}${item.slideCount === undefined ? '' : ` · ${plural(item.slideCount, 'slide')}`}`
              : item.kind === 'media'
                ? item.media
                : item.kind === 'shastra'
                  ? 'Books'
                  : item.kind === 'input'
                    ? 'Video input'
                    : item.kind === 'placeholder'
                      ? 'Slot'
                      : 'Header';
          const menu = fileMenuProps(
            () => playlistRow(item, openId),
            () => {
              markBeforeMenu(item.id);
            },
          );
          return (
            <li key={item.id}>
              <button
                {...menu}
                type="button"
                draggable
                data-show-control
                data-queue-item={item.id}
                data-item-kind={item.kind}
                aria-current={selected === item.id ? 'true' : undefined}
                aria-pressed={marked.includes(item.id)}
                aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
                title={`${itemName(item)} · ${description}`}
                onClick={(event) => {
                  clickCard(item, event, platform);
                }}
                onKeyDown={(event) => {
                  menu.onKeyDown(event);
                  if (event.defaultPrevented) return;
                  if (isRemoveKey(event, platform)) {
                    event.preventDefault();
                    markBeforeMenu(item.id);
                    requestRemoveMarkedItems();
                    return;
                  }
                  const action = actionFor(event.nativeEvent, platform, LIBRARY_KEYMAP);
                  if (action === 'moveItemUp' || action === 'moveItemDown') {
                    event.preventDefault();
                    void moveItemBy(item.id, action === 'moveItemUp' ? -1 : 1);
                  }
                }}
                onDragStart={(event) => {
                  const ours = usePlaylists.getState().marked.includes(item.id);
                  startDrag(event, 'items', ours ? markedItems().map((row) => row.id) : [item.id]);
                  if (!ours)
                    afterDrag(() => {
                      clickItem(item.id, { toggle: false, range: false });
                    });
                }}
                onDrop={(event) => {
                  dropAt(event, index);
                }}
              >
                {identity !== null && <PlaylistIdentityDot id={identity} />}
                <span className="arrangement-queue-name">{itemName(item)}</span>
                <span className="sr-only"> · {description}</span>
                {duration !== null && duration !== undefined && (
                  <span className="arrangement-queue-duration">{formatDuration(duration)}</span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
