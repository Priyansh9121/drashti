import { create } from 'zustand';
import { NOTICE_LEAST_PX, TOOL_HEAD_PX } from '../live/live-tool-split';

/**
 * Where the notices stand (alpha.21, the fit pass: a notice floating over the live column covered its controls, the
 * levels' Sound on and Audio's buttons): the live column's foot, which LiveColumn gives while it is up, so a notice
 * takes its room from what scrolls under the LIVE block and lies over nothing; null without one (the practice show),
 * where they float in the window's bottom-right corner as before.
 */
export const useNoticePlace = create<{ place: HTMLElement | null; hidden: number }>(() => ({
  place: null,
  /** How many cards of Pro Mode's place are out of sight in it now (countHidden31). */
  hidden: 0,
}));

/**
 * What of the notices' place is wanted whole (px), with the place's own room around it: the newest notice (or an
 * import's line) and the status cards after it, at the place's end, the end kept in sight (operator/notices/StatusBar.tsx,
 * NoticeArea). Since alpha.28.1, when the cards came there from the status bar: counted, so a long notice (a backup's
 * folder) never scrolls a warning's OK out of sight where the room allows both (scheduled-backups :210).
 */
export function wantedWhole(place: HTMLElement): number {
  const area = place.firstElementChild;
  // Of notices in a stack (motion/notices/notice-stack.css) the front one, with the edges over it and "2 more": as much open as
  // folded, so that nothing turns on whether they are open.
  const front = place.querySelector<HTMLElement>("[data-stack] [data-stand='front']");
  const over = front ? Number.parseFloat(getComputedStyle(front).getPropertyValue('--over')) : 0;
  const last =
    front ??
    ([...place.querySelectorAll('[data-testid="operator-notice"], [data-testid="import-notice"]')].at(-1) as
      HTMLElement | undefined);
  const cards = place.querySelector<HTMLElement>('[data-testid="status-cards"]')?.offsetHeight ?? 0;
  const notice = last?.offsetHeight ?? 0;
  if (!area || notice + cards === 0) return 0;
  const style = getComputedStyle(area);
  return notice + over + cards + Number.parseFloat(style.paddingTop) + Number.parseFloat(style.paddingBottom);
}

/** The notices' usual most, in LIVE's column and in the tool slot: this share of it, and this much at least. */
export const NOTICES_MIN_PX = 72;
export const NOTICES_SHARE = 0.4;
/** What every card keeps free over it (mt-1). */
const CARD_GAP_PX = 4;

/** What stands in the tool slot's notices' place (px), each as tall as it is. */
export interface InTool31 {
  /** The tool slot. */
  readonly slot: number;
  /** The room under the last card. */
  readonly under: number;
  /** The front message, or 0 with none. */
  readonly front: number;
  /** The room over it that says how many wait, while more than one stands; else 0. */
  readonly count: number;
  /** The status cards, from the last one up. */
  readonly cards: readonly number[];
  /** Whether the last of them is about the hall itself (`data-hall`): a screen computer offline, or a mirrored screen. */
  readonly hall?: boolean;
}

/**
 * How high Pro Mode's place may be, whether the front message stands at its end (which is what is in sight), under the
 * status cards, and whether the messages may lie folded (alpha.31: three status cards filled the place, and a message
 * stood over its top edge, out of sight and of reach).
 * 1. All that is wanted is whole, wherever it leaves the open tool NOTICES_MIN_PX under its header: Show, Start and Stop.
 * 2. Where it does not, the message comes first, then as many whole status cards as leave the tool that; the others are
 *    scrolled to. The message itself is whole wherever it goes under the header, and a longer one with one card over it.
 * 3. But one longer than the place's usual most, with no room for a whole status card over it, stays over them as before,
 *    so that it takes no warning's OK out of sight (scheduled-backups :210); not in the shortest window, where nothing of
 *    it would be seen.
 * 4. A card about the hall itself is always whole, with the message wherever both go in, and else alone: nothing else in
 *    the window says it (alpha.31: a 1366 × 768 laptop at 125 % has 44 px for all of them over an open tool).
 */
export function inTool31({ slot, under, front, count, cards, hall = false }: InTool31): {
  height: number;
  frontFirst: boolean;
  folds: boolean;
} {
  const room = Math.max(NOTICE_LEAST_PX, slot - TOOL_HEAD_PX);
  const usual = Math.min(room, Math.max(NOTICES_MIN_PX, slot * NOTICES_SHARE));
  const alone = under + front;
  const said = front === 0 ? under : alone + (count || CARD_GAP_PX);
  const wanted = said + cards.reduce((sum, card) => sum + CARD_GAP_PX + card, 0);
  const most = Math.max(usual, room - NOTICES_MIN_PX);
  if (wanted <= most) return { height: Math.floor(Math.max(usual, wanted)), frontFirst: false, folds: true };
  const withOne = alone + CARD_GAP_PX + (cards[0] ?? 0);
  if (front > 0 && cards.length > 0 && alone > usual && withOne > room && room >= NOTICES_MIN_PX)
    return { height: room, frontFirst: false, folds: false };
  const last = cards[0] ?? 0;
  if (hall && front > 0 && said + last > room)
    return { height: Math.min(room, under + last), frontFirst: false, folds: false };
  const folds = said <= room;
  // Where each one's top is, from the place's end up. Never folded, the others lie between the message and the cards.
  const tops = front === 0 ? [] : [folds && count > 0 ? said : alone];
  let top = said;
  if (folds || count === 0)
    for (const card of cards) {
      tops.push(top + card);
      top += card + CARD_GAP_PX;
    }
  // At least the message, and the last card: the hall's, or (a warning's OK) with one too long for the usual most.
  const least =
    [tops[front > 0 && (hall || alone > usual) ? 1 : 0], tops[0]].find(
      (at) => at !== undefined && at <= room,
    ) ?? room;
  const height = Math.max(least, tops.filter((at) => at <= most).at(-1) ?? 0);
  return { height, frontFirst: front > 0, folds };
}

