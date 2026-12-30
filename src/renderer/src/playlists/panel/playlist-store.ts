import { create } from 'zustand';
import type { ImportOptions } from '../../../../shared/library/import';
import type { PlaylistCursor } from '../../../../shared/engine/state';
import type { PresentationDoc } from '../../../../shared/library/library';
import type {
  FolderPlaylistResult,
  ItemOrder,
  NewItem,
  PlaylistItemInfo,
  PlaylistNode,
  PlaylistResult,
  SmartFromDrop,
  TimerCue,
} from '../../../../shared/playlists/playlists';
import { NEW_ITEMS_MAX, PLAYLIST_IDS_MAX } from '../../../../shared/playlists/playlists';
import { getCurrentEngineState, useEngine } from '../../engine/engine-store';
import { showImportNotice } from '../../library/import/import-notices';
import { importPaths, type ImportDestination } from '../../library/import/import-store';
import {
  chooseNothing,
  leaveItem,
  selectPresentation,
  showItem,
  showRepeatSteps,
  useLibrary,
} from '../../library/list/library-store';
import {
  isRepeatId,
  repeatPlaylistOf,
  repeatPresentationId,
  type RepeatSettings,
} from '../../../../shared/playlists/repeat';
import { keepList, keepSame } from '../../library/undo/keep-same';
import { libraryTold, mediaAfterChange, shownEarly } from '../../library/list/library-store';
import { type AtOnce, atOnce, backIn, NO_ANSWER, type Then } from '../../library/undo/at-once';
import { changesMade, describeSome, inParts, pushRemoval, type UndoAnswer } from '../../library/undo/undo';
import { dustAway31, gatherBack31 } from '../../motion/showpieces/dust';
import { flyToPlaylist31, flyToRows31, type TakeOff31, takeOff31 } from '../../motion/cards/fly';
import { pulsePressed31 } from '../../motion/showpieces/pulse';
import { useMode } from '../../operator/top-bar/mode-store';
import type { MediaUsage } from '../../../../shared/video-and-sound/media-removal';
import {
  isVideoRow,
  type KeptVideo,
  planRowRemoval,
  type RowRemoval,
  rowRemovalText,
} from '../rows/row-removal';
import { useDocs } from './docs-store';
import { groupName, itemOrder, rowName } from '../rows/rows';
import { addedAs, type Adding, landed, layAdding, newAdding, placeOf, withoutAdding } from '../rows/adding';
import {
  moveSlideWithin,
  type OwnOrder,
  placeOfRow,
  slideRowAt,
  type SlideRowAt,
  stepSlideWithin,
  takeSlideOut,
} from '../rows/slide-order';
import {
  FOLDER_SEPARATOR,
  folderEnd,
  hasFolder,
  pathParts,
  playlistFolders,
} from '../../../../shared/playlists/playlist-folders';

/*
 * Playlists as the operator window shows and edits them: the tree of
 * playlists and folders, and the items of the open playlist.
 */

/** `leaving`: deleted here, before Main has said so. It is out of the list; the middle has it until it is gone. */
type ShownNode = PlaylistNode & { leaving?: true };
export const staying = (tree: readonly ShownNode[]): PlaylistNode[] => tree.filter((n) => !n.leaving);
interface PlaylistView {
  /** The week's playlists, or the sabha templates (kept apart, never run). */
  view: 'playlists' | 'templates';
  tree: ShownNode[];
  templates: ShownNode[];
  /** Folders shut in the tree. */
  closed: string[];
  /** The playlist or folder the tree's actions apply to. */
  selectedNodeId: string | null;
  /** Playlists and folders chosen together (Session 44): Delete removes them all, with one Undo. */
  markedNodes: string[];
  nodeAnchor: string | null;
  /** The playlist whose items are shown; null shows the tree. */
  openId: string | null;
  items: PlaylistItemInfo[];
  /** Added to it here, before Main has them (rows/adding.ts): shown in their place, and not to be pressed yet. */
  adding: Adding[];
  /**
   * The folder of the open folder playlist shown in the middle (Session 44): its path as its header names it
   * ("Week 1 › Videos"), '' for the top folder. Its subfolders show in the bottom left.
   */
  folder: string;
  /** Items marked for a list action (drag, remove): the clicked one and any added with Cmd/Ctrl or Shift. */
  marked: string[];
  anchorId: string | null;
  /** The playlist, folder or header being renamed in place. */
  renaming: string | null;
  /**
   * Where a playlist is renamed (Session 26a): on its row in the list, or the open playlist's title in the
   * centre. Only one name field opens.
   */
  renameIn: 'tree' | 'centre';
  /** Playlists or folders waiting for the operator to confirm removing them (`name` for one, else how many). */
  confirmRemove: {
    ids: string[];
    name: string;
    folder: boolean;
    template: boolean;
    inside: number;
    folders?: number;
  } | null;
  /** The last problem, until the next change works. */
  problem: string | null;
  /**
   * Reads that failed (Session 39), until one works: the playlists (their list and the templates), or the
   * open playlist's items (its id). The window says so with Try again, never "No playlists" when there are
   * some; what was read before stays shown.
   */
  unread: { playlists: boolean; itemsOf: string | null };
  /** The playlist just opened is still being read: it is not empty, its rows are on their way (alpha.31). */
  opening?: boolean;
  /** The playlist being saved as a template (its dialog is open). */
  savingTemplate: string | null;
  /** The Add a slot dialog is open. */
  addingSlot: boolean;
  /** The slot (or import placeholder) being filled: its dialog is open. */
  filling: Extract<PlaylistItemInfo, { kind: 'placeholder' }> | null;
  /** The slot being renamed or given another category: its dialog is open. */
  editingSlot: Extract<PlaylistItemInfo, { kind: 'placeholder' }> | null;
  /** The item whose timer cues are being set: its dialog is open. */
  cuesFor: Extract<PlaylistItemInfo, { kind: 'presentation' | 'media' | 'shastra' | 'input' }> | null;
  /**
   * Rows waiting to be taken out of the open playlist (Session 55, Part 14): Delete asks first when one is on the
   * screens (`live` names it), and for a folder playlist's folder (`folder` names it, with everything in it). With
   * video rows (the owner's review, 8 Dec 2026, item 5): the videos leaving the Library too (`library`), and those the
   * Library keeps, with why (`kept`); `plan` is what Take out then does (row-removal.ts).
   */
  confirmRemoveItems: {
    ids: string[];
    names: string[];
    playlist: string;
    live: string | null;
    folder: string | null;
    library?: string[];
    kept?: KeptVideo[];
    plan?: RowRemoval;
  } | null;
}

export const usePlaylists = create<PlaylistView>(() => ({
  view: 'playlists',
  tree: [],
  templates: [],
  closed: [],
  selectedNodeId: null,
  markedNodes: [],
  nodeAnchor: null,
  openId: null,
  items: [],
  adding: [],
  folder: '',
  marked: [],
  anchorId: null,
  renaming: null,
  renameIn: 'tree',
  confirmRemove: null,
  problem: null,
  unread: { playlists: false, itemsOf: null },
  savingTemplate: null,
  addingSlot: false,
  filling: null,
  editingSlot: null,
  cuesFor: null,
  confirmRemoveItems: null,
}));

type PresentationItem = Extract<PlaylistItemInfo, { kind: 'presentation' }>;

/** A playlist, folder or template by its id. */
export function nodeOf(id: string | null): PlaylistNode | undefined {
  if (id === null) return undefined;
  const { tree, templates } = usePlaylists.getState();
  return tree.find((n) => n.id === id) ?? templates.find((n) => n.id === id);
}

/** Whether the open playlist is a template (its items are never shown on the screens from here). */
export const templateOpen = (s: PlaylistView): boolean => s.templates.some((t) => t.id === s.openId);

const api = () => window.drashti.playlists;

/** Show a failed change's message; true when it worked. */
function settled(result: PlaylistResult): result is { ok: true; ids: string[] } {
  usePlaylists.setState({ problem: result.ok ? null : result.message });
  return result.ok;
}

/** The open playlist's rows as Main has them, and laid over them what is on its way there (at-once.ts). */
interface Rows {
  of: string | null;
  items: PlaylistItemInfo[];
  adding: Adding[];
}
const rows = atOnce<Rows>(
  () => {
    const { openId, items, adding } = usePlaylists.getState();
    return { of: openId, items, adding: adding.filter((a) => a.playlistId === openId) };
  },
  ({ of, items, adding }) => {
    // Read again as they were (a library change: every 2 s during an import), the items and what is chosen stay the
    // very same, so the open playlist does not draw all its rows again (responsiveness, item 7); a row that only stands
    // elsewhere, as others were put in or taken out, is the same row (alpha.33).
    usePlaylists.setState((s) => {
      if (s.openId !== of) return s;
      const ids = new Set(items.map((i) => i.id));
      return {
        items: keepList(s.items, items),
        adding: keepSame(
          s.adding,
          adding.filter((a) => a.left.length > 0),
        ),
        marked: keepSame(
          s.marked,
          s.marked.filter((id) => ids.has(id)),
        ),
        anchorId: s.anchorId && ids.has(s.anchorId) ? s.anchorId : null,
      };
    });
  },
);
/** A change to the rows of this playlist, while it is the one shown. */
const inPlaylist =
  (playlistId: string, edit: (items: PlaylistItemInfo[]) => PlaylistItemInfo[]) =>
  (now: Rows): Rows =>
    now.of === playlistId ? { ...now, items: edit(now.items) } : now;

const inRows =
  (playlistId: string, edit: (now: Rows) => Rows) =>
  (now: Rows): Rows =>
    now.of === playlistId ? edit(now) : now;

/** The playlists and templates as Main has them, likewise. */
type Nodes = Pick<PlaylistView, 'tree' | 'templates'>;
const nodes = atOnce<Nodes>(
  () => {
    const { tree, templates } = usePlaylists.getState();
    return { tree, templates };
  },
  ({ tree, templates }) => {
    // As they were, they stay the very same (as the items do): what shows them draws nothing again.
    usePlaylists.setState((s) => ({
      tree: keepSame(s.tree, tree),
      templates: keepSame(s.templates, templates),
    }));
  },
);
const inNodes =
  (edit: (nodes: ShownNode[]) => ShownNode[]) =>
  ({ tree, templates }: Nodes): Nodes => ({ tree: edit(tree), templates: edit(templates) });

