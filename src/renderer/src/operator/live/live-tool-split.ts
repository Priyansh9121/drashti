/**
 * How Pro Mode's LIVE and the open tool share their column where they stand one over the other (alpha.29's arranged
 * grid: the live slot, then the tool slot and, where the arrangement puts it there, the Sound desk). The lead's ruling
 * of 16 Dec 2026 (sc-specs2's a25-ui3-followups stacked notices at 1024 × 645: a playing video, a ready manual cue and
 * Background's skips grew LIVE to 469 px of the 433 it shares with the tool, so the tool slot had no height, its notices
 * and the open tool could not be seen and no Dismiss could be pressed), in this order:
 * 1. LIVE's picture, Go and Cancel stay whole and fixed, and the live slot keeps at least LIVE_LEAST_PX.
 * 2. The notices are always reachable: the tool slot keeps at least TOOL_LEAST_PX, the open tool's header and one
 *    notice with its Dismiss in view (the others scroll in their place).
 * 3. What does not fit then scrolls: LIVE's lower rows in the live slot, the tool's content in the tool slot.
 * Nothing here depends on the notices, so a notice coming or going never moves LIVE (the accepted "LIVE stands").
 */

/** The live slot's least: its height at rest at 1024 × 645 in the Console (SC-SPECS2's measure, kept by the lead). */
export const LIVE_LEAST_PX = 277;

/** The open tool's header row: the tool section's own `min-h-8` head (ToolDock.tsx's drawer). */
export const TOOL_HEAD_PX = 32;

/**
 * One notice with its Dismiss in view: a one-line card (30 px on Saral's 16 px line, 32 on Ek's 18) with the 4 px over
 * it and the room the notice area keeps under it (42 px measured on Saral), and 2 px for Ek.
 */
export const NOTICE_LEAST_PX = 44;

/** The tool slot's least (ruling 2). */
export const TOOL_LEAST_PX = TOOL_HEAD_PX + NOTICE_LEAST_PX;

/**
 * The Sound desk LIVE's room was ruled with. Where the window has the height it is taller since each level has a row of
 * its own (alpha.31); that comes out of the tool's least, never out of LIVE, where nothing stands a pixel elsewhere.
 */
export const RULED_DESK_PX = 116;

export interface LiveToolRoom {
  /** What LIVE and the tool slot share (px): their column less what else stands in it (the Sound desk). */
  readonly shared: number;
  /** LIVE's rows that never scroll (px): its picture, Up next, Back · Next · Oops, and the cued video's Go and Cancel. */
  readonly fixed: number;
  /** LIVE's lower rows at their own height (px): the playing bars, Background's skips, resume offers and the like. */
  readonly lower: number;
  readonly liveLeast?: number;
  readonly toolLeast?: number;
}

export interface LiveToolSplit {
  /** The live slot's height (px, whole). */
  readonly live: number;
  /** What is left for the tool slot (px). */
  readonly tool: number;
  /** How much of LIVE's lower rows is in sight without scrolling (px). */
  readonly lowerShown: number;
  /** Whether LIVE's lower rows scroll in the live slot. */
  readonly lowerScrolls: boolean;
}

/**
 * A lower row's least share where they must share (px): one 28 px control (a skip, the bar's Play) with its ring and a
 * pixel's scroll padding at each edge. Where there is less than that for each, each still gets its part and shows a
 * scroll cue (the lead's condition 1 for B, 16 Dec).
 */
export const LOWER_ROW_PX = 32;

/**
 * LIVE's lower rows' room shared between its scrollers, in their order (the lead's B, 16 Dec: alpha.28's order kept,
 * the playing bar's room over Go and Cancel, the rows after them under; Go fixed and whole between the two): each its
 * whole height where all fit; otherwise each first up to one row (LOWER_ROW_PX), then the rest of the room in
 * proportion to what each still has to show. Whole pixels that add up to the room exactly, so Go never moves by a
 * rounding.
 */