/** The messages that have stood in front in the tool slot, each brought into sight as it came there. */
const fronted = new WeakSet<Element>();
/** How many status cards stood at the place's end at the last look; none while a message stood there. */
let ended = 0;

/**
 * As tall as it is, up to the next whole pixel. offsetHeight rounds: a card between two lines of 1 px is a third of a
 * pixel taller at 150 %, and a place that much short of its cards has a scroll bar (Windows') for a pixel.
 */
const tall = (card: Element): number => Math.ceil(Number.parseFloat(getComputedStyle(card).height) || 0);

/** Gives Pro Mode's place its height and order by what stands in it now. Returns whether the messages may lie folded. */
export function fitInTool31(place: HTMLElement): boolean {
  const area = place.firstElementChild;
  if (!area || !place.parentElement) return true;
  const style = getComputedStyle(area);
  const drawn = [...place.querySelectorAll<HTMLElement>('[data-testid="status-cards"] [data-notice-card]')]
    .filter((card) => tall(card) > 0)
    .reverse();
  // Those about the hall itself are drawn last (motion/notices/notice-stack.css).
  const ofHall = (card: Element) => card.hasAttribute('data-hall');
  const cards = [...drawn.filter(ofHall), ...drawn.filter((card) => !ofHall(card))].map(tall);
  const front = place.querySelector<HTMLElement>("[data-stand='front']");
  const under = Number.parseFloat(style.paddingBottom);
  const { height, frontFirst, folds } = inTool31({
    slot: place.parentElement.clientHeight,
    under,
    front: front ? tall(front) : 0,
    count: area.hasAttribute('data-stack') ? Number.parseFloat(style.getPropertyValue('--over')) : 0,
    cards,
    hall: drawn.some(ofHall),
  });
  place.style.maxHeight = `${String(height)}px`;
  place.toggleAttribute('data-front31', frontFirst);
  // New there, or there again as the status cards that took the end for a while have gone.
  if (front && frontFirst && (ended > 0 || !fronted.has(front))) {
    fronted.add(front);
    // The place scrolls from its end. One too long for it is shown from its start: its first words and its Dismiss.
    place.scrollTop = Math.min(0, height - under - front.offsetHeight);
  }
  // One more status card stands at the end: it is brought into sight with its button. Under a long message shown from its
  // start it came out of sight, and nothing told of it (scheduled-backups :210).
  const atEnd = frontFirst ? 0 : cards.length;
  if (atEnd > ended) place.scrollTop = 0;
  ended = atEnd;
  return folds;
}

/**
 * The cards of Pro Mode's place that are out of sight in it now, for the most part: over an open tool in a small window
 * the others are scrolled to, and nothing said that they are there. Not those folded behind the front message, whose
 * edges and "2 more" say so.
 */
function hiddenCards(place: HTMLElement): DOMRect[] {
  const area = place.firstElementChild;
  const cards = place.querySelectorAll('[data-notice-card]:not(:empty)');
  if (!area || cards.length === 0) return [];
  const at = place.getBoundingClientRect();
  const folded =
    area.hasAttribute('data-stack') && getComputedStyle(area).getPropertyValue('--open').trim() === '0';
  return [...cards]
    .filter((card) => !(folded && card.matches("[data-stand='behind'], [data-more]")))
    .map((card) => card.getBoundingClientRect())
    .filter(({ top, bottom, height }) => {
      const seen = Math.min(bottom, at.bottom) - Math.max(top, at.top);
      return height > 0 && seen < Math.min(height, at.height) / 2;
    });
}

/** Asked as the cards or their room change, and as the place is scrolled (motion/notices/notice-stack.ts). */
export function countHidden31(place: HTMLElement): void {
  const hidden = hiddenCards(place).length;
  if (hidden !== useNoticePlace.getState().hidden) useNoticePlace.setState({ hidden });
}

/** Brings the next card up into sight, and after the last of them the place's end again. */
export function showHidden31(place: HTMLElement): void {
  const { top } = place.getBoundingClientRect();
  const over = hiddenCards(place)
    .map((card) => card.top)
    .filter((at) => at < top);
  place.scrollTop = over.length > 0 ? place.scrollTop + Math.max(...over) - CARD_GAP_PX - top : 0;
}
