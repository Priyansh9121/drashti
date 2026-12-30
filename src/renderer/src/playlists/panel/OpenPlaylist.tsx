import { OperatorSkeleton30 } from '../../operator/start/OperatorSkeleton';
import { gridInsertionIndex } from './playlist-layout-geometry';
import { PlaylistLayoutPicker, usePlaylistLayout } from './PlaylistLayout';
import { PlaylistCrossfadeDialog } from './PlaylistCrossfadeDialog';
import { changePlaylistPlayOption } from './play-options';
import { PlaylistFind, useRowFind } from './PlaylistFind';
import { PlaylistTiming } from './PlaylistTiming';
import { exportPlaylistFile } from '../add/m3u-actions';
import { copyRunningOrder, printRunningOrder } from './running-order-actions';
import { useNotice } from '../../operator/actions';
import { useWhatIsThis } from '../../help/WhatIsThis';
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, DragEvent, MouseEvent, ReactNode, RefObject } from 'react';
import { flushSync } from 'react-dom';
import { formatDuration } from '../../../../shared/words/format';
import { actionFor, LIBRARY_KEYMAP } from '../../../../shared/controls/keymap';
import { moveTitle } from '../rows/move-title';
import type { ItemOrder, PlaylistItemInfo, TimerCue } from '../../../../shared/playlists/playlists';
import type { PresentationDoc } from '../../../../shared/library/library';
import { repeatPresentationId } from '../../../../shared/playlists/repeat';
import { itemPlayOrder } from '../../../../shared/playlists/order';
import { slotCategoryName, SMART_MAX_FILES } from '../../../../shared/playlists/playlists';
import { folderEnd, hasFolder, playlistFolders } from '../../../../shared/playlists/playlist-folders';
import { useEngine } from '../../engine/engine-store';
import { useLibrary } from '../../library/list/library-store';
import { CannotPlayBadge, mediaKindIcon, mediaProblem } from '../../library/list/MediaList';
import { jobFor, useConvert } from '../../library/videos/convert-store';
import { useExtras } from '../../library/import/extras-store';
import { useLandedInView } from '../../links/link-playlist';
import { openLinkDialog } from '../../links/link-store';
import { MediaStill } from '../../render/video/MediaStill';
import { PlacedInParent } from '../../render/slide/Placed';
import { SlideView } from '../../render/slide/SlideView';
import { Badge, LiveDot, LiveEdge, MissingBadge } from '../../ui/drawing/Badge';
import { Button, IconButton } from '../../ui/buttons/Button';
import { cx } from '../../ui/drawing/cx';
import { takeOff31 } from '../../motion/cards/fly';
import { settleRow, useLivelyArrival } from '../../ui/movement/motion';
import { newMotionNow } from '../../ui/panels/fold';
import { useFarRows } from '../../ui/lists/far-rows';
import { PictureBox } from '../../ui/Near';
import { useListMotion } from '../../ui/panels/structure-motion';
import { useCascade31 } from '../../motion/cards/cascade';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Blend,
  BookOpen,
  BookTemplate,
  Copy,
  Repeat,
  ListOrdered,
  FilePlus,
  FileText,
  Film,
  Folder,
  FolderSync,
  Link2,
  Play,
  Repeat2,
  RotateCcw,
  ListMusic,
  ListPlus,
  MoreHorizontal,
  Presentation,
  Printer,
  SquareDashed,
  Timer,
  Trash2,
  Upload,
  Video,
  X,
} from '../../ui/drawing/icons';
import { MenuButton } from '../../ui/dialogs/Menu';
import { menuGroup } from '../../ui/dialogs/menu-group';
import { Field, Select } from '../../ui/panels/Field';
import { PlaylistIdentityDot } from '../../ui/drawing/Identity';
import { playlistIdentity } from '../../ui/drawing/identity-colours';
import { fileMenuProps } from '../../files/FileMenu';
import { playlistRow, slideOutEntry, slideRowTarget } from '../../files/targets';
import { setJumpRows } from '../../operator/keys/jump';
import { practisePlaylist } from '../../practice/practice-store';
import { useCardSlides, wantSlides } from '../rows/card-slides';
import { useDocs, readDocAgain, useWantDocs } from './docs-store';
import { unfold, useFolded } from './fold-store';
import { fromNextKey, isNextRow } from '../rows/next-row';
import { useNextRowKey31 } from '../../operator/keys/next-puts';
import { useRowTimes } from '../rows/row-keys';
import { useRowPlaces } from '../rows/row-places';
import {
  groupDocId,
  groupName,
  type MiddleRow,
  playlistRows,
  repeatRows,
  sameRowAnywhere,
  sameSlidesAnywhere,
  type SlideMiddleRow,
} from '../rows/rows';
import type { Adding } from '../rows/adding';
import { ComingRows, useComing } from '../rows/ComingRows';
import { useComingNote } from '../../library/import/coming-store';
import { DeckNumbers, SlideRow } from '../rows/SlideRow';
import { PresentationPreparing, TrimPreparing } from '../rows/PreparingMark';
import { slideRowAt, type SlideRowAt } from '../rows/slide-order';
import { Notice } from '../../ui/dialogs/Notice';
import { rowClass } from '../../ui/lists/ListRow';
import { CARD_UNDER_MOUSE, RowDelete } from '../../ui/buttons/RowDelete';
import { LineFigure } from '../../ui/drawing/LineFigure';
import { EmptyState, Loading } from '../../ui/panels/States';
import { Truncate } from '../../ui/lists/Truncate';
import { TurningChevron } from '../../ui/panels/TurningChevron';
import { AT_ONCE, useRowsDrawn } from '../../ui/lists/rows-drawn';
import { plural } from '../../ui/drawing/text';
import {
  BoxOverlay,
  boxChoice,
  ChosenBar,
  isSelectAll,
  rowsTouching,
  useBoxSelect,
} from '../../ui/lists/select-many';
import { SteadyRoom, useSteadyRoom } from '../../ui/panels/steady-room';
import {
  afterDrag,
  dragsOver,
  draggedSlide,
  dragKind,
  droppedIds,
  droppedPaths,
  hasFiles,
  startDrag,
  useDragging,
} from '../rows/drag';
import { droppedItems, isRemoveKey, RenameField } from './playlist-shared';
import { useSmart } from './smart-store';
import { openSlideEditor } from '../../editor/open-editor';
import { RepeatBar } from '../rows/RepeatBar';
import { takesVideos } from '../add/add-video';
import { AddVideoDialog } from '../add/AddVideoDialog';
import { isVideoRow } from '../rows/row-removal';
import { useLastSecondsRow } from '../../wallpapers/when-ends';
import { FolderCrumbs } from './PlaylistFolders';
import { PlaylistsUnread } from './PlaylistsUnread';
import { type CardClick, clickCard, clickSlideRow, meantPress } from '../rows/one-click';
import {
  addFromLibrary,
  addHeader,
  chooseItemOrder,
  clickItem,
  closePlaylist,
  fillPlaceholder,
  dropFolders,
  importIntoPlaylist,
  itemName,
  markedItems,
  moveItemBy,
  moveItems,
  moveSlide,
  moveSlideBy,
  newFromTemplate,
  removeMissingItems,
  renameHeader,
  renameNode,
  requestRemoveMarkedItems,
  videoRowLeavesLibrary,
  showsFolders,
  slideOut,
  slideOutBelow,
  startRenaming,
  stopRenaming,
  templateOpen,
  usePlaylists,
} from './playlist-store';
import { GOLD_LINE_BG } from '../../ui/drawing/signature';
// The middle's own drawing (alpha.28 UI pass, P3), and the one drop line its rows share.
import './layout-middle.css';
import '../../ui/lists/drop-line.css';
import { WaitWords } from '../../ui/numbers/Waiting';

/*
 * The open playlist in the centre of the operator window (Session 26a; it
 * was in the left column, in place of the list of playlists): a header with
 * its name, Add files…, From a Link… and its menu, then its items as cards,
 * each with a picture, its name, what it is and its length or slide count.
 * Drag a card to move it (Up and Down, and Alt+↑ ↓, as before); drop library
 * rows or files anywhere on it.
 *
 * Session 55 (Part 4): the playlist is where things go live, and has the whole middle (the slides area under it went).
 * A presentation's, a PDF's or a deck's slides are rows under its name, "<name>_1" to "<name>_N", which its name
 * folds; one click on any row puts it up (playlists/rows/one-click.ts), and every row that goes up has a number for
 * jumping to it from the keyboard (operator/keys/jump.ts). Each row has the one right-click menu (Part 14,
 * files/FileMenu.tsx); its Delete takes it out of this playlist only, asking first when it is up. Part 4b: a slide's
 * row dragged within its deck changes this playlist's own order of its slides; dragged anywhere else in the playlist,
 * it becomes an item of its own there (playlists/rows/slide-order.ts), each with one Undo. From the keyboard: Alt+↑ ↓ on the
 * row moves it a place within its deck (at its first or last row it stays put), and its menu's Make it an item of its
 * own (Shift+F10) puts it straight after its deck; the keyboard goes with the row.
 */

// ---- the open playlist's items ----------------------------------------------------------

/**
 * Where a drag would land: before the item at `at` (or at the end), or on a placeholder to fill it. Shown a
 * folder at a time (Session 44), the end is the folder's; one with no part of its own gets a header first.
 */
type DropSpot = { at: number; header?: string } | { fill: string };

/** Where a slide's row dragged within its own deck would land (Session 55, Part 4b): before its row at `before`. */
interface SlideSpot {
  itemId: string;
  before: number;
}
const sameSlideSpot = (a: SlideSpot | null, b: SlideSpot | null) =>
  a === b || (a !== null && b !== null && a.itemId === b.itemId && a.before === b.before);

/** What an item is, in a word or two, on its card (Session 26a). */
function kindWord(item: PlaylistItemInfo): string {
  switch (item.kind) {
    case 'presentation':
      return item.deck ? 'Deck' : 'Presentation';
    case 'media':
      return item.media === 'image' ? 'Picture' : item.media === 'video' ? 'Video' : 'Sound';
    case 'header':
      return 'Header';
    case 'shastra':
      return 'Passage from a book';
    case 'placeholder':
      return item.hint === null ? 'Slot' : 'Not found';
    case 'input':
      return 'Video input';
  }
}

/** Its length or slide count, when there is one to say. */
function sizeWord(item: PlaylistItemInfo): string | null {
  if (item.kind === 'presentation' && item.slideCount !== undefined) return plural(item.slideCount, 'slide');
  if (item.kind === 'media' && item.durationMs) return formatDuration(item.durationMs);
  return null;
}

const PICTURE_BOX =
  'relative aspect-video w-20 shrink-0 overflow-hidden rounded-sm border border-line bg-black';

/**
 * The picture on an item's card: a presentation's first slide (with this playlist's own order of its slides, Part 4b,
 * the first of those, once they are read), a picture or a video's still, or an icon.
 */
export function ItemPicture({ item }: { item: PlaylistItemInfo }) {
  const first = useCardSlides((s) =>
    item.kind === 'presentation' ? s.slides[item.presentationId] : undefined,
  );
  const ownOrder = item.kind === 'presentation' && item.order.mode === 'slides' ? item.order : null;
  const doc = useDocs((s) =>
    ownOrder && item.kind === 'presentation' ? s.docs[item.presentationId] : undefined,
  );
  const ownFirst = ownOrder && doc ? itemPlayOrder(doc, ownOrder, item.id).slides[0]?.slide.slide : undefined;
  const slide = ownFirst ?? first;
  if (item.kind === 'presentation' && slide)
    return (
      <PictureBox className={PICTURE_BOX} data-item-preview data-a11y-picture aria-hidden="true">
        <PlacedInParent sameFrame content={slide} mode="fit" className="absolute inset-0">
          <SlideView slide={slide} media="still" />
        </PlacedInParent>
      </PictureBox>
    );
  if (item.kind === 'media' && item.media !== 'audio' && !item.missing)
    return (
      <PictureBox className={PICTURE_BOX} data-item-preview data-a11y-picture aria-hidden="true">
        <MediaStill mediaId={item.mediaId} media={item.media} />
      </PictureBox>
    );
  const KindIcon =
    item.kind === 'media'
      ? mediaKindIcon[item.media]
      : item.kind === 'shastra'
        ? BookOpen
        : item.kind === 'input'
          ? Video
          : item.kind === 'placeholder'
            ? item.hint === null
              ? SquareDashed
              : AlertTriangle
            : Presentation;
  const warn = (item.kind === 'placeholder' && item.hint !== null) || (item.kind === 'input' && item.missing);
  return (
    <span
      data-item-preview
      aria-hidden="true"
      className={cx(PICTURE_BOX, 'flex items-center justify-center bg-panel-3')}
    >
      <KindIcon size={20} className={warn ? 'text-warning' : 'text-muted'} />
    </span>
  );
}

