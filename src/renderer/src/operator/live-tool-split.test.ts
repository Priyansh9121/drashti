import { describe, expect, it } from 'vitest';
import {
  CUE_ROW_PX,
  LIVE_LEAST_PX,
  LOWER_ROW_PX,
  TOOL_LEAST_PX,
  UNDER_LEAST_PX,
  liveSplitCount,
  movesLive,
  oncePerMicrotask,
  shareLowerRows,
  splitLiveTool,
  squeezeLive,
} from './live-tool-split';

/*
 * The lead's ruling of 16 Dec 2026 on LIVE and the tool slot (live-tool-split.ts), with the Console's measures at
 * 1024 × 645 (sc-run3fix's probe at 63cf477e3a): 549 px of column less the 116 px Sound desk = 433 shared; LIVE's
 * picture, Up next and Back · Next · Oops 277; the cued video's card 46; the playing bar's room 76; Background's skips 70.
 */
const SHARED_1024 = 549 - 116;
const HEAD = 277;
const CUE = 46;
const BARS = 76;
const SKIPS = 70;

describe("LIVE and the tool slot share their column (the lead's ruling, 16 Dec)", () => {
  it('at rest LIVE is its own height and the tool has the rest (the 156 px slot at 1024 × 645)', () => {
    expect(splitLiveTool({ shared: SHARED_1024, fixed: HEAD, lower: 0 })).toEqual({
      live: 277,
      tool: 156,
      lowerShown: 0,
      lowerScrolls: false,
    });
  });

  it('a playing video, a ready cue and Background’s skips: Go stays whole, the tool keeps its least, the rest scrolls', () => {
    // Before the ruling LIVE took all 469 px of them and left the tool slot no height (a25-ui3-followups :988).
    const split = splitLiveTool({ shared: SHARED_1024, fixed: HEAD + CUE, lower: BARS + SKIPS });
    expect(split.live).toBeGreaterThanOrEqual(HEAD + CUE);
    expect(split.live).toBeGreaterThanOrEqual(LIVE_LEAST_PX);
    expect(split.tool).toBe(TOOL_LEAST_PX);
    expect(split).toEqual({ live: 357, tool: 76, lowerShown: 34, lowerScrolls: true });
  });

  it('where the window has room nothing scrolls and LIVE is whole (1410 × 900)', () => {
    const split = splitLiveTool({ shared: 900 - 54 - 42 - 116, fixed: 343 + CUE, lower: BARS + SKIPS });
    expect(split).toEqual({ live: 535, tool: 153, lowerShown: 146, lowerScrolls: false });
  });

  it("LIVE's fixed rows come first: the tool gives up its least before Go is cut (ruling 1 over 2)", () => {
    const split = splitLiveTool({ shared: 380, fixed: HEAD + CUE, lower: BARS });
    expect(split).toEqual({ live: 323, tool: 57, lowerShown: 0, lowerScrolls: true });
  });

  it('the least is never empty room: a LIVE smaller than it keeps its own height', () => {
    expect(splitLiveTool({ shared: SHARED_1024, fixed: 200, lower: 0 }).live).toBe(200);
    expect(splitLiveTool({ shared: SHARED_1024, fixed: 200, lower: 40 }).live).toBe(240);
    // With more to show than the least, LIVE keeps the least even where the tool would like more.
    expect(splitLiveTool({ shared: 300, fixed: 200, lower: 200 }).live).toBe(LIVE_LEAST_PX);
  });

  it('whole pixels: a fraction of a fixed row is never cut, and the slot never ends on a fraction', () => {
    const split = splitLiveTool({ shared: 433.5, fixed: 322.4, lower: 145.7 });
    expect(Number.isInteger(split.live)).toBe(true);
    expect(split.live).toBeGreaterThanOrEqual(322.4);
    expect(split.live).toBe(357);
    expect(splitLiveTool({ shared: 433, fixed: 276.6, lower: 0 }).live).toBe(277);
  });

  it('at every height the rules hold in their order, and only the column, LIVE and its rows decide (no notice)', () => {
    for (let shared = 250; shared <= 900; shared++)
      for (const [fixed, lower] of [
        [HEAD, 0],
        [HEAD + CUE, BARS],
        [HEAD + CUE, BARS + SKIPS],
        [343 + CUE, BARS + SKIPS],
        [180, 30],
      ] as const) {
        const split = splitLiveTool({ shared, fixed, lower });
        const where = `shared ${String(shared)}, fixed ${String(fixed)}, lower ${String(lower)}`;
        // 1. Go and the picture whole; the least where LIVE has that much.
        expect(split.live, where).toBeGreaterThanOrEqual(fixed);
        expect(split.live, where).toBeGreaterThanOrEqual(Math.min(LIVE_LEAST_PX, fixed + lower));
        // 2. The tool's least whenever 1 leaves room for it.
        if (shared - TOOL_LEAST_PX >= Math.max(fixed, Math.min(LIVE_LEAST_PX, fixed + lower)))
          expect(split.tool, where).toBeGreaterThanOrEqual(TOOL_LEAST_PX);
        // 3. Never taller than LIVE itself; what is not shown scrolls.
        expect(split.live, where).toBeLessThanOrEqual(fixed + lower);
        expect(split.lowerScrolls, where).toBe(split.lowerShown < lower);
        expect(split.live + split.tool, where).toBe(Math.max(shared, split.live));
      }
  });
});

