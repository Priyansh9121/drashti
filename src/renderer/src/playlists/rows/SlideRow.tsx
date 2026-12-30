import { OperatorSkeleton30 } from '../../operator/start/OperatorSkeleton';
import {
  createContext,
  memo,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import type {
  DragEvent as ReactDragEvent,
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent as ReactMouseEvent,
  ReactNode,
} from 'react';
import type { MediaBackground } from '../../../../shared/engine/state';
import {
  type AudioCue,
  backgroundCueOf,
  type BackgroundCue,
  soundCueOf,
} from '../../../../shared/library/library';
import type { OrderedSlide } from '../../../../shared/playlists/order';
import type { PointAt } from '../../../../shared/playlists/point-ahead';
import { CannotPlayBadge } from '../../library/list/MediaList';
import { MediaStill } from '../../render/video/MediaStill';
import { PlacedInParent } from '../../render/slide/Placed';
import { SlideView } from '../../render/slide/SlideView';
import { OversetMark, OversetWatch } from '../../render/letters/measure';
import { Badge, LiveDot, MissingBadge } from '../../ui/drawing/Badge';
import { liveInView, watchHand } from './live-in-view';
import { rowPointer } from './point-ahead';
import { beforeOf, followBefore } from './row-places';
import { PreparingMark, preparingWords } from './PreparingMark';
import { givenHandlers, rowBodyProps, type RowHandlers, type SlideRowBodyProps } from './slide-row-body';
import { cx } from '../../ui/drawing/cx';
import '../../ui/lists/drop-line.css';
import { SlideBox } from '../../ui/Near';
import { AlertTriangle, Music, Video } from '../../ui/drawing/icons';
import { useInputNamed } from '../../video-inputs/video-inputs-store';

/*
 * A slide's row (Session 55, Part 4: the bottom slides area went, and a presentation's slides are rows under its name
 * in the playlist, or, with none open, the library's chosen presentation's): its number for jumping to it, its
 * group's colour, a small picture of it (with its background, and what is missing marked as the slide grid marked
 * it), a text slide's first line, "<name>_N", its group's name where the group starts, the video input or sound it
 * brings, and LIVE. One click puts it up; a double click opens Edit slides at it (the first click put it up). In a
 * playlist it can be dragged (Part 4b): within its deck, or out of it into an item of its own; from the keyboard,
 * Alt+↑ ↓ moves it within its deck.
 */

/**
 * The slide's own background (its background cue), behind its picture: the image, or a video's still frame. Its
 * file missing (Session 52), the library's Missing in its corner instead: the background stays as it was when the
 * slide goes up.
 */
function CueBackground({ cue, background }: { cue: BackgroundCue; background: MediaBackground }) {
  const { mediaId, media, fit } = background;
  if (cue.missing)
    return (
      <span
        data-testid="thumb-missing"
        data-media-id={mediaId}
        title={`“${cue.name}” is missing: the background stays as it was when this slide goes up`}
        className="absolute top-0.5 left-0.5 origin-top-left scale-75"
      >
        <MissingBadge />
      </span>
    );
  return (
    <span data-testid="thumb-background" data-media-id={mediaId} title={cue.name} className="contents">
      <MediaStill mediaId={mediaId} media={media} fit={fit} />
      {cue.unplayable !== null && (
        <span
          data-testid="thumb-unplayable"
          title={`${cue.name}: ${cue.unplayable}. Drashti can’t play it yet. Check the file in Media.`}
          className="absolute top-0.5 left-0.5 origin-top-left scale-75"
        >
          <CannotPlayBadge mediaId={mediaId} />
        </span>
      )}
    </span>
  );
}

/**
 * The video input behind a slide (Session 51), by the name its cue keeps: marked when this computer has none of that
 * name (the background then stays as it was when the slide goes up).
 */
function RowInput({ name, live }: { name: string; live: boolean }) {
  const here = useInputNamed(name) !== null;
  const Mark = here ? Video : AlertTriangle;
  return (
    <span
      className={cx('flex min-w-0 items-center gap-1', !here && !live && 'text-warning-fg')}
      data-testid="thumb-input"
      data-input={name}
      data-missing={here ? undefined : 'true'}
      title={
        here
          ? `The video input “${name}” behind it`
          : `No video input called “${name}” is on this computer: the background stays as it was when this slide goes up`
      }
    >
      <Mark size={12} aria-hidden="true" className="shrink-0" />
      <span className="truncate">{name}</span>
    </span>
  );
}

/**
 * The sound a slide plays. Its file missing (Session 54), marked as a video input not here is (the sound then stays
 * as it was when the slide goes up), and named so, as a missing background is.
 */
function RowSound({ cue, live }: { cue: AudioCue; live: boolean }) {
  const Mark = cue.missing ? AlertTriangle : Music;
  return (
    <span
      className={cx('flex min-w-0 items-center gap-1', cue.missing && !live && 'text-warning-fg')}
      data-testid="thumb-audio"
      data-media-id={cue.mediaId}
      data-missing={cue.missing ? 'true' : undefined}
      title={
        cue.missing
          ? `“${cue.name}” is missing: the sound stays as it was when this slide goes up`
          : `Plays ${cue.name}`
      }
    >
      <Mark size={12} aria-hidden="true" className="shrink-0" />
      <span className="truncate">{cue.label || cue.name}</span>
    </span>
  );
}

/** A slide's sound whose file is missing (Session 54 review), in its picture's bottom left corner. */
function SoundMissingBadge({ cue }: { cue: AudioCue }) {
  return (
    <span
      data-testid="thumb-sound-missing"
      data-media-id={cue.mediaId}
      title={`“${cue.name}” is missing: the sound stays as it was when this slide goes up`}
      className="absolute bottom-0.5 left-0.5 origin-bottom-left scale-75"
    >
      <Badge tone="warning" icon={Music}>
        Missing
      </Badge>
    </span>
  );
}

export interface SlideRowProps {
  /** Its number, for jumping to it: after `NumbersBefore`, its place in its deck. */
  number: number;
  /** "<name>_N". */
  label: string;
  /** A text slide's first line ('' for none). */
  line: string;
  at: OrderedSlide;
  /** Its group's name is shown here: the first slide each time its group comes up. */
  firstOfRun: boolean;
  live: boolean;
  /**
   * The slide Next puts up (alpha.28, P12 Signature 3: next-row.ts): a bhagwa edge and a NEXT tag while it is not live
   * itself. Left out: not next.
   */
  next?: boolean;
  /** A search found this slide: bring it into view and mark it. */
  found?: boolean;
  /** Under a folded name: not shown (it keeps its number). */
  hidden?: boolean;
  onClick: (e: ReactMouseEvent<HTMLButtonElement>) => void;
  onDoubleClick?: () => void;
  onContextMenu?: (e: ReactMouseEvent<HTMLButtonElement>) => void;
  onKeyDown?: (e: ReactKeyboardEvent<HTMLButtonElement>) => void;
  /** The playlist item it plays from, for its menu and the jump (left out for the library's). */
  itemId?: string;
  /** It can be dragged (Session 55, Part 4b: a presentation's slide in a playlist), from this. */
  onDragStart?: (e: ReactDragEvent<HTMLButtonElement>) => void;
  /** A dragged slide's row would land just above it, or (the last row) just below it. */
  dropLine?: 'before' | 'after' | null;
  /** The keys that move it, said to a screen reader (Part 4b: Alt+↑ ↓ within its deck in a playlist). */
  keyShortcuts?: string;
  /**
   * The slide a click on it puts up (C3, Session 58: Q57-26): the pointer resting on it, pressing it, or the keyboard
   * on it has the screens load its first clip ahead, if it is a deck's (point-ahead.ts). Left out: nothing is said.
   */
  pointAt?: PointAt;
}

/** How many numbered rows stand before a deck in its playlist: its slides' numbers go on from there. */
export const NumbersBefore = createContext(0);

/**
 * The same for an open playlist's deck `id`, as the list writes it (row-places.ts): at once where the deck is seen, and in
 * a turn of its own elsewhere. A row taken out of a long playlist had the slides of every deck under it numbered anew in
 * that press (alpha.33). `before`: as it was drawn, until the list has written.
 */
export function DeckNumbers({ id, before, children }: { id: string; before: number; children: ReactNode }) {
  const follow = useCallback((changed: () => void) => followBefore(id, changed), [id]);
  return (
    <NumbersBefore
      value={useSyncExternalStore(
        follow,
        () => beforeOf(id) ?? before,
        () => before,
      )}
    >
      {children}
    </NumbersBefore>
  );
}

/**
 * A slide's number, alone drawn again as its deck moves in the playlist: a row moved in a long one gives thousands of
 * them another at once (alpha.31). Plain, in a rolling number's box (ui/numbers/RollNumber.tsx): in a show control it never
 * rolls.
 */
function RowNumber({ number }: { number: number }) {
  return (
    <span className="relative inline-block align-bottom">
      {(useContext(NumbersBefore) + number).toLocaleString('en')}
    </span>
  );
}

/**
 * The row's shell draws again at each of its parent's draws, since the parent's handlers are new each time: a cheap
 * draw, one ref write and the body's props. The shell keeps its own handlers for its whole life, each calling the
 * parent's latest, so its memoised body (SlideRowBody) draws again only when what it shows changed (responsiveness,
 * owner's item 7: slide-row-body.ts; backlog N28).
 */
const KeptSlideRow = memo(function SlideRow(props: SlideRowProps) {
  const latest = useRef(props);
  useLayoutEffect(() => {
    latest.current = props;
  });
  const [handlers] = useState<RowHandlers>(() => ({
    onClick: (e) => {
      latest.current.onClick(e);
    },
    onDoubleClick: () => {
      latest.current.onDoubleClick?.();
    },
    onContextMenu: (e) => {
      latest.current.onContextMenu?.(e);
    },
    onKeyDown: (e) => {
      latest.current.onKeyDown?.(e);
    },
    onDragStart: (e) => {
      latest.current.onDragStart?.(e);
    },
    onPointerEnter: () => {
      const { pointAt } = latest.current;
      if (pointAt) rowPointer.enter(pointAt);
    },
    onPointerLeave: () => {
      if (latest.current.pointAt) rowPointer.leave();
    },
    onPointerDown: (e) => {
      const { pointAt } = latest.current;
      if (pointAt && e.button === 0) rowPointer.press(pointAt);
    },
    // The keyboard on it (Tab): its focus ring shows; a click's focus is the pointer's.
    onFocus: (e) => {
      const { pointAt } = latest.current;
      if (pointAt && e.currentTarget.matches(':focus-visible')) rowPointer.focus(pointAt);
    },
    onBlur: () => {
      if (latest.current.pointAt) rowPointer.blur();
    },
  }));
  return <SlideRowBody {...rowBodyProps(props, handlers)} />;
});

const SlideRowBody = memo(function SlideRowBody(body: SlideRowBodyProps) {
  return useRowBody(body);
});

/**
 * Tests only (the first-mount A/B, row-path-test.ts; never drawn otherwise): alpha.25's row, one component that
 * takes its parent's handlers as given and draws itself, with no shell. Its row is today's, from the same code.
 */
const PlainSlideRow = memo(function SlideRowPlain(props: SlideRowProps) {
  return useRowBody(rowBodyProps(props, givenHandlers(props)));
});

/** Which row the parents draw: today's ('kept'), or alpha.25's ('plain', a test's only). */
export type RowPath = 'kept' | 'plain';

/**
 * A slide's row, as Middle and OpenPlaylist draw it. Today's row; a test switch alone (row-path-test.ts, under
 * DRASHTI_TEST_ROW_PATH, never in an installed Drashti) can have it be alpha.25's, to time both in one window. An ES
 * module's live binding: the parents read it at each draw, so neither row is wrapped in anything for the other.
 */
export let SlideRow = KeptSlideRow;

/** Tests only: which row the parents draw from now on (rows already drawn stay as they are until they go). */
export function setRowPath(path: RowPath): void {
  SlideRow = path === 'plain' ? PlainSlideRow : KeptSlideRow;
}

/** Which row the parents draw now. */
export function rowPath(): RowPath {
  return SlideRow === PlainSlideRow ? 'plain' : 'kept';
}

/** A slide row's markup and effects: today's row draws them in its body, alpha.25's (tests only) in itself. */
function useRowBody({
  number,
  label,
  line,
  at,
  firstOfRun,
  live,
  next = false,
  found = false,
  hidden = false,
  itemId,
  dropLine = null,
  keyShortcuts,
  handlers,
  opens,
  menu,
  keys,
  drags,
  points,
}: SlideRowBodyProps) {
  const ref = useRef<HTMLButtonElement>(null);
  const info = at.slide;
  const { group } = at;
  // The live slide comes into view in the same frame it turns live, never a smooth scroll (Session 25); a hand on the
  // list just then, once it rests (live-in-view.ts).
  useLayoutEffect(() => {
    watchHand();
    return live && ref.current ? liveInView(ref.current) : undefined;
  }, [live]);
  useEffect(() => {
    if (found) ref.current?.scrollIntoView({ block: 'center' });
  }, [found]);
  // The background cue it plays: its last, when it has more than one (Session 52), as the slide going up does.
  const background = backgroundCueOf(info.cues);
  const behind = background?.background;
  const inputName = behind?.kind === 'input' ? behind.name : null;
  const sound = soundCueOf(info.cues);
  // Its background's file or its sound's missing, said in its name too (Session 54 review), as its marks show them.
  const fileGone = background?.missing === true && behind?.kind === 'media' ? background.name : null;
  const soundGone = sound?.missing === true ? sound.name : null;
  // Words past a box on this slide (Sessions 31–36, SLD-1): marked in its corner, and said with its name.
  const [over, setOver] = useState(false);
  const groupName = firstOfRun && group.name !== '' ? group.name : '';
  // The row after LIVE in the running order (the approved mockup): never the live row itself.
  const isNext = next && !live;
  // A slide of words is picked by its words (alpha.31): its first line is the strong one, over the whole width, and its
  // name the quiet one under it, in a playlist alone, where several presentations' slides stand together (the library's
  // have it above them). One with no words keeps its name.
  const wordsFirst = line !== '';
  const wordsAlone = wordsFirst && itemId === undefined;
  return (
    <li
      hidden={hidden}
      data-slide-row={itemId}
      // Where a dragged slide lands: the one drop line, centred in the gap (ui/lists/drop-line.css, audit middle J5).
      data-drop={dropLine ?? undefined}
      className="rounded-md"
    >
      <button
        ref={ref}
        type="button"
        draggable={drags}
        onDragStart={drags ? handlers.onDragStart : undefined}
        data-testid="slide-thumb"
        data-show-control
        data-puts-up
        data-index={at.position}
        data-slide-id={info.id}
        data-found={found ? 'true' : undefined}
        data-next={isNext ? 'true' : undefined}
        aria-current={live ? 'true' : undefined}
        aria-keyshortcuts={keyShortcuts}
        title={label}
        aria-label={`${label}${line !== '' ? `: ${line}` : ''}${group.name !== '' ? `, ${group.name}` : ''}${live ? ' (live)' : ''}${isNext ? ', next' : ''}${preparingWords(info.slide)}${over ? ', words run past a box' : ''}${fileGone !== null ? `, its background file “${fileGone}” is missing` : ''}${soundGone !== null ? `, its sound file “${soundGone}” is missing` : ''}`}
        onClick={handlers.onClick}
        onDoubleClick={opens ? handlers.onDoubleClick : undefined}
        onContextMenu={menu ? handlers.onContextMenu : undefined}
        onKeyDown={keys ? handlers.onKeyDown : undefined}
        onPointerEnter={points ? handlers.onPointerEnter : undefined}
        onPointerLeave={points ? handlers.onPointerLeave : undefined}
        onPointerDown={points ? handlers.onPointerDown : undefined}
        onFocus={points ? handlers.onFocus : undefined}
        onBlur={points ? handlers.onBlur : undefined}
        className={cx(
          // Live at once, with no fade (Session 26g): the border and the red edge in one frame. Its box is the same in
          // every state (alpha.28 UI pass, audit middle M6): a 2 px border, clear but for LIVE's red and a found row's,
          // and the 1 px edges a card has drawn inside it, so no width changes and a row reads as a card does. Pointed
          // at, a row's field and rail are playlists/panel/layout-middle.css's, by Layout, at once (a show control).
          'group flex min-h-12 w-full items-center gap-2 overflow-hidden rounded-md border-2 py-1 pr-2 text-left',
          live
            ? 'border-live-edge bg-panel-3 shadow-live-thumb'
            : found
              ? // Kesar, never the focus ring's accent, so a found row with the keyboard on it still reads (M8).
                'border-warning bg-(--state-hover,var(--color-panel-2))'
              : isNext
                ? // Bhagwa: its edge at the start, its border half way to the line's (the approved mockup's), on its
                  // own wash, the colour every look measures its NEXT words on (M4).
                  'border-transparent bg-next-wash shadow-[inset_3px_0_0_var(--color-next),inset_0_0_0_1px_color-mix(in_srgb,var(--color-next)_55%,var(--color-line))]'
                : 'border-transparent hover:bg-(--state-hover,var(--color-panel-2)) hover:shadow-[inset_0_0_0_1px_var(--color-field)]',
          // Pressed: a step deeper at once, colour only (a show control: audit middle 2-C).
          !live && 'active:bg-(--state-press,var(--color-panel-3))',
        )}
      >
        <span
          className={cx(
            // Ending 35 px into its row, as a card's number does (the 2 px border and 33), so the numbers stand in one
            // column in a mixed running order (audit middle M5).
            'w-[33px] shrink-0 text-right text-xs tabular-nums',
            live ? 'font-bold text-fg' : 'text-muted',
          )}
          data-testid="row-number"
          aria-hidden="true"
        >
          <RowNumber number={number} />
        </span>
        <SlideBox
          up={live || isNext || found}
          folded={hidden}
          // A deck's slides under its name are nested by their picture, never their number (--slide-indent, M5).
          className="pointer-events-none relative ml-(--slide-indent,0px) block aspect-video w-20 shrink-0 overflow-hidden rounded-sm border border-line bg-black"
          data-a11y-picture
          data-slide-preview
        >
          {background && behind?.kind === 'media' && <CueBackground cue={background} background={behind} />}
          <PlacedInParent sameFrame content={info.slide} mode="fit" className="absolute inset-0">
            <OversetWatch onChange={setOver}>
              <SlideView slide={info.slide} media="still" />
            </OversetWatch>
          </PlacedInParent>
          <OperatorSkeleton30 identity={`slide-${info.id}`} />
          {over && <OversetMark />}
          {sound?.missing === true && <SoundMissingBadge cue={sound} />}
        </SlideBox>
        <span className={cx('min-w-0 flex-1', wordsFirst && 'grid grid-cols-1')}>
          <span
            className={cx(
              'flex min-w-0 items-center gap-1.5',
              // The name's line keeps its room without the name, so a card is as tall as ever; with nothing in it, last.
              wordsFirst && 'min-h-[calc(1lh+2px)] text-xs',
              wordsAlone && groupName === '' && 'order-last',
            )}
          >
            {/* Its whole name on hover where a long one is cut (alpha.27, ui-centre11 pass 2), as Truncate's. */}
            <span
              className={cx(
                'truncate',
                // On LIVE's plate the quiet words fall under 7:1 in some colours: there it is quiet by its size alone.
                wordsFirst ? cx('py-px', !live && 'text-muted') : 'text-sm font-medium',
                wordsAlone && 'hidden',
              )}
              data-testid="slide-label"
              title={label}
            >
              {label}
            </span>
            {groupName !== '' && (
              <span
                data-testid="slide-group"
                data-group={group.name}
                // A chip in every look: its 1 px edge (audit middle M3) on a resting row's ground (ART-DIRECTION.md §7).
                className="max-w-[40%] shrink-0 truncate rounded-sm bg-(--d-rest,var(--color-panel-3)) px-1 text-2xs font-bold text-muted shadow-[inset_0_0_0_1px_var(--color-line)]"
              >
                {group.name}
              </span>
            )}
            <PreparingMark slide={info.slide} />
          </span>
          {line !== '' && (
            // Its whole line on hover where a long one is cut, as its name's (BASICS point 4: only its accessible name
            // had the words an ellipsis hides).
            <span
              className={cx(
                'block truncate',
                wordsFirst ? 'order-first text-sm font-medium' : 'py-px text-xs text-muted',
              )}
              data-testid="slide-line"
              title={line}
            >
              {line}
            </span>
          )}
          {(inputName !== null || sound) && (
            <span className="flex min-w-0 items-center gap-2 text-xs text-muted">
              {inputName !== null && <RowInput name={inputName} live={live} />}
              {sound && <RowSound cue={sound} live={live} />}
            </span>
          )}
        </span>
        {/* Up (alpha.24, uitop: LIVE said once, in the top bar): its red edge and a dot, "Live" to a screen reader. */}
        {live && <LiveDot />}
        {/* NEXT in bhagwa's words, in LIVE's place (said in the row's name to a screen reader). */}
        {isNext && (
          <span
            data-next-tag
            aria-hidden="true"
            className="shrink-0 text-2xs font-semibold tracking-wider text-next-fg"
          >
            NEXT
          </span>
        )}
      </button>
    </li>
  );
}