/** A row's number, for jumping to it (Session 55): blank where the row never goes up. */
function RowNumber({ number }: { number: number | null }) {
  return (
    <span
      className="w-6 shrink-0 text-right text-xs text-muted tabular-nums"
      data-testid={number === null ? undefined : 'row-number'}
      aria-hidden="true"
    >
      {number ?? ''}
    </span>
  );
}

/** An item's card: its picture, its name, what it is and its length or slide count (Session 26a). */
export function ItemBody({
  item,
  live,
  number = null,
  fold = null,
}: {
  item: PlaylistItemInfo;
  live: boolean;
  /** Its number for jumping to it (a picture's, a video's, a sound's, a video input's). */
  number?: number | null;
  /** A presentation's name row (Session 55): whether its slides are folded under it. */
  fold?: boolean | null;
}) {
  // Up (alpha.24, uitop: LIVE is said once, in words, by the top bar's badge): a red edge at the row's start and a dot
  // at its end, "Live" to a screen reader as the badge said it.
  const liveBadge = live ? <LiveDot /> : null;
  const liveEdge = live ? <LiveEdge /> : null;
  const conversion = useConvert((state) =>
    item.kind === 'media' ? jobFor(state.jobs, item.mediaId) : undefined,
  );
  if (item.kind === 'header')
    return (
      <span className="flex items-center gap-2">
        {item.color && (
          <span
            aria-hidden="true"
            data-own-colours=""
            className="h-3.5 w-1.5 shrink-0 rounded-sm"
            style={{ background: item.color }}
          />
        )}
        <span
          data-label
          title={item.label}
          // A name the operator typed, perhaps in Gujarati or Hindi: as typed, never capitals or spaced letters.
          className="min-w-0 truncate text-xs font-bold text-muted"
        >
          {item.label}
        </span>
        {/* The group's gold hairline to the row's end (alpha.28, P12 Signature 3: brand.ts), the look's own line where
            no gold holds: it only divides, so it is drawn, never read. */}
        <span aria-hidden="true" data-group-line="" className={cx('h-px min-w-4 flex-1', GOLD_LINE_BG)} />
      </span>
    );
  const name = item.kind === 'presentation' ? (item.presentationName ?? item.label) : item.label;
  const size = sizeWord(item);
  const problem = item.kind === 'media' ? mediaProblem(item, conversion) : null;
  const identity = playlistIdentity(item);
  return (
    <span className="flex items-center gap-2.5" data-item-body>
      {liveEdge}
      {fold === null ? (
        <RowNumber number={number} />
      ) : (
        <span className="flex w-6 shrink-0 justify-end text-muted" data-testid="fold-mark" aria-hidden="true">
          <TurningChevron open={!fold} size={16} inShowRow />
        </span>
      )}
      <ItemPicture item={item} />
      {identity !== null && <PlaylistIdentityDot id={identity} />}
      <span className="min-w-0 flex-1">
        <span
          data-label
          title={name}
          className={cx(
            'block truncate text-sm font-medium',
            item.kind === 'placeholder' && item.hint !== null && 'text-warning-fg',
          )}
        >
          {name}
        </span>
        <span className="block text-xs text-muted [overflow-wrap:anywhere]" data-testid="item-what">
          {kindWord(item)}
          {/* Its kind of kirtan, where its name does not say it already. */}
          {item.kind === 'placeholder' && item.category && slotCategoryName(item.category) !== item.label
            ? ` · ${slotCategoryName(item.category)}`
            : ''}
          {size ? ` · ${size}` : ''}
          {/* Added from a phone (Session 54): the device's name. */}
          {(item.kind === 'media' || item.kind === 'presentation') && item.fromDevice !== undefined
            ? ` · from ${item.fromDevice}`
            : ''}
        </span>
        {item.kind === 'presentation' && <PresentationPreparing presentationId={item.presentationId} />}
        {item.kind === 'media' && (item.media === 'video' || item.media === 'audio') && (
          <TrimPreparing itemId={item.id} />
        )}
        {item.kind === 'presentation' &&
          (item.presentationName === null ? (
            <span className="text-xs text-warning-fg">Removed from the library</span>
          ) : item.order.mode === 'arrangement' ? (
            <span className="block truncate text-xs text-muted">
              Arrangement: {item.arrangementName ?? ''}
            </span>
          ) : item.order.mode === 'all' ? (
            <span className="text-xs text-muted">All slides in order</span>
          ) : item.order.mode === 'slides' ? (
            // Its slides' rows dragged (Session 55, Part 4b): this playlist's order, never the library's.
            <span className="block truncate text-xs text-muted" data-testid="item-own-order">
              In this playlist’s own order
            </span>
          ) : null)}
        {item.kind === 'shastra' && item.missing && (
          <span className="text-xs text-warning-fg">Its book is not loaded</span>
        )}
        {/* A video input this computer has none of (Session 51): said plainly, and Next goes past it. */}
        {item.kind === 'input' && item.missing && (
          <span
            className="block truncate text-xs text-warning-fg"
            data-testid="item-input-missing"
            title={`No video input called “${item.name}” is on this computer, so Next goes past it. Add a Video Input…, in the Video inputs tool, can name one so.`}
          >
            Not on this computer
          </span>
        )}
        {item.kind === 'placeholder' && (
          <span
            className={cx('block truncate text-xs', item.hint === null ? 'text-muted' : 'text-warning-fg')}
          >
            {item.hint === null
              ? 'Press to choose what goes here'
              : 'Not found at import · drag a presentation here'}
          </span>
        )}
        {item.kind !== 'placeholder' && <CuesLine cues={item.timers} />}
      </span>
      {/* A smart playlist's item whose file is gone from the folder (Session 26c): it still plays. */}
      {(item.kind === 'media' || item.kind === 'presentation') && item.gone && (
        <Badge
          tone="warning"
          data-testid="item-gone"
          title="Its file is no longer in the folder this playlist follows. It still plays: Drashti keeps its own copy."
        >
          Not in the folder
        </Badge>
      )}
      {/* Session 50: “Converting…” while Drashti converts it; it cannot go live until then either way. */}
      {item.kind === 'media' &&
        (item.missing ? <MissingBadge /> : problem && <CannotPlayBadge mediaId={item.mediaId} />)}
      {item.kind === 'media' && <NotCopiedBadge mediaId={item.mediaId} />}
      {liveBadge}
    </span>
  );
}

/** A file that could not be copied yet (alpha.33), and why; nothing while its copying goes well. */
function NotCopiedBadge({ mediaId }: { mediaId: string }) {
  const note = useComingNote(mediaId);
  return note ? (
    <Badge tone="warning" data-testid="item-not-copied" title={note}>
      Not copied
    </Badge>
  ) : null;
}

/** How following the folder goes, in words. */
function smartState(view: {
  state: string;
  adding: number;
  copying?: readonly string[];
  stalled?: readonly string[];
}): string {
  if (view.state === 'folder-gone')
    return 'The folder is not there (a USB stick taken out?). Its items stay, and it carries on when the folder is back.';
  if (view.state === 'too-many')
    return `The folder holds more than ${SMART_MAX_FILES.toLocaleString('en')} videos, pictures, sounds and decks: nothing more is added until some are moved out.`;
  // A file whose copy has stalled (Q60-31): never taken half-written, it joins once whole. Unchanged for 2 minutes, its
  // copy may have stopped, or it is damaged.
  const stalled = view.stalled ?? [];
  if (stalled.length === 1)
    return `“${stalled[0] ?? ''}” is not whole and has not changed for 2 minutes: its copy may have stopped, or it is damaged. It joins once it is whole.`;
  if (stalled.length > 1)
    return `${plural(stalled.length, 'file')} are not whole and have not changed for 2 minutes: their copies may have stopped, or they are damaged. Each joins once it is whole.`;
  const copying = view.copying ?? [];
  if (copying.length === 1) return `“${copying[0] ?? ''}” is still being copied: it joins once it is whole.`;
  if (copying.length > 1)
    return `${plural(copying.length, 'file')} are still being copied: each joins once it is whole.`;
  if (view.state === 'waiting')
    return `Waiting while the stream is on air or recording: ${plural(view.adding, 'file')} will join afterwards.`;
  if (view.adding > 0) return `Adding ${plural(view.adding, 'file')}…`;
  return 'What goes in the folder joins by itself.';
}

/**
 * A smart playlist's settings (Session 26c): the folder it follows, how that goes, and the one button
 * for the items whose files are gone (Pro Mode's: `simple` leaves it out).
 */
function SmartBar({ playlistId, simple }: { playlistId: string; simple: boolean }) {
  const view = useSmart((s) => s.views[playlistId]);
  if (!view) return null;
  return (
    <div
      data-testid="smart-bar"
      data-state={view.state}
      className="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1 border-b border-line px-3 py-1.5 text-xs"
    >
      {/* What it is, in a line (Session 56, the owner's item 4: "a smart playlist follows a folder on the computer"). */}
      <span className="text-muted">A smart playlist, following</span>
      <Truncate
        text={view.folder}
        className="min-w-24 max-w-full flex-1 font-medium"
        data-testid="smart-folder"
      />
      <span
        role="status"
        data-testid="smart-state"
        className={view.state === 'following' || view.state === 'waiting' ? 'text-muted' : 'text-warning-fg'}
      >
        {smartState(view)}
      </span>
      {view.missing > 0 && !simple && (
        <Button
          size="sm"
          icon={Trash2}
          data-testid="smart-remove-missing"
          title="Take out the items whose files are no longer in the folder"
          onClick={() => void removeMissingItems(playlistId)}
        >
          Remove the missing ({view.missing})
        </Button>
      )}
    </div>
  );
}

/** A line under an item that runs timer cues: what it does to which timers. */
function CuesLine({ cues }: { cues: readonly TimerCue[] }) {
  const timers = useEngine((s) => s.state?.timers);
  if (cues.length === 0) return null;
  const name = (id: string) => timers?.find((t) => t.id === id)?.name ?? 'a timer since removed';
  const verb = { start: 'starts', reset: 'resets', show: 'shows' } as const;
  return (
    <span className="flex items-center gap-1 truncate text-xs text-muted" data-testid="item-timer-cues">
      <Timer size={14} aria-hidden="true" className="shrink-0" />
      {cues.map((c) => `${verb[c.action]} “${name(c.timerId)}”`).join(', ')}
    </span>
  );
}

/**
 * After a move the keyboard stays where it was: on the item, or on its Up or Down (on the item once
 * that is off). Only when it was lost (the row moved, or the button went off): never taken back from
 * where the operator has gone since, even beside it (Tab from the item to Down). Put back as the list
 * is drawn in its new order, and looked at again a frame later (Sessions 31–36: put back only then, a
 * key pressed in between went nowhere). `still`: the list is not scrolled to it.
 */
