import { type ReactNode, useLayoutEffect, useRef, useState } from 'react';
import { cx } from '../ui/cx';
import {
  COMPACT_WINDOW,
  hearRoom,
  OWN_ROOM_WINDOW,
  SHORT_WINDOW,
  wholeFitsUnderLive,
  wholeNeeds,
} from './live-stand';
import { LiveStanding } from './live-standing';
import { useNoticePlace } from './notice-place';
// The live column in each Layout (alpha.28 UI pass, P4): saral, ek, rekha (P0-contract.md).
import './layout-live.css';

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
 * LIVE_REST_MIN_PX by no more than what it gives, and never in a `compact` window (below 700 px tall, COMPACT_WINDOW),
 * where the block is compact and nothing in it changes, as its spacing never gives there (alpha.28.1: with the status
 * bar's room the column's, LIVE's own rows coming in Simple Mode at 1024 × 645 left 138, and its top went up as they
 * came, LIVE's picture, Back and Next with it: video-cue-still :608; the whole column scrolls there instead, as it did
 * with the bar). The block's own height never changes as it gives (its top goes up by a margin, which its offsetHeight
 * leaves out), so the judgement is made on the same height either way and never flips.
 */
export function givesRoom(room: number, compact = false): boolean {
  return !compact && room < LIVE_REST_MIN_PX && room + LIVE_GIVE_PX >= LIVE_REST_MIN_PX;
}

/**
 * The most the LIVE block gives of its empty spacing where the room under it is short by more than LIVE_GIVE_PX (the
 * lead, 11 Dec 2026, option A, under the owner's "answer for me"): from 1400 px wide LIVE is 420 (P3b), its picture 23
 * px taller, and Simple Mode at 1400 × 700 to 723 left 115 to 139 px, so the whole column scrolled with nothing open,
 * against the owner's "LIVE stands up to 740". Pro Mode with a video input left 134 at 1280 × 700 and 112 to 114 at
 * 1400 × 700 to 702: 28 px, all of the block's empty spacing with the row under Next and Back (GIVE_SLOTS), so every
 * window from 700 up to 740 stands with nothing open (the lead, ~18:2x, raising 25 to 28).
 */
export const LIVE_SPACING_GIVE_MAX_PX = 28;

/**
 * The block's empty spacing that gives, least seen first, and how much each gives at most (px): the section's top over
 * the LIVE word (12 → 4), the gap under that word (8 → 4), over Next and Back (8 → 4), over the row under them (Simple
 * Mode's Record, Pro Mode's video input: 8 → 4), then the levels' top and bottom (8 → 4 each). Each is an element's
 * padding or margin of `calc(base - var(--live-give-<slot>, 0px))` that names its slots in `data-live-give`.
 */
export const GIVE_SLOTS = { top: 8, gap: 4, next: 4, row: 4, 'levels-top': 4, 'levels-bottom': 4 } as const;
type GiveSlot = keyof typeof GIVE_SLOTS;
const isGiveSlot = (name: string): name is GiveSlot => Object.hasOwn(GIVE_SLOTS, name);

/**
 * What the block gives of its empty spacing with `room` under it as it gives nothing (px): exactly what is short of
 * LIVE_REST_MIN_PX, where that is more than LIVE_GIVE_PX covers (givesRoom) and no more than
 * LIVE_SPACING_GIVE_MAX_PX; else nothing. Where it stands as it is, nothing moves.
 */
export function spacingGive(room: number): number {
  const short = Math.ceil(LIVE_REST_MIN_PX - room);
  if (givesRoom(room) || short <= 0 || short > LIVE_SPACING_GIVE_MAX_PX) return 0;
  return short;
}

/** `give` px taken from the slots there (`slots`, in the block's order), each in turn up to what it gives. */
export function spacingTakes(give: number, slots: readonly string[]): Partial<Record<GiveSlot, number>> {
  const takes: Partial<Record<GiveSlot, number>> = {};
  let left = give;
  for (const slot of slots) {
    if (left <= 0) break;
    if (!isGiveSlot(slot) || takes[slot] !== undefined) continue;
    const take = Math.min(GIVE_SLOTS[slot], left);
    takes[slot] = take;
    left -= take;
  }
  return takes;
}

