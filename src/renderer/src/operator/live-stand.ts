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
 * A short window, 740 px tall or less, where what must be seen whole under a still LIVE block was measured against the
 * room left (alpha.25, live rows2, until alpha.28: there an open panel now scrolls in its own room, OWN_ROOM_WINDOW).
 * Until alpha.28 LivePreview also squashed its picture in all of them; since alpha.28's UI (ui29 R1) it does so only
 * below 700 px tall, so from 700 to 740 the room is the column less a full-size LIVE block.
 */
export const SHORT_WINDOW = '(max-height: 740px)';

/**
 * A window below 700 px tall (alpha.28's UI, ui29 P4e, the owner's "Compact LIVE block", 10 Dec 2026): the LIVE block is
 * compact there (its whole 16:9 picture, the Audio and Video levels on one row: SoundLevels.tsx, the same line as its
 * `[@media(max-height:699px)]`). From 700 px up the block is full size (the owner kept that line, 11 Dec 2026: the
 * 1280 × 740 PiP test moved to about 780 px tall, his option b).
 */
export const COMPACT_WINDOW = '(max-height: 699px)';

/**
 * A window 740 px tall or less, every short window (SHORT_WINDOW): an open tool's panel scrolls in its own room under
 * the LIVE block, whatever it must show whole (Chat's messages, Picture in Picture's first part), and the block stands:
 * the column never scrolls for it, so LIVE never moves as a tool opens. Below 700 px tall first (alpha.28, ui29 P4e: the
 * lead's ruling under the owner's delegation, 10 Dec ~23:0x; his "LIVE must stand still when a tool opens at 1024×645
 * and 1008×681"), then up to 740, the owner's own 1280 × 720 among them (his "Yes, up to 740", 11 Dec 2026). The same
 * line as the `[@media(max-height:740px)]` of the room's size (ToolDock.tsx) and Chat's lists (ChatSection.tsx).
 */
export const OWN_ROOM_WINDOW = '(max-height: 740px)';

/** The room's own edges while the block stands (LiveColumn's live-rest): its top line, 1 px, and its foot, 12 px. */
export const REST_EDGES_PX = 13;

/**
 * Whether what is open under a still LIVE block can be seen there (alpha.25, live rows2 with the Chat section). In a
 * short window where an open panel has no room of its own, a part that scrolls on its own and must be seen whole (the
 * Chat section's messages; since alpha.27 also Picture in Picture's first part, its tiles, Show on the screens and its
 * line, PipPanel.tsx; each `data-live-whole`) never goes into a room shorter than itself: the whole column scrolls
 * instead, as in alpha.25 C, so the chat's messages, its box for writing and its people can be brought into sight
 * together (chat-operator.spec.ts, chat-safety.spec.ts). From 741 px up the block stands as it always has (the owner's
 * alpha.20.2 rule; live-column.spec.ts at 1410 × 900). `whole` must not depend on whether the block stands, or the
 * judgement could flip round and round: Chat's messages are clamp(10rem, 30vh, 20rem), the window's height only, and
 * what stands around them is laid out the same either way (wholeNeeds). Where the open panel has its own room
 * (OWN_ROOM_WINDOW: below 700 px tall since alpha.28's ui29 P4e, up to 740 since the owner's "Yes, up to 740", 11 Dec
 * 2026, so every short window) nothing is judged: the part scrolls in that room under the block, which stands.
 */
export function wholeFitsUnderLive({
  room,
  whole,
  short,
  ownRoom,
}: {
  /** The room under the block while it stands (px): the column, less the block and the notices. */
  room: number;
  /** The tallest open part that must be seen whole (px; 0 with none open). */
  whole: number;
  /** The window is short (SHORT_WINDOW). */
  short: boolean;
  /** An open panel scrolls in its own room in this window (OWN_ROOM_WINDOW). */
  ownRoom: boolean;
}): boolean {
  return ownRoom || !short || whole <= 0 || room - REST_EDGES_PX >= whole;
}