function keepFocus(id: string, on: 'item' | 'up' | 'down', still = false): void {
  const row = document.querySelector(`[data-item-row="${CSS.escape(id)}"]`);
  const now = document.activeElement;
  const lost =
    now === null ||
    now === document.body ||
    (now instanceof HTMLButtonElement && now.disabled && (row?.contains(now) ?? false));
  if (!row || !lost) return;
  const button = on === 'item' ? null : row.querySelector<HTMLElement>(`[data-move="${on}"]:not(:disabled)`);
  (button ?? row.querySelector<HTMLElement>('[data-testid="playlist-item"]'))?.focus({
    preventScroll: still,
  });
}

/** How far down the window an item's row stands, while any of it is in sight in `list`. */
function topInSight(list: HTMLElement | null, id: string): number | undefined {
  const row = list?.querySelector(`[data-item-row="${CSS.escape(id)}"]`)?.getBoundingClientRect();
  const sight = list?.getBoundingClientRect();
  return row && sight && row.bottom > sight.top && row.top < sight.bottom ? row.top : undefined;
}

/** An item's slide rows, as the middle shows them. */
const slideRowsOf = (itemId: string) =>
  document.querySelector(`[data-item-row="${CSS.escape(itemId)}"] [data-testid="slide-rows"]`);

/**
 * After a slide's row moved from the keyboard (Part 4b): the keyboard on that row where it is now, in `itemId`'s slides
 * (its deck's, or the item it was made into), found by what it plays. Only while the keyboard is where `still` says it
 * was left, or lost as the list was drawn again: never taken from where the operator has gone since. The row it is on.
 */
function keepSlideFocus(
  itemId: string,
  row: SlideRowAt,
  still: (now: Element) => boolean,
): HTMLElement | null {
  const now = document.activeElement;
  if (now !== null && now !== document.body && !still(now)) return null;
  const there =
    slideRowsOf(itemId)?.querySelectorAll<HTMLElement>(
      `[data-testid="slide-thumb"][data-slide-id="${CSS.escape(row.slideId)}"]`,
    )[row.time] ?? null;
  if (there && there !== now) there.focus();
  return there;
}

/**
 * Make it an item of its own from the keyboard (Part 4b), under way: the keyboard on the new item's row (the item that
 * comes straight after the deck's) in the commit that draws it, as a move's is. A frame later lost it to the focus
 * keeper (ui/dialogs/focus-keeper.ts) when one of its looks two frames on was already half done as the deck's row went (Undo
 * clicked just before, on a busy Mac's slow frames): that look ran first in the same frame, gave the keyboard to the
 * playlist, and the row never had it (a28-fix-rows484, 12 Dec 2026). Kept here, not in a ref: the menu's choice is made
 * while the rows are drawn (react-hooks/refs).
 */
interface MadeFocus {
  /** The deck's item. */
  readonly from: string;
  /** The open playlist's items as the choice was made. */
  readonly before: ReadonlySet<string>;
  readonly row: SlideRowAt;
  readonly still: (now: Element) => boolean;
}
let madeFocus: MadeFocus | null = null;

function wantMadeFocus(want: MadeFocus): MadeFocus {
  madeFocus = want;
  return want;
}

/** Its split settled: no longer looked for (unless another has come since). */
function dropMadeFocus(want: MadeFocus): void {
  if (madeFocus === want) madeFocus = null;
}

/** In each commit of a new order (the open playlist's layout effect): the new item's row, once it is drawn. */
function keepMadeFocus(items: readonly PlaylistItemInfo[]): void {
  const made = madeFocus;
  if (!made) return;
  const from = items.findIndex((i) => i.id === made.from);
  const after = from < 0 ? undefined : items[from + 1];
  if (after && !made.before.has(after.id) && keepSlideFocus(after.id, made.row, made.still)) madeFocus = null;
}

/**
 * Up and Down on the chosen item, on a line under it so its name keeps its room: it moves a place,
 * as one Undo step, without dragging (Alt+↑ ↓ too: ⌥↑ ↓ on a Mac).
 */
function MoveButtons({
  platform,
  name,
  first,
  last,
  hidden,
  onMove,
  before = null,
}: {
  /** This computer, for the keys in the tooltips (moveTitle). */
  platform: string;
  name: string;
  first: boolean;
  last: boolean;
  /** While a drag is under way: hidden, keeping its room (drag.ts). */
  hidden: boolean;
  onMove: (step: -1 | 1, on: 'up' | 'down') => void;
  /** Before Up and Down on their line: a presentation's order (Session 55). */
  before?: ReactNode;
}) {
  // When these appeared: a click on them straight after is a double click's second, on the card they came
  // under (Session 54's review), and moves nothing.
  const shownAt = useRef(0);
  useLayoutEffect(() => {
    shownAt.current = performance.now();
  }, []);
  const press = (e: MouseEvent, step: -1 | 1, on: 'up' | 'down') => {
    if (meantPress(e.detail, shownAt.current, performance.now())) onMove(step, on);
  };
  return (
    <span
      role="group"
      aria-label={`Move “${name}”`}
      data-testid="playlist-item-moves"
      className={cx(
        'mt-1 mb-1 flex flex-wrap items-center justify-end gap-1 pr-1.5 pl-2.5',
        hidden && 'invisible',
      )}
    >
      {before}
      <Button
        size="sm"
        icon={ArrowUp}
        data-move="up"
        disabled={first}
        title={moveTitle(-1, platform)}
        onClick={(e) => {
          press(e, -1, 'up');
        }}
      >
        Up
      </Button>
      <Button
        size="sm"
        icon={ArrowDown}
        data-move="down"
        disabled={last}
        title={moveTitle(1, platform)}
        onClick={(e) => {
          press(e, 1, 'down');
        }}
      >
        Down
      </Button>
    </span>
  );
}

const orderValue = (order: ItemOrder) =>
  order.mode === 'arrangement' ? `a:${order.arrangementId}` : order.mode;

/**
 * The order a presentation's row plays it in (its arrangements: the slide grid's picker until Session 55), on the line
 * with Up and Down under the chosen row: the presentation's own, every slide, or one of its arrangements. This
 * playlist only. Part 4b: with this playlist's own order of its slides (its rows dragged), that too, chosen; another
 * choice sets it aside, with Undo.
 */
function OrderPicker({
  item,
  doc,
}: {
  item: Extract<PlaylistItemInfo, { kind: 'presentation' }>;
  doc: PresentationDoc;
}) {
  const ownSlides = item.order.mode === 'slides';
  if (doc.arrangements.length === 0 && !ownSlides) return null;
  const own = doc.arrangements.find((a) => a.id === doc.selectedArrangementId)?.name ?? 'all slides in order';
  // On one line with Up and Down (alpha.24, hdrwrap: in CI's 1024 × 645 Down had gone under it): its basis is 8rem, so
  // the line breaks only where it could not hold the label and a short list beside them; it takes the room left, and
  // its list (at most 13rem) gives way first.
  return (
    <Field label="Order" layout="inline" className="min-w-0 flex-[1_1_8rem]">
      <Select
        data-testid="arrangement"
        className="max-w-52 min-[1280px]:max-w-72"
        value={orderValue(item.order)}
        onChange={(e) => {
          const v = e.target.value;
          if (v === 'slides') return;
          void chooseItemOrder(
            item,
            v === 'presentation' || v === 'all'
              ? { mode: v }
              : { mode: 'arrangement', arrangementId: v.slice(2) },
          );
        }}
      >
        <option value="presentation">As the presentation plays ({own})</option>
        <option value="all">All slides in order</option>
        {doc.arrangements.map((a) => (
          <option key={a.id} value={`a:${a.id}`}>
            {a.name}
          </option>
        ))}
        {ownSlides && <option value="slides">This playlist’s own order</option>}
      </Select>
    </Field>
  );
}

/** A click from the keyboard (a jump to a row's number, Session 55): as Enter on it. */
const KEY_CLICK: CardClick = { metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, detail: 0 };

/** Under a presentation's name: why its slides are not there (still being read, or `waiting` to be drawn, unread, gone). */
function GroupNote({ row, waiting }: { row: Extract<MiddleRow, { kind: 'group' }>; waiting: boolean }) {
  if (row.folded) return null;
  // On the slide pictures' line, 70 px in (audit middle C4), as the slides it stands for will be.
  if (row.read === 'loading' || waiting)
    return (
      <p className="py-1 pl-[70px] text-xs text-muted">
        <WaitWords>Reading its slides…</WaitWords>
      </p>
    );
  if (row.read === 'unread')
    return (
      <p
        className="flex items-center gap-2 py-1 pl-[70px] text-xs text-warning-fg"
        data-testid="group-unread"
      >
        Drashti couldn’t read its slides.
        <Button size="sm" icon={RotateCcw} onClick={() => void readDocAgain(groupDocId(row.item))}>
          Try again
        </Button>
      </p>
    );
  return null;
}

/**
 * Add files…'s and From a Link…'s words in the open playlist's header, wherever its one row has room for them beside a
 * name (alpha.24, hdrwrap): From a Link…'s go first, then Add files…'s; each says its name to a screen reader and its
 * title on hover either way. The row's inside is at least 364 px (the narrowest middle, 400 px in a 1008- or 1024-wide
 * window, less the 24 its divider keeps and the row's own 12 at its start: alpha.28, the owner's "A" below), 360 in
 * Pro's arrangements, whose slot after the playlists keeps 4 px (option 2, 75cd460cf4).
 * Pro Mode: the icon 16, the name at its least 96 (6rem), View 28 (one icon since J1, 8 Dec 2026), Add files… about 95
 * (32 alone), From a Link… 113 (32), Find 28, the ? 20 (its compact room, its target still 24: 16 Dec 2026), ⋯ 28, × 28
 * and eight 6 px gaps: with both words about 500 px (from 35rem), with Add files…'s alone 419 (from 29.5rem), with
 * neither 356, 4 to spare at 360 (with the ?'s 24 it had none, playlist-head.spec.ts); each threshold leaves about a
 * tenth to spare. Simple Mode has no Find, ?, ⋯ or ×: Add files… always says its words, and its day playlist's name
 * (about 166 px at its longest, "Sabha, 30 Sept 2026") has 169 beside the icon, View, Add files… and From a Link…'s
 * icon at 364; From a Link… says its words from 29.5rem, where the name still has 196 beside them.
 */
const addFilesWords = (simple: boolean) => (simple ? undefined : 'hidden @[29.5rem]/playlist-head:inline');
const fromLinkWords = (simple: boolean) =>
  simple ? 'hidden @[29.5rem]/playlist-head:inline' : 'hidden @[35rem]/playlist-head:inline';

const NO_SLIDES: readonly SlideMiddleRow[] = [];

/** So long with no answer, and a row on its way says so: sooner, the words only came and went. */
const ADDING_SAID_MS = 700;

/** Rows added a moment ago, as they will be, till Main has them (rows/adding.ts): seen, and nothing to press. */
function AddingRows({ adding }: { adding: Adding }) {
  const [said, setSaid] = useState(false);
  useEffect(() => {
    const wait = setTimeout(() => {
      setSaid(true);
    }, ADDING_SAID_MS);
    return () => {
      clearTimeout(wait);
    };
  }, []);
  return adding.left.map((item) => (
    <li key={item.id} inert data-testid="adding-row">
      <div
        className={cx(
          rowClass({ selected: false, marked: false }),
          'flex min-h-11 items-center gap-2.5 py-1.5 pr-10 pl-2.5',
        )}
      >
        <span className="w-6 shrink-0" />
        <ItemPicture item={item} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{itemName(item)}</span>
          <span className="block text-xs text-muted">{said ? 'Adding…' : '\u00a0'}</span>
        </span>
      </div>
    </li>
  ));
}

