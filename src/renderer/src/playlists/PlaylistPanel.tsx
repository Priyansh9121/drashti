import { RollNumber30 } from '../ui/RollNumber30';
import { GlideDetails30 } from '../ui/GlideDetails30';
import { importPlaylistFile, M3uReport } from './m3u-actions';
import { memo, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, DragEvent, MouseEvent } from 'react';
import type { PlaylistNode } from '../../../shared/playlists';
import { Badge } from '../ui/Badge';
import { Button, IconButton } from '../ui/Button';
import { cx } from '../ui/cx';
import { DROP_AREA } from '../ui/drop-area';
import { FolderIcon } from '../ui/FolderIcon';
import { GOLD_TICK } from '../ui/signature';
import {
  BookTemplate,
  CopyPlus,
  FolderPlus,
  FolderSync,
  ListMusic,
  ListPlus,
  MoreHorizontal,
  Pencil,
  Play,
  Plus,
  Repeat2,
  Square,
  Trash2,
} from '../ui/icons';
import type { MenuEntry, MenuPlace } from '../ui/Menu';
import { isMenuKey, Menu, MenuButton, menuBelow, menuPlace } from '../ui/Menu';
import { Notice } from '../ui/Notice';
import { rowClass } from '../ui/ListRow';
import { glideHighlight } from '../ui/motion';
import { EmptyState } from '../ui/States';
import { useRowsDrawn } from '../ui/rows-drawn';
import { useScrolls } from '../ui/scrolls';
import { Tooltip } from '../ui/Tooltip';
import { TabPanel, Tabs } from '../ui/Tabs';
import { Truncate } from '../ui/Truncate';
import { captureRows30, playRows30 } from '../library/filter-motion30';
import { TurningChevron } from '../ui/TurningChevron';
import { RowDelete, RowRename } from '../ui/RowDelete';
import { useExtras } from '../library/extras-store';
import { importWithDialog } from '../library/import-store';
import { takeOff31 } from '../motion/fly31';
import { useWhatIsThis } from '../help/WhatIsThis';
import { plural } from '../ui/text';
import { BoxOverlay, boxChoice, ChosenBar, isSelectAll, rowsTouching, useBoxSelect } from '../ui/select-many';
import { SteadyRoom, useSteadyRoom } from '../ui/steady-room';
import { dragsOver, droppedPaths, hasFiles } from './drag';
import './playlist-empty.css';
import { libraryRowsDropped, libraryRowsOver } from './DropNewDialog';
import { startRepeat, stopRepeat } from './repeat-actions';
import { PlaylistsUnread } from './PlaylistsUnread';
import { practisePlaylist } from '../practice/practice-store';
import { useEngine } from '../engine/engine-store';
import { showQuiet } from '../engine/show-quiet';
import { droppedItems, fromLibrary, isRemoveKey, RenameField } from './playlist-shared';
import {
  AddSlotDialog,
  EditSlotDialog,
  FillSlotDialog,
  SaveTemplateDialog,
  TimerCuesDialog,
} from './LazyTemplateDialogs';
import {
  addFromLibrary,
  addToLibraryFolder,
  importIntoLibraryFolder,
  libraryFolderDestination,
  clickPlaylist,
  createNode,
  duplicatePlaylist,
  createRepeatPlaylist,
  createSmartPlaylist,
  dismissProblem,
  dropFolders,
  importIntoPlaylist,
  newFromTemplate,
  openPlaylist,
  renameNode,
  markNode,
  requestRemoveNode,
  requestRemoveNodes,
  selectNode,
  setView,
  startRenaming,
  stopRenaming,
  toggleFolder,
  usePlaylists,
} from './playlist-store';

// ---- the tree of playlists and folders ------------------------------------------------

/**
 * What each is, in one short line (Session 56, the owner's words of 11 Nov 2026, item 4: "Playlists and folders: keep
 * both, and make the difference clear. A short line explains each"): under New's entries, and in the empty list.
 */
export const WHAT_EACH_IS = {
  playlist: {
    note: 'The running order: Next puts its rows up one after another.',
    line: 'A playlist is the running order: Next puts its rows up one after another.',
  },
  folder: {
    note: 'Holds playlists, to keep them together.',
    line: 'A folder holds playlists, to keep them together.',
  },
  smart: {
    note: 'Follows a folder on this computer: what goes in it joins by itself.',
    line: 'A smart playlist follows a folder on this computer: what goes in it joins by itself.',
  },
} as const;

/**
 * A playlist's or folder's menu. `simple` (Session 56: Simple Mode has the playlists and folders): Open, Rename… and
 * Delete…, and a folder's New playlist here and New folder here; Practise and Duplicate stay Pro Mode's (as the main
 * process keeps them), and Simple Mode shows no template.
 */
function nodeMenu(node: PlaylistNode, simple: boolean): MenuEntry[] {
  const rename = { label: 'Rename…', icon: Pencil, onSelect: () => startRenaming(node.id) };
  if (node.template)
    return [
      { label: 'Open', icon: BookTemplate, onSelect: () => void openPlaylist(node.id) },
      { label: 'New playlist from this', icon: ListPlus, onSelect: () => void newFromTemplate(node.id) },
      rename,
      {
        label: 'Delete…',
        icon: Trash2,
        danger: true,
        separatorBefore: true,
        onSelect: () => requestRemoveNode(node.id),
      },
    ];
  const remove = {
    label: 'Delete…',
    icon: Trash2,
    danger: true,
    separatorBefore: true,
    onSelect: () => requestRemoveNode(node.id),
  };
  if (!node.isFolder && simple)
    return [{ label: 'Open', icon: ListMusic, onSelect: () => void openPlaylist(node.id) }, rename, remove];
  if (!node.isFolder)
    return [
      { label: 'Open', icon: ListMusic, onSelect: () => void openPlaylist(node.id) },
      // Session 55, Part 4: practised in this window only, and duplicated (the owner's ideas T and P).
      { label: 'Practise this playlist', icon: Play, onSelect: () => void practisePlaylist(node.id) },
      { label: 'Duplicate', icon: CopyPlus, onSelect: () => void duplicatePlaylist(node.id) },
      rename,
      remove,
    ];
  return [
    {
      label: 'Import files here…',
      icon: ListPlus,
      onSelect: () => void importWithDialog('files', libraryFolderDestination(node.id, takeOff31())),
    },
    {
      label: 'Import a folder here…',
      icon: FolderPlus,
      onSelect: () => void importWithDialog('folder', libraryFolderDestination(node.id, takeOff31())),
    },
    { label: 'New playlist here', icon: ListPlus, onSelect: () => void createNode(false, node.id) },
    { label: 'New folder here', icon: FolderPlus, onSelect: () => void createNode(true, node.id) },
    rename,
    remove,
  ];
}