describe("LIVE's lower rows shared between their two scrollers (the lead's B, 16 Dec: Go fixed between them)", () => {
  it('each its whole height where all fit', () => {
    expect(shareLowerRows(200, [BARS - 8, SKIPS])).toEqual([68, 70]);
    expect(shareLowerRows(200, [68, 0])).toEqual([68, 0]);
  });

  it('the playing bar alone over Go at the squeeze: all that is left is its room', () => {
    // 1024 × 645, a playing video and a ready cue: 357 px of LIVE less its fixed 331 (head, the bar room's 8 px over it,
    // the cue card's 46) leaves 26 for the bar's 68 px room, which scrolls and shows its cue.
    expect(shareLowerRows(26, [68, 0])).toEqual([26, 0]);
  });

  it('both at the extreme squeeze: half each, less than a row, so each shows its scroll cue', () => {
    expect(shareLowerRows(26, [68, 70])).toEqual([13, 13]);
  });

  it('a row each first, then the rest in proportion to what each still has to show', () => {
    expect(shareLowerRows(80, [68, 70])).toEqual([40, 40]);
    expect(shareLowerRows(64, [68, 70])).toEqual([LOWER_ROW_PX, LOWER_ROW_PX]);
    expect(shareLowerRows(50, [20, 70])).toEqual([20, 30]);
  });

  it('at every room: whole pixels that add up to the room exactly, none past its own height, a row each where there is room', () => {
    for (const naturals of [
      [68, 70],
      [68, 0],
      [0, 70],
      [20, 70],
      [68.4, 69.6],
      [68, 140],
    ])
      for (let room = 0; room <= 260; room++) {
        const shares = shareLowerRows(room, naturals);
        const own = naturals.map((n) => Math.ceil(n));
        const where = `room ${String(room)}, rows ${naturals.join(' and ')}`;
        expect(shares.every(Number.isInteger), where).toBe(true);
        expect(
          shares.reduce((a, b) => a + b, 0),
          where,
        ).toBe(
          Math.min(
            room,
            own.reduce((a, b) => a + b, 0),
          ),
        );
        shares.forEach((share, i) => {
          expect(share, where).toBeLessThanOrEqual(own[i] ?? 0);
          expect(share, where).toBeGreaterThanOrEqual(0);
          if (room >= LOWER_ROW_PX * naturals.length)
            expect(share, where).toBeGreaterThanOrEqual(Math.min(own[i] ?? 0, LOWER_ROW_PX));
        });
      }
  });
});

