import { create } from 'zustand';
import type { PresentationDoc, PresentationSummary } from '../../../../shared/library/library';
import type { MediaSummary, PlaylistItemInfo } from '../../../../shared/playlists/playlists';
import type { SearchHit, SearchResult } from '../../../../shared/library/search';
import { isRepeatId } from '../../../../shared/playlists/repeat';
import { isPassageId } from '../../../../shared/library/shastra';
import { atOnce } from '../undo/at-once';
import { keepList, keepRows, keepSame } from '../undo/keep-same';
import { keepSlides } from '../undo/keep-slides';
import { applyFilters, useFilters } from './kirtan-filter';

/** A playlist item, with the playlist it is in. */
export type ShownItem = PlaylistItemInfo & { playlistId: string };

interface LibraryView {
  initialReadSettled: boolean;
  presentations: PresentationSummary[];
  /** The presentation whose slides are shown. */
  selectedId: string | null;
  doc: PresentationDoc | null;
  /** Presentations marked for a list action such as Remove (the selected one and any added with Cmd/Ctrl or Shift). */
  marked: string[];
  /** Where a Shift-click range starts. */
  anchorId: string | null;
  /**
   * The playlist item the slide grid shows, when the operator picked one in
   * a playlist (its order can differ from the presentation's); null when
   * the grid shows the presentation picked in the library.
   */
  item: ShownItem | null;
  /** A slide to bring into view in the grid (a search found it). */
  focusSlideId: string | null;
  /**
   * Nothing is chosen on purpose (Session 26g: Skip for now on the first start; Session 50: the presentation
   * open in the middle deleted there): the middle shows its greeting, and the first presentation is not
   * chosen by itself until the operator picks one.
   */
  nothingChosen: boolean;
  /**
   * The presentation whose slides could not be read (Session 39), until it is chosen or read again: the grid
   * says so with Try again, never "Opening the presentation…" for good.
   */
  unreadId: string | null;
}

/** Which list the library shows: presentations, media, or Shastra texts. */
export type LibraryTab = 'presentations' | 'media' | 'shastra';
/**
 * The library's list, and whether its sheet is open (Session 44): the playlists have the whole left column,
 * and the library opens over it from the Library button, as a sheet that never holds the keyboard or the
 * show's keys, so its rows can be dragged into the open playlist.
 */
export const useLibraryTab = create<{ tab: LibraryTab; open: boolean }>(() => ({
  tab: 'presentations',
  open: false,
}));
/** Show one of the library's lists, opening the sheet if it is shut. */
export function setLibraryTab(tab: LibraryTab): void {
  useLibraryTab.setState({ tab, open: true });
}
export function openLibrary(): void {
  useLibraryTab.setState({ open: true });
}
export function closeLibrary(): void {
  useLibraryTab.setState({ open: false });
}

export const useLibrary = create<LibraryView>(() => ({
  initialReadSettled: false,
  presentations: [],
  selectedId: null,
  doc: null,
  marked: [],
  anchorId: null,
  item: null,
  focusSlideId: null,
  nothingChosen: false,
  unreadId: null,
}));

/**
 * A presentation's slides (Session 39): null when they could not be read, or it is not in the library;
 * the main process's log says why.
 */
async function readDoc(id: string): Promise<PresentationDoc | null> {
  try {
    return await window.drashti.library.getPresentation(id);
  } catch {
    return null;
  }
}

/** Set what was read for the presentation still chosen: its slides, or that they could not be read. */
function took(id: string, doc: PresentationDoc | null): void {
  const now = useLibrary.getState();
  if (now.selectedId !== id) return;
  // The same presentation read again (each library change, every 2 s during an import) keeps the slides it has where
  // they are the same (keep-same.ts), and a slide moved on by one put in or taken out as it was (keep-slides.ts): only a
  // slide that changed draws its row's picture again.
  const kept = doc && now.doc?.id === doc.id ? keepSlides(now.doc, keepSame(now.doc, doc)) : doc;
  const unreadId = kept ? null : id;
  if (kept === now.doc && unreadId === now.unreadId) return;
  useLibrary.setState({ doc: kept, unreadId });
}

/**
 * Choose nothing (the first start's Skip for now, or Delete… in the middle: Session 50): the middle's empty place
 * leads, its steps first.
 */