function PlaylistTree({ platform, simple }: { platform: string; simple: boolean }) {
  const tree = usePlaylists((s) => s.tree);
  const unread = usePlaylists((s) => s.unread.playlists);
  const closed = usePlaylists((s) => s.closed);
  const selectedNodeId = usePlaylists((s) => s.selectedNodeId);
  const renaming = usePlaylists((s) => (s.renameIn === 'tree' ? s.renaming : null));
  const openId = usePlaylists((s) => s.openId);
  // Many chosen together (Session 44): Cmd/Ctrl and Shift clicks, a box dragged in the list, Cmd-A.
  const markedNodes = usePlaylists((s) => s.markedNodes);
  const many = markedNodes.length > 1;
  const [menu, setMenu] = useState<{ at: MenuPlace; node: PlaylistNode } | null>(null);
  const [dropOn, setDropOn] = useState<string | null>(null);
  /** The folder that took what was let go of last, whose front closes over it. */
  const [took, setTook] = useState<string | null>(null);
  // The library's rows over the list itself (not a playlist in it), which takes them as a new playlist or folder: shown
  // as the column's drop area (alpha.28 UI P2, left audit B4: it took them with no visible target).
  const [listOver, setListOver] = useState(false);
  const listDrop = {
    ...dragsOver((e) => {
      const taken = e.defaultPrevented;
      libraryRowsOver(e);
      setListOver(!taken && e.defaultPrevented);
    }),
    onDragLeave: (e: DragEvent<HTMLElement>) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setListOver(false);
    },
    onDrop: (e: DragEvent<HTMLElement>) => {
      setListOver(false);
      libraryRowsDropped(e);
    },
  };
  // Its ?'s room held while Help is off (alpha.24, middlehelp): Help coming or going never moves New. Before New since
  // alpha.27 (ui-top11), so the held room is never a gap at the column's edge.
  const help = useWhatIsThis('playlists', { keepRoom: true });
  // The empty list's words scroll in a short window (1024 × 645): the keyboard can scroll them then (ui/scrolls.ts).
  const [emptyBox, emptyScrolls] = useScrolls();
  // Lively (Session 40): the chosen row's highlight glides from the row chosen before.
  const listRef = useRef<HTMLUListElement>(null);
  const boxBase = useRef<string[]>([]);
  // The chosen bar's room held while a box is dragged, so the list never moves under it (ui/steady-room.tsx).
  const [barRoom, barHeight, holdBar] = useSteadyRoom();
  const box = useBoxSelect({
    list: listRef,
    hits: (b) => (listRef.current ? rowsTouching(listRef.current, b) : []),
    begin: () => {
      boxBase.current = usePlaylists.getState().markedNodes;
      holdBar();
    },
    onBox: (ids, adding) => {
      const chosen = boxChoice(boxBase.current, ids, adding);
      usePlaylists.setState({ markedNodes: chosen, nodeAnchor: chosen[0] ?? null });
    },
    onClear: () => {
      usePlaylists.setState({ markedNodes: [], nodeAnchor: null });
    },
  });
  const chosenWas = useRef<DOMRect | null>(null);
  useLayoutEffect(() => {
    const list = listRef.current;
    const row = list?.querySelector<HTMLElement>('[aria-current="true"]') ?? null;
    const now = row?.getBoundingClientRect() ?? null;
    glideHighlight(list ?? null, chosenWas.current, row, rowClass({ selected: true }));
    chosenWas.current = now;
  }, [selectedNodeId]);
  // A folder pressed open or shut: the rows under it glide to their places, and its own drop out of it one by one.
  useLayoutEffect(() => {
    playRows30(listRef.current, 'data-select-id', true);
  }, [closed]);

  // The rows to show: everything not inside a shut folder, with how deep it is.
  /** Folders' names, for a screen reader: a playlist in a folder says which. */
  const nameOf = useMemo(() => new Map(tree.map((n) => [n.id, n.name])), [tree]);
  /**
   * Whether the tree holds a folder (alpha.28 UI P2, left audit A4): only then does every row keep the chevron's 16 px
   * slot, so a flat list's icons sit on the Playlists heading's icon line (40 px in) and its names have the room.
   */
  const hasFolder = useMemo(() => tree.some((n) => n.isFolder), [tree]);
  /** Folders with something in them (an open one with nothing says what a folder is for: Session 56). */
  const filled = useMemo(
    () => new Set(tree.flatMap((n) => (n.parentId === null ? [] : [n.parentId]))),
    [tree],
  );
  const rows = useMemo(() => {
    const depth = new Map<string, number>();
    const hidden = new Set<string>();
    const out: { node: PlaylistNode; depth: number }[] = [];
    for (const node of tree) {
      const parent = node.parentId;
      const d = parent === null ? 0 : (depth.get(parent) ?? -1) + 1;
      depth.set(node.id, d);
      if (parent !== null && (hidden.has(parent) || closed.includes(parent))) {
        hidden.add(node.id);
        continue;
      }
      out.push({ node, depth: d });
    }
    return out;
  }, [tree, closed]);
  // Up to the open or chosen one, or one being named, at once; the rest a few a turn (alpha.31).
  const drawn = useRowsDrawn(
    'tree',
    rows.length,
    rows.findLastIndex(({ node }) => [selectedNodeId, openId, renaming].includes(node.id)),
  );

  const openMenu = (e: MouseEvent, node: PlaylistNode) => {
    e.preventDefault();
    selectNode(node.id);
    setMenu({ at: menuPlace(e), node });
  };

  return (
    <>
      {/* On the left column's lines (alpha.27, ui-top11): its heading's icon 16 px in, under the Library and Sabha flow
          pills' icons; New ending 8 px in, where the pills, the rows and the wallpapers' tiles end. */}
      <div
        className="@container/playlist-head flex min-h-10 shrink-0 flex-wrap items-center gap-1 py-1 pr-2 pl-3"
        data-strip=""
      >
        <ViewTabs simple={simple} />
        {/* Its ? before New (alpha.27, ui-top11, the lead's call C): its room, held while Help is off, lies in the
            heading's own free space, so New ends on the column's edge with Help off as on. */}
        {help.button}
        {/* + New (Session 26a: words, not just an icon): a playlist, a folder, or a smart playlist
            following a folder on the computer (Session 26c), each with a line saying what it is (Session 56);
            Repeat Slides (Session 26d) is Pro Mode's. */}
        <span className="ml-auto inline-flex shrink-0">
          <MenuButton
            label="New"
            className="@max-[250px]/playlist-head:pr-[5px] @max-[250px]/playlist-head:pl-[3px]"
            magnetic
            title="New playlist or folder"
            icon={Plus}
            goo
            variant="secondary"
            entries={[
              {
                label: 'New playlist',
                icon: ListPlus,
                note: WHAT_EACH_IS.playlist.note,
                onSelect: () => void createNode(false),
              },
              {
                label: 'New folder',
                icon: FolderPlus,
                note: WHAT_EACH_IS.folder.note,
                onSelect: () => void createNode(true),
              },
              ...(!simple
                ? [{ label: 'Import a Playlist File (M3U)…', onSelect: () => void importPlaylistFile() }]
                : []),
              {
                label: 'Smart Playlist from a Folder…',
                icon: FolderSync,
                note: WHAT_EACH_IS.smart.note,
                separatorBefore: true,
                onSelect: () => void createSmartPlaylist(),
              },
              // Session 26d: its slides go round by themselves.
              ...(simple
                ? []
                : [{ label: 'Repeat Slides', icon: Repeat2, onSelect: () => void createRepeatPlaylist() }]),
            ]}
          >
            New
          </MenuButton>
        </span>
      </div>
      <TabPanel group="playlist-view" id="playlists" className="flex min-h-0 flex-1 flex-col">
        {/* A read that failed is said, with Try again (Session 39): what was read before stays below. */}
        {unread && <PlaylistsUnread what="playlists" className="mx-2 mb-2" />}
        {/* An empty tree is no tree: the note stands on its own until there are playlists. Centred in its place while
            it fits, from its top when it does not (alpha.28 UI P2, left audit E1: it sat at the top over an empty
            column, while the Library's, Media's and the Sabha flow's centre theirs). */}
        {tree.length === 0 && !unread && (
          <div
            ref={emptyBox}
            data-testid="playlist-tree"
            role="group"
            aria-label="No playlists yet"
            tabIndex={emptyScrolls ? 0 : undefined}
            // Its focus ring inside its own edge (alpha.27, ui-top11's pass 2): the window's ring 2 px out lost 4 px
            // to the column round it where the note scrolls (1024 × 645, Help off), as the Wallpapers' does.
            className={cx(
              'playlist-empty flex min-h-0 flex-1 flex-col overflow-y-auto px-2 pb-2 focus-visible:-outline-offset-2',
              listOver && DROP_AREA,
            )}
            // The library's rows dropped here with no playlist open: a new playlist or folder (Session 60, x36).
            {...listDrop}
          >
            <div className="playlist-empty-note my-auto">
              {/* Three beats (welcome audit E1, left audit E2): what is empty, what a playlist is, and New playlist,
                  New's own first entry, here; what each kind is, behind "What’s the difference?". */}
              <EmptyState
                icon={ListMusic}
                title="No playlists yet"
                compact
                lamp
                action={
                  <>
                    <Button
                      size="sm"
                      icon={ListPlus}
                      data-testid="empty-new-playlist"
                      onClick={() => void createNode(false)}
                    >
                      New playlist
                    </Button>
                    {!simple && (
                      <Button size="sm" variant="ghost" onClick={() => void importPlaylistFile()}>
                        Import a playlist file…
                      </Button>
                    )}
                  </>
                }
              >
                {simple
                  ? 'A playlist is the sabha’s running order. Make one, or drop a folder here.'
                  : 'A playlist is the sabha’s running order.'}
                {/* Closed, its lines take no box at all, as unseen as a closed details keeps them anyway, so nothing
                    measures them as lying over New playlist and Import (operator-fit at 1024 × 645). */}
                <GlideDetails30
                  className="mt-2 text-left [&:not([open])>:not(summary)]:hidden"
                  data-testid="what-each-is-more"
                >
                  <summary
                    data-help-text-link30=""
                    className="mx-auto w-max cursor-pointer rounded-sm text-center font-medium text-fg"
                  >
                    <span data-help-link-words30="">What’s the difference?</span>
                  </summary>
                  <span className="mt-1.5 block space-y-1" data-testid="what-each-is">
                    <span className="block">{WHAT_EACH_IS.playlist.line}</span>
                    <span className="block">{WHAT_EACH_IS.folder.line}</span>
                    <span className="block">{WHAT_EACH_IS.smart.line}</span>
                  </span>
                </GlideDetails30>
              </EmptyState>
            </div>
          </div>
        )}
        {/* A list of buttons, each a Tab stop, not an ARIA tree: a tree's arrow keys would take the
            show's own (the arrows move the slides wherever the keyboard is). Folders say whether they
            are open, and a playlist in a folder says which. */}
        <SteadyRoom roomRef={barRoom} height={barHeight} held={box.box !== null}>
          <ChosenBar
            count={markedNodes.length}
            noun="playlists and folders"
            onDelete={() => {
              requestRemoveNodes(markedNodes);
            }}
            onClear={() => {
              usePlaylists.setState({ markedNodes: [], nodeAnchor: null });
            }}
          />
        </SteadyRoom>
        <ul
          ref={listRef}
          aria-label="Playlists and folders"
          data-testid={tree.length > 0 ? 'playlist-tree' : undefined}
          hidden={tree.length === 0}
          tabIndex={-1}
          // Outside a playlist's name (which takes them itself), the library's rows dropped with no playlist open: a
          // new playlist or folder for them (Session 60, x36).
          {...listDrop}
          onPointerDown={box.onPointerDown}
          onKeyDown={(e) => {
            if (!isSelectAll(e, platform)) return;
            e.preventDefault();
            const ids = rows.map((r) => r.node.id);
            usePlaylists.setState({ markedNodes: ids, nodeAnchor: ids[0] ?? null });
          }}
          // Its top's 4 px room for the keyboard's ring (2 px drawn 2 px outside): the first row's had been cut by the
          // list it scrolls in (alpha.24, middlehelp).
          // A width container (its rows' own width, a scrollbar's room taken out): a Repeat Slides row narrower than
          // 15rem puts its buttons' line under its name (REPEAT_ROW_END, RepeatRowButton).
          className={cx(
            'relative @container/ptree min-h-0 flex-1 space-y-0.5 overflow-y-auto px-2 pt-1 pb-2 focus:outline-none',
            listOver && DROP_AREA,
          )}
        >
          <BoxOverlay box={box.box} as="li" />
          {rows.slice(0, drawn).map(({ node, depth }) => {
            const open = node.isFolder && !closed.includes(node.id);
            // 7 px and the row's 1 px edge: its icon 8 px in, on the headings' icon line (left audit A4).
            const indent = { paddingLeft: 7 + depth * 14 };
            const chevron = hasFolder && (
              <span aria-hidden="true" className="flex w-4 shrink-0 justify-center text-muted">
                {node.isFolder ? <TurningChevron open={open} /> : null}
              </span>
            );
            const icon = (
              <span aria-hidden="true" data-row-icon31="" className="shrink-0 text-muted">
                {node.isFolder ? (
                  <FolderIcon over={dropOn === node.id} took={took === node.id} />
                ) : node.kind === 'smart' ? (
                  <FolderSync size={16} />
                ) : node.kind === 'repeat' ? (
                  <Repeat2 size={16} />
                ) : (
                  <ListMusic size={16} />
                )}
              </span>
            );
            // The row's words: its name, its marks and its count.
            const words = (
              <>
                {/* Its name ends in "…" where it does not fit, whole in its title and its row's name (the owner's
                  QA23-STAGE8-5: Simple Mode's day playlist at 1024 × 645); its test id is the fit check's. */}
                <Truncate
                  text={node.name}
                  className={cx(
                    node.kind === 'repeat' ? 'flex-[1_1_3rem]' : 'flex-1',
                    node.isFolder && 'font-medium',
                  )}
                  data-testid="playlist-node-name"
                />
                {node.kind === 'smart' && <span className="sr-only">, a smart playlist</span>}
                {node.kind === 'repeat' && <span className="sr-only">, Repeat Slides</span>}
                {node.parentId !== null && (
                  <span className="sr-only">, in {nameOf.get(node.parentId) ?? 'a folder'}</span>
                )}
                {node.placeholders > 0 && (
                  <Badge
                    tone="warning"
                    data-testid="node-placeholders"
                    title={`${plural(node.placeholders, 'item')} not found at import`}
                  >
                    {node.placeholders} missing
                  </Badge>
                )}
                {!node.isFolder && (
                  <span className="shrink-0 text-xs text-muted tabular-nums">
                    <RollNumber30 value={node.itemCount} />
                  </span>
                )}
              </>
            );
            // Renamed in place, the row keeps its 32 px and its chevron and icon, and the words stay where the name
            // was (alpha.28 UI P2, left audit D2: a 36 px field in their place dropped every row under it 4 px and
            // moved the words 35 px left). The field's 4 px padding and 1 px edge sit in the 6 px gap before the name.
            if (renaming === node.id)
              return (
                <li
                  key={node.id}
                  className="flex min-h-8 items-center gap-1.5 border border-transparent text-sm"
                  style={indent}
                  data-testid="playlist-rename-row"
                >
                  {chevron}
                  {icon}
                  <RenameField
                    value={node.name}
                    label={node.isFolder ? 'Folder name' : 'Playlist name'}
                    className="-ml-[5px] h-7! min-w-0 flex-1 px-1!"
                    onDone={(name) => {
                      if (name === null) stopRenaming();
                      else void renameNode(node.id, name);
                    }}
                  />
                </li>
              );
            // An open folder with nothing in it says what a folder is for (Session 56, item 4).
            const emptyFolder = open && !filled.has(node.id) && (
              <li
                key={`${node.id}-empty`}
                className="py-1 text-xs text-muted"
                // On its child rows' icon line: their 1 px edge, the chevron's slot and its gap (left audit A5).
                style={{ paddingLeft: 7 + (depth + 1) * 14 + 23 }}
                data-testid="folder-empty"
                data-reveal31={showQuiet() ? '' : undefined}
              >
                {WHAT_EACH_IS.folder.line} Use its ⋯ menu (or right-click it) for New playlist here.
              </li>
            );
            return [
              <li
                key={node.id}
                className="group relative flex items-center"
                data-select-id={node.id}
                // A Repeat Slides row's Start, where the row is narrow: its play icon under the row's own (RepeatRowButton).
                style={
                  node.kind === 'repeat'
                    ? ({
                        '--repeat-start': `${String(indent.paddingLeft - 5 + (hasFolder ? 22 : 0))}px`,
                      } as CSSProperties)
                    : undefined
                }
              >
                {/* Its whole name to the keyboard where it ends in "…" (alpha.27, ui-top11's A pass, the lead's M1: the
                    owner's "show only ⋯" leaves the chosen row's name 44 px at 1024 × 645, "Sab…"). The pointer has its
                    name's title, and a screen reader its whole name: no row is wide enough for every name. */}
                <Tooltip content={node.name} describes={false} fill pointer={false} onlyWhen={nameCut}>
                  <button
                    type="button"
                    data-testid="playlist-node"
                    data-kind={node.isFolder ? 'folder' : 'playlist'}
                    data-playlist-kind={node.kind}
                    data-node-id={node.id}
                    data-open={openId === node.id ? 'true' : undefined}
                    // What it is, in a line (Session 56, item 4), under the pointer and to a screen reader.
                    title={
                      node.isFolder
                        ? WHAT_EACH_IS.folder.line
                        : node.kind === 'smart'
                          ? WHAT_EACH_IS.smart.line
                          : WHAT_EACH_IS.playlist.line
                    }
                    aria-expanded={node.isFolder ? open : undefined}
                    aria-current={selectedNodeId === node.id ? 'true' : undefined}
                    aria-pressed={many ? markedNodes.includes(node.id) : undefined}
                    style={indent}
                    onClick={(e) => {
                      // Cmd/Ctrl adds one more, Shift a range (Session 44); a plain click opens it.
                      const mods = {
                        toggle: platform === 'darwin' ? e.metaKey : e.ctrlKey,
                        range: e.shiftKey,
                      };
                      if (mods.toggle || mods.range) {
                        markNode(
                          node.id,
                          mods,
                          rows.map((r) => r.node.id),
                        );
                        return;
                      }
                      usePlaylists.setState({ markedNodes: [node.id], nodeAnchor: node.id });
                      if (node.isFolder) {
                        captureRows30(document, listRef.current, 'data-select-id');
                        toggleFolder(node.id);
                      } else void clickPlaylist(node.id);
                    }}
                    onContextMenu={(e) => {
                      openMenu(e, node);
                    }}
                    onKeyDown={(e) => {
                      if (isMenuKey(e)) {
                        e.preventDefault();
                        selectNode(node.id);
                        setMenu({ at: menuBelow(e.currentTarget), node });
                        return;
                      }
                      if (!isRemoveKey(e, platform)) return;
                      e.preventDefault();
                      // The chosen ones together, when this is one of them (Session 44).
                      if (markedNodes.length > 1 && markedNodes.includes(node.id))
                        requestRemoveNodes(markedNodes);
                      else requestRemoveNode(node.id);
                    }}
                    {...dragsOver((e) => {
                      if (!fromLibrary(e) && !hasFiles(e)) return;
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'copy';
                      setDropOn(node.id);
                    })}
                    // Only on leaving the row itself, never as the pointer crosses into its icon or name (alpha.28 UI P2,
                    // left audit C4: the mark blinked along the row).
                    onDragLeave={(e) => {
                      if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
                      // The next row is entered before this one is left.
                      setDropOn((on) => (on === node.id ? null : on));
                    }}
                    onDrop={(e) => {
                      setDropOn(null);
                      // A library folder owns one playlist for everything dropped or imported into it.
                      if (node.isFolder) {
                        if (!hasFiles(e) && !fromLibrary(e)) return;
                        e.preventDefault();
                        e.stopPropagation();
                        setTook(node.id);
                        if (hasFiles(e)) void importIntoLibraryFolder(node.id, droppedPaths(e));
                        else void addToLibraryFolder(node.id, droppedItems(e)).catch(() => undefined);
                        return;
                      }
                      // Files from the Finder or Explorer: imported, then added at its end (Session 26a); a folder, a
                      // smart playlist following it, at once (Session 56, item 5).
                      if (hasFiles(e)) {
                        e.preventDefault();
                        e.stopPropagation();
                        void dropFolders(droppedPaths(e), (files) =>
                          importIntoPlaylist(node.id, null, files),
                        );
                        return;
                      }
                      if (!fromLibrary(e)) return;
                      e.preventDefault();
                      void addFromLibrary(node.id, null, droppedItems(e));
                    }}
                    className={cx(
                      rowClass({
                        selected: selectedNodeId === node.id,
                        marked: many && markedNodes.includes(node.id),
                        dropTarget: dropOn === node.id,
                      }),
                      // Room for Rename, Delete and the mouse's ⋯ at the end (Session 26a), and Repeat
                      // Slides' Start (Session 26d). A Repeat Slides row holds it in its last part
                      // (REPEAT_ROW_END), not as padding beside its name: where the name would have less than
                      // 3rem beside it (a narrow column, a folder's depth: a25's narrow "Repeat" name), the room
                      // wraps to a line of its own under the name and the buttons sit on it (bottom-0.5), so
                      // the name keeps its line and nothing is ever over it. On one line it is 32 px: the 28 px
                      // room and the row's 1 px border fill its min-h-8, so it has no
                      // padding of its own, and a wrapped room keeps a gap-y-0.5 from the name. Every other row
                      // keeps its end padding and its one line (the owner, 2 Dec 2026: Repeat rows only; a day
                      // playlist's name may end in "…", QA23-STAGE8-5). That padding is exactly the buttons' room
                      // since alpha.27 (ui-top11's pass 2, the lead's D2): Rename, Delete and ⋯ are 28 px each from
                      // 4 px in, so they reach 88 px (pr-22) from the row's end; 96 before (pr-24), whose spare 8 px
                      // left Simple Mode's "Sabha, 9 Dec 2026" ending in "…" 6 px short at every size.
                      node.kind === 'repeat'
                        ? 'flex min-h-8 min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 py-0 pr-2 text-sm'
                        : 'flex min-h-8 min-w-0 items-center gap-1.5 py-1 text-sm',
                      // Not chosen, only the mouse's ⋯ shows at its end (the owner's 9 Dec answer, "Yes, show only
                      // ⋯": at 1024 × 645 every name was cut to two or three letters), so only its room is kept. The
                      // chosen row keeps only that room too, and never changes it: its name has the whole row (the
                      // owner's 10 Dec answer, alpha.28), and Rename and Delete lie over its end while they show
                      // (CHOSEN_SHOWN_ROOM, alpha.28 UI P2, the lead's D1 ruling: nothing moves). In a contrast theme,
                      // where those buttons have edges, it takes their room while they show (FORCED_CHOSEN_SHOWN_ROOM).
                      node.kind !== 'repeat' &&
                        cx(
                          MORE_ROOM,
                          FORCED_END_GAP.other,
                          selectedNodeId === node.id && FORCED_CHOSEN_SHOWN_ROOM,
                        ),
                      // The chosen playlist's gold tick (alpha.28, P12 Signature 3: brand, never a signal).
                      selectedNodeId === node.id && GOLD_TICK,
                    )}
                  >
                    {chevron}
                    {icon}
                    {node.kind === 'repeat' ? (
                      <>
                        {words}
                        <span aria-hidden="true" className={REPEAT_ROW_END} data-row-end="" />
                      </>
                    ) : (
                      // In a box of their own, which ends where Rename's and Delete's backing starts while they show on
                      // the chosen row, each in its place (CHOSEN_WORDS_CLIP).
                      <span
                        className={cx(
                          'block min-w-0 flex-1',
                          selectedNodeId === node.id && CHOSEN_WORDS_CLIP,
                        )}
                      >
                        <span
                          className={cx(
                            'flex items-center gap-1.5',
                            selectedNodeId === node.id && CHOSEN_WORDS_REACH,
                          )}
                        >
                          {words}
                        </span>
                      </span>
                    )}
                  </button>
                </Tooltip>
                {/* The chosen row's end, under Rename and Delete while they show (CHOSEN_SHOWN_ROOM). */}
                {selectedNodeId === node.id && node.kind !== 'repeat' && (
                  <span
                    aria-hidden="true"
                    data-row-backing=""
                    className={cx(CHOSEN_SHOWN_ROOM, CHOSEN_SHOWN)}
                  />
                )}
                {/* Repeat Slides: Start, or Stop while it goes round, always shown (Session 26d). */}
                {node.kind === 'repeat' && <RepeatRowButton playlistId={node.id} name={node.name} />}
                {/* Rename, and Delete as the Delete key does on the row: the chosen row's (Tab stops), and under the
                    mouse there only since alpha.27 (the owner's 9 Dec answer, "Yes, show only ⋯"; Session 26a's rows
                    showed them under the mouse on every row). Seen there under the pointer or with the keyboard's
                    focus in the row since alpha.28 (CHOSEN_SHOWN). Both are in the ⋯ menu too. */}
                <RowRename
                  label={`Rename ${node.isFolder ? 'folder' : 'playlist'} “${node.name}”`}
                  chosen={selectedNodeId === node.id}
                  underMouse={false}
                  className={cx(
                    'absolute right-[3.75rem]',
                    node.kind === 'repeat' && 'bottom-0.5',
                    selectedNodeId === node.id && CHOSEN_SHOWN,
                  )}
                  onRename={() => {
                    selectNode(node.id);
                    startRenaming(node.id);
                  }}
                />
                <RowDelete
                  label={`Delete ${node.isFolder ? 'folder' : 'playlist'} “${node.name}”`}
                  chosen={selectedNodeId === node.id}
                  underMouse={false}
                  className={cx(
                    'absolute right-8',
                    node.kind === 'repeat' && 'bottom-0.5',
                    selectedNodeId === node.id && CHOSEN_SHOWN,
                  )}
                  onDelete={() => {
                    selectNode(node.id);
                    if (markedNodes.length > 1 && markedNodes.includes(node.id))
                      requestRemoveNodes(markedNodes);
                    else requestRemoveNode(node.id);
                  }}
                />
                {/* For the mouse: the keyboard opens the same menu on the playlist itself (Shift+F10 or
                  the Menu key), which keeps one Tab stop a row. */}
                <span
                  className={cx(
                    'absolute right-1 opacity-0 group-hover:opacity-100',
                    node.kind === 'repeat' && 'bottom-0.5 flex',
                  )}
                  aria-hidden="true"
                >
                  <IconButton
                    icon={MoreHorizontal}
                    label={`More for ${node.name}`}
                    size="sm"
                    tabIndex={-1}
                    aria-haspopup="menu"
                    // Never the focus's place, as it is hidden from screen readers (Sessions 31–36, A14): the
                    // row itself takes it, so the menu gives it back there when it closes.
                    onMouseDown={(e) => {
                      e.preventDefault();
                    }}
                    onClick={(e) => {
                      selectNode(node.id);
                      e.currentTarget
                        .closest('li')
                        ?.querySelector<HTMLElement>('[data-testid="playlist-node"]')
                        ?.focus();
                      const box = e.currentTarget.getBoundingClientRect();
                      setMenu({ at: { x: box.left, y: box.bottom + 2 }, node });
                    }}
                  />
                </span>
              </li>,
              emptyFolder,
            ];
          })}
        </ul>
      </TabPanel>
      {menu && (
        <Menu
          at={menu.at}
          label={menu.node.name}
          entries={nodeMenu(menu.node, simple)}
          onClose={() => {
            setMenu(null);
          }}
        />
      )}
    </>
  );
}