type After<T> = Omit<Then<T>, 'refused'> & { refused?: () => void };
/** `list.change`, with why it was put back said where the playlists say it. */
function change<T>(
  list: AtOnce<T>,
  edit: (now: T) => T,
  ask: (truth: T) => Promise<PlaylistResult>,
  { refused, ...then }: After<T>,
) {
  const made = list.change(edit, ask, {
    ...then,
    refused: (problem) => {
      usePlaylists.setState({ problem });
      refused?.();
    },
  });
  void made.answer.then((said) => {
    if (said.ok) usePlaylists.setState({ problem: null });
  });
  return made;
}

/** An Undo asked of main: put back, the window follows (`then`); the answer goes on to Undo, which says a refusal. */
async function undone(asked: Promise<PlaylistResult>, then: () => Promise<unknown>): Promise<PlaylistResult> {
  const back = await asked;
  if (back.ok) await then();
  return back;
}

let readingTree = 0;
let lastTree = 0;

export async function loadTree(): Promise<void> {
  let read: [PlaylistNode[], PlaylistNode[]];
  const asked = ++readingTree;
  try {
    read = await Promise.all([api().tree(), api().templates()]);
  } catch {
    // Said in the window with Try again (Session 39); the main process's log says why.
    usePlaylists.setState((s) => ({ unread: { ...s.unread, playlists: true } }));
    return;
  }
  // One that a later reading has overtaken says nothing any more.
  if (asked < lastTree) return;
  lastTree = asked;
  nodes.told({ tree: read[0], templates: read[1] });
  const { openId, selectedNodeId, tree, templates } = usePlaylists.getState();
  const ids = new Set([...tree, ...templates].map((n) => n.id));
  // The open playlist deleted (here, from a phone, or with its folder): the middle closes it (Session 56, the owner's
  // item 3), never going on showing it or what of it was chosen.
  const gone = openId !== null && !ids.has(openId);
  usePlaylists.setState((s) => ({
    ...(gone ? { openId: null, items: [], folder: '', marked: [], anchorId: null } : {}),
    selectedNodeId: selectedNodeId && ids.has(selectedNodeId) ? selectedNodeId : null,
    unread: { ...s.unread, playlists: false },
  }));
  // A Repeat Slides playlist whose steps are chosen, deleted while it is not open (here, from a phone, or with its
  // folder): its steps let go too, the middle's empty place leading, rather than staying chosen and unreadable
  // (n-responsive2-review-a27-repeatgrid S1). What the grid showed from a playlist and the library's marks stay.
  const chosen = useLibrary.getState().selectedId;
  const repeatOf = chosen === null ? null : repeatPlaylistOf(chosen);
  if (repeatOf !== null && !ids.has(repeatOf))
    useLibrary.setState({ selectedId: null, doc: null, unreadId: null, nothingChosen: true });
  if (gone) closedGone();
}

/**
 * The open playlist is gone (Session 56, item 3: "when the open playlist, or the last one, is deleted, the middle closes
 * it too"): nothing of it stays chosen (a presentation of it put up from its row would show in Pro Mode's middle on its
 * own), and the main process hears that none is open (Simple Mode's playlist, a phone's Add photos).
 */
function closedGone(): void {
  chooseNothing();
  void api()
    .opened(null)
    .catch(() => undefined);
}

/** How often the rows have been asked for, and which of those readings is shown. */
let reading = 0;
let lastRead = 0;

export async function loadItems(): Promise<void> {
  const { openId } = usePlaylists.getState();
  if (!openId) {
    usePlaylists.setState((s) => ({ items: [], marked: [], unread: { ...s.unread, itemsOf: null } }));
    return;
  }
  let items: PlaylistItemInfo[];
  const read = ++reading;
  try {
    items = await api().items(openId);
  } catch {
    if (usePlaylists.getState().openId === openId)
      usePlaylists.setState((s) => ({ opening: false, unread: { ...s.unread, itemsOf: openId } }));
    return;
  }
  // Ignore a slow answer for a playlist that is no longer open, or one that a later reading has overtaken.
  if (usePlaylists.getState().openId !== openId || read < lastRead) return;
  lastRead = read;
  rows.told({ of: openId, items, adding: [] });
  usePlaylists.setState((s) => ({ opening: false, unread: { ...s.unread, itemsOf: null } }));
  // The item in the slide grid follows its changes (a new order, a filled placeholder); gone, the grid lets it go. Gone
  // while it is live (another helper took it out), it stays until the show moves on (watchPlaylists): let go, Next would
  // start the presentation last chosen instead of going on.
  const shown = useLibrary.getState().item;
  if (shown?.playlistId === openId) {
    const now = items.find((i) => i.id === shown.id);
    const { playlistId: _, ...before } = shown;
    if (!now) {
      const live = getCurrentEngineState()?.live.playlist;
      if (live?.playlistId !== openId || live.itemId !== shown.id) leaveItem();
    } else if (JSON.stringify(now) !== JSON.stringify(before)) await showItem({ ...now, playlistId: openId });
  }
}

async function reload(): Promise<void> {
  readSince = { library: libraryTold(), openId: usePlaylists.getState().openId };
  await loadTree();
  await loadItems();
}

/** What the main process's last word of a change had read again, and the playlist that was open then. */
let heard: { read: Promise<void>; openId: string | null } | null = null;
/** ...and the library's last change that the lists have been read again since, with that playlist open. */
let readSince: { library: number; openId: string | null } | null = null;

/**
 * Call it before a change is asked for, and what it gives once that is answered: everything read again, once. The main
 * process tells of a change before it answers the one who asked, so the lists are on their way by then: read and drawn a
 * second time, they held an older Mac up for the next press (alpha.33). Not told of (nothing changed), they are read.
 */
export function readAfterChange(): () => Promise<void> {
  const before = heard;
  return () =>
    heard !== null && heard !== before && heard.openId === usePlaylists.getState().openId
      ? heard.read
      : reload();
}

/** The lists are read again since the main process's last word of a change. */
export const listsRead = (): Promise<void> => heard?.read ?? Promise.resolve();

/** Try again (Session 39): read the playlists, and the open one's items, once more. */
export function readPlaylistsAgain(): Promise<void> {
  return reload();
}

/** Whether a read the window needs failed: the playlists, or the open playlist's items. */
export const playlistsUnread = (s: PlaylistView): boolean =>
  s.unread.playlists || (s.openId !== null && s.unread.itemsOf === s.openId);

let watching = false;

/** Follow changes: to playlists, and to the library (a removed presentation shows in its items). */
export function watchPlaylists(): void {
  if (watching) return;
  watching = true;
  window.drashti.playlists.onChanged(() => {
    heard = { read: reload(), openId: usePlaylists.getState().openId };
    // A Repeat Slides playlist's steps in the grid follow its items and settings: read again as they are chosen, what
    // the grid shows from another playlist left as it is (n-responsive2-review-a27-repeatgrid M1).
    const { selectedId } = useLibrary.getState();
    if (selectedId !== null && isRepeatId(selectedId)) void selectPresentation(selectedId);
  });
  useLibrary.subscribe((s, before) => {
    if (s.presentations === before.presentations || shownEarly()) return;
    // Read again already since the change that brought this list: the playlists' own word of it came first.
    if (
      libraryTold() > 0 &&
      readSince?.library === libraryTold() &&
      readSince.openId === usePlaylists.getState().openId
    )
      return;
    void reload();
  });
  // Follow the show: when Next moves on to another item, the grid shows it, if it was showing the
  // item that was live. As the window opens on a show that is going (a restart, the window's own stop), what is live is
  // what is chosen: the library's first, chosen by itself, was what Next then started in the hall (a33).
  useEngine.subscribe((s, before) => {
    if (before.state === null) {
      if (useLibrary.getState().item === null) chooseLive();
      return;
    }
    const now = s.state?.live.playlist ?? null;
    const was = before.state.live.playlist;
    if (was?.playlistId === now?.playlistId && was?.itemId === now?.itemId) return;
    const shown = useLibrary.getState().item;
    const following =
      shown !== null && was !== null && shown.playlistId === was.playlistId && shown.id === was.itemId;
    if (!now) {
      // No row is live now: one taken out while it was is let go (loadItems).
      if (following) void loadItems();
      return;
    }
    if (following) void followItem(now);
    else if (was) followFolder(was, now);
  });
}

/** Whether the open playlist is shown a folder at a time (Session 44): made from a folder, with subfolders. */
export function showsFolders(s: Pick<PlaylistView, 'openId' | 'tree' | 'items'>): boolean {
  return (
    s.tree.find((n) => n.id === s.openId)?.fromFolder === true && s.items.some((i) => i.kind === 'header')
  );
}

/** The folder an item of the open playlist is in, when it is shown a folder at a time ('' otherwise). */
function folderOfItem(itemId: string): string {
  const state = usePlaylists.getState();
  if (!showsFolders(state)) return '';
  return playlistFolders(state.items).folderOf.get(itemId) ?? '';
}

/**
 * Next moved on within the open folder playlist while the middle showed the folder of the item that was
 * live (Session 44): the middle shows the folder of the one now live, so it follows the running order.
 */
function followFolder(was: PlaylistCursor, now: PlaylistCursor): void {
  const state = usePlaylists.getState();
  if (state.openId !== now.playlistId || was.playlistId !== now.playlistId || !showsFolders(state)) return;
  const view = playlistFolders(state.items);
  if (view.folderOf.get(was.itemId) !== state.folder) return;
  const next = view.folderOf.get(now.itemId);
  if (next !== undefined && next !== state.folder) usePlaylists.setState({ folder: next });
}

