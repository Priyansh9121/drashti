import { consoleColumn } from './console-columns';
import type { Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { PageGlobals } from './helpers';
import { launchApp, operatorPage, operatorReady } from './helpers';
import { EXPECTED_LIVE_TOOLS, expectProToolInventory, selectLiveTool } from './live-tools';
import { expectTopBarFold } from './top-bar-fold';
import { cutOff, liveColumnToTop, sizeOperatorWindow } from './window-size';

/*
 * The LIVE picture never squashes (alpha.28 UI, Direction A; ui29 R1). Since alpha.25 a window 740 px tall or less
 * showed LIVE as a 112 px strip (LivePreview's pictureBox), 68% of the picture gone at the owner's own 1280 × 720.
 * Now the picture is 16:9 at the live column's width at every size (ui29 P4e, the owner's "Compact LIVE block", 10
 * Dec): below 700 px tall the block around it is compact (the Audio and Video levels on one row; in Simple Mode Record
 * too), so it still stands, and opening a tool leaves it still, in CI's 1024 × 645 and Windows' unsized 1008 × 681 too:
 * the open tool's panel scrolls in its own room under it, Chat's and Picture in Picture's too, the column never scrolls
 * (the lead's ruling, 10 Dec ~23:0x; the owner's "LIVE must stand still when a tool opens at 1024×645 and 1008×681").
 * Up to 740 px tall the same, over the full-size block (the owner's "Yes, up to 740", 11 Dec 2026: at his own 1280 ×
 * 720 Chat and Picture in Picture made the whole column scroll, LIVE moving), and Simple Mode's LIVE stands at 1024 ×
 * 700 with nothing open (his "Yes, fix it", the same day: 2 px short of the 140 px its room needs until then).
 */

/*
 * alpha.29: Pro Mode opens in the Console arrangement (68105b6ba), its LIVE in the grid's own LIVE slot
 * (`[data-arrangement-slot="live"]`, d10581c36 + 2d2aa5976), the right column 300 px at 1024 and 340 at 1280, linear
 * between, 300 below 1024 (BUILD-SPEC.md §2 A "224 · 1fr · 300 | 258 · 1fr · 340"; arrangement-grid.ts
 * DEFINITIONS.console [300, 340], 6883eeb92; its least, arrangement-columns.ts minLive, the 1024 width). LIVE's picture
 * is LivePreview's as before: its section 12 px in from each side (px-3), the frame's 2 px border round the picture. So
 * the least picture is 300 − 24 − 4 = 272 px wide (alpha.28's 300 was the picture in a live column of 364–420 px), and
 * at every size the frame spans the slot less those 12 px each side: the picture at the column's width.
 */
const LIVE_SLOT_LEAST = consoleColumn(1024, 'live').min;
const LIVE_SECTION_INSET = 12;
const LIVE_PICTURE_LEAST = LIVE_SLOT_LEAST - 2 * LIVE_SECTION_INSET - 2 * 2;

for (const size of [
  { width: 1024, height: 645 },
  { width: 1008, height: 681 },
  { width: 1024, height: 700 },
  { width: 1280, height: 720 },
  { width: 1512, height: 982 },
]) {
  test(`LIVE is 16:9 at the column's width at ${String(size.width)} × ${String(size.height)}`, async () => {
    const { app } = await launchApp();
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      await sizeOperatorWindow(app, win, size);
      const live = win.getByTestId('live-preview');
      const slot = win.locator('[data-arrangement-slot="live"]');
      await expect(live).toBeVisible();
      await expect(slot.getByTestId('live-preview'), "LIVE's picture in its slot").toHaveCount(1);
      await expect
        .poll(async () => {
          const box = await live.boundingBox();
          const room = await slot.boundingBox();
          if (!box || !room) return null;
          // The frame's 2 px border round a 16:9 picture.
          const inner = { width: box.width - 4, height: box.height - 4 };
          // Owner's A0.3 fixed step: under700px the centred program is240px, its frame216px.
          // The frame stays16:9 and does not depend on which tool/cue/sound is present.
          const inset = size.width < 1200 || size.height < 780 ? 12 : 16;
          const frame = size.height < 700 ? 216 : room.width - 2 * inset;
          const minimum = size.height < 700 ? 212 : LIVE_PICTURE_LEAST;
          return {
            aspect: Math.abs(inner.height - (inner.width * 9) / 16) <= 1.5,
            minimum: inner.width >= minimum,
            widthCorrect: Math.abs(box.width - frame) <= 0.5,
            centered: Math.abs(box.x + box.width / 2 - (room.x + room.width / 2)) <= 0.5,
            measured: { frame: [box.x, box.width, box.height], slot: [room.x, room.width], expected: frame },
          };
        })
        .toMatchObject({ aspect: true, minimum: true, widthCorrect: true, centered: true });
    } finally {
      await app.close();
    }
  });
}

/*
 * Simple Mode at 1024 × 700 (the owner's "Yes, fix it", 11 Dec 2026): its full-size LIVE block left 138 px of the 140
 * the rest needs (LiveColumn.tsx LIVE_REST_MIN_PX, never lowered), so the whole column scrolled with nothing open. The
 * block now gives 2 px of the empty room at its top (LIVE_GIVE_PX), and only where that alone lets it stand. Since
 * alpha.28.1 the status bar's 28 px are the column's (the owner: "also remove this line from bottom"): Simple Mode at
 * 1024 × 700 leaves 166, and its top goes up nowhere checked here, at 701 neither, Pro Mode's 1024 × 700 neither (the
 * one window left where it does is Pro Mode's with a video input at 1400 × 700, in the test after this one).
 */
/*
 * What LIVE gives, by the spec's OWN copy of its rules (LiveColumn.tsx: givesRoom, spacingGive, remainderGive), from
 * what is measured at each size: never the product's own figure. Its pins were measured with this Mac's overlay
 * scrollbars, and the spec still proves them there (pinned). Where scrollbars take room (rehearsal 2, CI's Mac VM: 11
 * px classic ones), the live column's kept gutter (LiveColumn.tsx: in both layouts, so LIVE is as wide standing or
 * scrolling) makes LIVE's 16:9 picture that much narrower and about 6 px shorter, so there is less to give: CI's Mac
 * read Simple Mode's top up 0 at 1024 × 700 and 18 px given at 1400 × 700 (122 left), which the copy gave there too;
 * with the status bar's 28 px the column's since alpha.28.1, 150 there, nothing given. The pins were measured again on
 * the alpha.28.1 build (14 Dec 2026), as the room under LIVE grew by the bar's 28 px at every size.
 */
