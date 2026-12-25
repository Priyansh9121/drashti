import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  blockAsItStands,
  COMPACT_WINDOW,
  hearRoom,
  OWN_ROOM_WINDOW,
  REST_EDGES_PX,
  SHORT_WINDOW,
  WHOLE_BOX,
  wholeFitsUnderLive,
  wholeNeeds,
} from './live-stand';

/*
 * Whether the LIVE block stands still is judged by its height as it is while it stands (alpha.24, the uilook piece; CI's
 * Windows, 1024 × 645 with the live column at 380 px: small-window.spec.ts:46's Audio toggle never stood still). While
 * the whole column scrolls, a scrollbar that takes room narrows the block, and its picture (16:9) is shorter by as
 * much: judged by that, the block would stand, widen, grow, stop standing and narrow again, round and round. Made-up
 * sizes in CSS pixels.
 */

describe('blockAsItStands', () => {
  it('is the block’s own height while nothing narrows it (standing, or a scrollbar that takes no room)', () => {
    expect(blockAsItStands({ block: 380, scrollbar: 0, picture: { width: 348, height: 196 } })).toBe(380);
  });

  it('adds back what a scrollbar beside it took from its picture, at the picture’s own shape, and a pixel to spare', () => {
    // An 11 px scrollbar: the 16:9 picture 337 wide is 6.2 px shorter than at 348, rounded up, and a pixel.
    expect(blockAsItStands({ block: 360, scrollbar: 11, picture: { width: 337, height: 190 } })).toBe(368);
    // A 4:3 picture: three quarters of the scrollbar's width, and a pixel.
    expect(blockAsItStands({ block: 300, scrollbar: 16, picture: { width: 240, height: 180 } })).toBe(313);
  });

  it('so the choice never flips: 504 px of column, 140 px wanted under the block', () => {
    const column = 504;
    const stands = (block: number) => column - block >= 140;
    // Standing, the block is 367 px: 137 px under it, too little, so the whole column scrolls.
    expect(stands(blockAsItStands({ block: 367, scrollbar: 0, picture: { width: 348, height: 196 } }))).toBe(
      false,
    );
    // Scrolling, a scrollbar makes it 360 px; judged as it would stand, it still does not stand.
    expect(stands(blockAsItStands({ block: 360, scrollbar: 11, picture: { width: 337, height: 190 } }))).toBe(
      false,
    );
  });

  it('takes no picture (none drawn yet) as nothing to add back', () => {
    expect(blockAsItStands({ block: 200, scrollbar: 11, picture: null })).toBe(200);
    expect(blockAsItStands({ block: 200, scrollbar: 11, picture: { width: 0, height: 0 } })).toBe(200);
  });
});

/*
 * The review of uilook 6e6d4fea2, SHOULD-2: the estimate mixes rounded heights and widths (the block's and the picture's
 * offsetHeight, the picture's offsetWidth), so where what the scrollbar takes is a few hundredths over a whole number
 * the ceil can come out 1 px under what standing gives back, and in that 1 px band of window heights the choice would
 * flip again. A sweep, a pixel at a time: pictures of every usual shape, widths a column gives, scrollbars that take
 * room, the block's other parts at fractional heights, laid out as Chromium rounds them.
 */
describe('blockAsItStands, swept a pixel at a time', () => {
  const round = (x: number) => Math.floor(x + 0.5);
  const SHAPES = [
    [1920, 1080],
    [1366, 768],
    [1280, 800],
    [1024, 768],
    [1280, 1024],
    [1000, 563],
  ] as const;

  it('never stands again from scrolling at a height where standing would not stand (the choice never flips)', () => {
    const flips: string[] = [];
    for (const [w, h] of SHAPES)
      for (let width = 300; width < 400; width += 0.5)
        for (const bar of [11, 15, 16, 17])
          for (let rest = 150; rest < 151; rest += 0.05) {
            // Standing: the block and its picture as laid out, no scrollbar beside them.
            const standing = round(rest + (width * h) / w);
            // Scrolling: the scrollbar narrows the picture, and the block is shorter by as much as it took.
            const narrow = width - bar;
            const block = round(rest + (narrow * h) / w);
            const judged = blockAsItStands({
              block,
              scrollbar: bar,
              picture: { width: round(narrow), height: round((narrow * h) / w) },
            });
            // Each column height, a pixel at a time, round where the two meet: standing says scroll, so scrolling
            // must say scroll too, or it would stand, not fit, and scroll again, round and round.
            for (let column = standing + 100; column < standing + 180; column++) {
              const standsNow = column - standing >= 140;
              const standsFromScrolling = column - judged >= 140;
              if (!standsNow && standsFromScrolling)
                flips.push(
                  `${String(w)}:${String(h)} ${String(width)} px, ${String(bar)} px bar, column ${String(column)}`,
                );
            }
          }
    expect(flips.slice(0, 5)).toEqual([]);
  });
});

