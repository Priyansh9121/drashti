import { type ReactNode, useLayoutEffect, useRef, useState } from 'react';
import { cx } from '../ui/cx';
import { hearRoom, OWN_ROOM_WINDOW, SHORT_WINDOW, wholeFitsUnderLive, wholeNeeds } from './live-stand';
import { LiveStanding } from './live-standing';
import { useNoticePlace } from './notice-place';

/**
 * The room the rest of the column keeps under the LIVE block before the block gives up standing still: about three
 * rows of Audio, so what scrolls is still worth scrolling.
 */
export const LIVE_REST_MIN_PX = 140;

/**
 * What the LIVE block gives of the empty room at its top, over the LIVE word (its pt-3, 12 px), so that it still stands
 * where, as it is, it would leave the rest a pixel or two less than LIVE_REST_MIN_PX (the owner's "Yes, fix it", 11
 * Dec 2026: Simple Mode at 1024 × 700 left 138 px, and the whole column scrolled with nothing open). It gives it only
 * there: wherever the block stands as it is, or would still be short by more, nothing moves.
 */
export const LIVE_GIVE_PX = 2;

/**
 * Whether the block gives LIVE_GIVE_PX (see there) with `room` under it as it is (px): only when that is short of
 * LIVE_REST_MIN_PX by no more than what it gives. The block's own height never changes as it gives (its top goes up by
 * a margin, which its offsetHeight leaves out), so the judgement is made on the same height either way and never flips.
 */
export function givesRoom(room: number): boolean {
  return room < LIVE_REST_MIN_PX && room + LIVE_GIVE_PX >= LIVE_REST_MIN_PX;
}

/**
 * The notices' most (alpha.21, the review of the fit pass: four import notices, one more and a notice pushed Back and
 * Next out of CI's 1024 × 645 window, and in a shorter one cut off the last card's Dismiss): the room under the LIVE
 * block and no more than 40 % of the column, or the last card whole when it fits under LIVE (and this much at least).
 * A longer card scrolls on its own, from its end, instead of taking LIVE's room away.
 */
export const NOTICES_MIN_PX = 72;
const NOTICES_SHARE = 0.4;

/** A tall last card may use the room under LIVE, but cannot shrink LIVE to make itself fit. */
export function noticesMaxHeight(column: number, block: number, last: number): number {
  return Math.floor(
    Math.max(NOTICES_MIN_PX, Math.min(column - block, Math.max(last, column * NOTICES_SHARE))),
  );
}

/** The last card's height in the notices' place (a notice, or an import's line), with the place's own room around it. */
function lastCard(place: HTMLElement): number {
  const area = place.firstElementChild;
  const last = [
    ...place.querySelectorAll('[data-testid="operator-notice"], [data-testid="import-notice"]'),
  ].at(-1);
  if (!(area instanceof HTMLElement) || !(last instanceof HTMLElement)) return 0;
  const style = getComputedStyle(area);
  return last.offsetHeight + Number.parseFloat(style.paddingTop) + Number.parseFloat(style.paddingBottom);
}

/**
 * The live column (alpha.20.2, the owner's "this stays still everything else is scrollable in this window"): the
 * LIVE block (the picture, Back and Next, what plays and its time, the levels) stands still at the top, and the rest
 * (Audio and what follows) scrolls on its own under it. A window too short to leave the rest LIVE_REST_MIN_PX, even
 * with the block giving LIVE_GIVE_PX where that is enough (givesRoom), scrolls the whole column instead, as before, so
 * nothing is ever out of reach; so does a short window whose open Chat section's messages would not fit whole under the
 * block (live-stand.ts, wholeFitsUnderLive), though not one up to 740 px tall, where the open panel scrolls in its own
 * room and LIVE stands (alpha.28: below 700, ui29 P4e; up to 740, the owner's "Yes, up to 740", 11 Dec 2026).
 * Positioned, both ways, so what is placed out of the flow in it (Audio's lists' screen-reader status lines,
 * select-many.tsx) is held and scrolled by what scrolls.
 *
 * The notices stand at its foot (alpha.21, the fit pass: floating over the column, a long one covered its controls):
 * they take their room from what scrolls, never from the LIVE block (NOTICES_MIN_PX: at most the room under it), and
 * the column's own box never changes, so nothing moves as one comes and goes and nothing is ever under one.
 */