/** LIVE's block as it gives nothing: its height as LIVE judges it (whole pixels) and to the fraction of one. */
interface HeldBlock {
  readonly offset: number;
  readonly rect: number;
}
/** The room under LIVE's block as it gives nothing, as LIVE measures it at this size (LiveColumn.tsx choose). */
interface LiveRoom {
  /** In whole pixels: the column's, less the notices' place and the block's. */
  readonly left: number;
  /** To the fraction of a pixel (the remainder's measure). */
  readonly exact: number;
  /** The live column's kept gutter (px): 0 with overlay scrollbars. */
  readonly gutter: number;
  /** Whether the block has the gap under Back and Next that a remainder comes out of. */
  readonly remainder: boolean;
}
function heldBlock(win: Page): Promise<HeldBlock> {
  return win
    .getByTestId('live-still')
    .evaluate((b: HTMLElement) => ({ offset: b.offsetHeight, rect: b.getBoundingClientRect().height }));
}
async function liveRoom(win: Page, held: HeldBlock): Promise<LiveRoom> {
  const room = await win.getByTestId('live-column').evaluate((c, b) => {
    const foot = c.querySelector<HTMLElement>('[data-testid="notice-place"]');
    const scroll = c.querySelector<HTMLElement>('[data-testid="live-scroll"]');
    const still = c.querySelector('[data-testid="live-still"]');
    if (!foot || !scroll || !still) return null;
    return {
      left: c.clientHeight - foot.offsetHeight - b.offset,
      exact: c.getBoundingClientRect().height - foot.getBoundingClientRect().height - b.rect,
      gutter: scroll.offsetWidth - scroll.clientWidth,
      remainder: still.querySelector('[data-live-remainder]') !== null,
    };
  }, held);
  if (!room) throw new Error('no live column to measure');
  return room;
}
/**
 * What LIVE gives with `room` under its block (px), only where the window is not compact (700 px tall and up; below it
 * nothing in the block changes, its top neither since alpha.28.1: video-cue-still :608): its top up 2 where that is
 * all that is short of the 140 its rest keeps; else exactly what is short, 28 at most, of its empty spacing; at that
 * cap's edge, what is left under a pixel (in 64ths) from the gap under Back and Next, never below 5.
 */
function liveGives(room: LiveRoom, compact: boolean): { up: number; give: number; under: number } {
  const rest = 140;
  const most = 28;
  const up = !compact && room.left < rest && room.left + 2 >= rest ? 2 : 0;
  const short = Math.ceil(rest - room.left);
  let spacing = compact || up > 0 || short <= 0 || short > most ? 0 : short;
  let under = 0;
  if (!compact && room.remainder && (spacing === 0 || spacing === most)) {
    const over = Math.ceil((rest - most - room.exact) * 64 - 1e-3) / 64;
    if (over > 0 && over < 1) {
      under = Math.min(over, 6 - 5);
      spacing = most;
    }
  }
  return { up, give: spacing + under, under };
}
/** The spec's pins: today's figure with overlay scrollbars, and CI's Mac's (11 px) where rehearsal 2 read one. */
function pinned(where: string, gutter: number, got: number, overlay: number, ciMac?: number): void {
  if (gutter === 0) expect(got, `${where}: with overlay scrollbars, the pin`).toBe(overlay);
  if (gutter === 11 && ciMac !== undefined)
    expect(got, `${where}: with CI's Mac's 11 px scrollbars`).toBe(ciMac);
}

/*
 * alpha.29, Pro Mode: lead-approved, 16 Dec (ARR-CONSOLE). The lead, under the owner's delegation, ruled that the tests
 * written for the pre-Console layout are rewritten to the Console's, as strict, and accepted the "LIVE stands" equal
 * proposed in SC-SPECS2B-REPORT.md's "Needs owner" table. Pro Mode opens in the Console arrangement (68105b6ba) and
 * mounts no LiveColumn (d10581c36: SimpleApp.tsx alone), so Pro has no `data-still`, no `live-still` block that gives and
 * no `live-rest`. LIVE is ArrangementLive (`arrangement-live`) in the grid's own LIVE slot (2d2aa5976); the open tool is
 * in its own `tool` slot under it, scrolling in its drawer (`tool-drawer-scroll`); the Audio and Video levels are in the
 * Sound desk at the column's foot, the `desk` slot, 116 px (CHANGES-29 Layout §6; SoundDesk.tsx; arrangement-grid.css).
 * The tools are chips in the top bar, its last ones in More where the top bar measures no room for them (./top-bar-fold.ts;
 * the lead's rulings of 16 Dec 2026, in place of 0f80bde1a's below 1280 px; live-tools.ts selectLiveTool reaches them
 * through More). Simple Mode keeps LiveColumn, and its checks are unchanged.
 * The equals in Pro Mode:
 * - LIVE stands (data-still true): its slot is whole (scrollHeight ≤ clientHeight) and unscrolled (scrollTop 0), and its
 *   picture is wholly in sight;
 * - LIVE did not move: the boxes of LIVE's block, its picture, Back, Next, the desk and the levels in it are unchanged,
 *   and LIVE's slot and block never scroll;
 * - the room under LIVE (`live-rest`): the tool slot's clientHeight;
 * - the block's top up (alpha.28's LIVE_GIVE_PX): LIVE's top against its slot's, 0, as the slot gives nothing; nothing
 *   given of its spacing: its block as tall as in a tall window as wide.
 */
const LIVE_SLOT = '[data-arrangement-slot="live"]';

/** Pro Mode in the Console arrangement: no live column, LIVE's block and picture in their slot. */
async function expectConsole(win: Page): Promise<void> {
  await expect(win.getByTestId('arrangement-grid'), 'Pro Mode in the Console arrangement').toHaveAttribute(
    'data-arrangement',
    'console',
  );
  await expect(win.getByTestId('live-column'), 'no live column in Pro Mode (d10581c36)').toHaveCount(0);
  const slot = win.locator(LIVE_SLOT);
  await expect(slot.getByTestId('arrangement-live'), "LIVE's block in its slot").toHaveCount(1);
  await expect(slot.getByTestId('live-preview'), "LIVE's picture in its slot").toHaveCount(1);
}

/** LIVE stands in Pro Mode: its slot whole and unscrolled, its picture wholly in sight. */
async function expectConsoleStands(win: Page, what: string): Promise<void> {
  await expect
    .poll(
      () =>
        win.locator(LIVE_SLOT).evaluate((slot) => ({
          whole: slot.scrollHeight <= slot.clientHeight,
          scrollTop: slot.scrollTop,
        })),
      { message: `${what}: its slot whole and unscrolled` },
    )
    .toEqual({ whole: true, scrollTop: 0 });
  await expect(win.getByTestId('live-preview'), `${what}: its picture wholly in sight`).toBeInViewport({
    ratio: 1,
  });
}

/** LIVE stands: Simple Mode's live column says so (data-still), Pro Mode's slot is whole and unscrolled. */
async function expectStands(win: Page, pro: boolean, what: string): Promise<void> {
  if (pro) await expectConsoleStands(win, what);
  else await expect(win.getByTestId('live-column'), what).toHaveAttribute('data-still', 'true');
}

/**
 * Where LIVE's block, its picture, Back, Next, the Sound desk and its levels are (Pro Mode), and whether LIVE's slot or
 * block has scrolled (it never may).
 */
function consoleParts(win: Page) {
  return win.evaluate(() => {
    const slot = document.querySelector('[data-arrangement-slot="live"]');
    const live = slot?.querySelector('[data-testid="arrangement-live"]');
    const desk = document.querySelector('[data-arrangement-slot="desk"]');
    const parts: [string, Element | null | undefined][] = [
      ['arrangement-live', live],
      ['live-preview', slot?.querySelector('[data-testid="live-preview"]')],
      ['show-back', slot?.querySelector('[data-testid="show-back"]')],
      ['show-next', slot?.querySelector('[data-testid="show-next"]')],
      ['desk', desk],
      ['sound-levels', desk?.querySelector('[data-testid="sound-levels"]')],
    ];
    return {
      scrolled: [slot, live].map((el) => el?.scrollTop ?? -1),
      boxes: parts.map(([id, el]) => {
        const b = el?.getBoundingClientRect();
        return [id, b?.x, b?.y, b?.width, b?.height];
      }),
    };
  });
}
type ConsoleParts = Awaited<ReturnType<typeof consoleParts>>;