/** Show one of the open folder playlist's folders in the middle ('' for the top folder). */
export function openFolder(path: string): void {
  const state = usePlaylists.getState();
  if (!hasFolder(playlistFolders(state.items), path)) return;
  usePlaylists.setState({ folder: path, marked: [], anchorId: null });
}

/**
 * Where something added to the open playlist goes when nothing in it is chosen: at the end, or, shown a folder
 * at a time, at the end of the folder shown (after a header for it first, when it has no part of its own).
 */
export function addingAt(): { at: number | null; header: string | null } {
  const state = usePlaylists.getState();
  if (!showsFolders(state)) return { at: null, header: null };
  const end = folderEnd(state.items, playlistFolders(state.items), state.folder);
  return 'at' in end ? { at: end.at, header: null } : { at: end.headerAt, header: state.folder };
}

/** Open the playlist being played and show its live item. */
async function followItem(cursor: PlaylistCursor): Promise<void> {
  if (usePlaylists.getState().openId !== cursor.playlistId) {
    // Deleted while it was up: the show goes on from it, and the middle never opens it again (alpha.33: it did as the
    // window opened on that show, after a stop, or came back from Simple Mode).
    if (!nodeOf(cursor.playlistId)) await loadTree();
    if (!nodeOf(cursor.playlistId) && !usePlaylists.getState().unread.playlists) return;
    await openPlaylist(cursor.playlistId);
  }
  const find = () => usePlaylists.getState().items.find((i) => i.id === cursor.itemId);
  // A row another helper put in a moment ago may not have been read yet.
  if (!find()) await loadItems();
  const item = find();
  if (!item) return;
  // Shown a folder at a time (Session 44): the middle shows the folder the live item is in.
  usePlaylists.setState({ marked: [item.id], anchorId: item.id, folder: folderOfItem(item.id) });
  await showItem({ ...item, playlistId: cursor.playlistId });
}

/**
 * As Simple Mode goes, what is live is what is chosen (alpha.31): its Next goes on with the show whatever is open, and
 * Pro Mode's starts what is open, from its first slide, in the hall. So too as the window opens on a show that is going
 * (a33). Nothing is chosen until the live one is read, so Next pressed at once goes on too.
 */
export function chooseLive(): void {
  const live = getCurrentEngineState()?.live;
  if (!live || (live.playlist === null && live.presentationId === null)) return;
  const { item, selectedId } = useLibrary.getState();
  if (
    live.playlist
      ? item?.id === live.playlist.itemId && item.playlistId === live.playlist.playlistId
      : item === null && selectedId === live.presentationId
  )
    return;
  chooseNothing();
  if (live.playlist) void followItem(live.playlist);
  else if (live.presentationId !== null) void selectPresentation(live.presentationId);
}

/** A plain click on an item: mark it and show it in the slide grid. */
export async function pickItem(item: PlaylistItemInfo): Promise<void> {
  const state = usePlaylists.getState();
  const { openId } = state;
  if (!openId) return;
  clickItem(item.id, { toggle: false, range: false });
  // A template's items are never put up from here: it only makes playlists.
  if (templateOpen(state)) return;
  // A slot to fill: choose what goes there.
  if (item.kind === 'placeholder') {
    usePlaylists.setState({ filling: item });
    return;
  }
  // Repeat Slides (Session 26d): the grid shows all its steps, at this item's first: the first of the item's own group
  // in the steps main gave (it names them by their slides, alpha.27 F3c), none while they are not read.
  if (state.tree.find((n) => n.id === openId)?.kind === 'repeat') {
    const steps = repeatPresentationId(openId);
    const group = useDocs.getState().docs[steps]?.groups.find((g) => g.id === item.id);
    await showRepeatSteps(steps, group?.slides[0]?.id ?? null);
    return;
  }
  await showItem({ ...item, playlistId: openId });
}

export function setView(view: PlaylistView['view']): void {
  usePlaylists.setState({
    view,
    openId: null,
    items: [],
    folder: '',
    marked: [],
    anchorId: null,
    renaming: null,
  });
  void api()
    .opened(null)
    .catch(() => undefined);
}

/** Save a playlist as a template, with these items as slots; then show the template. */
export async function saveAsTemplate(playlistId: string, name: string, slots: string[]): Promise<boolean> {
  const result = await api().saveAsTemplate(playlistId, { name, slots });
  if (!settled(result)) return false;
  usePlaylists.setState({ savingTemplate: null });
  const [id] = result.ids;
  setView('templates');
  await loadTree();
  if (id) await openPlaylist(id);
  return true;
}

/** A new playlist from a template, named for the operator to change straight away, and open. */
export async function newFromTemplate(templateId: string): Promise<void> {
  const template = nodeOf(templateId);
  if (!template) return;
  const day = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  const name = `${template.name.replace(/^Example:\s*/u, '')} ${day}`;
  const parentId = usePlaylists.getState().view === 'playlists' ? newParent() : null;
  const result = await api().newFromTemplate(templateId, name, parentId);
  if (!settled(result)) return;
  const [id] = result.ids;
  setView('playlists');
  await loadTree();
  if (!id) return;
  await openPlaylist(id);
  usePlaylists.setState({ renaming: id });
}

/** A slot after the marked items (or at the end) of the open playlist or template. */
export async function addSlot(label: string, category: string | null): Promise<boolean> {
  const { openId, items, marked } = usePlaylists.getState();
  if (!openId) return false;
  const last = items.findLastIndex((i) => marked.includes(i.id));
  const result = await rows.inTurn(() =>
    api().addSlot(openId, last >= 0 ? last + 1 : null, { label, category }),
  );
  if (!settled(result)) return false;
  usePlaylists.setState({ addingSlot: false });
  await reload();
  usePlaylists.setState({ marked: result.ids, anchorId: result.ids[0] ?? null });
  return true;
}

/** Rename the slot being edited, and give it a category (a Shastra passage, or none). */
export async function editSlot(label: string, category: string | null): Promise<void> {
  const slot = usePlaylists.getState().editingSlot;
  if (!slot) return;
  if (!settled(await api().editSlot(slot.id, { label, category }))) return;
  usePlaylists.setState({ editingSlot: null });
  await loadItems();
}

/** What the item being set up does to timers when it goes up. */
export async function setTimerCues(cues: TimerCue[]): Promise<void> {
  const item = usePlaylists.getState().cuesFor;
  if (!item) return;
  if (!settled(await api().setTimers(item.id, cues))) return;
  usePlaylists.setState({ cuesFor: null });
  await loadItems();
}

/** Fill the slot being filled with a presentation. */
export async function fillSlot(presentationId: string): Promise<void> {
  const slot = usePlaylists.getState().filling;
  if (!slot) return;
  usePlaylists.setState({ filling: null });
  await fillPlaceholder(slot.id, [presentationId]);
}

/** An item's order, shown at once; `text`: what its Undo says, which goes back to the order it had. */
function changeOrder(item: PresentationItem, order: ItemOrder, text?: string) {
  const openId = usePlaylists.getState().openId ?? '';
  const to = (order: ItemOrder) => (items: PlaylistItemInfo[]) =>
    items.map((i) => (i.id === item.id && i.kind === 'presentation' ? { ...i, order } : i));
  const made = change(rows, inPlaylist(openId, to(order)), () => api().setItemOrder(item.id, order), {
    read: loadItems,
    ...(text === undefined
      ? {}
      : {
          undo: {
            text,
            restore: () =>
              rows.change(
                inPlaylist(openId, to(item.order)),
                async (): Promise<PlaylistResult> =>
                  (await made.answer).ok ? api().setItemOrder(item.id, item.order) : { ok: true, ids: [] },
                { read: loadItems },
              ).over,
          },
        }),
  });
  return made;
}

/** The order a presentation item plays in (its own arrangement, or the presentation's). */
export async function setItemOrder(itemId: string, order: ItemOrder): Promise<void> {
  const item = usePlaylists.getState().items.find((i) => i.id === itemId);
  if (item?.kind === 'presentation') await changeOrder(item, order).over;
}

/**
 * The order chosen in a presentation item's Order picker. Setting aside this playlist's own order of its slides
 * (Session 55, Part 4b: its rows dragged) can be undone.
 */
export async function chooseItemOrder(item: PresentationItem, order: ItemOrder): Promise<void> {
  await changeOrder(
    item,
    order,
    item.order.mode === 'slides' ? `Changed the order of “${itemName(item)}”` : undefined,
  ).over;
}

// ---- the tree ------------------------------------------------------------------

export async function openPlaylist(id: string): Promise<void> {
  // A folder playlist opens on its top folder (Session 44): clicking the playlist goes back to it.
  usePlaylists.setState({
    openId: id,
    selectedNodeId: id,
    items: [],
    opening: true,
    folder: '',
    marked: [],
    anchorId: null,
  });
  // Opened on Main, it counts as this week's: output nodes copy its media ahead (Session 14).
  void api()
    .opened(id)
    .catch(() => undefined);
  await loadItems();
}

/**
 * A plain click on a playlist in the tree. The one already open only goes back to its top folder, as opening it would
 * (review3's N1 on F2, alpha.27): its items stay as they are, so its presentations' slides are not let go and read again
 * ("Reading its slides…" meanwhile). One whose items could not be read is opened again, so the click still tries again.
 */
export async function clickPlaylist(id: string): Promise<void> {
  const { openId, unread } = usePlaylists.getState();
  if (openId === id && unread.itemsOf !== id) {
    usePlaylists.setState((s) => ({
      selectedNodeId: id,
      folder: '',
      marked: s.marked.length === 0 ? s.marked : [],
      anchorId: null,
    }));
    // Still opened, as far as Main knows: it stays this week's, so output nodes copy its media ahead (netrelay3's N1).
    void api()
      .opened(id)
      .catch(() => undefined);
    return;
  }
  await openPlaylist(id);
}

export function closePlaylist(): void {
  usePlaylists.setState({ openId: null, items: [], folder: '', marked: [], anchorId: null, renaming: null });
  // None open now: the next switch to Simple Mode opens none either (Session 55, Part 18; alpha.33).
  void api()
    .opened(null)
    .catch(() => undefined);
}