/*
 * What is open under a still LIVE block must fit there to be seen (alpha.25, live rows2 with the Chat section). The
 * rooms are those CI measured on Windows and Mac (n-rows-ui2-1202-145002-36622, cuestill-geometry.json): the column
 * 528 px at 1024 × 645 and 564 px at 1008 × 681, the block 333 px in Pro Mode and 365 px in Simple Mode. The Chat
 * section's messages are clamp(10rem, 30vh, 20rem): 194 px at 645 px tall, 204 px at 681 and 270 px at 900.
 */
describe('the windows', () => {
  it('an open panel has its own room in every window up to 740 px tall; the LIVE block is compact below 700 only', () => {
    // The owner's "Yes, up to 740" (11 Dec 2026): the own room reaches every short window, his 1280 × 720 among them.
    expect(OWN_ROOM_WINDOW).toBe('(max-height: 740px)');
    expect(OWN_ROOM_WINDOW).toBe(SHORT_WINDOW);
    // His earlier answer kept the compact block's line (the 1280 × 740 PiP test moved to about 780 px, option b).
    expect(COMPACT_WINDOW).toBe('(max-height: 699px)');
    for (const [height, ownRoom, compact] of [
      [645, true, true],
      [699, true, true],
      [700, true, false],
      [720, true, false],
      [740, true, false],
      [741, false, false],
    ] as const) {
      expect(matches(OWN_ROOM_WINDOW, height), `${String(height)} px tall: its own room`).toBe(ownRoom);
      expect(matches(COMPACT_WINDOW, height), `${String(height)} px tall: compact`).toBe(compact);
    }
  });
});

/** Whether a `(max-height: Npx)` media query matches a window `height` px tall (node has no matchMedia). */
function matches(query: string, height: number): boolean {
  const most = /^\(max-height: (\d+)px\)$/u.exec(query)?.[1];
  if (most === undefined) throw new Error(`Not a max-height query: ${query}`);
  return height <= Number(most);
}