/** The parts not found: none may be missing, or an unchanged box would prove nothing. */
function partsMissing(parts: ConsoleParts): unknown[] {
  return parts.boxes.filter((box) => box[1] === undefined).map((box) => box[0]);
}

/**
 * The same parts in a window `lost` px shorter and as wide: LIVE at the column's top as before, and the desk, which sits
 * at the column's foot on the bar, that much higher.
 */
function consoleShorter(parts: ConsoleParts, lost: number): ConsoleParts {
  return {
    ...parts,
    boxes: parts.boxes.map(([id, x, y, width, height]) =>
      id === 'desk' || id === 'sound-levels'
        ? [id, x, Number(y) - lost, width, height]
        : [id, x, y, width, height],
    ),
  };
}

/** How far LIVE's block's top is above its slot's (px), Pro Mode: 0 everywhere, as the slot gives nothing. */
function consoleTopUp(win: Page) {
  return win.locator(LIVE_SLOT).evaluate((slot) => {
    const live = slot.querySelector('[data-testid="arrangement-live"]');
    return live ? slot.getBoundingClientRect().top - live.getBoundingClientRect().top : null;
  });
}

/** Counts each scroll of LIVE's slot and of its block from now on (a scroll event does not bubble: their own). */
async function watchLiveScrolls(win: Page): Promise<void> {
  await win.evaluate(() => {
    const seen = globalThis as typeof globalThis & { liveScrolls?: number };
    seen.liveScrolls = 0;
    const slot = document.querySelector('[data-arrangement-slot="live"]');
    for (const el of [slot, slot?.querySelector('[data-testid="arrangement-live"]')])
      el?.addEventListener('scroll', () => {
        seen.liveScrolls = (seen.liveScrolls ?? 0) + 1;
      });
  });
}
function liveScrolls(win: Page): Promise<number> {
  return win.evaluate(() => (globalThis as typeof globalThis & { liveScrolls?: number }).liveScrolls ?? -1);
}

test("Simple Mode at 1024 × 700 and 701: LIVE stands with nothing open, the block's top up nowhere since the status bar's room came to the column", async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
    await expect(win.getByTestId('simple-mode')).toBeVisible();
    const column = win.getByTestId('live-column');
    /** How far the block's top is above its scroller's (px), and the room under it as LIVE judges it (its border in). */
    const given = () =>
      column.evaluate((c) => {
        const block = c.querySelector('[data-testid="live-still"]');
        const scroller = c.querySelector('[data-testid="live-scroll"]');
        const rest = c.querySelector<HTMLElement>('[data-testid="live-rest"]');
        if (!block || !scroller || !rest) return null;
        return {
          up: scroller.getBoundingClientRect().top - block.getBoundingClientRect().top,
          room: rest.offsetHeight,
        };
      });
    /**
     * Its top up (px) at `size` by the spec's copy (liveGives), from the block as it gives nothing: measured there in
     * a compact window (it never gives spacing there, and its top's margin is not in its height), else in a tall one as
     * wide. Pinned to today's figure with overlay scrollbars and to CI's Mac's where rehearsal 2 read one.
     */
    let held: HeldBlock = { offset: 0, rect: 0 };
    const upAt = async (
      size: { width: number; height: number },
      where: string,
      overlay: number,
      ciMac?: number,
    ) => {
      const compact = size.height < 700;
      await sizeOperatorWindow(app, win, size);
      await liveColumnToTop(column);
      const room = await liveRoom(win, await heldBlock(win).then((now) => (compact ? now : held)));
      const { up } = liveGives(room, compact);
      pinned(where, room.gutter, up, overlay, ciMac);
      return up;
    };
    const sizes: readonly { size: { width: number; height: number }; overlay: number; ciMac?: number }[] = [
      // 138 and 139 left until alpha.28.1 (2 px up), 166 and 167 since: the status bar's 28 px.
      { size: { width: 1024, height: 700 }, overlay: 0, ciMac: 0 },
      { size: { width: 1024, height: 701 }, overlay: 0 },
      { size: { width: 1024, height: 702 }, overlay: 0 },
      { size: { width: 1024, height: 645 }, overlay: 0 },
      { size: { width: 1008, height: 681 }, overlay: 0 },
      { size: { width: 1280, height: 720 }, overlay: 0 },
      { size: { width: 1512, height: 982 }, overlay: 0 },
    ];
    for (const { size, overlay, ciMac } of sizes) {
      const where = `Simple Mode, ${String(size.width)} × ${String(size.height)}`;
      if (size.height >= 700) {
        await sizeOperatorWindow(app, win, { width: size.width, height: 982 });
        held = await heldBlock(win);
      }
      const up = await upAt(size, where, overlay, ciMac);
      await expect(column, `${where}: LIVE stands, nothing open`).toHaveAttribute('data-still', 'true');
      await expect
        .poll(async () => (await given())?.up, { message: `${where}: its top up ${String(up)} px` })
        .toBe(up);
      expect((await given())?.room, `${where}: the room under it`).toBeGreaterThanOrEqual(140);
    }
    // alpha.29 (lead-approved, 16 Dec (ARR-CONSOLE); 68105b6ba, d10581c36): Pro Mode's step is the Console's equal.
    // alpha.28 held its block at 1024 × 982 and pinned its top up 0 at 1024 × 700 with LIVE standing. Here LIVE stands
    // at 1024 × 700 (its slot whole and unscrolled, its picture in sight). Its top is up 0 (the pin; the slot gives
    // nothing), and nothing is given: LIVE's block, its picture, Back and Next are as in the tall window as wide, and
    // the desk is as tall, on the bar.
    await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('pro'));
    await expect(win.getByTestId('simple-mode')).toHaveCount(0);
    await sizeOperatorWindow(app, win, { width: 1024, height: 982 });
    await expectConsole(win);
    await expectConsoleStands(win, 'Pro Mode, 1024 × 982: LIVE stands');
    const proHeld = await consoleParts(win);
    expect(partsMissing(proHeld), "Pro Mode: LIVE's parts and the desk").toEqual([]);
    await sizeOperatorWindow(app, win, { width: 1024, height: 700 });
    await expectConsoleStands(win, 'Pro Mode, 1024 × 700: LIVE stands');
    await expect.poll(() => consoleTopUp(win), { message: 'Pro Mode, 1024 × 700: its top up 0 px' }).toBe(0);
    expect(
      await consoleParts(win),
      'Pro Mode, 1024 × 700: nothing given, LIVE as in a tall window, the desk on the bar',
    ).toEqual(consoleShorter(proHeld, 982 - 700));
  } finally {
    await app.close();
  }
});

