/**
 * The LIVE block's height as it is while it stands (alpha.24): what LiveColumn judges by. While the whole column
 * scrolls, a scrollbar that takes room (Windows'; a Mac's floats over) narrows the block, and its picture is shorter by
 * as much, at its own shape. Judged by that height, the block would stand, widen, grow, stop standing and narrow again,
 * round and round (CI's Windows, 1024 × 645, the live column at 380 px). So what the scrollbar took from the picture is
 * added back, rounded up, and a pixel more (the review of uilook 6e6d4fea2, SHOULD-2): the heights and widths it is
 * worked out from are each rounded, so where what the scrollbar takes is a few hundredths over a whole number the
 * estimate could come out a pixel under what standing gives back, and in that one pixel of window heights the choice
 * would flip again. With the pixel, a block that scrolls stands again only with a pixel to spare.
 */
export function blockAsItStands({
  block,
  scrollbar,
  picture,
}: {
  /** The block's height now (px). */
  block: number;
  /** The width a scrollbar beside it takes now (px; 0 while it stands, or where scrollbars float). */
  scrollbar: number;
  /** The live picture's box now, or null before it is drawn. */
  picture: { width: number; height: number } | null;
}): number {
  if (scrollbar <= 0 || !picture || picture.width <= 0) return block;
  return block + Math.ceil((scrollbar * picture.height) / picture.width) + 1;
}

/**
 * A short window: LivePreview's pictureBox (`[@media(max-height:740px)]`), where the short picture leaves the sections
 * their room and the LIVE block stands in windows as low as CI's 1024 × 645 (alpha.25, live rows2).
 */
export const SHORT_WINDOW = '(max-height: 740px)';

/** The room's own edges while the block stands (LiveColumn's live-rest): its top line, 1 px, and its foot, 12 px. */
export const REST_EDGES_PX = 13;

/**
 * Whether what is open under a still LIVE block can be seen there (alpha.25, live rows2 with the Chat section). In a
 * short window a part that scrolls on its own and must be seen whole (the Chat section's messages, `data-live-whole`)
 * never goes into a room shorter than itself: the whole column scrolls instead, as in alpha.25 C, so the chat's
 * messages, its box for writing and its people can be brought into sight together (chat-operator.spec.ts,
 * chat-safety.spec.ts). From 741 px up the block stands as it always has (the owner's alpha.20.2 rule;
 * live-column.spec.ts at 1410 × 900).
 */
export function wholeFitsUnderLive({
  room,
  whole,
  short,
}: {
  /** The room under the block while it stands (px): the column, less the block and the notices. */
  room: number;
  /** The tallest open part that must be seen whole (px; 0 with none open). */
  whole: number;
  /** The window is short (SHORT_WINDOW). */
  short: boolean;
}): boolean {
  return !short || whole <= 0 || room - REST_EDGES_PX >= whole;
}

/**
 * Hear what the room under the block holds change, so LiveColumn judges again whether it fits there
 * (wholeFitsUnderLive): its own child (the rest's root, whose children are the sections: no box of ours goes between,
 * as look-depth.css styles live-rest > div > *), heard again if it is ever a new one. Returns what stops hearing it.
 */
export function hearRoom(room: Element, judge: () => void): () => void {
  const seen = new ResizeObserver(judge);
  const held = () => {
    for (const child of room.children) seen.observe(child);
  };
  held();
  const swapped = new MutationObserver(() => {
    held();
    judge();
  });
  swapped.observe(room, { childList: true });
  return () => {
    seen.disconnect();
    swapped.disconnect();
  };
}
