import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { stepBack } from '../../motion/showpieces/step-back';
import { useElementSize } from '../../render/slide/useElementSize';
import { usePersistentState } from '../../ui/panels/persist';
import { COLUMN_SPLITTER_SPACE, Splitter } from '../../ui/panels/Splitter';
import { popPlaceRef } from './pop-place';
import './layout-left.css';
import '../../ui/lists/row-drop.css';

/*
 * The operator window's columns (Session 26a): the playlists on the left (Session 44: the whole column, the
 * library in a sheet over it, the open folder playlist's folders below them), the open playlist in the middle
 * (Session 55: the whole middle, its presentations' slides as rows; operator/layout/Middle.tsx), and what is live on the
 * right, with splitters between them (each 20 px of its own: ui/panels/splitter-targets.css). Sizes are remembered on this
 * computer and shown clamped, so the middle always has its 400 px: in the narrowest window (1024 wide, 1008 inside
 * Windows' frame) the first sizes show as the playlists' least, 220, and a live column of 364 (348), and a wider
 * window shows the remembered sizes again.
 */

const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
/** The live column's stored width, or null: "the default", which follows the window's width (P3b). */
const isWidthOrDefault = (v: unknown): v is number | null => v === null || isNumber(v);

// alpha.28 UI (Direction A): 316 and at least 242, so the playlists keep 218 px of content at their least beside the
// divider's empty 24 px (pr-6), and 268 at 316 with as much again at their start (leftColumnStart). The live column is
// sized first: at 1024 the playlists give way, never LIVE (its 380 still fits there, ui-frame.spec.ts).
const LEFT = { initial: 316, min: 242, max: 520 };
/**
 * The left column's start: as wide as the divider's reach at its end (24 px), so what it holds runs evenly to both
 * edges, 32 px from each (the owner, 11 Dec 2026: "the space on the left side is uneven"; 8 and 32 before). Given back
 * to what it holds as the column narrows to its least, none there, so its content is never under the 218 px it had at
 * 242 (every fit rule at 1024 × 645 as before: the Playlists heading whole, the day playlist's name and its title):
 * 0 at 242, 24 from 266.
 */
export const LEFT_START = 24;
export const leftColumnStart = (width: number): number => clamp(width - LEFT.min, 0, LEFT_START);
// P3b (Direction A): the live column's default is 420 in a window 1400 px wide or more, 380 below (liveColumnDefault).
const RIGHT = { initial: 380, wide: 420, wideFrom: 1400, min: 300, max: 620 };
const MIDDLE_MIN = 400;
const PLAYLISTS = { initial: 0.42, min: 0.15, max: 0.8 };

/**
 * The window's width, from its resize event. A slow Mac can bring that event well after the window has its new width
 * (alpha.27's CI Mac); the columns say the width they are laid out for (data-window-width), which
 * sizeOperatorWindow (tests/e2e/helpers/seeing/window-size.ts) waits for.
 */
function useWindowWidth(): number {
  const [width, setWidth] = useState(window.innerWidth);
  useEffect(() => {
    const onResize = () => {
      setWidth(window.innerWidth);
    };
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
    };
  }, []);
  return width;
}

const clamp = (n: number, min: number, max: number) => Math.min(Math.max(n, min), Math.max(min, max));

/**
 * The live column's default in a window this wide (alpha.28 UI P3b, Direction A): 420 from 1400 px wide, 380 below. It
 * is stored as null, not as a number (Enter or a double-click on its splitter), so it follows the window as it is
 * resized; a width the operator chose stays his in every window, shown clamped where it has no room.
 */
export const liveColumnDefault = (windowWidth: number): number =>
  windowWidth >= RIGHT.wideFrom ? RIGHT.wide : RIGHT.initial;