export function LiveColumn({ still, rest }: { still: ReactNode; rest: ReactNode }) {
  const column = useRef<HTMLElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const block = useRef<HTMLDivElement>(null);
  const foot = useRef<HTMLDivElement>(null);
  const [stands, setStands] = useState(true);
  const [gives, setGives] = useState(false);
  const room = useRef<HTMLDivElement>(null);
  const [wholeFits, setWholeFits] = useState(true);
  const judged = useRef(true);
  const carried = useRef<number | null>(null);
  const standing = stands && wholeFits;
  useLayoutEffect(() => {
    const c = column.current;
    const s = scroller.current;
    const b = block.current;
    const f = foot.current;
    if (!c || !s || !b || !f) return;
    // The scroller keeps its gutter in both layouts (alpha.25). Standing or scrolling therefore gives the
    // picture and show controls exactly the same width, and the measured block height needs no scrollbar estimate.
    const choose = () => {
      const height = b.offsetHeight;
      f.style.maxHeight = `${String(noticesMaxHeight(c.clientHeight, height, lastCard(f)))}px`;
      // The room as the block leaves it giving nothing, its own height the same either way (givesRoom).
      const left = c.clientHeight - f.offsetHeight - height;
      const give = givesRoom(left);
      setGives(give);
      setStands(left + (give ? LIVE_GIVE_PX : 0) >= LIVE_REST_MIN_PX);
    };
    choose();
    const seen = new ResizeObserver(choose);
    seen.observe(c);
    seen.observe(s);
    seen.observe(b);
    seen.observe(f);
    // A notice coming or going, which may not change the place's own size once it is at its most.
    const told = new MutationObserver(choose);
    told.observe(f, { childList: true, subtree: true });
    // The notices' place while this column is up.
    useNoticePlace.setState({ place: f });
    return () => {
      seen.disconnect();
      told.disconnect();
      if (useNoticePlace.getState().place === f) useNoticePlace.setState({ place: null });
    };
  }, []);
  // What is open under the block must fit there to be seen (alpha.25, live-stand.ts: wholeFitsUnderLive), judged apart
  // from the room above and heard as a section opens or folds (what the room holds changes size).
  useLayoutEffect(() => {
    const c = column.current;
    const s = scroller.current;
    const b = block.current;
    const f = foot.current;
    const r = room.current;
    if (!c || !s || !b || !f || !r) return;
    const short = window.matchMedia(SHORT_WINDOW);
    const ownRoom = window.matchMedia(OWN_ROOM_WINDOW);
    const judge = () => {
      const parts = [...r.querySelectorAll<HTMLElement>('[data-live-whole]')];
      const fits = wholeFitsUnderLive({
        room: c.clientHeight - f.offsetHeight - b.offsetHeight,
        whole: Math.max(0, ...parts.map((part) => wholeNeeds(r, part))),
        short: short.matches,
        ownRoom: ownRoom.matches,
      });
      if (fits === judged.current) return;
      // Where the sections were scrolled to (one of the two scrolls, the other at 0), kept as the column takes the
      // scrolling over or gives it back, so the heading just pressed stays under the pointer.
      carried.current = r.scrollTop + s.scrollTop;
      judged.current = fits;
      setWholeFits(fits);
    };
    judge();
    const seen = new ResizeObserver(judge);
    seen.observe(c);
    seen.observe(b);
    seen.observe(f);
    // What the room holds (live-stand.ts).
    const unheard = hearRoom(r, judge);
    short.addEventListener('change', judge);
    ownRoom.addEventListener('change', judge);
    return () => {
      seen.disconnect();
      unheard();
      short.removeEventListener('change', judge);
      ownRoom.removeEventListener('change', judge);
    };
  }, []);
  // The carried scroll, given to what scrolls now: run on every judgement, so one made while the room was too short
  // anyway (the column already scrolling, a no-op here) is never left over for a later change.
  useLayoutEffect(() => {
    const at = carried.current;
    carried.current = null;
    const now = standing ? room.current : scroller.current;
    if (at !== null && now) now.scrollTop = at;
  }, [standing, wholeFits]);
  return (
    <aside
      ref={column}
      className="relative flex min-h-0 flex-1 flex-col overflow-hidden"
      aria-label="Live"
      data-testid="live-column"
      data-still={standing ? 'true' : 'false'}
    >
      <div
        ref={scroller}
        className={cx(
          'relative flex min-h-0 flex-1 flex-col [scrollbar-gutter:stable]',
          standing ? 'overflow-hidden' : 'overflow-y-auto pb-3',
        )}
        data-testid="live-scroll"
      >
        {/* Its top up by LIVE_GIVE_PX where that alone lets it stand (givesRoom): a style, so what follows the LIVE box's
            place hears it move (ui/structure-warm-up.tsx followPlace). */}
        <div
          ref={block}
          className="shrink-0"
          style={gives ? { marginTop: -LIVE_GIVE_PX } : undefined}
          data-testid="live-still"
        >
          {still}
        </div>
        <div
          ref={room}
          className={cx(
            'relative border-t border-line',
            standing ? 'min-h-0 flex-1 overflow-y-auto pb-3' : 'shrink-0',
          )}
          data-testid="live-rest"
        >
          {/* The verdict, to what the rest lays out by it (the rail's dock), in this same render (live-standing.ts). */}
          <LiveStanding.Provider value={standing}>{rest}</LiveStanding.Provider>
        </div>
      </div>
      {/* The notices (operator/StatusBar.tsx, NoticeArea), when there are any: from their end (column-reverse), so the
          last card is in sight when they scroll. */}
      <div
        ref={foot}
        className="flex shrink-0 flex-col-reverse overflow-x-hidden overflow-y-auto"
        data-testid="notice-place"
      />
    </aside>
  );
}