/**
 * A Repeat Slides row's last part: the room its end buttons sit over (Start, Rename, Delete and the mouse's ⋯),
 * as tall as they are. With the row's own pr-2 and one gap it is exactly the buttons' reach, as every other row's
 * room is since alpha.27 (ROW_END_ROOM): Start, the furthest in, from 5.5rem and 28 px wide, reaches 7.25rem. It was
 * 8rem, 12 px that no button took; since the left column's even start (alpha.28, the owner's 11 Dec look: 24 px less
 * room at his default 316 px) a Repeat Slides row in a folder wrapped there (a25-narrow:335). 4 px more in a contrast
 * theme, where the buttons have edges (FORCED_END_GAP's rule). It wraps under the name when the name would get less
 * than its 3rem, and the buttons (at the row's foot) go with it.
 */
const REPEAT_ROW_END = 'h-7 w-[6.375rem] forced-colors:w-[6.625rem] shrink-0 @max-[15rem]/ptree:basis-full';

/**
 * The room Rename (from 3.75rem), Delete (from 2rem) and the mouse's ⋯ (from 0.25rem) take at a row's end, each a small
 * IconButton (28 px), so they reach 5.5rem: pr-22 (alpha.27, ui-top11's pass 2, the lead's D2; pr-24 before, 8 px more
 * than they need). Since alpha.28 the chosen row takes it only while they show (CHOSEN_SHOWN_ROOM).
 */