/**
 * Less than a pixel more where all of the block's empty spacing is not quite enough (the lead, 11 Dec ~19:3x, (c): no
 * tolerance on LIVE_REST_MIN_PX, as half a pixel over can still bring up a classic Windows scrollbar). Pro Mode with a
 * video input at 1400 × 700, its block 471.5 px, left 111.5: 28.5 short, half a pixel more than
 * LIVE_SPACING_GIVE_MAX_PX. That remainder, at the cap only and only under a pixel, comes out of the gap between Back
 * and Next and the line under them (LIVE_REMAINDER_GAP_PX, the least seen of what is not empty spacing), never below
 * LIVE_REMAINDER_GAP_MIN_PX: the element marked `data-live-remainder` pulls that line up by `--live-give-under`.
 */
export const LIVE_REMAINDER_GAP_PX = 6;
export const LIVE_REMAINDER_GAP_MIN_PX = 5;

/**
 * What is left under a pixel (px) with `room` under the block as it gives nothing, measured to the fraction of a pixel:
 * what is short beyond LIVE_SPACING_GIVE_MAX_PX, in layout's 1/64 px and at least what is short (a measurement's float
 * noise never counts), where that is more than nothing and less than a pixel; else nothing.
 */
export function remainderGive(room: number): number {
  const over = Math.ceil((LIVE_REST_MIN_PX - LIVE_SPACING_GIVE_MAX_PX - room) * 64 - 1e-3) / 64;
  if (over <= 0 || over >= 1) return 0;
  return Math.min(over, LIVE_REMAINDER_GAP_PX - LIVE_REMAINDER_GAP_MIN_PX);
}

/**
 * The block's height (px, `height` as it is) with nothing in it that comes and goes: the time bars, LIVE's own rows and
 * the resume offers, all between the next line and the part with Record and the levels, and the next line's own second
 * row, for a long name. What the block gives is judged by it, so it is one thing for one window: until alpha.31 a sound
 * starting left the rest short in some windows, the block gave its spacing, and LIVE's picture, Back and Next went up
 * 11 px under the operator's hand (Simple Mode at 1180 × 765).
 */
function restingHeight(block: HTMLElement, height: number): number {
  const line = block.querySelector('[data-testid="next-line"]');
  const levels = [...block.children].find((part) => part.querySelector('[data-live-give~="levels-bottom"]'));
  if (!line || !levels) return height;
  const least = Number.parseFloat(getComputedStyle(line).minHeight);
  const between = levels.getBoundingClientRect().top - line.getBoundingClientRect().top - least;
  return height - Math.max(0, Math.round(between));
}

/** The slots in the block (each element's `data-live-give`, in its order). */
function slotsIn(block: HTMLElement): string[] {
  return [...block.querySelectorAll<HTMLElement>('[data-live-give]')].flatMap((el) =>
    (el.dataset['liveGive'] ?? '').split(' ').filter(isGiveSlot),
  );
}

/**
 * The block's spacing set to give `takes` and `under` (its slots' variables, the gap's, and `data-give` for what it
 * gives in all).
 */