export function selectNode(id: string): void {
  usePlaylists.setState({ selectedNodeId: id });
}

export function toggleFolder(id: string): void {
  usePlaylists.setState((s) => ({
    closed: s.closed.includes(id) ? s.closed.filter((c) => c !== id) : [...s.closed, id],
    selectedNodeId: id,
  }));
}

/** Where something new goes: in the selected folder, or beside the selected playlist. */
function newParent(): string | null {
  const { tree, selectedNodeId } = usePlaylists.getState();
  const node = tree.find((n) => n.id === selectedNodeId);
  if (!node) return null;
  return node.isFolder ? node.id : node.parentId;
}

/** A new playlist or folder, named for the operator to change straight away. */
export async function createNode(isFolder: boolean, parentId: string | null = newParent()): Promise<void> {
  const result = await api().create(isFolder ? 'New folder' : 'New playlist', parentId, isFolder);
  if (!settled(result)) return;
  const [id] = result.ids;
  await loadTree();
  if (!id) return;
  pulsePressed31({ mine: true });
  // A newly made playlist is immediately the drop destination, while its name is being entered.
  if (!isFolder) await openPlaylist(id);
  usePlaylists.setState((s) => ({
    selectedNodeId: id,
    renaming: id,
    renameIn: 'tree',
    closed: s.closed.filter((c) => c !== parentId),
  }));
}

export function startRenaming(id: string, where: 'tree' | 'centre' = 'tree'): void {
  usePlaylists.setState({ renaming: id, renameIn: where });
}

export function stopRenaming(): void {
  usePlaylists.setState({ renaming: null });
}

export async function renameNode(id: string, name: string): Promise<void> {
  stopRenaming();
  const node = nodeOf(id);
  if (!node || name.trim() === '' || name.trim() === node.name) return;
  const to = name.trim();
  await change(
    nodes,
    inNodes((all) => all.map((n) => (n.id === id ? { ...n, name: to } : n))),
    () => api().rename(id, name),
    { read: readAfterChange() },
  ).over;
}

/** Everything inside a folder, at any depth. */
function inside(tree: readonly PlaylistNode[], id: string): PlaylistNode[] {
  const out: PlaylistNode[] = [];
  const walk = (parentId: string) => {
    for (const n of tree)
      if (n.parentId === parentId) {
        out.push(n);
        if (n.isFolder) walk(n.id);
      }
  };
  walk(id);
  return out;
}

/** Ask before removing a playlist or a folder (with what it holds). */
export function requestRemoveNode(id: string): void {
  const { tree } = usePlaylists.getState();
  const node = nodeOf(id);
  if (!node) return;
  usePlaylists.setState({
    confirmRemove: {
      ids: [id],
      name: node.name,
      folder: node.isFolder,
      template: node.template,
      inside: inside(tree, id).filter((n) => !n.isFolder).length,
    },
  });
}

/** A click on a playlist or folder with Cmd/Ctrl (one more) or Shift (a range of `order`, the rows shown). */
export function markNode(
  id: string,
  mods: { toggle: boolean; range: boolean },
  order: readonly string[],
): void {
  const { markedNodes, nodeAnchor } = usePlaylists.getState();
  if (mods.range && nodeAnchor !== null) {
    const from = order.indexOf(nodeAnchor);
    const to = order.indexOf(id);
    if (from >= 0 && to >= 0) {
      usePlaylists.setState({ markedNodes: order.slice(Math.min(from, to), Math.max(from, to) + 1) });
      return;
    }
  }
  const set = new Set(markedNodes);
  if (mods.toggle && set.has(id)) set.delete(id);
  else set.add(id);
  usePlaylists.setState({ markedNodes: [...set], nodeAnchor: id, selectedNodeId: id });
}

/**
 * Ask before removing many playlists and folders at once (Session 44), with what the folders hold; one in a
 * folder that goes too is taken with it.
 */
export function requestRemoveNodes(ids: readonly string[]): void {
  const { tree } = usePlaylists.getState();
  const chosen = new Set(ids);
  const within = (n: PlaylistNode): boolean => {
    for (let p = n.parentId; p !== null; p = tree.find((t) => t.id === p)?.parentId ?? null)
      if (chosen.has(p)) return true;
    return false;
  };
  const nodes = tree.filter((n) => chosen.has(n.id) && !within(n));
  if (nodes.length === 0) return;
  const [only] = nodes;
  if (nodes.length === 1 && only) {
    requestRemoveNode(only.id);
    return;
  }
  const folders = nodes.filter((n) => n.isFolder);
  usePlaylists.setState({
    confirmRemove: {
      ids: nodes.map((n) => n.id),
      name: '',
      folder: folders.length > 0,
      template: false,
      folders: folders.length,
      inside: folders.flatMap((f) => inside(tree, f.id)).filter((n) => !n.isFolder && !chosen.has(n.id))
        .length,
    },
  });
}

/** What a removal of these says: “Name”, "3 playlists", "2 folders", "2 playlists and a folder". */
export function removingWhat(pending: NonNullable<PlaylistView['confirmRemove']>): string {
  const count = pending.ids.length;
  if (count === 1)
    return `${pending.folder ? 'folder' : pending.template ? 'template' : 'playlist'} “${pending.name}”`;
  const folders = pending.folders ?? 0;
  const playlists = count - folders;
  const part = (n: number, one: string) => (n === 1 ? `a ${one}` : `${String(n)} ${one}s`);
  if (folders === 0) return `${String(count)} playlists`;
  if (playlists === 0) return `${String(count)} folders`;
  return `${playlists === 1 ? 'a playlist' : `${String(playlists)} playlists`} and ${part(folders, 'folder')}`;
}

export function cancelRemoveNode(): void {
  usePlaylists.setState({ confirmRemove: null });
}

export async function confirmRemoveNode(): Promise<void> {
  const {
    confirmRemove: pending,
    openId,
    tree,
    templates,
    markedNodes,
    nodeAnchor,
  } = usePlaylists.getState();
  if (!pending) return;
  const { ids } = pending;
  const gone = new Set(ids.flatMap((id) => [id, ...inside(tree, id).map((n) => n.id)]));
  dustAway31(ids);
  usePlaylists.setState({ confirmRemove: null, markedNodes: [], nodeAnchor: null });
  const out = change(
    nodes,
    inNodes((all) => all.map((n) => (gone.has(n.id) ? { ...n, leaving: true } : n))),
    () => api().remove(ids),
    {
      read: readAfterChange(),
      refused: () => {
        usePlaylists.setState((s) => (s.markedNodes.length === 0 ? { markedNodes, nodeAnchor } : s));
      },
      undo: {
        text: `Deleted ${removingWhat(pending)}`,
        restore: async () => {
          gatherBack31(ids);
          const back = nodes.change(
            // Back in the list at once; and the open one stays open, where Main has not said yet that it is gone.
            (now) => ({
              tree: backIn(tree, gone)(staying(now.tree)),
              templates: backIn(templates, gone)(staying(now.templates)),
            }),
            async (): Promise<PlaylistResult> => {
              const removed = await out.answer;
              return removed.ok ? api().restore([...removed.ids]) : { ok: true, ids: [] };
            },
            { read: readAfterChange() },
          );
          const answer = await back.over;
          // The open one deleted (itself, or with its folder): the middle closes it as the list is read again
          // (loadTree), and Undo brings it back open, as Undo brings rows back into the playlist they were in (Session
          // 56, item 3).
          if (!answer.ok) await loadTree();
          else if (openId === null || !gone.has(openId))
            usePlaylists.setState({ selectedNodeId: ids[0] ?? null });
          else if (usePlaylists.getState().openId !== openId) await openPlaylist(openId);
          return answer;
        },
      },
    },
  );
  await out.over;
}

// ---- the open playlist's items ----------------------------------------------------

/** A click on an item: a plain click marks one; Cmd/Ctrl adds or takes one away; Shift marks a range. */
export function clickItem(id: string, mods: { toggle: boolean; range: boolean }): void {
  const { items, marked, anchorId } = usePlaylists.getState();
  if (mods.range && anchorId) {
    const ids = items.map((i) => i.id);
    const from = ids.indexOf(anchorId);
    const to = ids.indexOf(id);
    if (from >= 0 && to >= 0) {
      usePlaylists.setState({ marked: ids.slice(Math.min(from, to), Math.max(from, to) + 1) });
      return;
    }
  }
  if (mods.toggle) {
    const set = new Set(marked);
    if (set.has(id)) set.delete(id);
    else set.add(id);
    usePlaylists.setState({ marked: [...set], anchorId: id });
    return;
  }
  usePlaylists.setState({ marked: [id], anchorId: id });
}

/** The items a drag or Delete acts on: the marked ones, in playlist order. */
export function markedItems(): PlaylistItemInfo[] {
  const { items, marked } = usePlaylists.getState();
  return items.filter((i) => marked.includes(i.id));
}

/** What the main process takes at once, part by part, in order. */
const partsOf = <T>(all: readonly T[], most: number): T[][] =>
  Array.from({ length: Math.ceil(all.length / most) }, (_, n) => all.slice(n * most, (n + 1) * most));

/** Undo of items added: all of them out again. */
const takenOut = (ids: readonly string[]) =>
  inParts(
    partsOf(ids, PLAYLIST_IDS_MAX).map(
      (part) => () =>
        undone(
          rows.inTurn(() => api().removeItems(part)),
          reload,
        ),
    ),
  );

/** Add presentations, media or a header to a playlist, at a position or at the end; `added` as soon as they are in it. */
export async function addItems(
  playlistId: string,
  at: number | null,
  items: NewItem[],
  added?: () => void,
): Promise<string[]> {
  if (items.length === 0) return [];
  const ids: string[] = [];
  let readAgain = reload;
  for (const part of partsOf(items, NEW_ITEMS_MAX)) {
    readAgain = readAfterChange();
    const result = await rows.inTurn(() =>
      api().addItems(playlistId, at === null ? null : at + ids.length, part),
    );
    if (!settled(result)) break;
    ids.push(...result.ids);
  }
  if (ids.length === 0) return [];
  added?.();
  await readAgain();
  if (usePlaylists.getState().openId === playlistId)
    usePlaylists.setState({ marked: ids, anchorId: ids[0] ?? null });
  return ids;
}