export function Columns({
  left,
  alerts,
  middle,
  right,
}: {
  left: ReactNode;
  /**
   * The window's alerts, in the flow at the top of the middle alone (alpha.31), as Pro Mode's grid has them: they cover
   * nothing, and LIVE, Back and Next stand still as one comes and goes.
   */
  alerts?: ReactNode;
  middle: ReactNode;
  right: ReactNode;
}) {
  const width = useWindowWidth();
  const [leftWant, setLeft] = usePersistentState('layout.left', LEFT.initial, isNumber);
  const [rightStored, setRight] = usePersistentState<number | null>('layout.right', null, isWidthOrDefault);
  const rightDefault = liveColumnDefault(width);
  const rightWant = rightStored ?? rightDefault;
  const room = width - 2 * COLUMN_SPLITTER_SPACE;
  const rightMax = Math.min(RIGHT.max, room - MIDDLE_MIN - LEFT.min);
  const rightWidth = clamp(rightWant, RIGHT.min, rightMax);
  const leftMax = Math.min(LEFT.max, room - MIDDLE_MIN - rightWidth);
  const leftWidth = clamp(leftWant, LEFT.min, leftMax);
  return (
    <div className="flex min-h-0 min-w-0 flex-1" data-window-width={width}>
      {/* Nothing in it draws outside it, over the layer bar (Session 44): its parts scroll their own, and
          the column clips whatever is left as a last guard. */}
      <div
        style={{ width: leftWidth, paddingLeft: leftColumnStart(leftWidth) }}
        className="flex min-h-0 shrink-0 flex-col overflow-hidden bg-panel pr-6"
        data-testid="column-left"
        data-zone="left"
      >
        {/* Its last 24 px (pr-6) are kept for the column divider's reach, never a row's or a scrollbar's (alpha.28 UI,
            Direction A: ui/panels/splitter-targets.css); its start matches them where it has the room (leftColumnStart), so
            what it holds runs evenly to both edges (the owner, 11 Dec 2026: "the space on the left side is uneven"). */}
        <div data-depth-column-content className="flex min-h-0 min-w-0 flex-1 flex-col">
          {left}
        </div>
      </div>
      <Splitter
        value={leftWidth}
        onChange={setLeft}
        min={LEFT.min}
        max={Math.max(LEFT.min, leftMax)}
        defaultValue={LEFT.initial}
        label="Resize the playlists"
        variant="column"
      />
      {/* The window's ink, in the middle's own colour (Session 44: its zone; Black and White their own ink). */}
      <div
        className="flex min-h-0 min-w-0 flex-1 flex-col bg-ink pr-6 [anchor-name:--middle]"
        data-testid="column-middle"
        data-zone="middle"
      >
        {alerts !== undefined && (
          <div className="arrangement-alerts" data-arrangement-alerts="">
            {alerts}
          </div>
        )}
        {middle}
        {/* Keep this direct last child: pop-place.test.ts protects the chat card's place above the bottom bars.
            Depth can clip the existing direct main, without moving this anchor into a scrolling wrapper. It reaches
            over the column's last 24 px (pr-6, the divider target's) so the card is centred over the whole middle, as
            the owner asked (chat-pop.spec.ts); the card's own inset keeps it clear of that target. */}
        <div ref={popPlaceRef} className="relative -mr-6 h-0 shrink-0" data-testid="pop-place" />
      </div>
      <Splitter
        value={rightWidth}
        onChange={setRight}
        min={RIGHT.min}
        max={Math.max(RIGHT.min, rightMax)}
        defaultValue={rightDefault}
        // The default itself, not its width here, so a wider or narrower window brings its own (P3b).
        onReset={() => {
          setRight(null);
        }}
        label="Resize the live column"
        grow={-1}
        variant="column"
      />
      <div
        style={{ width: rightWidth }}
        className="flex min-h-0 shrink-0 flex-col bg-panel"
        data-testid="column-right"
        data-zone="right"
      >
        <div data-depth-column-content className="flex min-h-0 min-w-0 flex-1 flex-col">
          {right}
        </div>
      </div>
    </div>
  );
}

/**
 * The left column (Session 44): the Library and Sabha flow buttons, then the playlists, which have it all; with a
 * folder playlist open, its folders below them, with a splitter between (as a share of the height). The library's
 * sheet, or the Sabha flow's space (flowspace27, the owner's O31), lies over the playlists, folders and wallpapers when
 * it is open, one at a time, between the column's top and the notices at its foot, which stay in view.
 */
export function LeftColumn({
  head,
  top,
  bottom,
  wallpapers = null,
  over,
  covered,
  foot,
}: {
  /** The buttons at its top (Library, Sabha flow), gone while either space is open; null for none. */
  head: ReactNode;
  top: ReactNode;
  /** The open folder playlist's folders, or null. */
  bottom: ReactNode | null;
  /**
   * The wallpapers (Session 55, Part 6): under the playlists and the folders, just above the bar of clears, in the
   * place the library's sheet covers too.
   */
  wallpapers?: ReactNode;
  /** Laid over the playlists and folders: the library's sheet or the Sabha flow's space, each null while shut. */
  over: ReactNode;
  /** One of them covers them: they take no keyboard or pointer meanwhile (inert), so nothing hidden is reached. */
  covered: boolean;
  foot: ReactNode;
}) {
  // The playlists' and the folders' own height (the wallpapers under them have theirs).
  const split = useRef<HTMLDivElement>(null);
  const { height } = useElementSize(split);
  const [share, setShare] = usePersistentState('layout.playlists', PLAYLISTS.initial, isNumber);
  // Under the Library or Sabha flow they step back a touch (alpha.31).
  const lists = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => (covered && lists.current ? stepBack(lists.current) : undefined), [covered]);
  const usable = Math.max(1, height);
  const topHeight = Math.round(clamp(share, PLAYLISTS.min, PLAYLISTS.max) * usable);
  return (
    // One landmark for the column (Session 44): the Library and Sabha flow buttons, the playlists, the open playlist's
    // folders, and the library's sheet or the Sabha flow's space over them. The Undo line at its foot keeps its room
    // while the pointer is over it (library/undo/UndoBar.tsx, data-left-column).
    <section aria-label="Playlists" data-left-column className="flex min-h-0 flex-1 flex-col">
      {head}
      <div className="relative flex min-h-0 flex-1 flex-col">
        <div ref={lists} className="flex min-h-0 flex-1 flex-col" inert={covered}>
          <div ref={split} className="flex min-h-0 flex-1 flex-col">
            {bottom === null ? (
              <div className="flex min-h-0 flex-1 flex-col">{top}</div>
            ) : (
              <>
                <div
                  style={{ height: height > 0 ? topHeight : `${PLAYLISTS.initial * 100}%` }}
                  className="flex min-h-0 shrink-0 flex-col"
                >
                  {top}
                </div>
                <Splitter
                  orientation="horizontal"
                  value={topHeight}
                  onChange={(px) => {
                    setShare(px / usable);
                  }}
                  min={Math.round(PLAYLISTS.min * usable)}
                  max={Math.round(PLAYLISTS.max * usable)}
                  defaultValue={Math.round(PLAYLISTS.initial * usable)}
                  label="Resize the playlists and the folders"
                />
                <div className="flex min-h-0 flex-1 flex-col">{bottom}</div>
              </>
            )}
          </div>
          {wallpapers}
        </div>
        {over}
      </div>
      {foot}
    </section>
  );
}
