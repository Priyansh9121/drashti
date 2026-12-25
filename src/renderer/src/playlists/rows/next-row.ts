import type { LiveCursor, UpNext } from '../../../../shared/engine/state';

/** A slide's row in the running order (or in the library's slides), as Next is matched to it. */
export interface NextRowAt {
  presentationId: string;
  /**
   * The playlist item it plays from: null for the library's slides, which mark what is up whatever item plays it
   * (as their LIVE does), and so what goes next.
   */
  itemId: string | null;
  arrangementId: string | null;
  /** Its place in the order it plays (an arrangement can show a slide more than once). */
  position: number;
  slideId: string;
  /** A Repeat Slides playlist's step: matched by its slide. */
  repeat?: boolean;
}

/** The slide Next will put up, and the order playing now, as much as a row needs of them. */
export interface NextAt {
  presentationId: string;
  slideId: string;
  /** The item Next starts (or one cued), or null for the next slide in the order playing now. */
  itemId: string | null;
  slideIndex: number;
  live: { presentationId: string | null; itemId: string | null; arrangementId: string | null } | null;
}

/** Where Next goes, from the engine's `next` and `live`: null unless a slide goes up next. */
export function nextAt(next: UpNext | null | undefined, live: LiveCursor | null | undefined): NextAt | null {
  if (next?.kind !== 'slide') return null;
  return {
    presentationId: next.presentationId,
    slideId: next.slide.id,
    itemId: next.itemId,
    slideIndex: next.slideIndex,
    live: live
      ? {
          presentationId: live.presentationId,
          itemId: live.playlist?.itemId ?? null,
          arrangementId: live.arrangementId,
        }
      : null,
  };
}

/**
 * The same, as a string a store's selector can give: the rows draw again only when where Next goes moved, never at
 * each of the engine's changes (as OpenPlaylist reads LIVE's row, its liveSlide).
 */
export function nextKey(at: NextAt | null): string | null {
  return at === null ? null : JSON.stringify(at);
}

/** nextKey's string read back. */
export function fromNextKey(key: string | null): NextAt | null {
  return key === null ? null : (JSON.parse(key) as NextAt);
}

/**
 * Is this the row of the slide Next will put up (alpha.28, P12 Signature 3: the NEXT row, in bhagwa)? The engine's
 * `next` names the item it starts, when it starts one; otherwise it is the next slide in the order playing now. Only
 * a slide goes up from a slide's row: a picture, a video or an input item next has no slide row to mark.
 */
export function isNextRow(next: NextAt | null, row: NextRowAt): boolean {
  if (next?.presentationId !== row.presentationId) return false;
  if (row.repeat === true) return next.slideId === row.slideId;
  // The first slide of an item Next starts (or of one cued): that item's row only.
  if (next.itemId !== null) return next.itemId === row.itemId && next.slideIndex === row.position;
  // The next slide in the order playing now: from this row's item (or the library's), in the same arrangement.
  const { live } = next;
  if (live?.presentationId !== next.presentationId) return false;
  if (row.itemId !== null && live.itemId !== row.itemId) return false;
  return live.arrangementId === row.arrangementId
    ? next.slideIndex === row.position
    : row.itemId === null && next.slideId === row.slideId;
}