export const ROW_END_ROOM = 'pr-22';

/**
 * Every row but a Repeat Slides one keeps only the mouse's ⋯'s room (from 0.25rem, 28 px: 2rem): Rename and Delete
 * show on the chosen row only (alpha.27, the owner's 9 Dec answer, "Yes, show only ⋯"; they are in the ⋯ menu too),
 * and there only while wanted (alpha.28, CHOSEN_SHOWN).
 */
export const MORE_ROOM = 'pr-8';

/**
 * The chosen row's Rename and Delete (alpha.28, the owner's 10 Dec answer: "The chosen playlist's name uses the full
 * width, and its Rename and Delete buttons appear on hover or keyboard focus, as list rows already do"): see-through
 * at rest, so its name has the room every row's has (MORE_ROOM; before, it lost 56 px to them and was cut even at
 * 1920 × 1080), and seen under the pointer, as the mouse's ⋯ is (its classes), or with the keyboard's focus anywhere
 * in the row (on the row, Rename or Delete). See-through, not unseen (visibility): they stay Tab stops and in the
 * accessibility tree, so Tab reaches them from the row and Shift+Tab from the row after, and a screen reader finds both.
 * The pointer cannot meet them see-through: over the row, they show.
 */
export const CHOSEN_SHOWN = 'opacity-0 group-hover:opacity-100 group-has-[:focus-visible]:opacity-100';