interface PlaylistRowProps {
  listRef: RefObject<HTMLUListElement | null>;
  /**
   * Where the keyboard was before a move, put back in the same commit as the list's new order; and how far down the window
   * its row stood, if it was in sight.
   */
  focusFromRef: RefObject<{
    id: string;
    on: 'item' | 'up' | 'down';
    still?: boolean;
    top?: number | undefined;
  } | null>;
  /**
   * A slide's row moved from the keyboard (Alt+↑ ↓, Part 4b), while its moves are under way: the keyboard goes with it
   * in the same commit as each new order, so a key pressed straight after lands on the row that moved.
   */
  slideFocusRef: RefObject<{ itemId: string; row: SlideRowAt; on: Element } | null>;
  /** How many of those moves are under way: the keyboard stops following once the last has landed. */
  slideMovesRef: RefObject<number>;
  item: PlaylistItemInfo;
  /** Its place in the playlist, as it was drawn: another alone draws nothing again (sameRow). */
  index: number;
  /** Its row in the middle's rows (Session 55): its number, or its name row; and its slides' rows. */
  own: Extract<MiddleRow, { kind: 'item' | 'group' }> | null;
  slides: readonly SlideMiddleRow[];
  doc: PresentationDoc | undefined;
  /** Made anew in a new place (row-keys.ts): all its slides are drawn at once, as they were in the old one. */
  whole: boolean;
  /** Its slides are known, and their rows come in a turn of their own (docs-store.ts). */
  waiting: boolean;
  platform: string;
  openId: string;
  simple: boolean;
  isTemplate: boolean;
  isRepeat: boolean;
  marked: boolean;
  /** The chosen one: Up, Down and its order under it. */
  chosen: boolean;
  first: boolean;
  last: boolean;
  dragging: boolean;
  live: boolean;
  shown: boolean;
  /** Its last seconds' colours, while they run. */
  ending: string | false;
  arriving: boolean;
  line: 'before' | 'after' | undefined;
  filling: boolean;
  foundKey: string | null;
  /** Before which of its slides one dragged would land. */
  slideDrop: number | null;
  /** Which of its slides is up, and which Next puts up: null where none of them is. */
  isSlideLive: ((r: SlideMiddleRow) => boolean) | null;
  isSlideNext: ((r: SlideMiddleRow) => boolean) | null;
}

/** The same row wherever it now stands: its place and its number are written into it by the list (row-places.ts). */
function sameRow(was: PlaylistRowProps, now: PlaylistRowProps): boolean {
  return (Object.keys(now) as (keyof PlaylistRowProps)[]).every((k) => {
    if (was[k] === now[k] || k === 'index') return true;
    if (k === 'own') return was.own !== null && now.own !== null && sameRowAnywhere(was.own, now.own);
    return k === 'slides' && sameSlidesAnywhere(was.slides, now.slides);
  });
}

type DeckSlidesProps = Pick<
  PlaylistRowProps,
  | 'slideFocusRef'
  | 'slideMovesRef'
  | 'item'
  | 'slides'
  | 'doc'
  | 'whole'
  | 'platform'
  | 'openId'
  | 'simple'
  | 'isTemplate'
  | 'isRepeat'
  | 'foundKey'
  | 'slideDrop'
  | 'isSlideLive'
  | 'isSlideNext'
> & {
  /** What its slides' rows are called by. */
  name: string;
};

const sameDeck = (was: DeckSlidesProps, now: DeckSlidesProps): boolean =>
  (Object.keys(now) as (keyof DeckSlidesProps)[]).every(
    (k) => was[k] === now[k] || (k === 'slides' && sameSlidesAnywhere(was.slides, now.slides)),
  );

/**
 * A presentation's slides under its name, a row each. A part of its own, so a row moved, put in or taken out draws no
 * slide of the decks below it again: their numbers alone, which count on from `DeckNumbers` (alpha.31).
 */
const DeckSlides = memo(function DeckSlides({
  slideFocusRef,
  slideMovesRef,
  item,
  name,
  slides,
  doc,
  whole,
  platform,
  openId,
  simple,
  isTemplate,
  isRepeat,
  foundKey,
  slideDrop,
  isSlideLive,
  isSlideNext,
}: DeckSlidesProps) {
  // A long deck's rows a few at a time: its live one, and one Find is at, at once.
  const drawn = useRowsDrawn(
    item.id,
    slides.length,
    whole
      ? slides.length - 1
      : slides.findLastIndex((r) => r.key === foundKey || (isSlideLive?.(r) ?? false)),
  );
  // A presentation's slide rows move (Part 4b), by a drag or from the keyboard: not a passage's, nor a Repeat
  // Slides playlist's steps.
  const canMoveSlides =
    !isRepeat && item.kind === 'presentation' && item.presentationName !== null && doc !== undefined;
  /** The row at that place, by what it plays: it is found again though the list changes while it is dragged. */
  const rowNow = (position: number) =>
    item.kind === 'presentation' && doc ? slideRowAt(item, doc, position) : null;
  // Alt+↑ ↓ on a slide's row: a place within its deck, the keyboard going with the row in each new order.
  const moveSlideRow = (position: number, step: -1 | 1, pressed: Element) => {
    const to = rowNow(position);
    if (!to) return;
    slideFocusRef.current = { itemId: item.id, row: to, on: pressed };
    slideMovesRef.current += 1;
    void moveSlideBy(item.id, position, step).finally(() => {
      slideMovesRef.current -= 1;
      if (slideMovesRef.current === 0) slideFocusRef.current = null;
    });
  };
  // Make it an item of its own, from the row's menu: the keyboard goes with the row to the new item (the menu
  // gave it back to the row it was opened on, which now shows another slide, or is gone), in the commit that
  // draws the new item (madeFocus); a frame later still, should that commit not have had its row.
  const makeOwnItem = (position: number) => {
    const to = rowNow(position);
    if (!to) return;
    const row = { slideId: to.slideId, time: 0 };
    const still = (now: Element) => Boolean(slideRowsOf(item.id)?.contains(now));
    const want = wantMadeFocus({
      from: item.id,
      before: new Set(usePlaylists.getState().items.map((i) => i.id)),
      row,
      still,
    });
    void slideOutBelow(item.id, to).then((made) => {
      dropMadeFocus(want);
      if (made === null) return;
      requestAnimationFrame(() => {
        keepSlideFocus(made, row, still);
      });
    });
  };
  return (
    <ul
      // The slides' numbers in the cards' column, their pictures nested (audit middle M5): 35 px + 8 + 27,
      // their pictures start 70 px in, where a deck's reading note starts too (C4).
      className="space-y-[var(--room-gap,0.125rem)] pt-[var(--room-gap,0.125rem)] pb-1 [--drop-gap:var(--room-gap,2px)] [--slide-indent:27px]"
      data-testid="slide-rows"
      aria-label={`Slides of ${itemName(item)}`}
    >
      {slides.slice(0, drawn).map((r, i) => {
        const menu = fileMenuProps(
          () =>
            slideRowTarget(
              r,
              name,
              isRepeat ? null : openId,
              // Part 4b's keyboard move: what its drag out of the deck does (one of more than one slide).
              canMoveSlides && slides.length > 1
                ? [
                    slideOutEntry(() => {
                      makeOwnItem(r.at.position);
                    }),
                  ]
                : [],
            ),
          () => {
            if (!usePlaylists.getState().marked.includes(item.id))
              clickItem(item.id, { toggle: false, range: false });
          },
        );
        return (
          <SlideRow
            // Dragged within its deck, or out of it (Session 55, Part 4b): a presentation's, not a
            // passage's or a Repeat Slides playlist's step.
            onDragStart={
              canMoveSlides
                ? (e) => {
                    const row = rowNow(r.at.position);
                    if (row) startDrag(e, 'slide', [item.id, row.slideId, String(row.time)]);
                  }
                : undefined
            }
            dropLine={
              slideDrop === null
                ? null
                : slideDrop === r.at.position
                  ? 'before'
                  : slideDrop === slides.length && r.at.position === slides.length - 1
                    ? 'after'
                    : null
            }
            key={r.key}
            number={i + 1}
            label={r.label}
            line={r.line}
            at={r.at}
            firstOfRun={r.firstOfRun}
            live={isSlideLive?.(r) ?? false}
            next={isSlideNext?.(r) ?? false}
            found={foundKey === r.key}
            itemId={item.id}
            // A click on it goes live but in a template (C3, Session 58): pointed at, its clip loads ahead.
            pointAt={
              r.item && !isTemplate
                ? {
                    presentationId: r.presentationId,
                    slideIndex: r.at.position,
                    arrangementId: r.arrangementId,
                  }
                : undefined
            }
            onClick={(e) => {
              clickSlideRow(r, e, platform);
            }}
            onDoubleClick={
              // Edit slides by a double-click is Pro Mode's (Simple Mode's is in the row's menu, Session
              // 56: a volunteer's double-click never opens a window over the show).
              !simple && r.item && !isRepeat && item.kind === 'presentation' && item.presentationName !== null
                ? () => void openSlideEditor(r.presentationId, name, r.at.slide.id)
                : undefined
            }
            {...menu}
            keyShortcuts={canMoveSlides ? 'Alt+ArrowUp Alt+ArrowDown' : undefined}
            onKeyDown={(e) => {
              menu.onKeyDown(e);
              if (e.defaultPrevented || !canMoveSlides) return;
              const action = actionFor(e.nativeEvent, platform, LIBRARY_KEYMAP);
              if (action !== 'moveItemUp' && action !== 'moveItemDown') return;
              // Within its deck only: at its first or last row it stays put, and no item moves.
              e.preventDefault();
              moveSlideRow(r.at.position, action === 'moveItemUp' ? -1 : 1, e.currentTarget);
            }}
          />
        );
      })}
    </ul>
  );
}, sameDeck);

/**
 * One item of the open playlist: its card, and its slides' rows under it. Drawn again only when something it shows
 * changed: drawn in the list itself, every Next, every choice and every presentation read drew all of a sabha's rows
 * again (alpha.31: on an older Mac a playlist of 200 held the window for seconds as it opened).
 */
/**
 * Its card's name for the trash to centre on (and the scope that keeps it each row's own), only while the trash shows,
 * as RowDelete's CARD_UNDER_MOUSE has it: the browser gathered 2,000 such names at every change of the window, which
 * was over half of what laying it out cost (alpha.33).
 */
const NAMED_WITH_TRASH =
  'group-has-[>[data-testid=playlist-item]:hover]:[anchor-name:--item-row] group-has-[>span:hover]:[anchor-name:--item-row]';
const SCOPED_WITH_TRASH =
  'has-[>[data-testid=playlist-item]:hover]:[anchor-scope:--item-row] has-[>span:hover]:[anchor-scope:--item-row]';

/**
 * What of a row shows only with the mouse on it is made as the mouse comes: eleven of a row's 29 parts were its trash,
 * 22,000 in a playlist of 2,000 rows, made and taken away with it and never seen (alpha.33). `handRef`: the row tells it.
 */
function WithHand({
  handRef,
  always,
  children,
}: {
  handRef: RefObject<((on: boolean) => void) | null>;
  /** The chosen row's: a Tab stop. */
  always: boolean;
  children: () => ReactNode;
}) {
  const [on, setOn] = useState(false);
  useLayoutEffect(() => {
    // Not taken back: it goes with its row, and 2,000 rows closed had each to say so.
    handRef.current = setOn;
  }, [handRef]);
  return always || on ? children() : null;
}