/**
 * A box in the room that a part to be seen whole scrolls in, when it is not the room itself (alpha.26): the tool rail's
 * drawer (ToolDock.tsx), under the rail's status line and beside the rail.
 */
export const WHOLE_BOX = 'data-live-whole-box';

/**
 * LIVE's block (LiveColumn.tsx: the picture, Back and Next, what plays and the levels). A box that holds it is LIVE's whole
 * column, scrolling as LIVE gives way, which nothing scrolls unasked (tool-accordion.ts followOpenTool, a28-fix-vcs696).
 */
export const LIVE_BLOCK = 'data-live-block';

/**
 * How much of the room under the block a part that must be seen whole (`data-live-whole`) needs, for
 * wholeFitsUnderLive: its own height and, where it scrolls in a box of its own in the room (WHOLE_BOX, the rail's
 * drawer), what stands around that box in the room, as laid out, inside the room's own edges (REST_EDGES_PX). Over the
 * drawer that is the rail's status line (one row of chips or two) and, under Depth, the room's top gap and the gap
 * under the status line; under it, Depth's gap under the drawer's row (look-depth.css). Counting only the room, LIVE
 * stood in short windows of about 662-740 px (CI Windows' unsized 1008 x 681, Pro Mode) over a drawer shorter than Chat's
 * messages (ui3-help-rail's reading of chat-safety.spec.ts:180). What stands around the drawer is the same whether the
 * block stands or the whole column scrolls (the dock's rows keep their order, the rail stays beside the drawer, and the
 * column keeps its width), so the judgement never flips on it. A part not drawn (hidden: 0 px) needs nothing.
 */
export function wholeNeeds(room: Element, part: HTMLElement): number {
  const own = part.offsetHeight;
  if (own <= 0) return 0;
  const box = part.closest(`[${WHOLE_BOX}]`);
  const holder = box ? [...room.children].find((child) => child.contains(box)) : undefined;
  if (!box || !holder) return own;
  const r = room.getBoundingClientRect();
  const b = box.getBoundingClientRect();
  const h = holder.getBoundingClientRect();
  // Over the box: from inside the room's top line, where the room is scrolled to counted back in.
  const over = b.top - (r.top + room.clientTop) + room.scrollTop;
  const under = h.bottom - b.bottom;
  return own + Math.max(0, over) + Math.max(0, under);
}

/**
 * Hear what the room under the block holds change, so LiveColumn judges again whether it fits there
 * (wholeFitsUnderLive): its own child (the rest's root, whose children are the sections: no box of ours goes between,
 * as look-depth.css styles live-rest > div > *), heard again if it is ever a new one; and each part that must be seen
 * whole (`data-live-whole`) wherever it is in the room, by its own size, judged as it comes or goes, and so is the box
 * such a part scrolls in (WHOLE_BOX: the rail's drawer, whose size changes as its status line wraps). With the tool rail
 * the room's child is the dock, the room's full height while the block stands, and Chat's messages open deeper, in its
 * drawer, without the dock changing size (alpha.26, the gate3 union's chat-safety.spec.ts:180). A change deeper in the
 * room that brings or takes no such part (a row added to a list; a timer's text alone never reaches it) judges nothing.
 * Returns what stops hearing it.
 */
export function hearRoom(room: Element, judge: () => void): () => void {
  const seen = new ResizeObserver(judge);
  let held: Element[] = [];
  const hold = (): boolean => {
    const now = [...room.children, ...room.querySelectorAll(`[data-live-whole], [${WHOLE_BOX}]`)];
    for (const gone of held) if (!now.includes(gone)) seen.unobserve(gone);
    // Only what is new: observing a box again starts it over, and its first size is heard again (a judgement each tick).
    for (const box of now) if (!held.includes(box)) seen.observe(box);
    const changed = now.length !== held.length || now.some((box, i) => box !== held[i]);
    held = now;
    return changed;
  };
  hold();
  const swapped = new MutationObserver(() => {
    if (hold()) judge();
  });
  swapped.observe(room, { childList: true, subtree: true });
  return () => {
    seen.disconnect();
    swapped.disconnect();
  };
}