/**
 * While CHOSEN_SHOWN shows them, Rename and Delete lie over the chosen row's end, on a backing in the chosen row's own
 * fill, written as rowClass writes a chosen row's (P3: the look's --state-fill, panel-3 where it has none), and pressed
 * the row's pressed fill with it (operator/layout-left.css; a28-review-ui #4), solid (alpha.28 UI P2, the lead's D1
 * ruling, the left audit's overlay): from ⋯'s room (right-8) 4 px past
 * Rename's reach (5.5rem, ROW_END_ROOM), 1 px in from the row's top and foot so its edge shows. Solid, with no fade at
 * its start: a fade is a gradient, a new way of drawing that the window never paints (appearance-drawing; its
 * pipeline is not warmed). Nothing moves: the row keeps its padding and its size (a row that changes under the pointer
 * cancels a drag), and its name keeps the whole row at rest (the owner's 10 Dec answer); under them its end is
 * covered, and whole in its title. Never under the pointer itself. In a contrast theme (forced colours) the backing is
 * the system's Canvas.
 */
export const CHOSEN_SHOWN_ROOM =
  'pointer-events-none absolute inset-y-px right-8 w-[3.75rem] bg-(--state-fill,var(--color-panel-3)) forced-colors:bg-[color:Canvas]';