export function chooseNothing(): void {
  useLibrary.setState({ selectedId: null, doc: null, marked: [], item: null, nothingChosen: true });
}

/** Show a playlist item in the slide grid: a presentation item's slides, or the item itself. */
export async function showItem(item: ShownItem): Promise<void> {
  useLibrary.setState({ item });
  if (item.kind === 'presentation' && item.presentationName !== null)
    await selectPresentation(item.presentationId);
  else if (item.kind === 'shastra' && !item.missing) await selectPresentation(item.passageId);
}

/**
 * A Repeat Slides playlist's steps in the slide grid (Session 26d), at the slide `focus` (an item's first):
 * a click on one puts it up and sets it going round from there. The library's own marks stay as they are.
 */
export async function showRepeatSteps(presentationId: string, focus: string | null): Promise<void> {
  useLibrary.setState({ item: null, selectedId: presentationId, focusSlideId: focus, nothingChosen: false });
  took(presentationId, await readDoc(presentationId));
}

/** Back to the library's own selection (the grid no longer shows a playlist item). */
export function leaveItem(): void {
  if (useLibrary.getState().item) useLibrary.setState({ item: null });
}

export async function selectPresentation(id: string): Promise<void> {
  // A Repeat Slides playlist's steps (Session 26d), chosen as any presentation is and read again (a library change:
  // watchLibrary; a playlists change: watchPlaylists; Try again), with nothing else touched: what the grid shows from
  // another playlist (`item`: a video clicked there after the steps, which the show follows), the slide it is at, and
  // the library's own marks, which never hold it (n-responsive2-review-a27-repeatgrid M1). A click on one of its items
  // shows them through showRepeatSteps.
  if (isRepeatId(id)) {
    useLibrary.setState((s) => ({
      selectedId: id,
      nothingChosen: false,
      unreadId: s.unreadId === id ? id : null,
    }));
    took(id, await readDoc(id));
    return;
  }
  useLibrary.setState((s) => ({
    nothingChosen: false,
    selectedId: id,
    marked: s.marked.includes(id) ? s.marked : [id],
    // The one last clicked, while the marks are still those it was clicked for: marked by itself, this one is.
    anchorId: s.marked.includes(id) ? (s.anchorId ?? id) : id,
    unreadId: s.unreadId === id ? id : null,
  }));
  // A slow answer for a presentation that is no longer selected is ignored.
  took(id, await readDoc(id));
}

/** The presentations the list shows: all of them, or those the kirtan filters let through. */
export const shownPresentations = (): PresentationSummary[] =>
  applyFilters(useLibrary.getState().presentations, useFilters.getState().f);

/**
 * A click in the presentation list: a plain click selects one presentation;
 * Cmd/Ctrl adds or takes one away; Shift marks the range from the last click.
 */
export function clickPresentation(id: string, mods: { toggle: boolean; range: boolean }): void {
  leaveItem();
  useLibrary.setState({ focusSlideId: null });
  const { marked, anchorId } = useLibrary.getState();
  // Over what the list shows (a filter hides the rest).
  const ids = shownPresentations().map((p) => p.id);
  if (mods.range && anchorId) {
    const from = ids.indexOf(anchorId);
    const to = ids.indexOf(id);
    if (from >= 0 && to >= 0) {
      useLibrary.setState({ marked: ids.slice(Math.min(from, to), Math.max(from, to) + 1) });
      void selectPresentation(id);
      return;
    }
  }
  if (mods.toggle) {
    const shown = new Set(ids);
    const set = new Set(marked.filter((m) => shown.has(m)));
    if (set.has(id) && set.size > 1) set.delete(id);
    else set.add(id);
    useLibrary.setState({ marked: [...set], anchorId: id });
    const { selectedId } = useLibrary.getState();
    if (set.has(id)) void selectPresentation(id);
    else if (selectedId === id) void selectPresentation([...set][0] ?? id);
    return;
  }
  useLibrary.setState({ marked: [id], anchorId: id });
  void selectPresentation(id);
}

/** Whether the list changes now only for what is on its way to Main (at-once.ts): nothing need be read again for that. */
let early = false;
let telling = false;
export const shownEarly = (): boolean => early;