describe('wholeFitsUnderLive', () => {
  it('lets the block stand whenever nothing open must be seen whole', () => {
    expect(wholeFitsUnderLive({ room: 140, whole: 0, short: true, ownRoom: false })).toBe(true);
    expect(wholeFitsUnderLive({ room: 528 - 365, whole: 0, short: true, ownRoom: false })).toBe(true);
  });

  it('in a short window where an open panel has no room of its own (alpha.25-27), the Chat section open in a room too short for it: the whole column scrolls (as in C)', () => {
    // alpha.25-27's CI 1024 × 645 numbers. Since the owner's "Yes, up to 740" (11 Dec 2026) no short window is one of
    // these (next test): the judgement where a panel has no room of its own, as it stands.
    // Simple Mode: 163 px under the block, the messages 194 px (chat-operator.spec.ts:258 found them cut off).
    expect(wholeFitsUnderLive({ room: 528 - 365, whole: 194, short: true, ownRoom: false })).toBe(false);
    // Pro Mode: 195 px, the messages only just inside it, the newest message and the people never in sight together
    // (chat-safety.spec.ts:179).
    expect(wholeFitsUnderLive({ room: 528 - 333, whole: 194, short: true, ownRoom: false })).toBe(false);
  });

  it('up to 740 px tall (alpha.28: below 700, ui29 P4e; to 740, the owner’s “Yes, up to 740”) the block stands whatever must be seen whole: it scrolls in its own room', () => {
    // CI's 1024 × 645 with the compact LIVE block (measured 11 Dec): 148 px under it, Chat's messages 194 px, Picture
    // in Picture's first part 140 px, each in a drawer of 100 px.
    expect(wholeFitsUnderLive({ room: 148, whole: 194, short: true, ownRoom: true })).toBe(true);
    expect(wholeFitsUnderLive({ room: 148, whole: 140 + 50, short: true, ownRoom: true })).toBe(true);
    // Windows' unsized 1008 × 681: 193 px under it, the messages 204 px with two rows of status over the drawer.
    expect(wholeFitsUnderLive({ room: 193, whole: 204 + 50, short: true, ownRoom: true })).toBe(true);
    // The owner's own 1280 × 720 (measured 11 Dec, Pro Mode, the full LIVE block: 603 px of column, 413 of block): 190
    // px under it, Chat's messages 216 px (30vh) and more with what stands over the drawer, so until then the whole
    // column scrolled there as Chat opened.
    expect(wholeFitsUnderLive({ room: 190, whole: 216 + 50, short: true, ownRoom: true })).toBe(true);
    // The same rooms where a panel has no room of its own would still judge (alpha.25's C).
    expect(wholeFitsUnderLive({ room: 148, whole: 194, short: true, ownRoom: false })).toBe(false);
    expect(wholeFitsUnderLive({ room: 193, whole: 204 + 50, short: true, ownRoom: false })).toBe(false);
    expect(wholeFitsUnderLive({ room: 190, whole: 216 + 50, short: true, ownRoom: false })).toBe(false);
  });

  it('at 1008 × 681 in Pro Mode the room holds the messages whole, so the block stands', () => {
    expect(wholeFitsUnderLive({ room: 564 - 333, whole: 204, short: true, ownRoom: false })).toBe(true);
  });

  it('counts the room’s own edges: whole by a pixel stands, a pixel short does not', () => {
    expect(wholeFitsUnderLive({ room: 200 + REST_EDGES_PX, whole: 200, short: true, ownRoom: false })).toBe(
      true,
    );
    expect(wholeFitsUnderLive({ room: 199 + REST_EDGES_PX, whole: 200, short: true, ownRoom: false })).toBe(
      false,
    );
  });

  it('from 741 px up never takes the stand away: the owner’s 1410 × 900, every section open', () => {
    expect(wholeFitsUnderLive({ room: 783 - 525, whole: 270, short: false, ownRoom: false })).toBe(true);
  });
});

/*
 * What a part to be seen whole needs of the room (wholeNeeds), with the tool rail (alpha.26; ui3-help-rail's reading of
 * chat-safety.spec.ts:180, reports/n-ui3-help-rail-chatsafety220.md). Chat's messages scroll in the rail's drawer, not
 * in the room: under the rail's status line (ten 24 px chips, two rows in a 380 px column: 24 + 2 + 24) and, under
 * Depth, the room's 4 px top gap and 4 px under each of the dock's two rows (look-depth.css). Counting only the room's
 * own edges, LIVE stood in CI Windows' unsized 1008 × 681 window, Pro Mode, over a 168 px drawer (148 under Depth) with
 * the 204 px messages in it. Plain stand-ins for the room, the dock, the drawer and the messages: node has no DOM.
 */