/**
 * While CHOSEN_SHOWN shows Rename and Delete over the chosen row's end, the row's words (its name, its marks and its
 * count) are cut where their backing (CHOSEN_SHOWN_ROOM) starts, not covered there (GA28b, CI Windows' middle-help
 * :145: the open playlist's name and count lay under its Rename and Delete, words over a control). Nothing is seen to
 * change, since the backing hides the row's end anyway, and nothing moves: the box the words are cut by ends 3.75rem
 * less 1 px in from the row's padding (⋯'s room, MORE_ROOM, and the row's 1 px edge: where the backing starts), and
 * the box they are laid out in (CHOSEN_WORDS_REACH) is as much wider than it, so each keeps the place and size it has
 * at rest (a25-narrow-playlist-names). Not in a contrast theme, where the row takes the buttons' room while they show
 * (FORCED_CHOSEN_SHOWN_ROOM), so its words end before them as laid out.
 */
export const CHOSEN_WORDS_CLIP =
  'group-hover:mr-[calc(3.75rem_-_1px)] group-hover:overflow-hidden group-has-[:focus-visible]:mr-[calc(3.75rem_-_1px)] group-has-[:focus-visible]:overflow-hidden forced-colors:group-hover:mr-0 forced-colors:group-has-[:focus-visible]:mr-0';