/** The presentations as Main has them, and laid over them what is on its way there. */
export const listedPresentations = atOnce<PresentationSummary[]>(
  () => useLibrary.getState().presentations,
  (presentations) => {
    early = !telling;
    // The rows that are as they were stay the same objects (keep-same.ts).
    useLibrary.setState((s) => ({ presentations: keepRows(s.presentations, presentations) }));
    early = false;
  },
);

export async function loadLibrary(): Promise<void> {
  try {
    const read = await window.drashti.library.listPresentations();
    telling = true;
    listedPresentations.told(read);
    telling = false;
    const { selectedId, marked, anchorId, presentations } = useLibrary.getState();
    // One on its way out is still there until Main says so, and one on its way back is there already.
    const ids = new Set([...read, ...presentations].map((p) => p.id));
    useLibrary.setState({
      // List readiness is independent of the selected presentation's later document read.
      initialReadSettled: true,
      marked: marked.filter((id) => ids.has(id)),
      anchorId: anchorId && ids.has(anchorId) ? anchorId : null,
    });
    // A Shastra passage, or a Repeat Slides playlist's steps (Session 26d), stays shown: neither is in the list, and
    // taken for a removed presentation, the steps going round gave way to the library's first at the next change.
    if (selectedId && (ids.has(selectedId) || isPassageId(selectedId) || isRepeatId(selectedId))) return;
    // Nothing selected yet, or the selected presentation is gone (removed): select the first, unless
    // nothing is chosen on purpose.
    if (useLibrary.getState().nothingChosen && !selectedId) return;
    const first = shownPresentations()[0] ?? presentations[0];
    if (first) await selectPresentation(first.id);
    else useLibrary.setState({ selectedId: null, doc: null, marked: [] });
  } finally {
    useLibrary.setState({ initialReadSettled: true });
  }
}

// ---- search ---------------------------------------------------------------------

interface SearchView {
  query: string;
  result: SearchResult | null;
  /** Presentations search cannot read yet, once the operator asks to see them. */
  legacy: { id: string; name: string }[] | null;
}

export const useSearch = create<SearchView>(() => ({ query: '', result: null, legacy: null }));

let searchTimer: ReturnType<typeof setTimeout> | null = null;

async function runSearch(): Promise<void> {
  const { query } = useSearch.getState();
  if (query.trim() === '') {
    useSearch.setState({ result: null });
    return;
  }
  const result = await window.drashti.library.search(query);
  // Only the answer to what is in the box now (`result.query` is cut short for a long one: a verse pasted in).
  if (useSearch.getState().query === query) useSearch.setState({ result });
}

/** What the operator typed: results follow as they type (a short pause first, so a fast typist sends one query). */
export function setSearch(query: string): void {
  useSearch.setState({ query });
  if (searchTimer) clearTimeout(searchTimer);
  searchTimer = setTimeout(() => void runSearch(), query.trim() === '' ? 0 : 60);
}

export function clearSearch(): void {
  setSearch('');
  useSearch.setState({ legacy: null });
}

export async function showLegacy(): Promise<void> {
  const legacy = await window.drashti.library.legacyPresentations();
  useSearch.setState({ legacy });
}

export function hideLegacy(): void {
  useSearch.setState({ legacy: null });
}

/** Open a search result: its presentation, with the slide that matched brought into view. */
export function openHit(hit: SearchHit): void {
  clickPresentation(hit.presentationId, { toggle: false, range: false });
  useLibrary.setState({ focusSlideId: hit.match.kind === 'text' ? hit.match.slideId : null });
}

// ---- media ----------------------------------------------------------------------

interface MediaView {
  initialReadSettled: boolean;
  media: MediaSummary[];
  /** Loaded once the operator first looks at the media list. */
  loaded: boolean;
  /** Media marked for dragging into a playlist. */
  marked: string[];
  anchorId: string | null;
  /** Media's "From the drop folder" filter (Session 28). */
  dropOnly: boolean;
}

export const useMedia = create<MediaView>(() => ({
  initialReadSettled: false,
  media: [],
  loaded: false,
  marked: [],
  anchorId: null,
  dropOnly: false,
}));