/** An item's name, as its row shows it. */
export function itemName(item: PlaylistItemInfo): string {
  return item.kind === 'presentation' ? (item.presentationName ?? item.label) : item.label;
}

/** A playlist, then the folders it is in, from the nearest out. */
function andItsFolders(id: string): string[] {
  const path: string[] = [];
  for (
    let next: string | null = id;
    next !== null && !path.includes(next);
    next = nodeOf(next)?.parentId ?? null
  )
    path.push(next);
  return path;
}

/**
 * Library items into the open playlist: shown there in the next frame, each as its row will be, and Undo is there with
 * them. Null where that cannot be: more than Main takes at once, or a playlist shown a folder at a time.
 */
function addAtOnce(
  playlistId: string,
  at: number | null,
  items: NewItem[],
  from: TakeOff31 | null,
): Promise<string[]> | null {
  const state = usePlaylists.getState();
  if (state.openId !== playlistId || state.opening || showsFolders(state)) return null;
  if (items.length > Math.min(NEW_ITEMS_MAX, PLAYLIST_IDS_MAX)) return null;
  const add = newAdding(playlistId, state, at, items);
  if (add === null) return null;
  const { key, made } = add;
  let ids: string[] = [];
  let place = at;
  let flown = false;
  const out = change(
    rows,
    inRows(playlistId, (now) => layAdding(now, add)),
    async (truth) => {
      if (truth.of === playlistId) place = placeOf(add, truth.items);
      const said = await api().addItems(playlistId, place, items);
      if (!said.ok) return said;
      ({ ids } = said);
      addedAs(add, ids);
      flown = flyToPlaylist31(from, andItsFolders(playlistId), items);
      return said;
    },
    {
      done: inRows(playlistId, (now) => landed(now, add, place)),
      read: readAfterChange(),
      undo: {
        text: `Added ${describeSome(made.map(itemName), made.length, 'item')} to “${nodeOf(playlistId)?.name ?? 'the playlist'}”`,
        restore: () =>
          rows.change(
            inRows(playlistId, (now) => withoutAdding(now, key)),
            async (): Promise<PlaylistResult> => {
              const added = await out.answer;
              return added.ok ? api().removeItems([...added.ids]) : { ok: true, ids: [] };
            },
            { read: readAfterChange() },
          ).over,
      },
    },
  );
  return out.over.then((said) => {
    if (!said.ok) return [];
    if (!flown) flyToRows31(from, items, ids);
    const { openId, items: now } = usePlaylists.getState();
    if (openId === playlistId && now.some((i) => i.id === ids[0]))
      usePlaylists.setState({ marked: ids, anchorId: ids[0] ?? null });
    return ids;
  });
}

/**
 * Library items into a playlist (dropped there, or Add to playlist) as one Undo step: Undo takes
 * them out again. `from`: where a button or a menu was pressed for it, which they fly from (takeOff31); a drop has none.
 * `since`: when an import was asked for (pushRemoval).
 */
export async function addFromLibrary(
  playlistId: string,
  at: number | null,
  items: NewItem[],
  from: TakeOff31 | null = null,
  since?: number,
): Promise<string[]> {
  const early = items.length > 0 && since === undefined ? addAtOnce(playlistId, at, items, from) : null;
  if (early !== null) return early;
  const flight = { flown: false };
  const ids = await addItems(playlistId, at, items, () => {
    flight.flown = flyToPlaylist31(from, andItsFolders(playlistId), items);
  });
  if (ids.length === 0) return ids;
  if (!flight.flown) flyToRows31(from, items, ids);
  const names = usePlaylists
    .getState()
    .items.filter((i) => ids.includes(i.id))
    .map(itemName);
  const text = `Added ${describeSome(names, ids.length, 'item')} to “${nodeOf(playlistId)?.name ?? 'the playlist'}”`;
  pushRemoval({ text, restore: takenOut(ids) }, since);
  return ids;
}

/** A drop or import on a library folder: open its one playlist, with one Undo for just the new rows. */
export async function addToLibraryFolder(
  folderId: string,
  items: NewItem[],
  from: TakeOff31 | null = null,
  since?: number,
): Promise<string[]> {
  if (items.length === 0) return [];
  const ids: string[] = [];
  let playlistId = '';
  for (const part of partsOf(items, NEW_ITEMS_MAX)) {
    let result: FolderPlaylistResult;
    try {
      result = await api().addToFolder(folderId, part);
    } catch {
      result = { ok: false, message: 'The items couldn’t be added to the folder. Try again.' };
    }
    if (!settled(result)) {
      // What is in already stays, with its Undo; what was refused is said.
      if (ids.length > 0) break;
      throw new Error(result.message);
    }
    ids.push(...result.ids);
    ({ playlistId } = result);
  }
  const flown = ids.length === 0 || flyToPlaylist31(from, [playlistId, ...andItsFolders(folderId)], items);
  await loadTree();
  usePlaylists.setState((s) => ({ closed: s.closed.filter((id) => id !== folderId) }));
  await openPlaylist(playlistId);
  if (!flown) flyToRows31(from, items, ids);
  if (ids.length > 0) {
    usePlaylists.setState({ marked: ids, anchorId: ids[0] ?? null });
    const text = `Added ${describeSome([], ids.length, 'item')} to “${nodeOf(playlistId)?.name ?? 'the playlist'}”`;
    pushRemoval({ text, restore: takenOut(ids) }, since);
  }
  return ids;
}

/** Keep the intended folder even if the operator chooses something else while the files arrive. */
export const libraryFolderDestination = (
  folderId: string,
  from: TakeOff31 | null = null,
): ImportDestination => {
  const since = changesMade();
  return async (items) => {
    await addToLibraryFolder(folderId, items, from, since);
  };
};

export async function importIntoLibraryFolder(folderId: string, paths: string[]): Promise<void> {
  await importPaths(paths, undefined, libraryFolderDestination(folderId));
}

/** Capture where to add an import before its files are read. */
function importDestination(
  playlistId: string,
  at: number | null,
  header: string | null,
  from: TakeOff31 | null = null,
): ImportDestination {
  const start = usePlaylists.getState();
  const since = changesMade();
  const beforeId = start.openId === playlistId && at !== null ? (start.items[at]?.id ?? null) : null;
  let addHeader = header !== null;
  return async (made, before) => {
    const { openId, items } = usePlaylists.getState();
    const index =
      openId !== playlistId
        ? -1
        : items.findIndex((i) =>
            before !== undefined ? i.kind === 'media' && i.mediaId === before : i.id === beforeId,
          );
    const given = addHeader && header !== null ? [{ kind: 'header' as const, label: header }, ...made] : made;
    const ids = await addFromLibrary(playlistId, index >= 0 ? index : null, given, from, since);
    if (ids.length === 0)
      throw new Error(
        usePlaylists.getState().problem ?? 'The imported files couldn’t be added to the playlist.',
      );
    addHeader = false;
  };
}

/** The playlist the first thing added in Simple Mode made last (startDay). */
let dayMade: string | null = null;
/** One start at a time: two drops that end together make one playlist. */
let starting: Promise<unknown> = Promise.resolve();

/** Simple Mode's playlist for the day, made with `items`, opened when none is, as one Undo step that takes it away too. */
async function startDay(items: NewItem[], from: TakeOff31 | null, since: number): Promise<string> {
  const [first = [], ...rest] = partsOf(items, NEW_ITEMS_MAX);
  const made = await api().startWith(first);
  if (!made.ok) throw new Error(made.message);
  const { playlistId } = made;
  dayMade = playlistId;
  const ids = [...made.ids];
  for (const part of rest) {
    const result = await api().addItems(playlistId, null, part);
    if (!settled(result)) break;
    ids.push(...result.ids);
  }
  await loadTree();
  const name = nodeOf(playlistId)?.name;
  if (usePlaylists.getState().openId === null) await openPlaylist(playlistId);
  if (usePlaylists.getState().openId === playlistId) {
    flyToRows31(from, items, ids);
    usePlaylists.setState({ marked: ids, anchorId: ids[0] ?? null });
  }
  const added = new Set(ids);
  const undo = async (): Promise<UndoAnswer> => {
    // With nothing else in it, and its name its own, it goes with what made it; used since, only the rows go.
    const alone =
      nodeOf(playlistId)?.name === name && (await api().items(playlistId)).every((i) => added.has(i.id));
    return alone ? undone(api().remove([playlistId]), reload) : takenOut(ids)();
  };
  pushRemoval(
    { text: `Added ${describeSome([], ids.length, 'item')} to “${name ?? 'the playlist'}”`, restore: undo },
    since,
  );
  return playlistId;
}

/**
 * Where something added in Simple Mode with no playlist open goes (alpha.33, the owner: no playlist comes into being
 * unless a person puts something in it): the day's playlist, made with it. What comes later of the same import, or of
 * another asked for beside it, goes in there too; never into one deleted meanwhile, which stays deleted.
 */
export function dayDestination(from: TakeOff31 | null = null): ImportDestination {
  const since = changesMade();
  let into: string | null = null;
  return (items) => {
    const run = starting.then(async () => {
      if (into === null && dayMade !== null && usePlaylists.getState().openId === dayMade) into = dayMade;
      if (into === null) {
        into = await startDay(items, from, since);
        return;
      }
      const ids = await addFromLibrary(into, null, items, from, since);
      if (ids.length === 0)
        throw new Error(
          usePlaylists.getState().problem ?? 'The imported files couldn’t be added to the playlist.',
        );
    });
    starting = run.catch(() => undefined);
    return run;
  };
}