const PlaylistRow = memo(function PlaylistRow({
  listRef,
  focusFromRef,
  slideFocusRef,
  slideMovesRef,
  item,
  index,
  own,
  slides,
  doc,
  whole,
  waiting,
  platform,
  openId,
  simple,
  isTemplate,
  isRepeat,
  marked,
  chosen,
  first,
  last,
  dragging,
  live,
  shown,
  ending,
  arriving,
  line,
  filling,
  foundKey,
  slideDrop,
  isSlideLive,
  isSlideNext,
}: PlaylistRowProps) {
  const itemFound = foundKey !== null && foundKey === own?.key;
  const group = own?.kind === 'group' ? own : null;
  const number = own?.kind === 'item' ? own.number : null;
  // One of its slides is up: its name row is marked up too, its edge and dot (folded, its slides are not there
  // to say it).
  const slideUp = isSlideLive !== null;
  // Made anew while it has the keyboard: the keyboard goes along to its new place, and the list is not scrolled.
  const self = useRef<HTMLLIElement>(null);
  const handRef = useRef<((on: boolean) => void) | null>(null);
  useLayoutEffect(() => {
    const li = self.current;
    return () => {
      if (li?.contains(document.activeElement))
        focusFromRef.current = { id: item.id, on: 'item', still: true };
    };
  }, [focusFromRef, item.id]);
  const menuProps = fileMenuProps(
    () => playlistRow(item, openId),
    () => {
      if (!usePlaylists.getState().marked.includes(item.id))
        clickItem(item.id, { toggle: false, range: false });
    },
  );
  const look =
    item.kind !== 'placeholder'
      ? ''
      : item.hint === null
        ? 'border-dashed border-line-strong!'
        : // Its name in the warning's words, on the warning's own wash: at 60% the wash let the middle show
          // through, and those words fell under 4.5:1 there in 242 of the 2,000 colour sets (2.94:1).
          'border-dashed border-warning/70! bg-warning-bg';
  const move = (step: -1 | 1, on: 'item' | 'up' | 'down') => {
    // Membership uses the new gate. Only this explicit old Up/Down action retains chipless feedback.
    focusFromRef.current = { id: item.id, on, top: topInSight(listRef.current, item.id) };
    void moveItemBy(item.id, step).then((moved) => {
      if (!moved) {
        focusFromRef.current = null;
      }
      if (moved || on === 'item')
        requestAnimationFrame(() => {
          if (moved && newMotionNow() === null) {
            const row = listRef.current?.querySelector<HTMLElement>(
              `[data-item-row="${CSS.escape(item.id)}"]`,
            );
            if (row) settleRow(row, true);
          }
          keepFocus(item.id, on);
        });
    });
  };
  return (
    <li
      ref={self}
      data-item-index={index}
      data-item-row={item.id}
      data-item-kind={item.kind}
      data-item-group={group ? 'true' : undefined}
      data-select-id={item.id}
      data-drop={line}
      className={cx('group relative rounded-md', chosen ? '[anchor-scope:--item-row]' : SCOPED_WITH_TRASH)}
      // In this very event: in a busy window the press that comes with the mouse is heard before anything else is drawn,
      // and it fell on the row under the trash still to come, which put it up in the hall instead of taking it out.
      onPointerEnter={() => {
        flushSync(() => handRef.current?.(true));
      }}
      onPointerLeave={() => handRef.current?.(false)}
      onKeyDown={(e) => {
        // A key a slide's row has used itself (Part 4b: Alt+↑ ↓ moves the row within its deck) moves no item.
        if (e.defaultPrevented) return;
        const action = actionFor(e.nativeEvent, platform, LIBRARY_KEYMAP);
        if (action !== 'moveItemUp' && action !== 'moveItemDown') return;
        e.preventDefault();
        const on = (e.target as HTMLElement).dataset['move'];
        move(action === 'moveItemUp' ? -1 : 1, on === 'up' || on === 'down' ? on : 'item');
      }}
    >
      {/* The arrival belongs to an inert edge, never the row or its show button. */}
      {arriving && (
        <ul aria-hidden="true" className="pointer-events-none absolute inset-0">
          <li
            data-lively="arrive"
            style={{ '--i': index } as CSSProperties}
            className="absolute inset-0 rounded-md border border-line-strong"
          />
        </ul>
      )}
      <button
        type="button"
        draggable
        data-testid="playlist-item"
        // One click puts it up (Session 55): a show control, which never fades.
        data-show-control
        data-puts-up={group || item.kind === 'header' || item.kind === 'placeholder' ? undefined : ''}
        data-kind={item.kind}
        data-item-id={item.id}
        data-marked={marked ? 'true' : undefined}
        data-found={itemFound ? 'true' : undefined}
        data-live={live ? 'true' : undefined}
        data-last-seconds={ending ? 'true' : undefined}
        data-row-number={number ?? undefined}
        aria-pressed={marked}
        aria-expanded={group ? !group.folded : undefined}
        aria-current={shown ? 'true' : undefined}
        aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
        aria-label={
          item.kind !== 'placeholder'
            ? undefined
            : item.hint === null
              ? `Slot: ${item.label}${item.category ? ` (${slotCategoryName(item.category)})` : ''}. Press to choose what goes here.`
              : `Not found: ${item.label}. Drag a presentation here to replace it.`
        }
        onClick={(e) => {
          // One click puts any row up (Session 55: a picture, a video, a sound, a video input), Enter
          // too; a presentation's name folds its slides; with Cmd/Ctrl or Shift it only marks.
          clickCard(item, e, platform);
        }}
        onDoubleClick={() => {
          // Simple Mode renames no header (it names a part of the playlist, not a file).
          if (item.kind === 'header' && !simple) startRenaming(item.id);
        }}
        {...menuProps}
        onKeyDown={(e) => {
          menuProps.onKeyDown(e);
          if (e.defaultPrevented || !isRemoveKey(e, platform)) return;
          e.preventDefault();
          if (!usePlaylists.getState().marked.includes(item.id))
            clickItem(item.id, { toggle: false, range: false });
          requestRemoveMarkedItems();
        }}
        onDragStart={(e) => {
          const ours = usePlaylists.getState().marked.includes(item.id);
          startDrag(e, 'items', ours ? markedItems().map((i) => i.id) : [item.id]);
          // Chosen once the drag is over: choosing it now would move Up and Down (and the
          // rows) under the pointer as the drag starts.
          if (!ours)
            afterDrag(() => {
              clickItem(item.id, { toggle: false, range: false });
            });
        }}
        className={cx(
          rowClass({ selected: shown, marked, dropTarget: filling }),
          // Relative: a row that is up has its red edge at its start (ItemBody).
          'relative pr-10 pl-2.5',
          chosen ? '[anchor-name:--item-row]' : NAMED_WITH_TRASH,
          item.kind === 'header' ? 'min-h-8 pt-2 pb-1' : 'min-h-11 py-1.5',
          look,
          // Kesar, never the focus ring's accent (audit middle M8), on the hover fill White's family can see (M2).
          itemFound && !live && 'border-warning! bg-(--state-hover,var(--color-panel-2))',
          ending,
        )}
      >
        <ItemBody item={item} live={live || slideUp} number={number} fold={group ? group.folded : null} />
      </button>

      {/* Simple Mode moves rows by dragging (and Alt+↑ ↓): no Up, Down or order under the chosen one. */}
      {chosen && !simple && (
        <MoveButtons
          platform={platform}
          name={itemName(item)}
          first={first}
          last={last}
          hidden={dragging}
          onMove={move}
          before={item.kind === 'presentation' && doc ? <OrderPicker item={item} doc={doc} /> : null}
        />
      )}
      {/* Out of the playlist (the library keeps it), as Delete does on the item; Undo puts it back
          (Session 26a); asked first when it is up (Session 55). A video's row in Pro Mode takes the video
          out of the Library too where nothing else uses it, and says so (the owner's review, 8 Dec 2026,
          item 5: row-removal.ts). Last in the Tab order, after Up and Down. */}
      {/* Simple Mode's Delete is the right-click menu's (Session 55, Part 18): no trash button. */}
      {!simple && (
        <WithHand handRef={handRef} always={chosen}>
          {() => (
            <RowDelete
              label={`Remove “${itemName(item)}” from the playlist${isVideoRow(item) && videoRowLeavesLibrary(openId) ? ' and the Library' : ''}`}
              chosen={chosen}
              // Shown with its own card under the mouse, never with its deck's slides (audit middle J2).
              shownWith={CARD_UNDER_MOUSE}
              // On the row's middle in the list (alpha.27, ui-centre11): at 8 px from its top it sat on the name's
              // line, 7.5 px above the live dot, the number and the picture in a two- or three-line row. The grid's
              // and the cards' keep it in their corner, in the grid on the number's line, clear of the picture under it.
              className={cx(
                'absolute right-1.5',
                item.kind === 'header'
                  ? 'top-0.5'
                  : 'top-2 [[data-playlist-layout=grid]_&]:top-1 [[data-playlist-layout=list]_&]:top-[anchor(--item-row_center)] [[data-playlist-layout=list]_&]:-translate-y-1/2',
              )}
              onDelete={() => {
                if (!usePlaylists.getState().marked.includes(item.id))
                  clickItem(item.id, { toggle: false, range: false });
                requestRemoveMarkedItems();
              }}
            />
          )}
        </WithHand>
      )}
      {/* Its slides, a row each, under its name (Session 55); folded, none shows (each keeps its number). */}
      {group && <GroupNote row={group} waiting={waiting} />}
      {group && !group.folded && slides.length > 0 && (
        <DeckNumbers id={item.id} before={(slides[0]?.number ?? 1) - 1}>
          <DeckSlides
            slideFocusRef={slideFocusRef}
            slideMovesRef={slideMovesRef}
            item={item}
            name={groupName(group.item, doc ?? null)}
            slides={slides}
            doc={doc}
            whole={whole}
            platform={platform}
            openId={openId}
            simple={simple}
            isTemplate={isTemplate}
            isRepeat={isRepeat}
            foundKey={foundKey}
            slideDrop={slideDrop}
            isSlideLive={isSlideLive}
            isSlideNext={isSlideNext}
          />
        </DeckNumbers>
      )}
    </li>
  );
}, sameRow);