/** The media the list shows: all of it, or what came from the drop folder (while any did). */
export function shownMedia(s: Pick<MediaView, 'media' | 'dropOnly'>): MediaSummary[] {
  return s.dropOnly && s.media.some((m) => m.fromDrop) ? s.media.filter((m) => m.fromDrop) : s.media;
}

export function setDropOnly(on: boolean): void {
  useMedia.setState({ dropOnly: on });
}

/** Media's list open, this item marked and in sight (alpha.22: Show in Media, on a saved trimmed video's notice). */
export async function showInMedia(mediaId: string): Promise<void> {
  setLibraryTab('media');
  await loadMedia();
  useMedia.setState({ marked: [mediaId], anchorId: mediaId });
  requestAnimationFrame(() => {
    document
      .querySelector('[data-testid="media-item"][data-marked="true"]')
      ?.scrollIntoView({ block: 'nearest' });
  });
}

/** The media as Main has it, and laid over it what is on its way there (at-once.ts). */
export const listedMedia = atOnce<MediaSummary[]>(
  () => useMedia.getState().media,
  (media) => {
    const ids = new Set(media.map((m) => m.id));
    useMedia.setState((s) => ({
      media: keepList(s.media, media),
      marked: s.marked.filter((id) => ids.has(id)),
    }));
  },
);

export async function loadMedia(): Promise<void> {
  try {
    listedMedia.told(await window.drashti.library.listMedia());
    useMedia.setState({ loaded: true });
  } finally {
    useMedia.setState({ initialReadSettled: true });
  }
}

/** A click in the media list, marking like the presentation list. */
export function clickMedia(id: string, mods: { toggle: boolean; range: boolean }): void {
  const { marked, anchorId } = useMedia.getState();
  if (mods.range && anchorId) {
    // Over what the list shows (a filter hides the rest).
    const ids = shownMedia(useMedia.getState()).map((m) => m.id);
    const from = ids.indexOf(anchorId);
    const to = ids.indexOf(id);
    if (from >= 0 && to >= 0) {
      useMedia.setState({ marked: ids.slice(Math.min(from, to), Math.max(from, to) + 1) });
      return;
    }
  }
  if (mods.toggle) {
    const set = new Set(marked);
    if (set.has(id)) set.delete(id);
    else set.add(id);
    useMedia.setState({ marked: [...set], anchorId: id });
    return;
  }
  useMedia.setState({ marked: [id], anchorId: id });
}

let watching = false;
/** How many changes of the library the main process has told of, and the media list read for the last of them. */
let told = 0;
let mediaHeard: Promise<void> | null = null;
export const libraryTold = (): number => told;

/**
 * Before media is deleted or brought back, and what it gives once that is answered: the media list read again, once
 * (alpha.33; as the playlists' readAfterChange: the main process tells of a change before it answers).
 */
export function mediaAfterChange(): () => Promise<void> {
  const before = mediaHeard;
  return () => (mediaHeard !== null && mediaHeard !== before ? mediaHeard : loadMedia());
}

/** Reload the list (and the open presentation, which an import may have replaced) when the library changes. */
export function watchLibrary(): void {
  if (watching) return;
  watching = true;
  window.drashti.library.onChanged((what, ids) => {
    // A Shastra text loaded again, removed, or given another theme: the passage shown is made again.
    if (what === 'shastra') {
      const { selectedId } = useLibrary.getState();
      if (selectedId && isPassageId(selectedId)) void selectPresentation(selectedId);
      return;
    }
    if (what !== 'presentations') return;
    told += 1;
    void loadLibrary().then(async () => {
      const { selectedId, unreadId } = useLibrary.getState();
      // Read again only if this change may have changed it (F1, alpha.27): one it names, or any when it names none
      // (media, a book, an import's end after media others show changed: F6). Repeat Slides steps are other
      // presentations' slides; one that could not be read is tried again.
      if (
        selectedId &&
        (ids === undefined || ids.includes(selectedId) || isRepeatId(selectedId) || unreadId === selectedId)
      )
        await selectPresentation(selectedId);
    });
    if (useMedia.getState().loaded) {
      mediaHeard = loadMedia();
      mediaHeard.catch(() => undefined);
    }
    // New or changed presentations show up in the results too.
    if (useSearch.getState().query.trim() !== '') void runSearch();
  });
}