/*
 * Wide and short (the lead, 11 Dec ~16:5x, option A, under the owner's "answer for me"): from 1400 px wide LIVE is 420
 * (P3b) and its full picture 23 px taller, so Simple Mode at 1400 × 700 to 723 left 115 to 139 px of the 140 its rest
 * needs and the whole column scrolled with nothing open, against the owner's "LIVE stands up to 740". The block now
 * gives of its EMPTY spacing exactly what is short, 28 px at most (LiveColumn.tsx spacingGive): its top, the gap under
 * the LIVE word, over Next and Back, over the row under them, around the levels, each down to 4 px. The picture keeps
 * its size, 140 is kept, and where the room is enough nothing moves. Pro Mode with a video input at 700 px (134), and from 1400 wide (112) too.
 * Since alpha.28.1 the status bar's 28 px are the column's: none of these windows is short of 140 by more than a pixel,
 * so none gives of its spacing, and Pro Mode's with a video input at 1400 × 700 (139) gives its top's 2 px alone.
 * alpha.29 (lead-approved, 16 Dec (ARR-CONSOLE)): Pro Mode is the Console's, its LIVE in the grid's slot, which never
 * gives (d10581c36). Its windows here are the Console's equal: LIVE stands, nothing given and its top up nowhere (the 2
 * px at 1400 × 700 was LiveColumn's, LIVE_GIVE_PX), the room under it the tool slot's. Simple Mode is unchanged.
 */