describe('Go never moves while a cue is up: the bar’s room over it is the column’s alone (ruling 1, the lead’s B)', () => {
  // Measured at 63cf477e3a (Console): LIVE over its first scrolling row is 285 px at 1024 × 645 (its 277 and the
  // bar's 8 px padding) and 307 at 1280 × 720; the cue card's row is 46; the bar's kept room 68; Background's skips 70
  // (two lines at 300 px) or 36 (one, at 340).
  const at1024 = { shared: 433, above: 285 };
  const at1280 = { shared: 508, above: 307 };

  it('the extreme squeeze (1024 × 645, a cue, a playing bar, the skips): the tool keeps its least, each row a cue’s room', () => {
    expect(squeezeLive({ ...at1024, between: CUE_ROW_PX, naturals: [68, 70] })).toEqual({
      live: 357,
      tool: TOOL_LEAST_PX,
      shares: [14, UNDER_LEAST_PX],
      scrolls: true,
    });
  });

  it('a taller Sound desk takes its room from the tool alone: LIVE and its rows are as they were (alpha.31)', () => {
    for (const taller of [18, 28])
      for (const between of [0, CUE_ROW_PX])
        for (const naturals of [[68], [68, 36], [68, 70], [0, 70]])
          for (let shared = 360; shared <= 640; shared += 7) {
            const was = squeezeLive({ shared, above: 285, between, naturals });
            const now = squeezeLive({
              shared: shared - taller,
              above: 285,
              between,
              naturals,
              toolLeast: TOOL_LEAST_PX - taller,
            });
            expect({ ...now, tool: 0 }, `${String(shared)} px`).toEqual({ ...was, tool: 0 });
            expect(now.tool).toBe(Math.max(0, was.tool - taller));
          }
  });

  it('the skips gone: the bar keeps its room, so Go stays; LIVE gives the tool what the skips had', () => {
    expect(squeezeLive({ ...at1024, between: CUE_ROW_PX, naturals: [68, 0] })).toEqual({
      live: 345,
      tool: 88,
      shares: [14, 0],
      scrolls: true,
    });
  });

  it('the card grown past its row (its error words): Go stays, the rows under it give way, then the tool', () => {
    expect(squeezeLive({ ...at1024, between: 60, naturals: [68, 70] })).toEqual({
      live: 359,
      tool: 74,
      shares: [14, 0],
      scrolls: true,
    });
  });

  it('1280 × 720: the bar keeps all but the rows’ least, the skips or none', () => {
    expect(squeezeLive({ ...at1280, between: CUE_ROW_PX, naturals: [68, 36] }).shares).toEqual([67, 12]);
    expect(squeezeLive({ ...at1280, between: CUE_ROW_PX, naturals: [68, 0] }).shares).toEqual([67, 0]);
  });

  it('where there is room for all, nothing is set (1410 × 900)', () => {
    expect(squeezeLive({ shared: 688, above: 307, between: CUE_ROW_PX, naturals: [68, 36] })).toEqual({
      live: 457,
      tool: 231,
      shares: [68, 36],
      scrolls: false,
    });
  });

  it('with no cue there is no Go to keep: the bar alone fits whole, and with the skips the two share', () => {
    expect(squeezeLive({ ...at1024, between: 0, naturals: [68, 0] })).toEqual({
      live: 353,
      tool: 80,
      shares: [68, 0],
      scrolls: false,
    });
    expect(squeezeLive({ ...at1024, between: 0, naturals: [68, 70] })).toMatchObject({
      live: 357,
      shares: [36, 36],
      scrolls: true,
    });
  });

  it('keeps the68px bar whole when the other details retain a complete minimum row', () => {
    expect(squeezeLive({ shared: 574, above: 309, between: 0, naturals: [68, 150] })).toEqual({
      live: 498,
      tool: 76,
      shares: [68, 121],
      scrolls: true,
    });
  });

  it('at every column and every row under it: Go’s place is the same, Go is whole in LIVE, whole pixels', () => {
    for (let shared = 300; shared <= 760; shared += 7)
      for (const above of [285, 286, 307]) {
        let go: number | undefined;
        for (const between of [CUE_ROW_PX, 52, 82, 100])
          for (let rest = 0; rest <= 140; rest += 5) {
            const split = squeezeLive({ shared, above, between, naturals: [68, rest] });
            const [bar = -1, under = -1] = split.shares;
            const where = `${String(shared)}/${String(above)}/${String(between)}/${String(rest)}`;
            go ??= bar;
            expect(bar, `${where}: the bar's room over Go`).toBe(go);
            expect(
              Number.isInteger(bar) && Number.isInteger(under) && Number.isInteger(split.live),
              where,
            ).toBe(true);
            expect(bar).toBeGreaterThanOrEqual(0);
            expect(bar).toBeLessThanOrEqual(68);
            expect(under).toBeGreaterThanOrEqual(0);
            expect(under).toBeLessThanOrEqual(rest);
            expect(split.live, `${where}: Go whole in LIVE`).toBeGreaterThanOrEqual(above + bar + between);
            expect(split.live).toBeGreaterThanOrEqual(Math.min(LIVE_LEAST_PX, above + between + 68 + rest));
            expect(split.tool).toBe(Math.max(0, shared - split.live));
            // The tool keeps its least wherever LIVE's fixed rows and the bar's share leave it that.
            if (above + between + bar + TOOL_LEAST_PX <= shared && LIVE_LEAST_PX + TOOL_LEAST_PX <= shared)
              expect(split.tool, `${where}: the tool's least`).toBeGreaterThanOrEqual(TOOL_LEAST_PX);
            // The rows under Go keep their cue's room wherever there was any (the lead's condition 1).
            if (
              between === CUE_ROW_PX &&
              rest > 0 &&
              shared - TOOL_LEAST_PX - above - CUE_ROW_PX >= 2 * UNDER_LEAST_PX
            )
              expect(under, `${where}: the rows' least`).toBeGreaterThanOrEqual(
                Math.min(rest, UNDER_LEAST_PX),
              );
          }
      }
  });
});