/** Where an import goes: the open playlist, or the chosen folder. `from`: the button that asks for it (takeOff31). */
export function openImportDestination(from: TakeOff31 | null = null): ImportDestination | null {
  const { openId, selectedNodeId, tree } = usePlaylists.getState();
  if (openId !== null) {
    const { at, header } = addingAt();
    return importDestination(openId, at, header, from);
  }
  const selected = tree.find((node) => node.id === selectedNodeId && !node.template);
  return selected?.isFolder ? libraryFolderDestination(selected.id, from) : null;
}

/** Add files to their drop position, or at the end when none was specified. */
export async function importIntoPlaylist(
  playlistId: string,
  at: number | null,
  paths: string[],
  header: string | null = null,
  options?: ImportOptions,
  from: TakeOff31 | null = null,
): Promise<void> {
  await importPaths(paths, options, importDestination(playlistId, at, header, from));
}

/**
 * Files and folders dropped on the window, a playlist or its rows (Session 56, the owner's words of 11 Nov 2026, item
 * 5: "A folder dragged in is added straight away, with no questions … it becomes a smart playlist that follows that
 * folder", in both modes): each folder becomes at once a new smart playlist following it, named after it, the last of
 * them opened in the middle; nothing is asked. What is left (files, a Keynote deck saved as a package, a folder of only
 * lyrics or the other program's files) goes to `rest`, the drop's own place as before, before the new playlist opens,
 * so it lands where it was dropped.
 */
export async function dropFolders(
  paths: string[],
  rest: (files: string[]) => Promise<unknown> | undefined,
): Promise<void> {
  if (paths.length === 0) return;
  let dropped: SmartFromDrop;
  try {
    dropped = await api().createSmartFrom(paths);
  } catch {
    // Never lost: what could not be looked at goes where files go.
    dropped = { made: [], files: paths, problems: [] };
  }
  for (const problem of dropped.problems) showImportNotice(problem);
  // The files' place is taken as their import starts (importIntoPlaylist), before another playlist opens.
  const files = dropped.files.length > 0 ? rest(dropped.files) : undefined;
  const last = dropped.made.at(-1);
  if (last !== undefined) {
    await loadTree();
    await openPlaylist(last);
  }
  await files;
}

/** Add to the open playlist, after its chosen item, or at the end when none is chosen (Add to playlist). */
export async function addToOpenPlaylist(items: NewItem[]): Promise<string[]> {
  const { openId, items: now, marked } = usePlaylists.getState();
  if (!openId) return [];
  const from = takeOff31();
  const last = now.findLastIndex((i) => marked.includes(i.id));
  if (last >= 0) return addFromLibrary(openId, last + 1, items, from);
  // Nothing chosen: at the end, or at the end of the folder shown (Session 44).
  const { at, header } = addingAt();
  return addFromLibrary(
    openId,
    at,
    header === null ? items : [{ kind: 'header', label: header }, ...items],
    from,
  );
}

/** Rows put at `to` among those that stay, or each at a place of its own (`to`, a place for each): as Main does it. */
const placed =
  (ids: readonly string[], to: number | readonly number[]) =>
  (now: PlaylistItemInfo[]): PlaylistItemInfo[] => {
    const chosen = new Set(ids);
    const moving = now.filter((i) => chosen.has(i.id));
    const rest = now.filter((i) => !chosen.has(i.id));
    if (typeof to === 'number') return [...rest.slice(0, to), ...moving, ...rest.slice(to)];
    const at = new Map(ids.map((id, i) => [id, to[i] ?? 0]));
    const order: PlaylistItemInfo[] = [];
    for (const item of moving.sort((a, b) => (at.get(a.id) ?? 0) - (at.get(b.id) ?? 0)))
      order.push(...rest.splice(0, (at.get(item.id) ?? 0) - order.length), item);
    return [...order, ...rest];
  };

/** Items of the open playlist moved to `to` (`placed`), as one Undo step: every one back to its old place in one write. */
function moveRows(openId: string, ids: string[], to: number, text: string) {
  /** Where they stood, for Undo: as shown now, and as Main has them once it is asked. */
  const standing = (now: readonly PlaylistItemInfo[]) =>
    now.flatMap((i, at) => (chosen.has(i.id) ? [{ id: i.id, at }] : []));
  // Under the row it was put under, should a change made before this one be refused and its rows be back above.
  const chosen = new Set(ids);
  const { items } = usePlaylists.getState();
  let places = standing(items);
  const under = items.filter((i) => !chosen.has(i.id))[to - 1]?.id;
  const place = (now: readonly PlaylistItemInfo[]): number => {
    const at = to === 0 ? 0 : now.filter((i) => !chosen.has(i.id)).findIndex((i) => i.id === under) + 1;
    return at === 0 ? to : at;
  };
  const edit = inPlaylist(openId, (now) => placed(ids, place(now))(now));
  const ask = (truth: Rows) => {
    if (truth.of !== openId) return api().moveItems(openId, ids, to);
    places = standing(truth.items);
    return api().moveItems(openId, ids, place(truth.items));
  };
  const move = change(rows, edit, ask, {
    read: readAfterChange(),
    undo: {
      text,
      restore: async () => {
        const readAgain = readAfterChange();
        const from = () => places.map((p) => p.at);
        const moved = places.map((p) => p.id);
        const back = rows.change(
          inPlaylist(openId, (now) => placed(moved, from())(now)),
          async (): Promise<PlaylistResult> =>
            (await move.answer).ok ? api().moveItems(openId, moved, from()) : { ok: true, ids: [] },
          {
            read: async () => {
              if (usePlaylists.getState().openId !== openId) await openPlaylist(openId);
              await readAgain();
            },
          },
        );
        const choose = () => {
          if (usePlaylists.getState().openId === openId)
            usePlaylists.setState({ marked: moved, anchorId: moved[0] ?? null });
        };
        choose();
        const answer = await back.over;
        choose();
        return answer;
      },
    },
  });
  return move;
}

/** A header after the marked items (or at the end), named for the operator to change. */
export async function addHeader(): Promise<void> {
  const { openId, items, marked } = usePlaylists.getState();
  if (!openId) return;
  const last = items.findLastIndex((i) => marked.includes(i.id));
  const [id] = await addItems(openId, last >= 0 ? last + 1 : null, [{ kind: 'header', label: 'New header' }]);
  if (id) usePlaylists.setState({ renaming: id });
}

export async function renameHeader(id: string, label: string): Promise<void> {
  stopRenaming();
  const { items, openId } = usePlaylists.getState();
  const item = items.find((i) => i.id === id);
  const to = label.trim();
  if (!openId || !item || to === '' || to === item.label) return;
  await change(
    rows,
    inPlaylist(openId, (now) => now.map((i) => (i.id === id ? { ...i, label: to } : i))),
    () => api().renameHeader(id, label),
    { read: loadItems },
  ).over;
}

/** Move items (dragged) so they land before the item now at `at` (the end when it is past the last): one Undo step. */
export async function moveItems(ids: string[], at: number): Promise<void> {
  const { openId, items } = usePlaylists.getState();
  if (!openId || ids.length === 0) return;
  // The position among the items that stay.
  const to = items.slice(0, at).filter((i) => !ids.includes(i.id)).length;
  const moving = items.filter((i) => ids.includes(i.id));
  // Dropped where they were: nothing to move, nor to undo.
  if (placed(ids, to)(items).every((i, n) => i === items[n])) return;
  await moveRows(openId, ids, to, `Moved ${describeSome(moving.map(itemName), moving.length, 'item')}`).over;
}

/** A presentation item of the open playlist, with its slides as read for its rows; null when either is not there. */
function itemWithSlides(itemId: string) {
  const item = usePlaylists.getState().items.find((i) => i.id === itemId);
  if (item?.kind !== 'presentation') return null;
  const doc = useDocs.getState().docs[item.presentationId];
  return doc ? { item, doc } : null;
}

/** The name of the slide's row at `position` in the item ("<name>_N"), for the Undo bar. */
function slideRowName(
  item: Extract<PlaylistItemInfo, { kind: 'presentation' }>,
  doc: PresentationDoc,
  position: number,
): string {
  const at = itemOrder(item, doc).slides[position];
  return at ? rowName(groupName(item, doc), item, at) : itemName(item);
}

/**
 * The item's new own order of its slides, the row at `from` moved (by a drag or a key), as one Undo step that the Undo
 * bar says (`says` gets the row's name).
 */
const writeSlideOrder = (
  item: PresentationItem,
  doc: PresentationDoc,
  from: number,
  order: OwnOrder,
  says: (name: string) => string,
) => changeOrder(item, order, says(slideRowName(item, doc, from)));

/**
 * A slide's row dragged within its deck or presentation (Session 55, Part 4b): this playlist's own order of the item's
 * slides, the one at `from` now before the one at `to` (the end at the item's length), as one Undo step. The
 * library's presentation never changes. The row is known by what it plays, not by its number as it was picked up: a slide
 * deleted above it meanwhile, by another helper, had its neighbour moved (alpha.31). Gone itself, nothing moves.
 */
export async function moveSlide(itemId: string, row: SlideRowAt, to: number): Promise<void> {
  const found = itemWithSlides(itemId);
  if (!found) return;
  const { item, doc } = found;
  const from = placeOfRow(item, doc, row);
  const order = moveSlideWithin(item, doc, from, to);
  if (!order) return;
  await writeSlideOrder(item, doc, from, order, (name) => `Moved “${name}” in this playlist`).over;
}

/**
 * A slide's row dragged out of its deck or presentation to `at` in the open playlist (Session 55, Part 4b): an item of
 * its own there (the same presentation, that slide alone), the deck's item keeping the rest, as one Undo step. The
 * item's only slide: the item itself moves there. The new item's id (null when none was made).
 */
export async function slideOut(itemId: string, row: SlideRowAt, at: number): Promise<string | null> {
  const found = itemWithSlides(itemId);
  if (!found) return null;
  const { item, doc } = found;
  const position = placeOfRow(item, doc, row);
  if (position < 0) return null;
  const taken = takeSlideOut(item, doc, position);
  if (!taken) {
    await moveItems([itemId], at);
    return null;
  }
  const name = slideRowName(item, doc, position);
  const before = item.order;
  const result = await rows.inTurn(() => api().splitItem(itemId, taken.rest, taken.alone, at));
  if (!settled(result)) return null;
  const [made] = result.ids;
  await loadItems();
  if (made === undefined) return null;
  pushRemoval({
    text: `Took “${name}” out of “${itemName(item)}”`,
    restore: () =>
      undone(
        rows.inTurn(() => api().undoSplit(itemId, before, made)),
        loadItems,
      ),
  });
  return made;
}