test("wide and short: LIVE stands with nothing open at 1400 × 700, 710, 720 and 1512 × 720 in Simple Mode, and with a video input at 1280 × 700 and 1400 × 700, 701 and 702 in Pro Mode's Console, its top up nowhere; nothing of its spacing given where the room is enough", async () => {
  test.setTimeout(180_000);
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_TEST_FAKE_DEVICES: '1' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const column = win.getByTestId('live-column');
    /** The LIVE block's height, its picture's box and the room under it as LIVE judges it (its border in). */
    const measure = () =>
      column.evaluate((c) => {
        const block = c.querySelector<HTMLElement>('[data-testid="live-still"]');
        const rest = c.querySelector<HTMLElement>('[data-testid="live-rest"]');
        const picture = c.querySelector('[data-testid="live-preview"]');
        const scroll = c.querySelector<HTMLElement>('[data-testid="live-scroll"]');
        if (!block || !rest || !picture || !scroll) return null;
        const box = picture.getBoundingClientRect();
        return {
          block: block.getBoundingClientRect().height,
          held: { offset: block.offsetHeight, rect: block.getBoundingClientRect().height },
          /** The column's kept gutter (px; 0 with overlay scrollbars), which LIVE's picture is that much narrower by. */
          gutter: scroll.offsetWidth - scroll.clientWidth,
          room: rest.offsetHeight,
          picture: { width: Math.round(box.width * 2) / 2, height: Math.round(box.height * 2) / 2 },
        };
      });
    type Seen = NonNullable<Awaited<ReturnType<typeof measure>>>;
    const block = win.getByTestId('live-still');
    /** How far the block's top is above its scroller's (px): LIVE_GIVE_PX where it gives that, else 0. */
    const topUp = () =>
      column.evaluate((c) => {
        const still = c.querySelector('[data-testid="live-still"]');
        const scroller = c.querySelector('[data-testid="live-scroll"]');
        return still && scroller
          ? scroller.getBoundingClientRect().top - still.getBoundingClientRect().top
          : null;
      });
    /**
     * At `size`, once LIVE has judged it: its block says what its spacing gives there (`data-give`, set with the spacing
     * itself, LiveColumn.tsx giveSpacing), `give` px or nothing (null). LIVE may stand before and after a resize, so
     * data-still alone would wait for nothing. Then measured once.
     */
    const at = async (
      size: { width: number; height: number },
      where: string,
      give: number | null,
    ): Promise<Seen> => {
      await sizeOperatorWindow(app, win, size);
      await liveColumnToTop(column);
      if (give === null) await expect(block, `${where}: nothing given`).not.toHaveAttribute('data-give');
      else
        await expect(block, `${where}: ${String(give)} px given`).toHaveAttribute('data-give', String(give));
      await expect(column, `${where}: LIVE stands, nothing open`).toHaveAttribute('data-still', 'true');
      const seen = await measure();
      if (!seen) throw new Error(`${where}: no LIVE block`);
      return seen;
    };
    /** Stands, the room 140 (exactly what was short given, so no more than a pixel over), the picture its full size. */
    const gives = async (
      size: { width: number; height: number },
      where: string,
      tall: Seen,
      give: number,
    ) => {
      const seen = await at(size, where, give);
      expect(seen.room, `${where}: the room under LIVE`).toBeGreaterThanOrEqual(140);
      expect(seen.room, `${where}: no more given than was short`).toBeLessThanOrEqual(141);
      expect(seen.picture, `${where}: LIVE's picture its full size`).toEqual(tall.picture);
      const given = tall.block - seen.block;
      expect(given, `${where}: what the block gave, of its empty spacing (px)`).toBeGreaterThan(2);
      expect(given, `${where}: what the block gave (px), 28 at most`).toBeLessThanOrEqual(28.5);
      expect(given, `${where}: what it says it gives, all of it from its spacing`).toBe(give);
    };
    /** Stands with nothing given: the block as tall as in a tall window. */
    const untouched = async (size: { width: number; height: number }, where: string, tall: Seen) => {
      const seen = await at(size, where, null);
      expect(seen.room, `${where}: the room under LIVE`).toBeGreaterThanOrEqual(140);
      expect(seen.block, `${where}: nothing given`).toBe(tall.block);
      expect(seen.picture, `${where}: LIVE's picture its full size`).toEqual(tall.picture);
    };
    /**
     * At `size`, what LIVE gives by the spec's copy (liveGives), from the room it leaves with its block as in `tall`
     * (the same width, giving nothing), pinned (today's figure with overlay scrollbars, 0 for nothing; CI's Mac's where
     * rehearsal 2 read one); then it gives exactly that (gives) or nothing (untouched), and its top is up by exactly
     * what the copy says (since alpha.28.1, as it is the one give a window here still comes to), pinned to `upOverlay`
     * with overlay scrollbars. Returns its remainder (px).
     */
    const expectAt = async (
      size: { width: number; height: number },
      where: string,
      tall: Seen,
      overlay: number,
      ciMac?: number,
      upOverlay = 0,
    ): Promise<number> => {
      await sizeOperatorWindow(app, win, size);
      const room = await liveRoom(win, tall.held);
      const want = liveGives(room, size.height < 700);
      pinned(where, room.gutter, want.give, overlay, ciMac);
      pinned(`${where}: its top up`, room.gutter, want.up, upOverlay);
      if (want.give > 0) await gives(size, where, tall, want.give);
      else await untouched(size, where, tall);
      await expect.poll(topUp, { message: `${where}: its top up ${String(want.up)} px` }).toBe(want.up);
      return want.under;
    };

    await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
    await expect(win.getByTestId('simple-mode')).toBeVisible();
    const wide = await at({ width: 1512, height: 982 }, 'Simple Mode, 1512 × 982', null);
    // Its picture as wide as the column's inside, less the column's kept gutter where scrollbars take room (17 px ones
    // leave 379 of 420's picture; 380's is 356 less its gutter).
    expect(
      wide.picture.width + wide.gutter,
      `Simple Mode, 1512 × 982: LIVE 420 wide (P3b), its picture with the column's ${String(wide.gutter)} px gutter`,
    ).toBeGreaterThan(380);
    // What was short of 140 there, measured on the H28 b3 preview: 1400 × 700 left 115, 710 125, 720 135 (LIVE 420);
    // with CI's Mac's 11 px scrollbars, 122 at 1400 × 700 (rehearsal 2). Since alpha.28.1 the status bar's 28 px more:
    // 143, 153, 163 (150 on CI's Mac), nothing short, nothing given.
    const simple: readonly { size: { width: number; height: number }; overlay: number; ciMac?: number }[] = [
      { size: { width: 1400, height: 700 }, overlay: 0, ciMac: 0 },
      { size: { width: 1400, height: 710 }, overlay: 0 },
      { size: { width: 1400, height: 720 }, overlay: 0 },
      { size: { width: 1512, height: 720 }, overlay: 0 },
      { size: { width: 1400, height: 725 }, overlay: 0 },
      { size: { width: 1400, height: 740 }, overlay: 0 },
      { size: { width: 1512, height: 982 }, overlay: 0 },
    ];
    for (const { size, overlay, ciMac } of simple)
      await expectAt(
        size,
        `Simple Mode, ${String(size.width)} × ${String(size.height)}`,
        wide,
        overlay,
        ciMac,
      );

    // Pro Mode with a video input (the mandir's mixer): its own row under Next and Back left 134 px at 1280 × 700.
    await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('pro'));
    await expect(win.getByTestId('simple-mode')).toHaveCount(0);
    await win.evaluate(async () => {
      const all = await navigator.mediaDevices.enumerateDevices();
      const device = all.find((d) => d.kind === 'videoinput' && d.label !== '')?.label ?? 'fake_device_0';
      const made = await (globalThis as PageGlobals).drashti.videoInputs.add({
        name: 'Placeholder camera',
        device,
        fit: 'fit',
      });
      if (!made.ok) throw new Error(made.message);
    });
    await expect(win.getByTestId('input-on-audience')).toBeVisible();
    // alpha.29 (lead-approved, 16 Dec (ARR-CONSOLE)): Pro Mode is the Console's (68105b6ba), with no live column
    // (d10581c36). The video input's button is in LIVE's own slot, in its details (ArrangementLiveTools.tsx
    // liveAccessory). At each window LIVE stands (its slot whole and unscrolled, its picture in sight; alpha.28's
    // data-still). Nothing is given: the slot never gives, so there is no `data-give` and the copy's pin is 0. LIVE's
    // block is as tall as in the tall window as wide, its picture its full size, LIVE, its picture, Back and Next where
    // they were, and the desk as tall, on the bar. The room under LIVE is the tool slot's clientHeight, 140 at least as
    // before (`live-rest`). Its top is up 0 everywhere: alpha.28's 2 at 1400 × 700 was LiveColumn's LIVE_GIVE_PX, which
    // the Console's slot has no equal of.
    await expectConsole(win);
    await expect(
      win.locator(LIVE_SLOT).getByTestId('input-on-audience'),
      "the video input's button in LIVE's slot",
    ).toBeVisible();
    /** LIVE's block's height, its picture's box and the room under it (the tool slot's clientHeight), Pro Mode. */
    const consoleMeasure = () =>
      win.locator(LIVE_SLOT).evaluate((slot) => {
        const live = slot.querySelector('[data-testid="arrangement-live"]');
        const picture = slot.querySelector('[data-testid="live-preview"]');
        const tool = document.querySelector('[data-arrangement-slot="tool"]');
        if (!live || !picture || !tool) return null;
        const box = picture.getBoundingClientRect();
        return {
          block: live.getBoundingClientRect().height,
          room: tool.clientHeight,
          picture: { width: Math.round(box.width * 2) / 2, height: Math.round(box.height * 2) / 2 },
        };
      });
    type ConsoleSeen = NonNullable<Awaited<ReturnType<typeof consoleMeasure>>> & {
      readonly height: number;
      readonly parts: ConsoleParts;
    };
    /** At `size`, LIVE stands (Pro Mode), then measured once. */
    const consoleAt = async (
      size: { width: number; height: number },
      where: string,
    ): Promise<ConsoleSeen> => {
      await sizeOperatorWindow(app, win, size);
      await expectConsoleStands(win, `${where}: LIVE stands, nothing open`);
      const seen = await consoleMeasure();
      if (!seen) throw new Error(`${where}: no LIVE in its slot`);
      const parts = await consoleParts(win);
      expect(partsMissing(parts), `${where}: LIVE's parts and the desk`).toEqual([]);
      return { ...seen, height: size.height, parts };
    };
    /**
     * Stands with nothing given (Pro Mode), its block as in `tall` (the same width): the room under it 140 at least,
     * LIVE's block, picture, Back and Next unmoved, the desk as tall on the bar, its top up 0.
     */
    const consoleUntouched = async (
      size: { width: number; height: number },
      where: string,
      tall: ConsoleSeen,
    ): Promise<void> => {
      const seen = await consoleAt(size, where);
      expect(seen.room, `${where}: the room under LIVE, the tool slot's`).toBeGreaterThanOrEqual(140);
      expect(seen.block, `${where}: nothing given`).toBe(tall.block);
      expect(seen.picture, `${where}: LIVE's picture its full size`).toEqual(tall.picture);
      expect(
        seen.parts,
        `${where}: LIVE, its picture, Back and Next unmoved, the desk as tall on the bar`,
      ).toEqual(consoleShorter(tall.parts, tall.height - size.height));
      await expect.poll(() => consoleTopUp(win), { message: `${where}: its top up 0 px` }).toBe(0);
    };
    const pro = await consoleAt({ width: 1280, height: 982 }, 'Pro Mode with a video input, 1280 × 982');
    // 134 left at 1280 × 700 until alpha.28.1 (6 given), 162 since.
    await consoleUntouched({ width: 1280, height: 700 }, 'Pro Mode with a video input, 1280 × 700', pro);
    await consoleUntouched({ width: 1280, height: 740 }, 'Pro Mode with a video input, 1280 × 740', pro);
    // From 1400 wide (LIVE 420) its block is 471.5 px: 111.5 under it at 1400 × 700, 28.5 short, half a pixel more than
    // all of its empty spacing with its row (the lead's cap of 28, ~18:2x): that half pixel from the gap under Back and
    // Next (the lead's (c), ~19:3x, no tolerance on 140), 6 px there and 5.5 at 700, never under 5; at 701, 28 short as
    // LIVE judges it, at 702, 27; 152 at 740, nothing given. Since alpha.28.1 the status bar's 28 px more: 139.5 at 1400 ×
    // 700, 139 as LIVE judges it in whole pixels, so its top goes up 2 px there (LIVE_GIVE_PX) and nothing of its spacing
    // or of the gap under Back and Next; 140.5 at 701 and 141.5 at 702, nothing given.
    // alpha.29: the Console's LIVE is 340 from 1280 wide (BUILD-SPEC §2; arrangement-grid.ts DEFINITIONS.console, the
    // 1280 endpoints held above, 6883eeb92), and nothing in it gives.
    const proWide = await consoleAt({ width: 1400, height: 982 }, 'Pro Mode with a video input, 1400 × 982');
    /*
     * The gap under Back and Next (px). In alpha.28 it was the 6 px down to the top of what Up next's line shows, the
     * gap a remainder came out of. In the Console, Up next is over them (ArrangementTransport.tsx), and the gap is their
     * row's own room under them: 8 px under the 32 px buttons, in a 44 px row (arrangement-live.css
     * .arrangement-live-actions, padding 4px 12px 8px). Nothing gives from it, so it is 8 in every window (6 − 0 in
     * alpha.28's words).
     */
    const UNDER_BACK_NEXT = 8;
    const underBackNext = () =>
      win
        .locator(LIVE_SLOT)
        .getByRole('group', { name: 'Next and Back' })
        .evaluate((row) => {
          const back = row.querySelector('[data-testid="show-back"]');
          const next = row.querySelector('[data-testid="show-next"]');
          if (!back || !next) return null;
          return (
            row.getBoundingClientRect().bottom -
            Math.max(back.getBoundingClientRect().bottom, next.getBoundingClientRect().bottom)
          );
        });
    expect(await underBackNext(), 'Pro Mode with a video input, 1400 × 982: under Back and Next').toBe(
      UNDER_BACK_NEXT,
    );
    await consoleUntouched({ width: 1400, height: 700 }, 'Pro Mode with a video input, 1400 × 700', proWide);
    expect(
      await underBackNext(),
      'Pro Mode with a video input, 1400 × 700: none of the gap under Back and Next given',
    ).toBe(UNDER_BACK_NEXT);
    await consoleUntouched({ width: 1400, height: 701 }, 'Pro Mode with a video input, 1400 × 701', proWide);
    expect(
      await underBackNext(),
      'Pro Mode with a video input, 1400 × 701: none of the gap under Back and Next given',
    ).toBe(UNDER_BACK_NEXT);
    await consoleUntouched({ width: 1400, height: 702 }, 'Pro Mode with a video input, 1400 × 702', proWide);
    await consoleUntouched({ width: 1400, height: 740 }, 'Pro Mode with a video input, 1400 × 740', proWide);
  } finally {
    await app.close();
  }
});

