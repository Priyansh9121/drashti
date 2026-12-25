import type { PlaylistNode } from '../../../../shared/playlists/playlists';
import { importWithDialog } from '../../library/import/import-store';
import { takeOff31 } from '../../motion/cards/fly';
import { practisePlaylist } from '../../practice/practice-store';
import {
  BookTemplate,
  CopyPlus,
  FolderPlus,
  FolderSync,
  ListMusic,
  ListPlus,
  Pencil,
  Play,
  Repeat2,
  Trash2,
} from '../../ui/drawing/icons';
import type { MenuEntry } from '../../ui/dialogs/Menu';
import { importPlaylistFile } from '../add/m3u-actions';
import {
  createNode,
  createRepeatPlaylist,
  createSmartPlaylist,
  duplicatePlaylist,
  libraryFolderDestination,
  newFromTemplate,
  openPlaylist,
  requestRemoveNode,
  startRenaming,
} from '../panel/playlist-store';

/*
 * What the list of playlists and its folded rail (operator/layout/columns/LeftRail.tsx) both show: the rows, a row's menu, and what New
 * makes.
 */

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
export function nodeMenu(node: PlaylistNode, simple: boolean): MenuEntry[] {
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

/**
 * What New makes (Session 56): a playlist, a folder, or a smart playlist following a folder on the computer, each with a
 * line saying what it is; a playlist file and Repeat Slides (Session 26d) are Pro Mode's.
 */
export const newPlaylistEntries = (simple: boolean): MenuEntry[] => [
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
  ...(simple ? [] : [{ label: 'Import a Playlist File (M3U)…', onSelect: () => void importPlaylistFile() }]),
  {
    label: 'Smart Playlist from a Folder…',
    icon: FolderSync,
    note: WHAT_EACH_IS.smart.note,
    separatorBefore: true,
    onSelect: () => void createSmartPlaylist(),
  },
  // Its slides go round by themselves.
  ...(simple ? [] : [{ label: 'Repeat Slides', icon: Repeat2, onSelect: () => void createRepeatPlaylist() }]),
];

export interface TreeRow {
  readonly node: PlaylistNode;
  readonly depth: number;
  /** For each folder it is in, the outermost first: whether more of that folder comes below it (ui/lists/TreeLines.tsx). */
  readonly lines: readonly boolean[];
}
/** The rows to show: everything not inside a shut folder, with how deep it is and what it hangs from. */
export function rowsOfTree(tree: readonly PlaylistNode[], closed: readonly string[]): TreeRow[] {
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
  // From the last row up: which folders have more below.
  let more: boolean[] = [];
  return out
    .reverse()
    .map(({ node, depth: d }) => {
      const lines = Array.from({ length: d }, (_, level) => more[level] ?? false);
      more = [...lines.slice(0, -1), ...(d > 0 ? [true] : [])];
      return { node, depth: d, lines };
    })
    .reverse();
}