describe('the split is asked for once per microtask, and never by a text ticking (the lead’s condition, 16 Dec)', () => {
  it('many asks in one microtask make one split; a later ask makes another', () => {
    const tasks: (() => void)[] = [];
    let splits = 0;
    const ask = oncePerMicrotask(
      () => (splits += 1),
      (task) => tasks.push(task),
    );
    for (let i = 0; i < 60; i++) ask();
    expect(tasks).toHaveLength(1);
    tasks.shift()?.();
    expect(splits).toBe(1);
    ask();
    ask();
    expect(tasks).toHaveLength(1);
    tasks.shift()?.();
    expect(splits).toBe(2);
  });

  it('a time ticking (text only) moves nothing; an element coming or going, or a class or hidden change, does', () => {
    const text = { nodeType: 3 };
    const element = { nodeType: 1 };
    const childList = (added: { nodeType: number }[], removed: { nodeType: number }[] = []) => ({
      type: 'childList',
      addedNodes: added,
      removedNodes: removed,
    });
    expect(movesLive([childList([text], [text]), childList([text])])).toBe(false);
    expect(movesLive([])).toBe(false);
    expect(movesLive([childList([text]), childList([element])])).toBe(true);
    expect(movesLive([childList([], [element])])).toBe(true);
    expect(movesLive([{ type: 'attributes', addedNodes: [], removedNodes: [] }])).toBe(true);
  });

  it('counts are kept only while a test sets them', () => {
    const global = globalThis as { drashtiLiveSplitCount?: unknown };
    expect(liveSplitCount()).toBeUndefined();
    global.drashtiLiveSplitCount = { callbacks: 0, splits: 0, ms: 0 };
    expect(liveSplitCount()).toEqual({ callbacks: 0, splits: 0, ms: 0 });
    delete global.drashtiLiveSplitCount;
  });
});