/**
 * Up to 740 px tall, where an open panel scrolls in its own room under LIVE (live-stand.ts OWN_ROOM_WINDOW): below 700
 * px, where the LIVE block is compact (COMPACT_WINDOW), and from 700 up, the full-size block over it: the lowest such
 * window at 1024 wide, the owner's own 1280 × 720, and the rule's top edge.
 * alpha.29 (lead-approved, 16 Dec (ARR-CONSOLE)): in Pro Mode the open panel's own room is the Console's tool slot under
 * LIVE (its drawer, `tool-drawer-scroll`, scrolls), LIVE in its own slot over it, and the levels in the desk under it.
 * Its checks are the Console's equals (above, at LIVE_SLOT). Chat's panel is taller than its drawer at each size: that
 * is the room scrolling, never LIVE. Simple Mode is unchanged.
 */
const OWN_ROOM_SIZES = [
  { width: 1024, height: 645 },
  { width: 1008, height: 681 },
  { width: 1024, height: 700 },
  { width: 1280, height: 720 },
  { width: 1024, height: 740 },
] as const;

/**
 * The tools whose panel shows a part to be seen whole (`data-live-whole`) and is taller than the room (Pro Mode): Chat.
 * Picture in Picture's was one too until it became the top bar's alone in Pro Mode (the owner, 11 Dec 2026 ~18:27:
 * "remove picture in picture from right side. only keep on top."): no Pro tool since.
 */
const TALL_PANELS: readonly string[] = ['chat'];

/** Where LIVE's picture, Next and the levels are, and whether the column itself has scrolled (it never may). */
function liveParts(win: Page) {
  return win.getByTestId('live-column').evaluate((column) => ({
    scrolled: [column, column.querySelector('[data-testid="live-scroll"]')].map((el) => el?.scrollTop ?? -1),
    boxes: ['live-preview', 'show-next', 'sound-levels'].map((id) => {
      const b = column.querySelector(`[data-testid="${id}"]`)?.getBoundingClientRect();
      return [id, b?.x, b?.y, b?.width, b?.height];
    }),
  }));
}

/** The LIVE block's parts and the room under it (px), for the record when a check fails. */
function liveBlock(win: Page) {
  return win.getByTestId('live-still').evaluate((block) => ({
    block: Math.round(block.getBoundingClientRect().height),
    room: block.parentElement?.querySelector('[data-testid="live-rest"]')?.clientHeight ?? null,
    parts: [...block.children].map((el) => [
      el.getAttribute('data-testid') ?? el.tagName.toLowerCase(),
      Math.round(el.getBoundingClientRect().height),
    ]),
  }));
}

/** LIVE's block's parts and the room under it (the tool slot's, px), Pro Mode, for the record when a check fails. */
function consoleBlock(win: Page) {
  return win.locator(LIVE_SLOT).evaluate((slot) => {
    const live = slot.querySelector('[data-testid="arrangement-live"]');
    return {
      block: live ? Math.round(live.getBoundingClientRect().height) : null,
      room: document.querySelector('[data-arrangement-slot="tool"]')?.clientHeight ?? null,
      parts: [...(live?.children ?? [])].map((el) => [
        el.getAttribute('data-testid') ?? el.getAttribute('class') ?? el.tagName.toLowerCase(),
        Math.round(el.getBoundingClientRect().height),
      ]),
    };
  });
}

/** Where LIVE's parts are: Simple Mode's live column (liveParts), Pro Mode's Console (consoleParts). */
function partsOf(win: Page, pro: boolean) {
  return pro ? consoleParts(win) : liveParts(win);
}