function PlaylistItems({ platform, openId, simple }: { platform: string; openId: string; simple: boolean }) {
  const [crossfadeOpen, setCrossfadeOpen] = useState(false);
  // Add a video… (the owner's review, 8 Dec 2026, item 6): the playlist it was asked for, captured.
  const [addVideoFor, setAddVideoFor] = useState<string | null>(null);
  const layout = usePlaylistLayout(openId);
  const node = usePlaylists(
    (s) => s.tree.find((n) => n.id === openId) ?? s.templates.find((n) => n.id === openId),
  );
  const isTemplate = usePlaylists(templateOpen);
  // Slots and templates only with View › Show Books, Templates and Kirtan Details (Session 26a).
  const extras = useExtras((s) => s.on);
  const items = usePlaylists((s) => s.items);
  const itemsUnread = usePlaylists((s) => s.unread.itemsOf === openId);
  const opening = usePlaylists((s) => s.opening === true);
  const arriving = useLivelyArrival(openId);
  const listRef = useRef<HTMLUListElement>(null);
  const focusFrom: PlaylistRowProps['focusFromRef'] = useRef(null);
  const slideFocus: PlaylistRowProps['slideFocusRef'] = useRef(null);
  const slideMoves = useRef(0);
  useLayoutEffect(() => {
    const keep = focusFrom.current;
    focusFrom.current = null;
    if (keep) keepFocus(keep.id, keep.on, keep.still ?? keep.top !== undefined);
    // The row stays where the operator had it and the list goes by under it. Left to the browser, its own hold on a row of
    // its choice came on top of the keyboard's way back, and a list of 300 went three rows too far (alpha.32).
    const row = keep && document.querySelector(`[data-item-row="${CSS.escape(keep.id)}"]`);
    if (row && keep.top !== undefined)
      listRef.current?.scrollBy({ top: row.getBoundingClientRect().top - keep.top, behavior: 'instant' });
    const slide = slideFocus.current;
    if (slide) slide.on = keepSlideFocus(slide.itemId, slide.row, (now) => now === slide.on) ?? slide.on;
    keepMadeFocus(items);
  }, [items]);
  const marked = usePlaylists((s) => s.marked);
  const anchorId = usePlaylists((s) => s.anchorId);
  // Made from a folder (Session 44): the folder shown has its own items here, its folders in the bottom left (in Simple
  // Mode too since Session 56, which has Pro Mode's left column).
  const byFolder = usePlaylists(showsFolders);
  const folder = usePlaylists((s) => s.folder);
  const view = useMemo(() => playlistFolders(items), [items]);
  const shownFolder = byFolder && hasFolder(view, folder) ? folder : '';
  const rows = useMemo(
    () =>
      items.flatMap((item, index) =>
        !byFolder || (item.kind !== 'header' && view.folderOf.get(item.id) === shownFolder)
          ? [{ item, index }]
          : [],
      ),
    [items, byFolder, view, shownFolder],
  );
  const onTheirWay = useComing(openId, byFolder ? shownFolder : null);
  const rowIds = useMemo(() => rows.map((r) => r.item.id), [rows]);
  const adding = usePlaylists((s) => s.adding);
  /** Those that come after this row: null, before all; the others stand at the end. */
  const addingUnder = (under: string | null) =>
    adding.filter((a) => a.under === under).map((a) => <AddingRows key={a.key} adding={a} />);
  const addingLast = adding.filter(
    (a) => a.under === undefined || (a.under !== null && !rowIds.includes(a.under)),
  );
  useListMotion(listRef, rowIds, `${openId}:${shownFolder}`, 'data-item-row');
  useCascade31(listRef, `${openId}:${shownFolder}`);
  useFarRows(listRef, `${layout.layout} ${String(layout.width)}`, 'data-item-row');
  const end: DropSpot = useMemo(() => {
    if (!byFolder) return { at: items.length };
    const at = folderEnd(items, view, shownFolder);
    return 'at' in at ? { at: at.at } : { at: at.headerAt, header: shownFolder };
  }, [items, byFolder, view, shownFolder]);
  const dragging = useDragging((s) => s.on);
  // Many chosen at once (Session 44): a box dragged from an empty place in the list, Cmd-A, Shift and Cmd.
  const boxBase = useRef<string[]>([]);
  // The chosen bar's room held while a box is dragged, so the list never moves under it (ui/panels/steady-room.tsx).
  const [barRoom, barHeight, holdBar] = useSteadyRoom();
  const box = useBoxSelect({
    list: listRef,
    hits: (b) => (listRef.current ? rowsTouching(listRef.current, b) : []),
    begin: () => {
      boxBase.current = usePlaylists.getState().marked;
      holdBar();
    },
    onBox: (ids, adding) => {
      const chosen = boxChoice(boxBase.current, ids, adding);
      usePlaylists.setState({ marked: chosen, anchorId: chosen[0] ?? null });
    },
    onClear: () => {
      usePlaylists.setState({ marked: [], anchorId: null });
    },
  });
  const renaming = usePlaylists((s) => s.renaming);
  const renameIn = usePlaylists((s) => s.renameIn);
  const [spot, setSpot] = useState<DropSpot | null>(null);
  const [slideSpot, setSlideSpot] = useState<SlideSpot | null>(null);
  // The cards' pictures: each presentation's first slide.
  const presentationIds = items.flatMap((i) => (i.kind === 'presentation' ? [i.presentationId] : []));
  const wanted = presentationIds.join(' ');
  useEffect(() => {
    wantSlides(wanted === '' ? [] : wanted.split(' '));
  }, [wanted]);
  // What is this? (Sessions 31–36): its ? in the playlist's header row, its words under it; its room held while Help is
  // off (alpha.24, middlehelp), so Help coming or going moves none of the header's buttons. The compact room, 20 px, its
  // target still 24 (as the Sabha flow's): in Pro at 1024 × 645 with a side column at its most the row keeps 4 px to
  // spare, its name the 100 px it had before option 2's 4 px after the playlists (the lead's ruling of 16 Dec 2026).
  const help = useWhatIsThis('playlist', { keepRoom: true, compact: true });
  const markedSet = new Set(marked);
  // The rows (Session 55): each presentation's slides under its name, read as the playlist shows them; a Repeat Slides
  // playlist's steps from its own slides.
  const isRepeat = node?.kind === 'repeat';
  const repeatId = repeatPresentationId(openId);
  const docs = useDocs((s) => s.docs);
  const coming = useDocs((s) => s.coming);
  useWantDocs(
    isRepeat
      ? [repeatId]
      : items.flatMap((i) =>
          i.kind === 'presentation' && i.presentationName !== null
            ? [i.presentationId]
            : i.kind === 'shastra' && !i.missing
              ? [i.passageId]
              : [],
        ),
  );
  const foldedIds = useFolded((s) => s.folded);
  const middle = useMemo(() => {
    const folded = new Set(foldedIds);
    if (isRepeat) return repeatRows(items, docs[repeatId], folded);
    return playlistRows(items, new Map(Object.entries(docs)), folded);
  }, [items, docs, foldedIds, isRepeat, repeatId]);
  const findRows = useCallback(
    () =>
      middle.map((row) => ({
        key: row.key,
        itemId: row.item?.id ?? '',
        slide: row.kind === 'slide',
        words:
          row.kind === 'slide'
            ? [
                row.label,
                row.item && 'fileName' in row.item ? row.item.fileName : '',
                ...row.at.slide.slide.elements.flatMap((e) => (e.kind === 'text' ? [e.text] : [])),
              ].join(' ')
            : [
                row.item.label,
                'fileName' in row.item ? row.item.fileName : '',
                row.item.kind === 'presentation'
                  ? row.item.presentationName
                  : row.item.kind === 'media'
                    ? row.item.mediaName
                    : '',
              ].join(' '),
      })),
    [middle],
  );
  const find = useRowFind(findRows);
  const found = find.found;
  useEffect(() => {
    if (!found) return;
    if (byFolder) {
      const targetFolder = view.folderOf.get(found.itemId) ?? '';
      if (targetFolder !== shownFolder) usePlaylists.setState({ folder: targetFolder });
    }
    if (found.slide) unfold(found.itemId);
    else
      listRef.current
        ?.querySelector<HTMLElement>(
          `[data-item-row="${CSS.escape(found.itemId)}"] [data-testid="playlist-item"]`,
        )
        ?.scrollIntoView({ block: 'center' });
  }, [found, byFolder, view, shownFolder]);
  const setPlayOptions = async (option: 'shuffle' | 'repeatAll') => {
    try {
      const result = await changePlaylistPlayOption(openId, option);
      if (!result.ok) useNotice.setState({ text: result.message });
    } catch {
      useNotice.setState({ text: 'The playlist playback choice could not be kept: try it again.' });
    }
  };
  /** Each item's row (its number, or its name row) and its slides' rows. */
  const byItem = useMemo(() => {
    const out = new Map<
      string,
      {
        row: Extract<MiddleRow, { kind: 'item' | 'group' }> | null;
        slides: Extract<MiddleRow, { kind: 'slide' }>[];
      }
    >();
    for (const r of middle) {
      const id = r.item?.id;
      if (id === undefined) continue;
      const at = out.get(id) ?? { row: null, slides: [] };
      if (r.kind === 'slide') at.slides.push(r);
      else at.row = r;
      out.set(id, at);
    }
    return out;
  }, [middle]);
  // A row brought far up is made anew there, and no other is taken out of the page and put in again.
  const timesAnew = useRowTimes(rowIds, (id) => {
    const own = byItem.get(id);
    return own?.row?.kind === 'group' && !own.row.folded ? 1 + own.slides.length : 1;
  });
  // Jump by number (Session 55): every numbered row puts itself up as a click on it does.
  useEffect(() => {
    setJumpRows(
      middle.flatMap((r) =>
        r.kind === 'slide'
          ? [
              {
                number: r.number,
                go: () => clickSlideRow(r, KEY_CLICK, platform),
                // Said as its number is typed (C3, Session 58), as its row says it when pointed at.
                ...(r.item && !isTemplate
                  ? {
                      pointAt: {
                        presentationId: r.presentationId,
                        slideIndex: r.at.position,
                        arrangementId: r.arrangementId,
                      },
                    }
                  : {}),
              },
            ]
          : r.kind === 'item' && r.number !== null
            ? [{ number: r.number, go: () => clickCard(r.item, KEY_CLICK, platform) }]
            : [],
      ),
    );
    return () => {
      setJumpRows([]);
    };
  }, [middle, platform, isTemplate]);
  // The slide on the screens, to mark its row LIVE: which presentation, which slide, from which item, in which order.
  const liveSlide = useEngine((s) => {
    const st = s.state;
    const shown = st?.layers.slide;
    if (!st || !shown || shown.timer) return null;
    return `${shown.presentationId}|${shown.slide.id}|${st.live.playlist?.itemId ?? ''}|${String(st.live.arrangementId)}|${st.live.goneAt === undefined ? String(st.live.slideIndex) : 'gone'}`;
  });
  const isSlideLive = useCallback(
    (r: Extract<MiddleRow, { kind: 'slide' }>): boolean => {
      if (liveSlide === null) return false;
      const [presentationId, slideId, itemId, arrangementId, slideIndex] = liveSlide.split('|');
      if (presentationId !== r.presentationId) return false;
      // A Repeat Slides playlist's step, by its slide.
      if (isRepeat) return slideId === r.at.slide.id;
      // Played from this row's item: by its place in the order it plays.
      if (itemId === r.item?.id)
        return arrangementId === String(r.arrangementId)
          ? slideIndex === String(r.at.position)
          : slideId === r.at.slide.id;
      // Played from the library (no item): by the slide itself.
      return itemId === '' && slideId === r.at.slide.id;
    },
    [liveSlide, isRepeat],
  );
  // The slide Next puts up, to mark its row NEXT (alpha.28, P12 Signature 3), read as a string as LIVE's is.
  const nextSlide = useNextRowKey31();
  const isSlideNext = useMemo(() => {
    const at = fromNextKey(nextSlide);
    return (r: Extract<MiddleRow, { kind: 'slide' }>): boolean =>
      isNextRow(at, {
        presentationId: r.presentationId,
        itemId: r.item?.id ?? null,
        arrangementId: r.arrangementId,
        position: r.at.position,
        slideId: r.at.slide.id,
        repeat: isRepeat,
      });
  }, [nextSlide, isRepeat]);
  // The item on the screens now: the playlist's place, while something of it is up (not after Clear all).
  const liveItem = useEngine((s) => {
    const st = s.state;
    // A Repeat Slides playlist's step on the screens (Session 26d): its slide is named by its item.
    const step = st?.layers.slide?.presentationId === `repeat:${openId}` ? st.layers.slide : null;
    if (step) return step.slide.id.split('/')[0] ?? null;
    if (st?.live.playlist?.playlistId !== openId) return null;
    const up = st.layers.slide !== null || st.layers.background !== null || st.layers.audio !== null;
    return up ? st.live.playlist.itemId : null;
  });
  const shownItem = useLibrary((s) => (s.item?.playlistId === openId ? s.item.id : null));
  // A long playlist's rows a few at a time: the one on the screens, the one shown and the one Find is at, at once.
  const drawn = useRowsDrawn(
    `${openId}:${shownFolder}`,
    rows.length,
    rows.findLastIndex(
      ({ item }) => item.id === liveItem || item.id === shownItem || item.id === found?.itemId,
    ),
    // In the list, with its slides' rows under it: thirty open presentations were many screenfuls at once.
    layout.layout === 'grid'
      ? undefined
      : (at) => 1 + Math.min(AT_ONCE, byItem.get(rows[at]?.item.id ?? '')?.slides.length ?? 0),
  );
  const rowsNow = useMemo(() => rows.slice(0, drawn), [rows, drawn]);
  const places = useMemo(
    () =>
      rows.map(({ item, index }) => {
        const own = byItem.get(item.id);
        const first = own?.slides[0]?.number;
        return {
          ...{ id: item.id, index, number: own?.row?.kind === 'item' ? own.row.number : null },
          ...(first === undefined ? {} : { before: first - 1 }),
        };
      }),
    [rows, byItem],
  );
  useRowPlaces(listRef, places, rowsNow);
  // A download from a link, just in (Session 54): its card brought into view, never given the keyboard.
  useLandedInView(listRef, rowsNow);
  // A video's last 10 seconds (Session 55, Part 6, E): its row turns amber.
  const endingItem = useLastSecondsRow();

  const spotFor = (e: DragEvent): DropSpot => {
    const row = (e.target as HTMLElement).closest<HTMLElement>('[data-item-index]');
    if (!row) return end;
    // By its item, never by the place written on it, which may still be on its way (row-places.ts).
    const id = row.dataset['itemRow'];
    const index = id === undefined ? Number(row.dataset['itemIndex']) : items.findIndex((i) => i.id === id);
    // On a presentation's name (Session 55: its slides are rows under it), its halves are the name's own; on its
    // slides, the whole row's.
    const name = (e.target as HTMLElement).closest<HTMLElement>('[data-testid="playlist-item"]');
    const box = (name && row.contains(name) ? name : row).getBoundingClientRect();
    const across =
      layout.layout === 'grid' && row.dataset['itemGroup'] !== 'true' && row.dataset['itemKind'] !== 'header';
    const part = across
      ? (e.clientX - box.left) / Math.max(1, box.width)
      : (e.clientY - box.top) / Math.max(1, box.height);
    const item = items[index];
    const kind = dragKind(e);
    // A presentation or a passage dropped on the middle of a slot (or a placeholder) fills it.
    if (
      (kind === 'presentations' || kind === 'passages') &&
      item?.kind === 'placeholder' &&
      part > 0.2 &&
      part < 0.8
    )
      return { fill: item.id };
    return { at: part < 0.5 ? index : index + 1 };
  };
  const sameSpot = (a: DropSpot | null, b: DropSpot) =>
    a !== null && ('at' in a && 'at' in b ? a.at === b.at : 'fill' in a && 'fill' in b && a.fill === b.fill);
  /**
   * A slide's row over its own deck (Session 55, Part 4b): before which of its rows it lands (by their halves; past
   * the last, after it), or, on the lower half of the deck's name, first. Null anywhere else: dropped there, it becomes
   * an item of its own.
   */
  const slideSpotFor = (e: DragEvent): SlideSpot | null => {
    const dragged = draggedSlide();
    if (!dragged) return null;
    const target = e.target as HTMLElement;
    if (target.closest<HTMLElement>('[data-item-row]')?.dataset['itemRow'] !== dragged.itemId) return null;
    const list = target.closest<HTMLElement>('[data-testid="slide-rows"]');
    if (list) {
      const rowsHere = [...list.querySelectorAll<HTMLElement>('[data-testid="slide-thumb"]')];
      if (layout.layout === 'grid')
        return {
          itemId: dragged.itemId,
          before: gridInsertionIndex(
            rowsHere.map((row) => row.getBoundingClientRect()),
            e.clientX,
            e.clientY,
          ),
        };
      const at = rowsHere.findIndex((r) => {
        const b = r.getBoundingClientRect();
        return e.clientY < b.top + b.height / 2;
      });
      return { itemId: dragged.itemId, before: at < 0 ? rowsHere.length : at };
    }
    const name = target.closest<HTMLElement>('[data-testid="playlist-item"]');
    if (!name) return null;
    const box = name.getBoundingClientRect();
    return (e.clientY - box.top) / Math.max(1, box.height) >= 0.5
      ? { itemId: dragged.itemId, before: 0 }
      : null;
  };

  const onDragOver = (e: DragEvent) => {
    const kind = dragKind(e);
    if (!kind && !hasFiles(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = kind === 'items' || kind === 'slide' ? 'move' : 'copy';
    const within = kind === 'slide' ? slideSpotFor(e) : null;
    if (!sameSlideSpot(slideSpot, within)) setSlideSpot(within);
    if (within) {
      if (spot !== null) setSpot(null);
      return;
    }
    const next = spotFor(e);
    if (!sameSpot(spot, next)) setSpot(next);
  };
  const onDrop = (e: DragEvent) => {
    const kind = dragKind(e);
    // Files from the Finder or Explorer: imported as anywhere, then added where they landed, in the
    // order dropped (Session 26a). The window's own drop, which only imports, never sees them. A folder (Session 56,
    // item 5): a smart playlist following it, at once, opened here.
    if (!kind && hasFiles(e)) {
      e.preventDefault();
      e.stopPropagation();
      const where = spotFor(e);
      setSpot(null);
      const at = 'at' in where ? where.at : items.findIndex((i) => i.id === where.fill);
      const header = 'at' in where ? (where.header ?? null) : null;
      void dropFolders(droppedPaths(e), (files) => importIntoPlaylist(openId, at, files, header));
      return;
    }
    if (!kind) return;
    e.preventDefault();
    const where = spotFor(e);
    setSpot(null);
    // A slide's row (Session 55, Part 4b): within its deck, a new place there; elsewhere, an item of its own.
    if (kind === 'slide') {
      const within = slideSpotFor(e);
      setSlideSpot(null);
      const [itemId, slideId, time] = droppedIds(e, 'slide');
      if (itemId === undefined || slideId === undefined) return;
      const row = { slideId, time: Number(time) };
      if (within) void moveSlide(itemId, row, within.before);
      else if ('at' in where) void slideOut(itemId, row, where.at);
      return;
    }
    if (kind === 'items') {
      if ('at' in where) void moveItems(droppedIds(e, 'items'), where.at);
      return;
    }
    if ('fill' in where)
      void fillPlaceholder(where.fill, droppedIds(e, kind === 'passages' ? 'passages' : 'presentations'));
    else
      void addFromLibrary(
        openId,
        where.at,
        where.header === undefined
          ? droppedItems(e)
          : [{ kind: 'header', label: where.header }, ...droppedItems(e)],
      );
  };

  const lineAt = spot && 'at' in spot ? spot.at : null;
  return (
    // Drops land anywhere on it (Session 26a): on an item where it falls, elsewhere (its header, the space
    // below its items) at the end.
    <section
      aria-label={`Playlist: ${node?.name ?? ''}`}
      data-testid="open-playlist"
      data-playlist-layout={layout.layout}
      style={layout.style}
      className="flex min-h-0 flex-1 flex-col"
      {...dragsOver(onDragOver)}
      onDragLeave={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
        setSpot(null);
        setSlideSpot(null);
      }}
      onDrop={onDrop}
    >
      {crossfadeOpen && (
        <PlaylistCrossfadeDialog
          playlistId={openId}
          initialMs={node?.playback?.crossfadeMs ?? 0}
          onClose={() => setCrossfadeOpen(false)}
        />
      )}
      {addVideoFor !== null && (
        <AddVideoDialog
          playlistId={addVideoFor}
          onClose={() => {
            setAddVideoFor(null);
          }}
        />
      )}
      {/* One row (alpha.24, hdrwrap): in CI's 1024 × 645 it had wrapped, Add files… alone on a first row. Its name gives
          way down to 5rem in Pro (6rem in Simple); From a Link…, then Add files…, show their icons alone where the row has no room for their
          words beside a name of that width (fromLinkWords, addFilesWords), named and titled either way. View is one
          icon with its menu (J1): the earlier list and slider had wrapped it again. No right padding of its own (the
          owner’s “A: trim the header’s right padding (Recommended)”, 11 Dec 2026): the 24 px the middle keeps before its
          divider end the row, its last button 24 px off the line, so a day's name at its widest is whole in Simple Mode
          at 1024 × 645. */}
      <div
        className="@container/playlist-head flex shrink-0 flex-wrap items-center gap-1.5 border-b border-line py-2 pl-3"
        data-strip=""
      >
        {node?.kind === 'smart' ? (
          <FolderSync size={16} aria-hidden="true" className="shrink-0 text-muted" />
        ) : node?.kind === 'repeat' ? (
          <Repeat2 size={16} aria-hidden="true" className="shrink-0 text-muted" />
        ) : (
          <ListMusic size={16} aria-hidden="true" className="shrink-0 text-muted" />
        )}
        {renaming === openId && renameIn === 'centre' ? (
          <span className={cx('flex-1', simple ? 'min-w-24' : 'min-w-20')}>
            <RenameField
              value={node?.name ?? ''}
              label="Playlist name"
              onDone={(name) => {
                if (name === null) stopRenaming();
                else void renameNode(openId, name);
              }}
            />
          </span>
        ) : (
          <h2
            className={cx(
              'flex-1 font-display text-base font-bold',
              simple ? 'min-w-24 [overflow-wrap:anywhere]' : 'min-w-20 truncate',
            )}
            data-testid="playlist-title"
            // Simple Mode renames playlists too since Session 56 (its left column has them).
            title={`${node?.name ?? ''} (double-click to rename)`}
            onDoubleClick={() => {
              startRenaming(openId, 'centre');
            }}
          >
            {node?.name ?? ''}
          </h2>
        )}
        {/* The ?'s room beside the name, where the row is empty anyway: between Find and the menu it was a hole. */}
        {help.button}
        <PlaylistLayoutPicker view={layout} />
        {!isTemplate && (
          <>
            <Button
              size="sm"
              icon={FilePlus}
              data-testid="playlist-add-files"
              // Each title begins with its name, as it may show its icon alone (middlehelp; the top bar's rule).
              title="Add files…: import files and add them at the end of this playlist"
              aria-label="Add files…"
              onClick={() => void addFilesTo(openId)}
            >
              <span className={addFilesWords(simple)}>Add files…</span>
            </Button>
            <Button
              size="sm"
              icon={Link2}
              data-testid="playlist-from-link"
              title="From a Link…: download from a link and add it at the end of this playlist"
              aria-label="From a Link…"
              onClick={openLinkDialog}
            >
              <span className={fromLinkWords(simple)}>From a Link…</span>
            </Button>
          </>
        )}
        {!simple && <PlaylistFind label="Find in playlist" countTestId="playlist-find-count" find={find} />}
        {/* Simple Mode (Session 55, Part 18): no menu of the playlist's own (its Rename and Delete are on the left since
            Session 56, beside the other playlists), and no Close. */}
        {!simple && (
          <MenuButton
            label="Playlist"
            title="Playlist actions"
            icon={MoreHorizontal}
            entries={[
              { label: 'Add a header', icon: ListPlus, onSelect: () => void addHeader() },
              ...(extras
                ? [
                    {
                      label: 'Add a slot…',
                      icon: SquareDashed,
                      onSelect: () => {
                        usePlaylists.setState({ addingSlot: true });
                      },
                    },
                  ]
                : []),
              ...(!isTemplate && !isRepeat
                ? [
                    {
                      ...menuGroup(
                        'How it plays',
                        Repeat,
                        [
                          {
                            label: 'Shuffle',
                            checked: node?.playback?.shuffle ?? false,
                            onSelect: () => void setPlayOptions('shuffle'),
                          },
                          {
                            label: 'Repeat all',
                            checked: node?.playback?.repeatAll ?? false,
                            onSelect: () => void setPlayOptions('repeatAll'),
                          },
                          { label: 'Crossfade…', icon: Blend, onSelect: () => setCrossfadeOpen(true) },
                        ],
                        node?.playback?.shuffle
                          ? 'Shuffle'
                          : node?.playback?.repeatAll
                            ? 'Repeat all'
                            : undefined,
                      ),
                      separatorBefore: true,
                    },
                  ]
                : []),
              ...(!isTemplate
                ? [
                    // Its running order (alpha.22): plain lines for the team's group chat, or on paper (refused while
                    // the show is live, saying so: the main process decides).
                    menuGroup('Running order', ListOrdered, [
                      {
                        label: 'Copy running order',
                        icon: Copy,
                        onSelect: () => void copyRunningOrder(openId),
                      },
                      {
                        label: 'Print running order…',
                        icon: Printer,
                        onSelect: () => void printRunningOrder(openId, 'print'),
                      },
                      {
                        label: 'Save running order as PDF…',
                        icon: FileText,
                        onSelect: () => void printRunningOrder(openId, 'pdf'),
                      },
                      {
                        label: 'Export as M3U…',
                        icon: Upload,
                        onSelect: () => void exportPlaylistFile(openId),
                      },
                    ]),
                  ]
                : []),
              ...(isTemplate
                ? [
                    {
                      label: 'New playlist from this',
                      icon: ListPlus,
                      separatorBefore: true,
                      onSelect: () => void newFromTemplate(openId),
                    },
                  ]
                : extras
                  ? [
                      {
                        label: 'Save as template…',
                        icon: BookTemplate,
                        separatorBefore: true,
                        onSelect: () => {
                          usePlaylists.setState({ savingTemplate: openId });
                        },
                      },
                    ]
                  : []),
              // Practised in this window only (the owner's idea T). Duplicate, Rename… and Delete… are the playlist's own on
              // the left, by its ⋯ or a right-click (alpha.33: they were here a second time).
              ...(isTemplate
                ? []
                : [
                    {
                      label: 'Practise this playlist',
                      icon: Play,
                      separatorBefore: true,
                      onSelect: () => void practisePlaylist(openId),
                    },
                  ]),
            ]}
          />
        )}
        {!simple && (
          <IconButton
            icon={X}
            label="Close the playlist"
            size="sm"
            data-testid="playlist-close"
            onClick={closePlaylist}
          />
        )}
      </div>
      {!simple && !isTemplate && (
        <PlaylistTiming
          playlistId={openId}
          items={items}
          unread={items.length > 0 ? null : opening ? 'reading' : itemsUnread ? 'failed' : null}
          playback={node?.playback}
        />
      )}
      {!isTemplate && node?.playback && (node.playback.shuffle || node.playback.repeatAll) && (
        // Under the playlist's name, as its timing line is (alpha.27, ui-centre11 pass 2): it had begun under the
        // header's icon, 22 px to the left of both.
        <p
          className="shrink-0 py-1 pr-3 pl-[var(--under-name,34px)] text-xs text-muted"
          data-testid="playlist-play-options"
        >
          {[node.playback.shuffle ? 'Shuffled' : '', node.playback.repeatAll ? 'Repeat all' : '']
            .filter(Boolean)
            .join(' · ')}
        </p>
      )}
      {byFolder && <FolderCrumbs path={shownFolder} top={node?.name ?? ''} />}
      {node?.kind === 'smart' && <SmartBar playlistId={openId} simple={simple} />}
      {node?.kind === 'repeat' && node.repeat && (
        <RepeatBar playlistId={openId} settings={node.repeat} simple={simple} />
      )}
      {isTemplate && (
        <Notice
          tone="info"
          compact
          className="mx-2 mb-2"
          data-testid="template-banner"
          actions={
            <Button size="sm" icon={ListPlus} onClick={() => void newFromTemplate(openId)}>
              New playlist from this
            </Button>
          }
        >
          A template: make a playlist from it to run a sabha. It never goes on the screens itself.
        </Notice>
      )}
      {/* Simple Mode's Delete is in a row's right-click menu (and its Delete key): no bar of chosen items. */}
      {!simple && (
        <SteadyRoom roomRef={barRoom} height={barHeight} held={box.box !== null}>
          <ChosenBar
            count={marked.length}
            noun="items"
            deleteLabel="Remove"
            onDelete={requestRemoveMarkedItems}
            onClear={() => {
              usePlaylists.setState({ marked: [], anchorId: null });
            }}
          />
        </SteadyRoom>
      )}
      {/* Its rows on their way, said: the shapes below, in the list, are hidden from a screen reader. */}
      {opening && <Loading unseen label="Opening the playlist…" />}
      <ul
        ref={listRef}
        tabIndex={-1}
        onPointerDown={box.onPointerDown}
        onKeyDown={(e) => {
          // Cmd-A (Ctrl-A): every item shown; Delete on the list itself: the chosen ones (rows take their own).
          if (isSelectAll(e, platform)) {
            e.preventDefault();
            usePlaylists.setState({ marked: rowIds, anchorId: rowIds[0] ?? null });
          } else if (e.target === e.currentTarget && isRemoveKey(e, platform) && marked.length > 0) {
            e.preventDefault();
            requestRemoveMarkedItems();
          }
        }}
        aria-label={`Items in ${node?.name ?? 'the playlist'}${shownFolder === '' ? '' : `, ${shownFolder}`}`}
        data-testid="playlist-items"
        data-count={rows.length}
        data-folder={byFolder ? shownFolder : undefined}
        // (Drops are the section's: see above.)
        // Scrolled into view, an item keeps the list's padding: never flush against the divider below,
        // whose grab area reaches a few pixels into the list (a drop there would miss the list).
        // Never sideways: a row far out of sight is wider than a list being made narrower (ui/lists/far-rows.ts).
        className="relative min-h-0 flex-1 scroll-py-2 space-y-1 overflow-x-hidden overflow-y-auto px-3 py-2 focus:outline-none"
      >
        <BoxOverlay box={box.box} as="li" />
        {/* Its rows on their way. */}
        <li
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 [--skeleton-gap:32px] [--skeleton-ground:var(--color-ink)] [--skeleton-in:44px] [--skeleton-picture:80px] [--skeleton-row:57px]"
        >
          <OperatorSkeleton30 identity="open-playlist" pending={opening} shape="slides" />
        </li>
        {addingUnder(null)}
        {rowsNow.flatMap(({ item, index }, row) => {
          const isMarked = markedSet.has(item.id);
          // Where a dragged item lands: the one drop line, centred in the gap (ui/lists/drop-line.css, audit middle J5).
          const line =
            lineAt === index ? 'before' : lineAt === end.at && row === rows.length - 1 ? 'after' : undefined;
          if (renaming === item.id && item.kind === 'header')
            return (
              <li key={item.id} data-item-index={index} data-item-kind="header" className="py-0.5">
                <RenameField
                  value={item.label}
                  label="Header"
                  onDone={(label) => {
                    if (label === null) stopRenaming();
                    else void renameHeader(item.id, label);
                  }}
                />
              </li>
            );
          // Its row in the middle's rows (Session 55): its number, or its name row and its slides.
          const own = byItem.get(item.id);
          const group = own?.row?.kind === 'group' ? own.row.item : null;
          // The one on the screens, the one shown and the one Find is at never wait for their turn.
          const waiting =
            group !== null &&
            coming.has(groupDocId(group)) &&
            ![liveItem, shownItem, found?.itemId].includes(item.id);
          const slides = waiting ? NO_SLIDES : (own?.slides ?? NO_SLIDES);
          const chosen = isMarked && anchorId === item.id;
          const drawnRow = (
            <PlaylistRow
              key={`${item.id} ${String(timesAnew(item.id))}`}
              whole={timesAnew(item.id) > 0}
              waiting={waiting}
              listRef={listRef}
              focusFromRef={focusFrom}
              slideFocusRef={slideFocus}
              slideMovesRef={slideMoves}
              item={item}
              index={index}
              own={own?.row ?? null}
              slides={slides}
              doc={
                item.kind === 'presentation' && !isRepeat
                  ? (docs[item.presentationId] ?? undefined)
                  : undefined
              }
              platform={platform}
              openId={openId}
              simple={simple}
              isTemplate={isTemplate}
              isRepeat={isRepeat}
              marked={isMarked}
              chosen={chosen}
              first={chosen && row === 0}
              last={chosen && row === rows.length - 1}
              dragging={dragging && chosen}
              live={liveItem === item.id}
              shown={shownItem === item.id}
              ending={endingItem === item.id && 'border-warning! bg-warning-bg!'}
              arriving={arriving}
              line={line}
              filling={spot !== null && 'fill' in spot && spot.fill === item.id}
              foundKey={found?.itemId === item.id ? found.key : null}
              slideDrop={slideSpot?.itemId === item.id ? slideSpot.before : null}
              isSlideLive={slides.some(isSlideLive) ? isSlideLive : null}
              isSlideNext={slides.some(isSlideNext) ? isSlideNext : null}
            />
          );
          return adding.length === 0 ? drawnRow : [drawnRow, ...addingUnder(item.id)];
        })}
        {addingLast.map((a) => (
          <AddingRows key={a.key} adding={a} />
        ))}
        <ComingRows playlistId={openId} coming={onTheirWay} />
        {/* A read that failed is said, with Try again (Session 39): never "empty" when it may not be. */}
        {items.length === 0 && itemsUnread && (
          <li>
            <PlaylistsUnread what="items" />
          </li>
        )}
        {/* A folder that holds only folders (Session 44): they are listed with the playlists. */}
        {rows.length === 0 && onTheirWay.length === 0 && items.length > 0 && byFolder && (
          <li data-testid="folder-only-folders">
            <EmptyState icon={Folder} title="No files of its own here" compact>
              What this folder holds is in its folders, listed with the playlists.
            </EmptyState>
          </li>
        )}
        {items.length === 0 && adding.length === 0 && onTheirWay.length === 0 && !itemsUnread && !opening && (
          <li
            className={cx(
              'rounded-lg border border-dashed',
              // A drag over it warms its fill too, colour only (audit middle C1, 2-F).
              lineAt !== null ? 'border-accent bg-(--d-hover,var(--state-hover))' : 'border-line-strong',
            )}
          >
            <EmptyState
              figure={<LineFigure name="shelf" />}
              title="This playlist is empty"
              compact
              lamp
              // The header's own Add files… and From a Link…, at hand where the eye is (audit middle C1).
              action={
                isTemplate ? undefined : (
                  <span className="flex flex-wrap justify-center gap-2">
                    <Button
                      size="sm"
                      icon={FilePlus}
                      data-testid="empty-add-files"
                      onClick={() => void addFilesTo(openId)}
                    >
                      Add files…
                    </Button>
                    <Button size="sm" icon={Link2} data-testid="empty-from-link" onClick={openLinkDialog}>
                      From a Link…
                    </Button>
                  </span>
                )
              }
            >
              {simple
                ? 'Drop files here: sounds, videos, pictures, PDFs, and PowerPoint or Keynote decks.'
                : 'Drag presentations, pictures, videos or files here, or choose one in the library and press Add to playlist.'}
            </EmptyState>
          </li>
        )}
        {/* Add a video… (the owner's review, 8 Dec 2026, item 6), last in the list, in both modes: a video from the
            Library or a new video file, into this playlist (add-video.ts). Never in Repeat Slides (no videos there)
            or a template; the header keeps its one row (playlist-head.spec.ts). */}
        {takesVideos(node) && !isTemplate && !itemsUnread && !opening && (
          <li className="pt-1">
            <Button
              size="sm"
              variant="ghost"
              icon={Film}
              data-testid="playlist-add-video"
              title="Add a video…: one from the Library, or a new video file, into this playlist"
              onClick={() => {
                setAddVideoFor(openId);
              }}
            >
              Add a video…
            </Button>
          </li>
        )}
      </ul>
    </section>
  );
}

/** Add files…: import files chosen in the system's dialog, then add what they made at the end. */
async function addFilesTo(playlistId: string): Promise<void> {
  const from = takeOff31();
  const paths = await window.drashti.library.pickImportPaths('files');
  await importIntoPlaylist(playlistId, null, paths, null, undefined, from);
}

/**
 * The open playlist (Session 26a: in the centre, above the chosen item's slides): its items as cards, in
 * order, to drag about, drop library rows and files on, and download into. `simple`: Simple Mode's open playlist
 * (Session 55, Part 18), with only what Simple Mode offers: its rows, one click, dragging, Add files…, From a Link…
 * and files dropped, and the right-click menu's Rename and Delete (since Session 56 also Trim, When it ends and Edit
 * slides…); no menu of the playlist's own, no Close, no Up, Down or order under a row, no trash buttons, no bar of
 * chosen rows, no header renamed in place, no Edit slides by a double-click (since Session 56 its folders go through
 * the left column's, and its name is renamed as Pro Mode's is).
 */
export function OpenPlaylist({ platform, simple = false }: { platform: string; simple?: boolean }) {
  const openId = usePlaylists((s) => s.openId);
  if (!openId) return null;
  return (
    <PlaylistItems
      key={`${openId}-${simple ? 'simple' : 'pro'}`}
      platform={platform}
      openId={openId}
      simple={simple}
    />
  );
}