describe('wholeNeeds', () => {
  /** The room's top line and its foot (REST_EDGES_PX: 1 + 12), as LiveColumn's live-rest has them. */
  const TOP_LINE = 1;
  const rect = (top: number, bottom: number) => ({ top, bottom }) as DOMRect;
  /**
   * The room at `top` (its scroll at `scroll`), the rail's dock filling it while the block stands; the drawer under
   * `above` px of the dock (the status line and Depth's gaps over it) and `below` px over the dock's foot; the part
   * `own` px tall, in the drawer or (inDrawer false) straight in the room.
   */
  const laidOut = ({
    room: height,
    top = 400,
    scroll = 0,
    above,
    gap = 0,
    below = 0,
    own,
    inDrawer = true,
  }: {
    room: number;
    top?: number;
    scroll?: number;
    above: number;
    gap?: number;
    below?: number;
    own: number;
    inDrawer?: boolean;
  }) => {
    // What the room shows of the dock starts under its top line and Depth's top gap, moved up by the room's scroll.
    const dockTop = top + TOP_LINE + gap - scroll;
    const dockBottom = top + height - (REST_EDGES_PX - TOP_LINE) - scroll;
    const drawer = { getBoundingClientRect: () => rect(dockTop + above, dockBottom - below) };
    const dock = {
      contains: (box: object) => box === drawer,
      getBoundingClientRect: () => rect(dockTop, dockBottom),
    };
    const room = {
      children: [dock],
      clientTop: TOP_LINE,
      scrollTop: scroll,
      getBoundingClientRect: () => rect(top, top + height),
    };
    const part = {
      offsetHeight: own,
      closest: (selector: string) => (inDrawer && selector === `[${WHOLE_BOX}]` ? drawer : null),
    };
    return wholeNeeds(room as unknown as Element, part as unknown as HTMLElement);
  };

  it('is the part’s own height where it scrolls in the room itself (no rail): rows2’s judgements are unchanged', () => {
    expect(laidOut({ room: 564 - 333, above: 50, own: 204, inDrawer: false })).toBe(204);
    expect(wholeFitsUnderLive({ room: 564 - 333, whole: 204, short: true, ownRoom: false })).toBe(true);
  });

  it('is nothing for a part not drawn (a hidden tool’s body)', () => {
    expect(laidOut({ room: 564 - 333, above: 50, own: 0 })).toBe(0);
  });

  it('in the rail’s drawer, adds what stands over and under the drawer in the room: its status line and Depth’s gaps', () => {
    // Two rows of chips over the drawer, nothing under it.
    expect(laidOut({ room: 564 - 333, above: 50, own: 204 })).toBe(254);
    // One row.
    expect(laidOut({ room: 564 - 333, above: 24, own: 204 })).toBe(228);
    // Depth: the room's 4 px top gap, the status line's 4 px under it, and 4 px under the drawer's row.
    expect(laidOut({ room: 556 - 333, gap: 4, above: 50 + 4, below: 4, own: 204 })).toBe(266);
  });

  /*
   * The acceptance rows (the lead, 23:3x, with ui3-help-rail's numbers). Chat open in the rail in a short window: the
   * whole column scrolled wherever the drawer would be shorter than the messages (about 700 px, 1280 × 720; Pro and
   * Simple; with and without Depth), and from 741 px up nothing is judged (1410 × 900). Below 700 px tall (1024 × 645,
   * 1008 × 681) nothing is judged since alpha.28's compact LIVE block (ui29 P4e, the owner's "Compact LIVE block" and
   * "LIVE must stand still when a tool opens at 1024×645 and 1008×681"), and up to 740 since the owner's "Yes, up to
   * 740" (11 Dec 2026): the messages scroll in the drawer and LIVE stands, so every short row stands both ways (until
   * then: the 700 and 720 rows with Chat in the rail, and 700 Simple without it, did not). Without the rail the part
   * needs its own height only, so rows2's judgements are as they were. The
   * column is the window's height less 117 px (528 at 645 and 564 at 681, as CI measured), 8 px less under Depth (its
   * column margin); the block is 333 px in Pro Mode and 365 in Simple, 525 at 900 (rows2); the messages are
   * clamp(10rem, 30vh, 20rem). The status line is two rows of chips in Pro Mode's 380 px column (50 px); Simple Mode's
   * is given one row (24 px), the least it takes, so a row that scrolls with it scrolls with two.
   */
  const ROWS: readonly (readonly [number, 'Pro' | 'Simple', number, boolean, boolean, boolean])[] = [
    // [the window's height, the mode, the block, Depth, stands without the rail, stands with Chat in the rail]
    [645, 'Pro', 333, false, true, true],
    [645, 'Pro', 333, true, true, true],
    [645, 'Simple', 365, false, true, true],
    [681, 'Pro', 333, false, true, true],
    [681, 'Pro', 333, true, true, true],
    [681, 'Simple', 365, false, true, true],
    [681, 'Simple', 365, true, true, true],
    [700, 'Pro', 333, false, true, true],
    [700, 'Pro', 333, true, true, true],
    [700, 'Simple', 365, false, true, true],
    [700, 'Simple', 365, true, true, true],
    [720, 'Pro', 333, false, true, true],
    [720, 'Pro', 333, true, true, true],
    [720, 'Simple', 365, false, true, true],
    [720, 'Simple', 365, true, true, true],
    [740, 'Pro', 333, false, true, true],
    [740, 'Simple', 365, true, true, true],
    [900, 'Pro', 525, false, true, true],
    [900, 'Pro', 525, true, true, true],
  ];
  it.each(ROWS)(
    '%i px tall, %s Mode (block %i), Depth %s: stands without the rail %s, with Chat in the rail %s',
    (height, mode, block, depth, plain, rail) => {
      const short = matches(SHORT_WINDOW, height);
      const ownRoom = matches(OWN_ROOM_WINDOW, height);
      const room = height - 117 - (depth ? 8 : 0) - block;
      const messages = Math.round(Math.min(320, Math.max(160, 0.3 * height)));
      const status = mode === 'Pro' ? 50 : 24;
      const gap = depth ? 4 : 0;
      const alone = laidOut({ room, above: 0, own: messages, inDrawer: false });
      expect(alone, 'without the rail, the part’s own height').toBe(messages);
      expect(wholeFitsUnderLive({ room, whole: alone, short, ownRoom }), 'without the rail').toBe(plain);
      const drawn = laidOut({ room, gap, above: status + gap, below: gap, own: messages });
      expect(drawn, 'with the rail, what stands around the drawer counted').toBe(messages + status + 3 * gap);
      expect(wholeFitsUnderLive({ room, whole: drawn, short, ownRoom }), 'with Chat in the rail').toBe(rail);
    },
  );

  it('needs the same whether the block stands or the whole column scrolls (the room moved, or scrolled), so never flips', () => {
    const standing = laidOut({ room: 564 - 333, above: 50, own: 204 });
    expect(laidOut({ room: 564 - 333, top: 120, above: 50, own: 204 })).toBe(standing);
    expect(laidOut({ room: 564 - 333, scroll: 30, above: 50, own: 204 })).toBe(standing);
  });
});