function giveSpacing(block: HTMLElement, takes: Partial<Record<GiveSlot, number>>, under: number): void {
  let all = under;
  if (under > 0) block.style.setProperty('--live-give-under', `${String(under)}px`);
  else block.style.removeProperty('--live-give-under');
  for (const slot of Object.keys(GIVE_SLOTS) as GiveSlot[]) {
    const take = takes[slot] ?? 0;
    all += take;
    if (take > 0) block.style.setProperty(`--live-give-${slot}`, `${String(take)}px`);
    else block.style.removeProperty(`--live-give-${slot}`);
  }
  if (all > 0) block.dataset['give'] = String(all);
  else delete block.dataset['give'];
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

/**
 * What of the notices' place the LIVE block is judged with (px): the passing notices' room in it, never the status
 * cards' (operator/StatusBar.tsx's, the status bar's until alpha.28.1). Those say how things stand (both screens off,
 * a mute, the screens' line, the access list, a task); judged with them, their coming made the block give its spacing
 * and moved LIVE's picture and controls (status-bar-review MUST-1, 1280 × 720: 8 to 18 px). They take their room from
 * what scrolls, as the notices do, and nothing in the block moves as they come and go.
 */
export function passingHeight(place: HTMLElement, exact = false): number {
  // As before with no card in sight: its whole pixels, or to the fraction of a pixel where LIVE is judged so.
  const whole = exact ? place.getBoundingClientRect().height : place.offsetHeight;
  const cards = place.querySelector<HTMLElement>('[data-testid="status-cards"]')?.offsetHeight ?? 0;
  if (cards === 0) return whole;
  return Math.min(whole, Math.max(0, place.scrollHeight - cards));
}

/**
 * What of the notices' place is wanted whole (px), with the place's own room around it: the newest notice (or an
 * import's line) and the status cards after it, at the place's end, the end kept in sight (operator/StatusBar.tsx,
 * NoticeArea). Since alpha.28.1, when the cards came there from the status bar: counted, so a long notice (a backup's
 * folder) never scrolls a warning's OK out of sight where the room allows both (scheduled-backups :210).
 */
export function wantedWhole(place: HTMLElement): number {
  const area = place.firstElementChild;
  // Notices folded into one stack (motion/notice-stack31.ts): the front one whole, with the edges over it and "2 more".
  const stack = place.querySelector<HTMLElement>("[data-stack31='folded']");
  if (stack) return stack.offsetHeight;
  const last =
    place.querySelector<HTMLElement>("[data-stand31='front']") ??
    ([...place.querySelectorAll('[data-testid="operator-notice"], [data-testid="import-notice"]')].at(-1) as
      HTMLElement | undefined);
  const cards = place.querySelector<HTMLElement>('[data-testid="status-cards"]')?.offsetHeight ?? 0;
  const notice = last?.offsetHeight ?? 0;
  if (!area || notice + cards === 0) return 0;
  const style = getComputedStyle(area);
  return notice + cards + Number.parseFloat(style.paddingTop) + Number.parseFloat(style.paddingBottom);
}

/**
 * The live column (alpha.20.2, the owner's "this stays still everything else is scrollable in this window"): the
 * LIVE block (the picture, Back and Next, what plays and its time, the levels) stands still at the top, and the rest
 * (Audio and what follows) scrolls on its own under it. A window too short to leave the rest LIVE_REST_MIN_PX, even
 * with the block giving LIVE_GIVE_PX or up to LIVE_SPACING_GIVE_MAX_PX of its empty spacing where that is enough
 * (givesRoom, spacingGive), and at that cap less than a pixel more from the gap under Back and Next (remainderGive),
 * scrolls the whole column instead, as before, so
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
    const compact = window.matchMedia(COMPACT_WINDOW);
    const choose = () => {
      // The block's height as it gives nothing, measured so, never counted from what its slots say they give (alpha.31,
      // the owner: the column "shaking like an earthquake" in Simple Mode): two of them gave nothing in Console's layout,
      // so each judgement undid the last, at every frame. The same height either way, it never flips.
      const slots = slotsIn(b);
      giveSpacing(b, {}, 0);
      const height = b.offsetHeight;
      const exact = b.getBoundingClientRect().height;
      f.style.maxHeight = `${String(noticesMaxHeight(c.clientHeight, height, wantedWhole(f)))}px`;
      // The room under the block as it is, and the room it would leave with nothing come: no notice, no bar. It gives by
      // the second (givesRoom; spacingGive), so nothing that comes or goes moves LIVE, Back or Next, and whether it
      // stands is judged on the first.
      const left = c.clientHeight - passingHeight(f) - height;
      const atRest = c.clientHeight - restingHeight(b, height);
      const give = givesRoom(atRest, compact.matches);
      // Its empty spacing: never below 700 px tall, where the block is compact (P4e) and nothing changes, and only
      // where the slots there can give all that is short (else the whole column scrolls, as before).
      let wanted = compact.matches ? 0 : spacingGive(atRest);
      // At the cap's edge only (all of it, or more than all of it, as LIVE judges in whole pixels): what is left under a
      // pixel, measured to the fraction of one, from the gap under Back and Next where the block has it.
      const edge =
        !compact.matches &&
        (wanted === 0 || wanted === LIVE_SPACING_GIVE_MAX_PX) &&
        b.querySelector('[data-live-remainder]') !== null;
      const rest = edge
        ? remainderGive(c.getBoundingClientRect().height - passingHeight(f, true) - exact)
        : 0;
      if (rest > 0) wanted = LIVE_SPACING_GIVE_MAX_PX;
      const takes = spacingTakes(wanted, slots);
      const whole = Object.values(takes).reduce((sum, take) => sum + take, 0) === wanted;
      const spacing = whole ? wanted : 0;
      const under = whole ? rest : 0;
      giveSpacing(b, spacing > 0 ? takes : {}, under);
      setGives(give);
      setStands(under > 0 || left + (give ? LIVE_GIVE_PX : 0) + spacing >= LIVE_REST_MIN_PX);
    };
    choose();
    const seen = new ResizeObserver(choose);
    seen.observe(c);
    seen.observe(s);
    seen.observe(b);
    seen.observe(f);
    // A notice coming or going, which may not change the place's own size once it is at its most.
    const told = new MutationObserver(choose);
    told.observe(f, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['data-stack31', 'data-stand31'],
    });
    compact.addEventListener('change', choose);
    // The notices' place while this column is up.
    useNoticePlace.setState({ place: f });
    return () => {
      seen.disconnect();
      told.disconnect();
      compact.removeEventListener('change', choose);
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
        room: c.clientHeight - passingHeight(f) - b.offsetHeight,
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
      {/* Both scrollers (this and live-rest) keep a pixel of scroll padding at each edge: LIVE's 16:9 picture leaves the
          rest under it starting on a fraction of a pixel at most widths, and Windows scrolls by whole pixels only, so a
          section brought into view at an edge (Panel's block: 'nearest') stayed that fraction under it (rehearsal 2's
          motion.spec:1133). Stopping a pixel inside, the whole pixel it lands on can only bring it further in. */}
      <div
        ref={scroller}
        className={cx(
          'relative flex min-h-0 flex-1 flex-col scroll-py-px [scrollbar-gutter:stable]',
          standing ? 'overflow-hidden' : 'overflow-y-auto pb-3',
        )}
        data-testid="live-scroll"
      >
        {/* Its top up by LIVE_GIVE_PX where that alone lets it stand (givesRoom): a style, so what follows the LIVE box's
            place hears it move (ui/structure-warm-up.tsx followPlace). Where it is short by more, its empty spacing
            gives (spacingGive): its slots' variables, set on it by `choose`, never by React. */}
        <div
          ref={block}
          className="shrink-0"
          style={gives ? { marginTop: -LIVE_GIVE_PX } : undefined}
          data-testid="live-still"
          // LIVE's block (live-stand.ts LIVE_BLOCK): what holds it is never scrolled unasked.
          data-live-block=""
        >
          {still}
        </div>
        <div
          ref={room}
          className={cx(
            'relative scroll-py-px border-t border-line',
            // Standing, it keeps no scrollbar's room: the tools' box fills it (ToolDock.tsx, h-full), and what scrolls is
            // the box inside (tool-drawer-scroll), which keeps what it holds, so this never scrolls, nor draws a bar where
            // bars take room (Windows, CI's Mac VM), and the tools line up with LIVE's picture at both edges (GA28b's
            // look-depth :563: a bar's room kept here put them 10 px inside it; a25-rail-drawer's bars cases).
            standing ? 'min-h-0 flex-1 overflow-y-auto pb-3' : 'shrink-0',
          )}
          data-testid="live-rest"
        >
          {/* The verdict, to what the rest lays out by it (the rail's dock), in this same render (live-standing.ts). */}
          <LiveStanding.Provider value={standing}>{rest}</LiveStanding.Provider>
        </div>
      </div>
      {/* The notices (operator/StatusBar.tsx, NoticeArea), when there are any: from their end (column-reverse), so the
          last card is in sight when they scroll: the status cards since alpha.28.1, which close it (the status bar's
          until then, always in sight), the newest notice over them. */}
      <div
        ref={foot}
        className="flex shrink-0 flex-col-reverse overflow-x-hidden overflow-y-auto"
        data-testid="notice-place"
      />
    </aside>
  );
}