/** The chosen row's words laid out as at rest while CHOSEN_WORDS_CLIP cuts them: their room given back. */
export const CHOSEN_WORDS_REACH =
  'group-hover:w-[calc(100%_+_3.75rem_-_1px)] group-has-[:focus-visible]:w-[calc(100%_+_3.75rem_-_1px)] forced-colors:group-hover:w-full forced-colors:group-has-[:focus-visible]:w-full';

/** A row's name ends in "…": wider than its room. */
const nameCut = (row: HTMLElement | null) => {
  const name = row?.querySelector('[data-testid="playlist-node-name"]');
  return name instanceof HTMLElement && name.scrollWidth > name.clientWidth;
};

/**
 * 4 px more of each in a contrast theme (forced colours), where Rename, Delete and ⋯ are drawn with edges: there a
 * row's count, or its name's "…", touched the edge of the button beside it (alpha.27, ui-top11's A pass; in the other
 * looks those buttons have no edge and their icons sit 7 px in). The chosen row's (pr-23: Rename's reach and 4 px)
 * while Rename and Delete show (FORCED_CHOSEN_SHOWN_ROOM).
 */
export const FORCED_END_GAP = { chosen: 'forced-colors:pr-23', other: 'forced-colors:pr-9' } as const;

/**
 * In a contrast theme the chosen row takes Rename's and Delete's room while they show (FORCED_END_GAP.chosen), so its
 * name and count end 4 px before their edges as laid out (GA28b, CI Windows' a27-stream-simple-ui :156: its count ran
 * 51 px under Rename). Elsewhere they lie over its end on the backing and nothing moves (D1, CHOSEN_SHOWN_ROOM).
 */
export const FORCED_CHOSEN_SHOWN_ROOM =
  'forced-colors:group-hover:pr-23 forced-colors:group-has-[:focus-visible]:pr-23';

/**
 * A Repeat Slides playlist's Start, or its Stop while it goes round (Session 26d). Beside Rename's place at the row's
 * end; in a row narrower than 15rem (alpha.29's list column: 218 px at 1280, REPEAT-START-OVER-ROW) that place was the
 * row's middle, so a click on the row started it going round instead of opening it. There the row always puts its
 * buttons' line under its name (REPEAT_ROW_END) and Start begins that line, its icon under the row's own (the row's
 * `--repeat-start`, px from its edge); Rename, Delete and ⋯ keep the line's end. Nothing lies over the row's middle or
 * its name.
 */