/*
 * What LiveColumn hears the room by (hearRoom). With the tool rail, the room's one child is the rail's dock, the room's
 * full height while the block stands (operator/tools/ToolDock.tsx), and a tool's body opens in the dock's drawer, deeper
 * down: Chat's messages (data-live-whole) come and go there while the dock keeps its size. Heard only by the dock's
 * size, choosing Chat in CI's 1024 × 645 window was never judged, the block stood over a drawer shorter than the
 * messages, and the newest message and the people were never in sight together (chat-safety.spec.ts:180, the gate3
 * union 585fb90cf on Windows, run 46865364616). Plain stand-ins for the observers and the room: node has no DOM.
 */
type Heard = () => void;
const sizes: { judge: Heard; targets: Set<object> }[] = [];
const changes: { judge: Heard; target: object | null; subtree: boolean }[] = [];
/** Every box ever given to observe(): a box observed again is started over, and heard again. */
const observing: object[] = [];
class StandInResizeObserver {
  private readonly own: { judge: Heard; targets: Set<object> };
  constructor(judge: Heard) {
    this.own = { judge, targets: new Set() };
    sizes.push(this.own);
  }
  observe(target: object): void {
    observing.push(target);
    this.own.targets.add(target);
  }
  unobserve(target: object): void {
    this.own.targets.delete(target);
  }
  disconnect(): void {
    this.own.targets.clear();
  }
}
class StandInMutationObserver {
  private readonly own: { judge: Heard; target: object | null; subtree: boolean };
  constructor(judge: Heard) {
    this.own = { judge, target: null, subtree: false };
    changes.push(this.own);
  }
  observe(target: object, options: { childList?: boolean; subtree?: boolean }): void {
    this.own.target = target;
    this.own.subtree = options.subtree === true;
  }
  disconnect(): void {
    this.own.target = null;
  }
}
/** A box's size changes: every observer watching it hears it. */
const resized = (box: object) => {
  for (const o of sizes) if (o.targets.has(box)) o.judge();
};
/** The room's DOM changes: in its own children, or deeper (heard only by an observer of the whole subtree). */
const changed = (room: object, where: 'child' | 'deep') => {
  for (const o of changes) if (o.target === room && (where === 'child' || o.subtree)) o.judge();
};