for (const mode of ['pro', 'simple'] as const)
  for (const size of OWN_ROOM_SIZES)
    test(`${mode} Mode at ${String(size.width)} × ${String(size.height)}: LIVE stands still as each tool opens, and each panel's controls and its first part are reached in its own room`, async () => {
      test.setTimeout(180_000);
      const { app } = await launchApp();
      try {
        const win = await operatorPage(app);
        await operatorReady(win);
        if (mode === 'simple') {
          await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
          await expect(win.getByTestId('simple-mode')).toBeVisible();
        }
        await sizeOperatorWindow(app, win, size);
        const pro = mode === 'pro';
        const column = win.getByTestId('live-column');
        await expect(win.getByTestId('live-preview')).toBeVisible();
        if (pro) {
          // alpha.29 (lead-approved, 16 Dec (ARR-CONSOLE)): the Console's LIVE in its slot, measured as it is (the
          // slot is never scrolled back here: it must be at its top already).
          await expectConsole(win);
          const block = await consoleBlock(win);
          await test.info().attach('live-block.json', {
            body: JSON.stringify(block, null, 2),
            contentType: 'application/json',
          });
          await expectConsoleStands(win, JSON.stringify(block));
        } else {
          await liveColumnToTop(column);
          const block = await liveBlock(win);
          await test.info().attach('live-block.json', {
            body: JSON.stringify(block, null, 2),
            contentType: 'application/json',
          });
          await expect(column, JSON.stringify(block)).toHaveAttribute('data-still', 'true');
        }
        const before = await partsOf(win, pro);
        expect(before.scrolled, 'the column at its top').toEqual([0, 0]);
        if (pro) {
          expect(partsMissing(before), "LIVE's parts, the desk and its levels").toEqual([]);
          await watchLiveScrolls(win);
          // The ten tools: the top bar's chips, and More's items as the top bar measures its fold (./top-bar-fold.ts).
          await expectProToolInventory(win);
        }
        const tools = [];
        for (const tool of EXPECTED_LIVE_TOOLS)
          if ((await win.getByTestId(`tool-rail-${tool.id}`).count()) === 1) tools.push(tool);
        expect(tools.length, 'tools to open').toBeGreaterThan(0);
        if (mode === 'pro')
          expect(
            tools.map((tool) => tool.id).filter((id) => TALL_PANELS.includes(id)),
            'Chat among them',
          ).toEqual(TALL_PANELS);
        for (const tool of tools) {
          // A tool folded into More (Pro Mode, as the top bar measures) is reached through More (selectLiveTool).
          await selectLiveTool(win, tool.id);
          await expectStands(win, pro, `${tool.name}: LIVE stands`);
          expect(await partsOf(win, pro), `${tool.name}: LIVE did not move as it opened`).toEqual(before);
          // What it must show whole (Chat's messages, Picture in Picture's first part) is reached in the tools' box it
          // scrolls in, LIVE unmoved: seen whole there once scrolled to where it fits that box, and where it is taller
          // (Picture in Picture's, its line under Show wrapped, at 1024 wide and 700 px tall or less: P4e's "Yes,
          // option (a)" at 645, the owner's "Yes, up to 740"), its top and its end each brought into sight by
          // scrolling that box alone. Pro Mode's Chat and Picture in Picture are taller than that box, so it is the
          // box that scrolls them (their own room), never the column.
          const whole = win.getByTestId(`tool-slot-${tool.id}`).locator('[data-live-whole]');
          if ((await whole.count()) > 0) {
            const part = whole.first();
            const room = () =>
              part.evaluate((el) => {
                const drawer = el.closest<HTMLElement>('[data-testid="tool-drawer-scroll"]');
                if (!drawer) return null;
                const box = drawer.getBoundingClientRect();
                const top = box.top + drawer.clientTop;
                const end = top + drawer.clientHeight;
                const own = el.getBoundingClientRect();
                return {
                  scrolls: drawer.scrollHeight > drawer.clientHeight + 1,
                  fits: own.height <= drawer.clientHeight + 0.5,
                  seen: own.top >= top - 0.5 && own.bottom <= end + 0.5,
                  topSeen: own.top >= top - 0.5 && own.top < end,
                  endSeen: own.bottom <= end + 0.5 && own.bottom > top,
                };
              });
            const held = await room();
            expect(held, `${tool.name}: its first part in the tools' box`).not.toBeNull();
            if (mode === 'pro' && TALL_PANELS.includes(tool.id))
              expect(held?.scrolls, `${tool.name}: its panel scrolls in its own room`).toBe(true);
            if (held?.fits) {
              await part.evaluate((el) => {
                el.scrollIntoView({ block: 'nearest' });
              });
              await expect
                .poll(async () => (await room())?.seen, {
                  message: `${tool.name}: its first part seen whole`,
                })
                .toBe(true);
              await expect(part, `${tool.name}: its first part in sight`).toBeInViewport({ ratio: 1 });
            } else
              for (const [block, seen] of [
                ['start', 'topSeen'],
                ['end', 'endSeen'],
              ] as const) {
                await part.evaluate((el, at) => {
                  el.scrollIntoView({ block: at });
                }, block);
                await expect
                  .poll(async () => (await room())?.[seen], {
                    message: `${tool.name}: its first part's ${block === 'start' ? 'top' : 'end'} reached in its room`,
                  })
                  .toBe(true);
              }
            expect(await partsOf(win, pro), `${tool.name}: its first part reached, LIVE unmoved`).toEqual(
              before,
            );
          }
          // Its panel in its own room: its first and last controls brought into sight by scrolling that room alone.
          const controls = win
            .getByTestId(`tool-slot-${tool.id}`)
            .locator('button:visible, input:visible, select:visible, textarea:visible, a[href]:visible');
          expect(await controls.count(), `${tool.name}: real controls`).toBeGreaterThan(0);
          for (const control of [controls.first(), controls.last()]) {
            await control.scrollIntoViewIfNeeded();
            await expect(control, `${tool.name}: first and last controls reachable`).toBeInViewport();
          }
          await expectStands(win, pro, `${tool.name}: LIVE still stands`);
          expect(
            await partsOf(win, pro),
            `${tool.name}: reaching its controls moved nothing of LIVE`,
          ).toEqual(before);
        }
        if (pro)
          expect(await liveScrolls(win), "no scroll of LIVE's slot or block as the tools opened").toBe(0);
      } finally {
        await app.close();
      }
    });

/*
 * Windows' unsized operator window (ui29 P4f): its inner window is 1008 × 681, the least Drashti allows there. LIVE
 * shows its whole picture there, wholly in sight, every control of its block inside the column's width, and the tools
 * fit: each named button whole, its words uncut and a 24 px target at least, and every control of each open panel
 * inside the column's width (the room scrolls only up and down) and no taller than the room, as each part to be seen
 * whole is (Chat's messages, Picture in Picture's first part), so each is seen whole once scrolled to; LIVE standing
 * still throughout. P4e's check above reaches each panel's first and last control; this one sees every button and
 * control, across and down.
 * alpha.29 (lead-approved, 16 Dec (ARR-CONSOLE)): in Pro Mode, the Console's equals (at LIVE_SLOT above). LIVE's whole
 * picture is in its own slot. LIVE's block, with the Sound desk under it where the levels now are (CHANGES-29 Layout
 * §6), keeps every control inside the column's width, LIVE's slot's. The tool buttons are the top bar's chips, and where
 * the top bar measures no room for its last tools at 1008 wide, More and exactly the measured fold's items, each whole
 * (./top-bar-fold.ts; the lead's rulings of 16 Dec 2026, in place of 0f80bde1a's QR code, MIDI and OSC below 1280 px).
 * Each open panel is in the tool slot's drawer.
 */
const WINDOWS_UNSIZED = { width: 1008, height: 681 } as const;