/**
 * Make it an item of its own (Part 4b's keyboard move: the slide's row's menu, Shift+F10 from the keyboard): what its
 * drag out of the deck does, the new item straight after the deck's. Nothing on the item's only slide (it is one
 * already). The new item's id, or null.
 */
export async function slideOutBelow(itemId: string, row: SlideRowAt): Promise<string | null> {
  const found = itemWithSlides(itemId);
  if (!found || takeSlideOut(found.item, found.doc, placeOfRow(found.item, found.doc, row)) === null)
    return null;
  const at = usePlaylists.getState().items.findIndex((i) => i.id === itemId);
  return at < 0 ? null : slideOut(itemId, row, at + 1);
}

/**
 * One item up or down a place (its Up and Down buttons, Alt+↑ ↓), chosen, as one Undo step that the
 * Undo bar says ("Moved “…” up"). It is there once this is over, Main's answer or not. False when it can go no further.
 */
export function moveItemBy(id: string, step: -1 | 1): Promise<boolean> {
  const { openId, items } = usePlaylists.getState();
  const from = items.findIndex((i) => i.id === id);
  const item = items[from];
  if (!openId || !item || from + step < 0 || from + step >= items.length) return Promise.resolve(false);
  moveRows(openId, [id], from + step, `Moved “${itemName(item)}” ${step < 0 ? 'up' : 'down'}`);
  usePlaylists.setState({ marked: [id], anchorId: id });
  return Promise.resolve(true);
}

/** The slides' moves, each from the order the last one left. */
let moving: Promise<unknown> = Promise.resolve();

/**
 * A slide's row a place up or down within its deck (Alt+↑ ↓ on it: Part 4b's keyboard move), landing as its drag
 * there does, with the same Undo, said by the Undo bar ("Moved “<name>_2” down in this playlist"). At the deck's first
 * or last row it stays put: a key never takes it into another item. The row is found again by what it plays, so a key
 * pressed again before the last move is drawn moves the same row on. Where the row is now, or null when it did not move.
 */
export async function moveSlideBy(itemId: string, position: number, step: -1 | 1): Promise<number | null> {
  const found = itemWithSlides(itemId);
  const row = found ? slideRowAt(found.item, found.doc, position) : null;
  const press = moving.then(() => {
    const now = itemWithSlides(itemId);
    if (!now || !row) return null;
    const from = placeOfRow(now.item, now.doc, row);
    const order = from < 0 ? null : stepSlideWithin(now.item, now.doc, from, step);
    if (!order) return null;
    const way = step < 0 ? 'up' : 'down';
    const says = (name: string) => `Moved “${name}” ${way} in this playlist`;
    return { to: from + step, over: writeSlideOrder(now.item, now.doc, from, order, says).over };
  });
  moving = press.catch(() => undefined);
  const moved = await press;
  return moved && (await moved.over).ok ? moved.to : null;
}

/** + New › Repeat Slides (Session 26d): a Repeat Slides playlist where a new playlist would go, named at once. */
export async function createRepeatPlaylist(parentId: string | null = newParent()): Promise<void> {
  const result = await api().createRepeat(parentId);
  if (!settled(result)) return;
  const [id] = result.ids;
  await loadTree();
  if (!id) return;
  usePlaylists.setState((s) => ({
    selectedNodeId: id,
    renaming: id,
    renameIn: 'tree',
    closed: s.closed.filter((c) => c !== parentId),
  }));
  await openPlaylist(id);
}

/** A Repeat Slides playlist's settings changed (Pro Mode): from its next slide. */
export async function saveRepeatSettings(playlistId: string, settings: RepeatSettings): Promise<void> {
  if (settled(await api().setRepeat(playlistId, settings))) await loadTree();
}

/**
 * + New › Smart Playlist from a Folder… (Session 26c): the folder is chosen in a dialog; the new playlist
 * opens, and fills itself as its files hold still.
 */
export async function createSmartPlaylist(): Promise<void> {
  const result = await api().createSmart();
  if (!settled(result)) return;
  const [id] = result.ids;
  // The dialog was closed.
  if (!id) return;
  await loadTree();
  await openPlaylist(id);
}

/** Undo of rows taken out: back in their playlist, which opens again. */
const rowsBack = (playlistId: string, ids: string[]): Promise<PlaylistResult> => {
  const readAgain = readAfterChange();
  return undone(
    rows.inTurn(() => api().restoreItems(ids)),
    async () => {
      if (usePlaylists.getState().openId !== playlistId) await openPlaylist(playlistId);
      await readAgain();
    },
  );
};

/** A smart playlist's missing items out (their files are gone from its folder); Undo brings them back. */
export async function removeMissingItems(playlistId: string): Promise<void> {
  const result = await rows.inTurn(() => api().removeMissing(playlistId));
  if (!settled(result) || result.ids.length === 0) return;
  const removed = result.ids;
  const playlist = nodeOf(playlistId)?.name ?? 'the playlist';
  pushRemoval({
    text: `Removed ${describeSome([], removed.length, 'missing item')} from “${playlist}”`,
    restore: () => rowsBack(playlistId, removed),
  });
  await reload();
}

/** The open playlist's item on the screens now, by its id: the playlist's place, while something of it is up. */
export function liveItemOf(playlistId: string | null): string | null {
  const st = getCurrentEngineState();
  if (playlistId === null || st?.live.playlist?.playlistId !== playlistId) return null;
  const up = st.layers.slide !== null || st.layers.background !== null || st.layers.audio !== null;
  return up ? st.live.playlist.itemId : null;
}

/**
 * Whether deleting a video's row in this playlist takes the video out of the Library too (the owner's review, 8 Dec
 * 2026, item 5): in Pro Mode (Simple Mode cannot delete from the Library: main/modes/simple-mode.ts), in a playlist, never a
 * template (whose rows are never shown).
 */
export function videoRowLeavesLibrary(playlistId: string | null): boolean {
  const s = usePlaylists.getState();
  return (
    playlistId !== null && useMode.getState().mode === 'pro' && !s.templates.some((t) => t.id === playlistId)
  );
}

/**
 * Delete on the marked rows (the Delete key, a row's trash, the one right-click menu; Session 55, Part 14): they are
 * taken out of this playlist, with Undo; it asks first when one is on the screens. Since the owner's review (8 Dec
 * 2026, item 5) a video's row takes the video out of the Library too, where nothing else uses it
 * (requestRemoveWithVideos); every other row leaves this playlist only (the library keeps it).
 */
export function requestRemoveMarkedItems(): void {
  const { openId } = usePlaylists.getState();
  const items = markedItems();
  if (!openId || items.length === 0) return;
  if (videoRowLeavesLibrary(openId) && items.some(isVideoRow)) {
    void requestRemoveWithVideos(openId, items);
    return;
  }
  const live = items.find((i) => i.id === liveItemOf(openId)) ?? null;
  if (!live) {
    void removeMarkedItems();
    return;
  }
  usePlaylists.setState({
    confirmRemoveItems: {
      ids: items.map((i) => i.id),
      names: items.map(itemName),
      playlist: nodeOf(openId)?.name ?? 'the playlist',
      live: itemName(live),
      folder: null,
    },
  });
}

/**
 * Delete on a folder playlist's folder (Session 55, Part 14): everything in it (its folders too, and their headers)
 * comes out of the playlist with one Undo, asked first.
 */
export function requestRemoveFolder(path: string): void {
  const { openId, items } = usePlaylists.getState();
  if (!openId || path === '') return;
  const view = playlistFolders(items);
  const inside = (folder: string) => folder === path || folder.startsWith(`${path}${FOLDER_SEPARATOR}`);
  const taken = items.filter((i) => inside(view.folderOf.get(i.id) ?? ''));
  if (taken.length === 0) return;
  const liveId = liveItemOf(openId);
  const live = taken.find((i) => i.id === liveId) ?? null;
  usePlaylists.setState({
    confirmRemoveItems: {
      ids: taken.map((i) => i.id),
      names: taken.filter((i) => i.kind !== 'header').map(itemName),
      playlist: nodeOf(openId)?.name ?? 'the playlist',
      live: live ? itemName(live) : null,
      folder: path,
    },
  });
}

export function cancelRemoveItems(): void {
  usePlaylists.setState({ confirmRemoveItems: null });
}

/** Each video's use, as the main process says it (media.usage), by its media id; one that could not be read is left out. */
async function videoUses(mediaIds: readonly string[]): Promise<Map<string, MediaUsage>> {
  const uses = new Map<string, MediaUsage>();
  await Promise.all(
    mediaIds.map(async (id) => {
      try {
        uses.set(id, await window.drashti.media.usage([id]));
      } catch {
        // Unread: the Library keeps it (row-removal.ts whyKept).
      }
    }),
  );
  return uses;
}

/**
 * Delete on marked rows with a video among them (the owner's review, 8 Dec 2026, item 5): each video's use is asked of
 * the main process, then it goes at once (row-removal.ts planRowRemoval), or asks first when a row is on the screens or
 * a video leaving the Library is up anywhere (it stays up until it is changed), saying which leave the Library.
 */