describe('hearRoom', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    sizes.length = 0;
    changes.length = 0;
    observing.length = 0;
  });

  const standIns = () => {
    vi.stubGlobal('ResizeObserver', StandInResizeObserver);
    vi.stubGlobal('MutationObserver', StandInMutationObserver);
    const dock = { name: 'the rail’s dock' };
    const parts: object[] = [];
    const boxes: object[] = [];
    const children: object[] = [dock];
    const asked = (selector: string) => selector.split(',').map((one) => one.trim());
    const room = {
      children,
      querySelectorAll: (selector: string) => [
        ...(asked(selector).includes(`[${WHOLE_BOX}]`) ? boxes : []),
        ...(asked(selector).includes('[data-live-whole]') ? parts : []),
      ],
    };
    let judged = 0;
    const unheard = hearRoom(room as unknown as Element, () => {
      judged += 1;
    });
    return { room, dock, parts, boxes, children, judgedTimes: () => judged, unheard };
  };

  it('hears the room’s own child change size, and a new child', () => {
    const { room, dock, children, judgedTimes, unheard } = standIns();
    resized(dock);
    expect(judgedTimes()).toBe(1);
    const next = { name: 'a new root' };
    children.splice(0, 1, next);
    changed(room, 'child');
    expect(judgedTimes()).toBe(2);
    resized(next);
    expect(judgedTimes()).toBe(3);
    unheard();
    resized(next);
    expect(judgedTimes()).toBe(3);
  });

  it('hears Chat’s messages open deep in the rail’s drawer while the dock keeps its size, then their own size', () => {
    const { room, parts, judgedTimes, unheard } = standIns();
    const messages = { name: 'chat-messages-box' };
    parts.push(messages);
    changed(room, 'deep');
    expect(judgedTimes(), 'choosing Chat is judged').toBe(1);
    resized(messages);
    expect(judgedTimes(), 'the messages shown or grown are judged').toBe(2);
    parts.length = 0;
    changed(room, 'deep');
    expect(judgedTimes(), 'leaving Chat is judged').toBe(3);
    resized(messages);
    expect(judgedTimes(), 'messages that went are no longer heard').toBe(3);
    unheard();
    // Stopped (LiveColumn unmounted): neither a part coming nor a box's size is heard any more.
    parts.push(messages);
    changed(room, 'deep');
    resized(messages);
    expect(judgedTimes(), 'nothing is heard once stopped').toBe(3);
  });

  it('hears the rail’s drawer change size while the dock keeps its size (its status line wrapping to two rows)', () => {
    const { room, boxes, judgedTimes, unheard } = standIns();
    const drawer = { name: 'tool-drawer-scroll' };
    boxes.push(drawer);
    changed(room, 'deep');
    expect(judgedTimes(), 'the drawer coming is judged').toBe(1);
    resized(drawer);
    expect(judgedTimes(), 'what stands over it changing is judged').toBe(2);
    unheard();
  });

  it('judges nothing for a change deep in the room that leaves what must be seen whole as it was (a timer ticking)', () => {
    const { room, parts, judgedTimes, unheard } = standIns();
    parts.push({ name: 'chat-messages-box' });
    changed(room, 'deep');
    const before = judgedTimes();
    const observed = observing.length;
    changed(room, 'deep');
    changed(room, 'deep');
    expect(judgedTimes()).toBe(before);
    expect(observing.length, 'no box is observed again').toBe(observed);
    unheard();
  });
});
