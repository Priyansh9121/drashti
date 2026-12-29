import './left-rail.css';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { openLibrary } from '../../../library/list/library-store';
import type { PlaylistNode } from '../../../../../shared/playlists/playlists';
import { newPlaylistEntries, nodeMenu, rowsOfTree } from '../../../playlists/rows/playlist-rows';
import {
  clickPlaylist,
  readPlaylistsAgain,
  selectNode,
  toggleFolder,
  usePlaylists,
  staying,
} from '../../../playlists/panel/playlist-store';
import { setFlowPanelOpen } from '../../../sabha-flow/flow-store';
import { GlideTip } from '../../../ui/panels/GlideTip';
import {
  AlertTriangle,
  BookOpen,
  Folder,
  FolderOpen,
  ListMusic,
  ListOrdered,
  Plus,
  type Icon,
} from '../../../ui/drawing/icons';
import { isMenuKey, Menu, MenuButton, menuBelow, menuPlace, type MenuPlace } from '../../../ui/dialogs/Menu';
import { plural } from '../../../ui/drawing/text';
import { openForDrag } from './left-fold';
import { railLetters } from './rail-letters';

/**
 * The playlists' column folded (alpha.31, the owner's film of a glass side panel, 25 Dec): the Library, Sabha flow and New
 * as their icons, and the playlists as their first letters, a folder's joined to it by a line. One name tip goes from one
 * to the next with the light. A playlist opens from here as from the list; what needs the list opens the column
 * (left-fold.ts).
 */
export function LeftRail({ foot }: { foot: ReactNode }) {
  const all = usePlaylists((s) => s.tree);
  const tree = useMemo(() => staying(all), [all]);
  const closed = usePlaylists((s) => s.closed);
  const chosen = usePlaylists((s) => s.selectedNodeId);
  const unread = usePlaylists((s) => s.unread.playlists);
  const rows = useMemo(() => rowsOfTree(tree, closed), [tree, closed]);
  const rail = useRef<HTMLElement>(null);
  const [menu, setMenu] = useState<{ at: MenuPlace; node: PlaylistNode } | null>(null);
  useLayoutEffect(() => {
    rail.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest' });
  }, []);
  const held = useRef<(() => void) | null>(null);
  const letGo = () => {
    held.current?.();
    held.current = null;
  };
  useEffect(() => letGo, []);
  const inside = useMemo(() => {
    const many = new Map<string, number>();
    for (const { parentId } of tree) if (parentId !== null) many.set(parentId, (many.get(parentId) ?? 0) + 1);
    return many;
  }, [tree]);

  return (
    <section
      ref={rail}
      aria-label="Playlists"
      className="left-rail"
      data-testid="left-rail"
      data-follow=""
      onDragEnter={() => {
        held.current ??= openForDrag();
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) letGo();
      }}
    >
      <RailKey icon={BookOpen} name="Library" testId="left-rail-library" onClick={openLibrary} />
      <RailKey
        icon={ListOrdered}
        name="Sabha flow"
        testId="left-rail-flow"
        onClick={() => {
          setFlowPanelOpen(true);
        }}
      />
      <MenuButton
        label="New"
        title="New playlist or folder"
        icon={Plus}
        goo
        variant="secondary"
        className="left-rail-new"
        entries={newPlaylistEntries(false)}
        besideTip
      />
      <span aria-hidden="true" className="left-rail-line" />
      {unread && (
        <RailKey
          icon={AlertTriangle}
          name="Drashti couldn’t read the playlists. Try again"
          testId="left-rail-unread"
          onClick={() => void readPlaylistsAgain()}
        />
      )}
      <ul data-testid="left-rail-playlists">
        {rows.map(({ node, depth }, i) => {
          const open = node.isFolder && !closed.includes(node.id);
          const count = node.isFolder ? (inside.get(node.id) ?? 0) : node.itemCount;
          const openMenu = (at: MenuPlace) => {
            selectNode(node.id);
            setMenu({ at, node });
          };
          return (
            <li key={node.id} data-folder-line={folderLine(depth, rows[i + 1]?.depth ?? 0)}>
              <button
                type="button"
                className="left-rail-tile"
                data-testid="left-rail-playlist"
                data-follow-row=""
                data-tip={node.name}
                data-count={count}
                aria-label={`${node.name}, ${plural(count, node.isFolder ? 'playlist' : 'row')}`}
                aria-expanded={node.isFolder ? open : undefined}
                aria-current={chosen === node.id ? 'true' : undefined}
                onClick={() => {
                  if (node.isFolder) toggleFolder(node.id);
                  else void clickPlaylist(node.id);
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  openMenu(menuPlace(e));
                }}
                onKeyDown={(e) => {
                  if (!isMenuKey(e)) return;
                  e.preventDefault();
                  openMenu(menuBelow(e.currentTarget));
                }}
              >
                {node.isFolder ? (
                  open ? (
                    <FolderOpen size={18} aria-hidden="true" />
                  ) : (
                    <Folder size={18} aria-hidden="true" />
                  )
                ) : (
                  <span aria-hidden="true">{railLetters(node.name) || <ListMusic size={18} />}</span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
      {foot}
      <GlideTip
        list={rail}
        side="right"
        say={({ dataset }) => (
          <>
            {dataset['tip']}
            {dataset['count'] !== undefined && (
              <span className="ml-2 tabular-nums text-muted">{dataset['count']}</span>
            )}
          </>
        )}
      />
      {menu && (
        <Menu
          at={menu.at}
          label={menu.node.name}
          entries={nodeMenu(menu.node, false)}
          onClose={() => {
            setMenu(null);
          }}
        />
      )}
    </section>
  );
}

/**
 * The hairline beside an open folder's key and the keys of all that is in it, however deep: where it begins, goes on and
 * ends. None beside a key that stands by itself.
 */
function folderLine(depth: number, next: number): 'begins' | 'on' | 'ends' | undefined {
  if (depth === 0) return next > 0 ? 'begins' : undefined;
  return next > 0 ? 'on' : 'ends';
}

function RailKey({
  icon: IconShape,
  name,
  testId,
  onClick,
}: {
  icon: Icon;
  name: string;
  testId: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="left-rail-tile"
      data-testid={testId}
      data-follow-row=""
      data-tip={name}
      aria-label={name}
      onClick={onClick}
    >
      <IconShape size={18} aria-hidden="true" />
    </button>
  );
}