export function shareLowerRows(room: number, naturals: readonly number[], row = LOWER_ROW_PX): number[] {
  const sum = (ns: readonly number[]) => ns.reduce((total, n) => total + n, 0);
  const own = naturals.map((n) => Math.max(0, Math.ceil(n)));
  const shown = Math.max(0, Math.floor(Math.min(room, sum(own))));
  if (shown >= sum(own)) return own;
  const least = own.map((n) => Math.min(n, row));
  // Up to one row each first (in proportion to it where there is not that much); past that, the rest of the room in
  // proportion to what each still has to show.
  const short = shown <= sum(least);
  const base = short ? own.map(() => 0) : least;
  const weights = short ? least : own.map((n, i) => n - (least[i] ?? 0));
  const pool = shown - sum(base);
  const shares = base.map((b, i) => b + Math.floor((pool * (weights[i] ?? 0)) / sum(weights)));
  // The pixels the floors left, one each from the first, so the shares add up to the room exactly.
  for (let left = shown - sum(shares), i = 0; left > 0; i = (i + 1) % shares.length)
    if ((shares[i] ?? 0) < (own[i] ?? 0)) {
      shares[i] = (shares[i] ?? 0) + 1;
      left--;
    }
  return shares;
}

/** The ruling's split, on whole pixels (BASICS point 10): LIVE never cuts its own fixed rows by a fraction. */
export function splitLiveTool({
  shared,
  fixed,
  lower,
  liveLeast = LIVE_LEAST_PX,
  toolLeast = TOOL_LEAST_PX,
}: LiveToolRoom): LiveToolSplit {
  const whole = Math.ceil(Math.max(0, fixed) + Math.max(0, lower));
  // 1: the fixed rows whole, and the least where LIVE has that much to show (no empty room is made for it).
  const floor = Math.ceil(Math.max(fixed, Math.min(liveLeast, whole)));
  // 2: the tool keeps its least, unless 1 needs that room too (1 comes first).
  const cap = Math.max(floor, Math.floor(shared - toolLeast));
  // 3: LIVE takes its whole height where that fits; otherwise its lower rows scroll in what is left them.
  const live = Math.min(whole, cap);
  const lowerShown = Math.max(0, live - Math.ceil(fixed));
  return {
    live,
    tool: Math.max(0, shared - live),
    lowerShown,
    lowerScrolls: live < whole,
  };
}

/**
 * The least the rows under Go keep while a cue is up (px): room for their scroll cue (arrangement-live.css's 12 px
 * cover), so they are always seen to be there (the lead's condition 1 for B).
 */
export const UNDER_LEAST_PX = 12;

/**
 * The cue card's row under the bar's room (px): its 8 px over it and one 38 px card (VideoCueStrip, PlayingBars'
 * `under`). Kept for it, as a constant, in the bar's room's share while a cue is up, so a card that grows (its error
 * words) never takes the bar's room from over Go.
 */
export const CUE_ROW_PX = 46;

export interface LiveRows {
  /** What LIVE and the tool slot share in their column (px). */
  readonly shared: number;
  /** LIVE's fixed height over its first scrolling row (its picture and controls, the bar's padding). */
  readonly above: number;
  /** LIVE's fixed height between its first scrolling row and the rest: the cue card's row with Go, while a cue is up. */
  readonly between: number;
  /** LIVE's fixed height under its last scrolling row, if any. */
  readonly under?: number;
  /** Each scrolling row's own height, top-down (the bar's kept room first). */
  readonly naturals: readonly number[];
  readonly liveLeast?: number;
  readonly toolLeast?: number;
}

export interface LiveRowsSplit {
  /** The live slot's height (px, whole). */
  readonly live: number;
  /** What is left for the tool slot (px). */
  readonly tool: number;
  /** Each scrolling row's height, top-down (px, whole). */
  readonly shares: readonly number[];
  /** Whether any scrolling row is given less than its own height (and so scrolls and shows its cue). */
  readonly scrolls: boolean;
}

/**
 * LIVE's split with the tool slot and its scrolling rows' shares (the lead's ruling and B, 16 Dec). With no cue up,
 * there is no Go to keep still: splitLiveTool's split, its lower room shared by shareLowerRows. While a cue is up, Go
 * and Cancel stand between the first scrolling row (the bar's room) and the rest, and must never move (ruling 1): the
 * bar's room's share is then decided by the column and what is over it alone, never by what comes, goes or grows under
 * Go (Background's skips, a resume offer, the card's own error words). It keeps, under it, the cue card's row and the
 * rows' least (CUE_ROW_PX, UNDER_LEAST_PX; at most half of what there is): its whole room where that leaves them that,
 * else what does. The rows under Go take what is left in LIVE's most, top-down; where a card has grown past its row,
 * LIVE takes the rest from the tool slot rather than move Go (1 comes before 2).
 */
