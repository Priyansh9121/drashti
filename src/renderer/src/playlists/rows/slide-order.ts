import type { PresentationDoc } from '../../../../shared/library/library';
import { itemPlayOrder } from '../../../../shared/playlists/order';
import type { ItemOrder, PlaylistItemInfo } from '../../../../shared/playlists/playlists';

/*
 * A slide's row dragged in the playlist (Session 55, Part 4b). Within its deck or presentation it changes this item's
 * own order of slides; out of it, anywhere else in the playlist, it becomes an item of its own (the same presentation,
 * that slide alone), the deck's item keeping the rest. These work out the orders sent to the main process: the item's
 * (and the new item's), never the library's presentation. Each starts from the order the item plays now (an
 * arrangement's repeats too), so what the operator sees is what moves. The keyboard's way (Alt+↑ ↓ on a slide's row, a
 * place within its deck) lands it as its drag there would.
 */

type PresentationItem = Extract<PlaylistItemInfo, { kind: 'presentation' }>;
export type OwnOrder = Extract<ItemOrder, { mode: 'slides' }>;

/** The slides the item plays now, by id, in its order. */
const playedIds = (item: PresentationItem, doc: PresentationDoc): string[] =>
  itemPlayOrder(doc, item.order, item.id).slides.map((s) => s.slide.id);

/**
 * The item's new own order of these slides. The item that holds the deck's slides knows every slide the presentation
 * has now (one added later plays at its end); an item made of a slide dragged out stays without, never taking one.
 */
function ownOrder(item: PresentationItem, doc: PresentationDoc, slideIds: string[]): OwnOrder {
  const holdsDeck = item.order.mode !== 'slides' || item.order.known !== undefined;
  return holdsDeck
    ? { mode: 'slides', slideIds, known: doc.groups.flatMap((g) => g.slides.map((s) => s.id)) }
    : { mode: 'slides', slideIds };
}

/**
 * The slide at `from` in the order the item plays, dropped before the one now at `to` (the end at its length): the
 * item's new own order, or null when it lands where it was.
 */
export function moveSlideWithin(
  item: PresentationItem,
  doc: PresentationDoc,
  from: number,
  to: number,
): OwnOrder | null {
  const ids = playedIds(item, doc);
  const moved = ids[from];
  if (moved === undefined || to === from || to === from + 1 || to < 0 || to > ids.length) return null;
  const rest = ids.filter((_, i) => i !== from);
  return ownOrder(item, doc, rest.toSpliced(to > from ? to - 1 : to, 0, moved));
}

/**
 * The slide at `from` a place up (-1) or down (1) within its item (Alt+↑ ↓ on its row), landing as its drag there
 * would: the item's new own order, or null at the item's first or last row, where it stays put (a key never takes it
 * into another item).
 */
export function stepSlideWithin(
  item: PresentationItem,
  doc: PresentationDoc,
  from: number,
  step: -1 | 1,
): OwnOrder | null {
  return moveSlideWithin(item, doc, from, step < 0 ? from - 1 : from + 2);
}

/**
 * A slide's row known by what it plays, not by where it is: its slide, and which time (from 0) that slide comes in the
 * item's order (an arrangement plays a slide more than once). It finds the row again once the order has changed.
 */
export interface SlideRowAt {
  slideId: string;
  time: number;
}

/** The row at `position` in the order the item plays now, or null past its end. */
export function slideRowAt(
  item: PresentationItem,
  doc: PresentationDoc,
  position: number,
): SlideRowAt | null {
  const ids = playedIds(item, doc);
  const slideId = ids[position];
  if (slideId === undefined) return null;
  return { slideId, time: ids.slice(0, position).filter((id) => id === slideId).length };
}

/** Where that row is in the order the item plays now: -1 when it is not there (its slide deleted, or taken out). */
export function placeOfRow(item: PresentationItem, doc: PresentationDoc, row: SlideRowAt): number {
  let seen = 0;
  return playedIds(item, doc).findIndex((id) => id === row.slideId && seen++ === row.time);
}

/**
 * The slide at `position` taken out of the item: the item keeps the rest, in the order it plays them, and the slide
 * becomes an item of its own. Null when it is the item's only slide (nothing to split: the item itself moves).
 */
export function takeSlideOut(
  item: PresentationItem,
  doc: PresentationDoc,
  position: number,
): { slideId: string; rest: OwnOrder; alone: OwnOrder } | null {
  const ids = playedIds(item, doc);
  const slideId = ids[position];
  if (slideId === undefined || ids.length < 2) return null;
  return {
    slideId,
    rest: ownOrder(
      item,
      doc,
      ids.filter((_, i) => i !== position),
    ),
    alone: { mode: 'slides', slideIds: [slideId] },
  };
}