async function requestRemoveWithVideos(openId: string, asked: PlaylistItemInfo[]): Promise<void> {
  const ids = [...new Set(asked.filter(isVideoRow).map((i) => i.mediaId))];
  const uses = await videoUses(ids);
  // Another playlist opened meanwhile: nothing is taken out (Delete is pressed again there).
  if (usePlaylists.getState().openId !== openId) return;
  // Pressed twice before the answer: those the first press took out are gone, and its Undo line stays.
  const there = new Set(usePlaylists.getState().items.map((i) => i.id));
  const items = asked.filter((i) => there.has(i.id));
  if (items.length === 0) return;
  const playlist = nodeOf(openId)?.name ?? 'the playlist';
  const plan = planRowRemoval(items, usePlaylists.getState().items, uses, playlist);
  const liveRow = items.find((i) => i.id === liveItemOf(openId)) ?? null;
  const liveVideo = plan.library.find((v) => v.live) ?? null;
  if (!liveRow && !liveVideo) {
    await removeRowsAndVideos(openId, items.map(itemName), plan);
    return;
  }
  usePlaylists.setState({
    confirmRemoveItems: {
      ids: items.map((i) => i.id),
      names: items.map(itemName),
      playlist,
      live: liveRow ? itemName(liveRow) : (liveVideo?.name ?? null),
      folder: null,
      library: plan.library.map((v) => v.name),
      kept: plan.kept,
      plan,
    },
  });
}

/**
 * Take out the rows `plan` says, with one Undo: the videos leaving the Library by the Library's own delete (which takes
 * their rows here with them, and whose Undo brings both back), then the other rows from this playlist only. A video
 * the Library refuses to delete keeps its place there, its rows taken out alone, and the Undo line says why.
 */
async function removeRowsAndVideos(openId: string, names: string[], plan: RowRemoval): Promise<void> {
  const playlist = nodeOf(openId)?.name ?? 'the playlist';
  const { items: all } = usePlaylists.getState();
  const gone = new Set([...plan.rows, ...plan.library.flatMap((v) => v.rows)]);
  const going = all.flatMap((i) => (gone.has(i.id) ? [i.id] : []));
  let readAgain = readAfterChange();
  const mediaAgain = mediaAfterChange();
  let deleted: string[] = [];
  let back: string[] = [];
  let putBoth = (): Promise<UndoAnswer> => Promise.resolve({ ok: true });
  const unsaid: { why?: string } = {};
  /** Asked of the Library, then of the playlist; what was really done is what Undo then says and puts back. */
  const takeBoth = async (): Promise<PlaylistResult & { says?: string }> => {
    const taking = [...plan.rows];
    const kept: { name: string; why: string }[] = [...plan.kept];
    let leaving = plan.library;
    if (leaving.length > 0) {
      let result: Awaited<ReturnType<typeof window.drashti.media.remove>>;
      try {
        result = await window.drashti.media.remove(leaving.map((v) => v.mediaId));
      } catch {
        result = {
          ok: false,
          message: 'Drashti could not delete it from the Library; delete it there if nothing needs it.',
        };
      }
      deleted = result.ok ? result.ids : [];
      for (const v of leaving)
        if (!deleted.includes(v.mediaId)) {
          taking.push(...v.rows);
          kept.push({ name: v.name, why: result.ok ? 'it was not in the Library any more' : result.message });
        }
      leaving = leaving.filter((v) => deleted.includes(v.mediaId));
    }
    let taken: string[] = [];
    if (taking.length > 0) {
      readAgain = readAfterChange();
      let result: PlaylistResult;
      try {
        result = await api().removeItems(taking);
      } catch {
        result = { ok: false, message: NO_ANSWER };
      }
      if (result.ok) taken = result.ids;
      else if (deleted.length === 0) return result;
      else unsaid.why = result.message;
    }
    back = [...leaving.flatMap((v) => v.rows), ...taken];
    putBoth = inParts([
      ...(deleted.length > 0 ? [() => window.drashti.media.restore(deleted)] : []),
      ...(taken.length > 0 ? [() => api().restoreItems(taken)] : []),
    ]);
    // Deleted from the Library alone, its rows gone already: there is still that to undo.
    const ids = back.length > 0 ? back : deleted;
    return { ok: true, ids, says: rowRemovalText(names, back.length, playlist, leaving, kept) };
  };
  dustAway31(going);
  const out = change(
    rows,
    inPlaylist(openId, (now) => now.filter((i) => !gone.has(i.id))),
    takeBoth,
    {
      read: async () => {
        await readAgain();
        if (deleted.length > 0) await mediaAgain();
      },
      refused: () => {
        chooseAgain(openId, going);
      },
      undo: {
        text: rowRemovalText(names, going.length, playlist, plan.library, plan.kept),
        restore: async () => {
          gatherBack31(going);
          const mediaBack = mediaAfterChange();
          const again = readAfterChange();
          const answer = await rows.change(
            inPlaylist(openId, backIn(all, gone)),
            async (): Promise<UndoAnswer> => ((await out.answer).ok ? putBoth() : { ok: true }),
            {
              read: async () => {
                if (usePlaylists.getState().openId !== openId) await openPlaylist(openId);
                await again();
                if (deleted.length > 0) await mediaBack();
              },
            },
          ).over;
          if (answer.ok && back.length > 0)
            usePlaylists.setState({ marked: back, anchorId: back[0] ?? null });
          return answer;
        },
      },
    },
  );
  await out.over;
  if (unsaid.why !== undefined) usePlaylists.setState({ problem: unsaid.why });
}

/** Chosen again, as they were before they were taken out, unless something else has been since. */
function chooseAgain(openId: string, ids: string[]): void {
  usePlaylists.setState((s) =>
    s.openId === openId && s.marked.length === 0 ? { marked: ids, anchorId: ids[0] ?? null } : s,
  );
}

/** Take out the rows asked about, with one Undo. */
export async function confirmRemoveItems(): Promise<void> {
  const pending = usePlaylists.getState().confirmRemoveItems;
  usePlaylists.setState({ confirmRemoveItems: null });
  if (!pending) return;
  const { openId } = usePlaylists.getState();
  if (pending.plan && openId) {
    await removeRowsAndVideos(openId, pending.names, pending.plan);
    return;
  }
  if (pending.folder === null) {
    usePlaylists.setState({ marked: pending.ids, anchorId: pending.ids[0] ?? null });
    await removeMarkedItems();
    return;
  }
  if (!openId) return;
  // Out of it: the middle shows the folder above it.
  const { folder } = usePlaylists.getState();
  const parent = pathParts(pending.folder).slice(0, -1).join(FOLDER_SEPARATOR);
  const out = takeRowsOut(
    openId,
    pending.ids,
    `Removed the folder “${folderName(pending.folder)}” (${describeSome([], pending.names.length, 'item')}) from “${pending.playlist}”`,
    () => {
      usePlaylists.setState((s) => (s.openId === openId && s.folder === parent ? { folder } : s));
    },
  );
  if (folder.startsWith(pending.folder)) openFolder(parent);
  await out;
}

/** A folder's own name, from its path ("Videos" for "Week 1 › Videos"). */
export const folderName = (path: string): string => pathParts(path).at(-1) ?? path;

/**
 * Duplicate a playlist (Session 55, Part 4, the owner's idea P): "<name> copy", right after it, with its rows in their
 * order; Undo deletes the copy.
 */
export async function duplicatePlaylist(id: string): Promise<void> {
  const node = nodeOf(id);
  const result = await api().duplicate(id);
  if (!settled(result)) return;
  const [copy] = result.ids;
  if (!copy) return;
  await loadTree();
  usePlaylists.setState({ selectedNodeId: copy });
  pushRemoval({
    text: `Duplicated “${node?.name ?? 'the playlist'}”`,
    restore: () =>
      undone(api().remove([copy]), () => {
        if (usePlaylists.getState().openId === copy) closePlaylist();
        return loadTree();
      }),
  });
}

/** Remove the marked items; Undo brings them back where they were. */
export async function removeMarkedItems(): Promise<void> {
  const { openId } = usePlaylists.getState();
  const items = markedItems();
  if (!openId || items.length === 0) return;
  const what = describeSome(
    items.map((i) => i.label),
    items.length,
    'item',
  );
  const ids = items.map((i) => i.id);
  await takeRowsOut(openId, ids, `Removed ${what} from “${nodeOf(openId)?.name ?? 'the playlist'}”`, () => {
    chooseAgain(openId, ids);
  });
}

/** These rows out of the open playlist, with one Undo that says `text`. */
async function takeRowsOut(openId: string, ids: string[], text: string, refused: () => void): Promise<void> {
  const { items: all } = usePlaylists.getState();
  const gone = new Set(ids);
  dustAway31(ids);
  const out = change(
    rows,
    inPlaylist(openId, (now) => now.filter((i) => !gone.has(i.id))),
    () => api().removeItems(ids),
    {
      read: readAfterChange(),
      refused,
      undo: {
        text,
        restore: async () => {
          gatherBack31(ids);
          const readAgain = readAfterChange();
          const back = rows.change(
            inPlaylist(openId, backIn(all, gone)),
            async (): Promise<PlaylistResult> => {
              const removed = await out.answer;
              return removed.ok ? api().restoreItems([...removed.ids]) : { ok: true, ids: [] };
            },
            {
              read: async () => {
                if (usePlaylists.getState().openId !== openId) await openPlaylist(openId);
                await readAgain();
              },
            },
          );
          const choose = () => {
            if (usePlaylists.getState().openId === openId)
              usePlaylists.setState({ marked: ids, anchorId: ids[0] ?? null });
          };
          choose();
          const answer = await back.over;
          if (answer.ok) choose();
          return answer;
        },
      },
    },
  );
  await out.over;
}

/**
 * Presentations dropped on a placeholder: the first takes its place, and any
 * others follow it.
 */
export async function fillPlaceholder(itemId: string, presentationIds: string[]): Promise<void> {
  const { openId, items } = usePlaylists.getState();
  const [first, ...rest] = presentationIds;
  if (!openId || !first) return;
  if (!settled(await rows.inTurn(() => api().fillPlaceholder(itemId, first)))) return;
  const at = items.findIndex((i) => i.id === itemId);
  if (rest.length > 0)
    await addItems(
      openId,
      at + 1,
      rest.map((presentationId) => ({ kind: 'presentation', presentationId })),
    );
  await reload();
  usePlaylists.setState({ marked: [itemId], anchorId: itemId });
}

export function dismissProblem(): void {
  usePlaylists.setState({ problem: null });
}