export function squeezeLive({
  shared,
  above,
  between,
  under = 0,
  naturals,
  liveLeast = LIVE_LEAST_PX,
  toolLeast = TOOL_LEAST_PX,
}: LiveRows): LiveRowsSplit {
  const sum = (ns: readonly number[]) => ns.reduce((total, n) => total + n, 0);
  const own = naturals.map((n) => Math.max(0, Math.ceil(n)));
  const fixed = Math.max(0, above) + Math.max(0, between) + Math.max(0, under);
  const split = splitLiveTool({ shared, fixed, lower: sum(own), liveLeast, toolLeast });
  const first = own[0];
  if (between <= 0 || first === undefined || own.length < 2) {
    let shares = split.lowerScrolls ? shareLowerRows(split.lowerShown, own) : own;
    // With no Go between them, avoid cutting both rows when the bar can be whole and every other row keeps its least.
    // Total LIVE/tool room is unchanged; a squeezed column still uses the original proportional split.
    if (between <= 0 && split.lowerScrolls && first !== undefined && own.length > 1) {
      const rest = own.slice(1);
      const restLeast = sum(rest.map((height) => Math.min(height, LOWER_ROW_PX)));
      if (split.lowerShown >= first + restLeast)
        shares = [first, ...shareLowerRows(split.lowerShown - first, rest)];
    }
    return { live: split.live, tool: split.tool, shares, scrolls: split.lowerScrolls };
  }
  const most = Math.max(liveLeast, Math.floor(shared - toolLeast));
  const room = Math.max(0, most - Math.ceil(above) - CUE_ROW_PX);
  const bar = Math.min(first, room - Math.min(UNDER_LEAST_PX, Math.floor(room / 2)));
  if (bar >= first && !split.lowerScrolls)
    return { live: split.live, tool: split.tool, shares: own, scrolls: false };
  const shares = [bar];
  for (const n of own.slice(1)) shares.push(Math.min(n, Math.max(0, most - Math.ceil(fixed) - sum(shares))));
  const whole = Math.ceil(fixed + sum(own));
  const live = Math.max(Math.ceil(fixed) + sum(shares), Math.min(liveLeast, whole));
  return {
    live,
    tool: Math.max(0, shared - live),
    shares,
    scrolls: shares.some((s, i) => s < (own[i] ?? 0)),
  };
}

/** One call of `run` per microtask, however many times it is asked for in it (the lead's: no split per frame). */
export function oncePerMicrotask(
  run: () => void,
  queue: (task: () => void) => void = queueMicrotask,
): () => void {
  let asked = false;
  return () => {
    if (asked) return;
    asked = true;
    queue(() => {
      asked = false;
      run();
    });
  };
}

/** What of a mutation record moves LIVE's boxes (structurally a MutationRecord's). */
export interface LiveChange {
  readonly type: string;
  readonly addedNodes: ArrayLike<{ readonly nodeType: number }>;
  readonly removedNodes: ArrayLike<{ readonly nodeType: number }>;
}

/** An element's node type (Node.ELEMENT_NODE). */
const ELEMENT_NODE = 1;

/**
 * Whether LIVE's changes can move its boxes: an element coming or going, or an attribute heard (`class`, `hidden`).
 * A text's own change (a time ticking, a timer counting down) cannot, and asks for no split.
 */
export function movesLive(records: readonly LiveChange[]): boolean {
  const element = (nodes: ArrayLike<{ readonly nodeType: number }>) =>
    Array.from(nodes).some((node) => node.nodeType === ELEMENT_NODE);
  return records.some(
    (record) => record.type === 'attributes' || element(record.addedNodes) || element(record.removedNodes),
  );
}

/**
 * Opt-in counts of the split's work, for a test of its cost while a show runs (live-tool-split-quiet.spec.ts): kept
 * only while a test sets `globalThis.drashtiLiveSplitCount`; never otherwise.
 */
export interface LiveSplitCount {
  /** The observers' callbacks (resize and mutation). */
  callbacks: number;
  /** The splits made (each measures LIVE). */
  splits: number;
  /** Their time, all told (ms). */
  ms: number;
}

/** The test's counts, where a test has set them. */
export function liveSplitCount(): LiveSplitCount | undefined {
  return (globalThis as { drashtiLiveSplitCount?: LiveSplitCount }).drashtiLiveSplitCount;
}