for (const mode of ['pro', 'simple'] as const)
  test(`${mode} Mode in Windows' unsized 1008 × 681 window: LIVE's whole picture in sight, every tool button whole, every panel inside the column's width`, async () => {
    test.setTimeout(180_000);
    const { app } = await launchApp();
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      if (mode === 'simple') {
        await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
        await expect(win.getByTestId('simple-mode')).toBeVisible();
      }
      await sizeOperatorWindow(app, win, WINDOWS_UNSIZED);
      const pro = mode === 'pro';
      const column = win.getByTestId('live-column');
      const picture = win.getByTestId('live-preview');
      if (pro) {
        await expectConsole(win);
        await expectConsoleStands(win, 'LIVE stands');
      } else {
        await liveColumnToTop(column);
        await expect(column).toHaveAttribute('data-still', 'true');
      }
      await expect(picture).toBeInViewport({ ratio: 1 });
      expect(await cutOff(picture), 'LIVE: none of its picture cut off').toMatchObject({
        height: 0,
        width: 0,
      });
      const before = await partsOf(win, pro);
      if (pro) {
        expect(partsMissing(before), "LIVE's parts, the desk and its levels").toEqual([]);
        await watchLiveScrolls(win);
      }
      // LIVE's own block: every control inside the column's width (the compact rows of P4e, Record's in Simple Mode).
      // Pro Mode: LIVE's block and the Sound desk under it, with the levels, inside LIVE's slot's width.
      const blockOut = pro
        ? await win.locator(LIVE_SLOT).evaluate((slot) => {
            const col = slot.getBoundingClientRect();
            const blocks = [
              slot.querySelector('[data-testid="arrangement-live"]'),
              document.querySelector('[data-arrangement-slot="desk"]'),
            ];
            if (blocks.some((block) => block === null)) return ['no LIVE block or no desk'];
            return blocks
              .flatMap((block) => [
                ...(block?.querySelectorAll('button, input, select, [role="slider"]') ?? []),
              ])
              .filter((el) => el.getClientRects().length > 0 && el.getBoundingClientRect().width > 0)
              .filter((el) => {
                const b = el.getBoundingClientRect();
                return b.left < col.left - 0.5 || b.right > col.right + 0.5;
              })
              .map((el) => el.getAttribute('data-testid') ?? el.getAttribute('aria-label') ?? '?');
          })
        : await win.getByTestId('live-still').evaluate((block) => {
            const col = (block.closest('[data-testid="live-column"]') ?? block).getBoundingClientRect();
            return [...block.querySelectorAll('button, input, select, [role="slider"]')]
              .filter((el) => el.getClientRects().length > 0 && el.getBoundingClientRect().width > 0)
              .filter((el) => {
                const b = el.getBoundingClientRect();
                return b.left < col.left - 0.5 || b.right > col.right + 0.5;
              })
              .map((el) => el.getAttribute('data-testid') ?? el.getAttribute('aria-label') ?? '?');
          });
      expect(blockOut, "LIVE's block: every control inside the column's width").toEqual([]);
      // The tools' buttons: each brought into sight in the room under LIVE (Simple Mode) or in the top bar (Pro Mode),
      // whole, its words uncut, a 24 px target.
      const toolbar = win.getByRole('toolbar', { name: 'Tools', exact: true });
      if (pro) {
        // The ten: the top bar's chips, then More's items at 1008, by design (live-tools.ts expectProToolInventory).
        await expectProToolInventory(win);
        expect(
          await toolbar.evaluate(
            (el) => el.closest('[data-arrangement-slot]')?.getAttribute('data-arrangement-slot') ?? null,
          ),
          'the tools in the top bar',
        ).toBe('top');
      }
      const buttons = toolbar.locator('[data-testid^="tool-rail-"]');
      const count = await buttons.count();
      expect(count, 'tool buttons').toBeGreaterThan(0);
      /** A tool button brought into sight: whole there, its words uncut, a 24 px target. */
      const expectWhole = async (button: Locator, name: string): Promise<void> => {
        await button.scrollIntoViewIfNeeded();
        expect(await cutOff(button), `${name}: whole in sight`).toMatchObject({ height: 0, width: 0 });
        const fit = await button.evaluate((el) => ({
          width: el.getBoundingClientRect().width,
          height: el.getBoundingClientRect().height,
          // Words cut by an ellipsis or by the button's own edge.
          cut: [el, ...el.querySelectorAll('*')].filter((part) => part.scrollWidth > part.clientWidth + 1)
            .length,
        }));
        expect(fit.cut, `${name}: its words whole`).toBe(0);
        expect(Math.min(fit.width, fit.height), `${name}: a 24 px target`).toBeGreaterThanOrEqual(24);
      };
      for (let i = 0; i < count; i++) {
        const button = buttons.nth(i);
        await expectWhole(button, (await button.getAttribute('data-testid')) ?? String(i));
      }
      // Pro Mode: the tools the top bar folds into More at 1008, as it measures the room its live status needs, the
      // fewest from the last, never one alone (./top-bar-fold.ts; 9f117c0018; the lead's rulings of 16 Dec 2026, in place
      // of 0f80bde1a's QR code, MIDI and OSC below 1280 px).
      const inMore = pro ? await expectTopBarFold(win, 'the top bar at 1008 × 681') : [];
      if (pro) await expect(win.getByTestId('tool-more')).toHaveCount(inMore.length > 0 ? 1 : 0);
      if (inMore.length > 0) {
        // More whole in the top bar, and each of its items whole in its open menu, exactly the measured fold's, in
        // order. The menu is then shut again by More.
        const more = win.getByTestId('tool-more');
        await expectWhole(more, 'tool-more');
        await more.click();
        const menu = win.getByTestId('tool-more-menu');
        await expect(menu).toBeVisible();
        const items = menu.locator('[data-testid^="tool-rail-"]');
        expect(
          await items.evaluateAll((all) => all.map((el) => el.getAttribute('data-testid'))),
          "More's items at 1008: the measured fold's",
        ).toEqual(inMore.map((id) => `tool-rail-${id}`));
        const folded = await items.count();
        for (let i = 0; i < folded; i++) {
          const item = items.nth(i);
          await expectWhole(item, (await item.getAttribute('data-testid')) ?? `More's ${String(i)}`);
        }
        await more.click();
        await expect(menu).toBeHidden();
      }
      expect(await partsOf(win, pro), 'reaching every tool button moved nothing of LIVE').toEqual(before);
      // Each tool open in the column: everything it shows inside the column's width, the room never scrolling sideways.
      // Pro Mode: in the tool slot's drawer under LIVE; a tool folded into More reached through More (selectLiveTool).
      for (const tool of EXPECTED_LIVE_TOOLS) {
        if ((await win.getByTestId(`tool-rail-${tool.id}`).count()) === 0) continue;
        await selectLiveTool(win, tool.id);
        const across = await win.getByTestId(`tool-slot-${tool.id}`).evaluate((slot) => {
          const drawer = slot.closest('[data-testid="tool-drawer-scroll"]');
          if (!drawer) return { sideways: -1, out: ['no drawer'], tall: [] };
          const room = drawer.getBoundingClientRect();
          const left = room.left + drawer.clientLeft;
          const right = left + drawer.clientWidth;
          const name = (el: Element) =>
            el.getAttribute('data-testid') ?? el.getAttribute('aria-label') ?? el.textContent;
          const shown = [
            ...slot.querySelectorAll(
              'button, input, select, textarea, a[href], [role="slider"], [data-live-whole]',
            ),
          ].filter((el) => el.getClientRects().length > 0 && el.getBoundingClientRect().width > 0);
          const out = shown
            .filter((el) => {
              const b = el.getBoundingClientRect();
              return b.left < left - 0.5 || b.right > right + 0.5;
            })
            .map(name);
          const tall = shown
            .filter((el) => el.getBoundingClientRect().height > drawer.clientHeight + 0.5)
            .map(name);
          return { sideways: drawer.scrollWidth - drawer.clientWidth, out, tall };
        });
        expect(across, `${tool.name}: inside the column's width, each part no taller than the room`).toEqual({
          sideways: 0,
          out: [],
          tall: [],
        });
        await expectStands(win, pro, `${tool.name}: LIVE stands`);
        expect(await partsOf(win, pro), `${tool.name}: LIVE did not move`).toEqual(before);
      }
      if (pro) expect(await liveScrolls(win), "no scroll of LIVE's slot or block").toBe(0);
    } finally {
      await app.close();
    }
  });