function RepeatRowButton({ playlistId, name }: { playlistId: string; name: string }) {
  const going = useEngine((s) => s.state?.repeat?.playlistId === playlistId);
  return (
    <span className="absolute right-[5.5rem] bottom-0.5 flex shrink-0 @max-[15rem]/ptree:right-auto @max-[15rem]/ptree:left-(--repeat-start)">
      <IconButton
        icon={going ? Square : Play}
        label={going ? `Stop “${name}” going round` : `Start “${name}” going round`}
        size="sm"
        data-testid={going ? 'repeat-row-stop' : 'repeat-row-start'}
        className="text-muted hover:text-fg"
        onClick={(e) => {
          e.stopPropagation();
          void (going ? stopRepeat() : startRepeat(playlistId));
        }}
      />
    </span>
  );
}

/**
 * The week's playlists, or the sabha templates (kept apart, so a template is never run by mistake).
 * Templates only with View › Show Books, Templates and Kirtan Details (Session 26a); otherwise a
 * heading.
 */
function ViewTabs({ simple }: { simple: boolean }) {
  const view = usePlaylists((s) => s.view);
  const extras = useExtras((s) => s.on);
  // Simple Mode (Session 56) has the playlists, never the templates.
  if (!extras || simple)
    return (
      <h2 className="flex min-w-max flex-1 items-center gap-1.5 pr-0 pl-2 font-display text-sm font-bold">
        <ListMusic size={16} aria-hidden="true" className="shrink-0 text-muted" />
        Playlists
      </h2>
    );
  return (
    <Tabs
      group="playlist-view"
      label="Playlists or templates"
      size="sm"
      // In a narrow column their icons go first, then a size of their words (alpha.31: both words whole at 1440 and at
      // 1024, where they were "Pl…" and "Te…"). Narrower still (or in large text) the tabs give way, their words whole in
      // a tooltip, so New and What is this? beside them stay in reach.
      shrink
      className="min-w-0 flex-1 @max-[17.25rem]/playlist-head:[&_svg]:hidden @max-[14.375rem]/playlist-head:[&_button]:px-[5px] @max-[14.375rem]/playlist-head:[&_button]:text-2xs"
      value={view}
      onChange={setView}
      items={[
        { id: 'playlists', label: 'Playlists', icon: ListMusic },
        { id: 'templates', label: 'Templates', icon: BookTemplate },
      ]}
    />
  );
}

/** The sabha templates: running orders to make playlists from. */
function TemplateList() {
  const templates = usePlaylists((s) => s.templates);
  const [menu, setMenu] = useState<{ at: MenuPlace; node: PlaylistNode } | null>(null);
  return (
    <>
      <div className="flex h-10 shrink-0 items-center gap-1 pr-2 pl-3" data-strip="">
        <ViewTabs simple={false} />
      </div>
      <TabPanel group="playlist-view" id="templates" className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        <p className="px-1 pb-2 text-xs text-muted">
          A template is a running order with slots to fill. Make the week’s playlist from one; a template
          itself never goes on the screens.
        </p>
        {templates.length === 0 ? (
          <EmptyState icon={BookTemplate} title="No templates yet" compact first>
            Open a playlist and choose Save as template in its menu.
          </EmptyState>
        ) : (
          <ul className="space-y-1" aria-label="Templates" data-testid="template-list">
            {templates.map((t) => (
              <li key={t.id} className="flex items-center gap-1">
                <button
                  type="button"
                  data-testid="template-node"
                  className={cx(
                    rowClass({}),
                    'flex min-h-9 min-w-0 flex-1 items-center gap-1.5 px-2 py-1 text-left text-sm',
                  )}
                  onClick={() => void openPlaylist(t.id)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setMenu({ at: menuPlace(e), node: t });
                  }}
                  onKeyDown={(e) => {
                    if (!isMenuKey(e)) return;
                    e.preventDefault();
                    setMenu({ at: menuBelow(e.currentTarget), node: t });
                  }}
                >
                  <BookTemplate size={16} aria-hidden="true" className="shrink-0 text-muted" />
                  {/* Its whole name, on a second line where it must: two templates' names begin alike. */}
                  <span className="min-w-0 flex-1">
                    <span title={t.name} className="line-clamp-2 leading-normal [overflow-wrap:anywhere]">
                      {t.name}
                    </span>
                    <span className="block text-xs text-muted tabular-nums">
                      <RollNumber30 value={t.itemCount} /> {t.itemCount === 1 ? 'row' : 'rows'}
                    </span>
                  </span>
                </button>
                <Button
                  size="sm"
                  icon={ListPlus}
                  data-testid="new-from-template"
                  aria-label={`New playlist from ${t.name}`}
                  onClick={() => void newFromTemplate(t.id)}
                >
                  Use
                </Button>
              </li>
            ))}
          </ul>
        )}
      </TabPanel>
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
    </>
  );
}

/**
 * The playlists (Session 26a: always at the top of the left column): many of them, in folders, made with
 * + New; a click opens one in the centre (OpenPlaylist.tsx). With View › Show Books, Templates and Kirtan
 * Details, the sabha templates beside them. `simple` (Session 56, the owner's item 14: "Several playlists on the left,
 * with folders, as in Pro Mode, and smart playlists"): Simple Mode's, the same playlists, folders and smart playlists,
 * without what is Pro Mode's (templates and slots, Repeat Slides made, sharing, Practise, Duplicate).
 */
export const PlaylistPanel = memo(function PlaylistPanel({
  platform,
  simple = false,
}: {
  platform: string;
  simple?: boolean;
}) {
  const view = usePlaylists((s) => s.view);
  const problem = usePlaylists((s) => s.problem);
  return (
    // In the left column's "Playlists" landmark (operator/Layout.tsx, Session 44), with the Library button.
    <div data-testid="playlists" className="flex min-h-0 flex-1 flex-col">
      <M3uReport />
      {view === 'templates' && !simple ? (
        <TemplateList />
      ) : (
        <PlaylistTree platform={platform} simple={simple} />
      )}
      {!simple && (
        <>
          <SaveTemplateDialog />
          <AddSlotDialog />
          <FillSlotDialog />
          <EditSlotDialog />
          <TimerCuesDialog />
        </>
      )}
      {problem && (
        <Notice tone="warning" compact className="mx-2 mb-2" onDismiss={dismissProblem}>
          {problem}
        </Notice>
      )}
    </div>
  );
});
