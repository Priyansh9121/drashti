import type { Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { BLACK, builtIn, WHITE } from '../../src/shared/appearance/appearances';
import { expectNoSeriousA11yIssues } from './a11y';
import { chooseMenuItem, launchApp, openLibrary, operatorPage, operatorReady, slidesOf } from './helpers';
import { helpOn } from './help';
import { pEvidenceWanted } from './p-evidence';
import { KIRTAN, PLAYLIST, setUpPlaceholderShow } from './placeholder-show';
import { saralSide } from './saral-sides';

/*
 * More colourful appearances (Session 42): Dhaja and Tiranga draw their header and their band in their own
 * colours, with LIVE and the other states on a panel of their own in the header; the band is decoration only
 * (hidden from screen readers, no words) and goes in forced colours with the rest of the decoration; axe passes,
 * in Pro Mode and Simple Mode. Black draws exactly as at 9ed5d00 (the values below were read from that build),
 * whatever the colourful ones now draw; White, softened to paper in Session 60 (the owner's Q60-36, Q2 A), draws its
 * own new colours where White always drew everything. Placeholder content only.
 */

/** "#rrggbb" as getComputedStyle writes it. */
const rgb = (hex: string) =>
  `rgb(${[1, 3, 5].map((at) => String(parseInt(hex.slice(at, at + 2), 16))).join(', ')})`;

const style = (l: Locator, prop: string) =>
  l.evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), prop);

/** A show open, so there are tabs, a chosen row and headings to see (the tabs in the library's sheet, Session 44). */
async function inAShow(win: Page) {
  await win.setViewportSize({ width: 1280, height: 720 });
  await setUpPlaceholderShow(win);
  // The playlist open, its kirtan's slides as rows under its name (Session 55).
  await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
  await expect(slidesOf(win, KIRTAN).first()).toBeVisible();
  await openLibrary(win);
}

/**
 * A panel's heading: the right column's first, the one measured at 9ed5d00 (then the window's first; alpha.23's Sabha
 * flow heading at the top of the left column now comes before it in the window, so it is looked for where it is).
 * Stage screen's until alpha.28; Audio's since (below), in the same heading colour.
 */
const PANEL_HEADING = '[data-testid="column-right"] section > header > :is(h2, h3).text-2xs';
/**
 * Its words since alpha.28 (UI pass P5, re-pinned exactly as read on the joined head, b3 e84c6de16): Audio's group
 * heading, above Stage screen's, was bigger and in the words' own colour, so this passed over it; it is now drawn as
 * every panel's heading (ui29 audit TL3), in the appearance's heading colour, so it is the first. Its colour is pinned
 * as before: Saral leaves a panel's heading in the appearance's (tools/layout-tools.css).
 */
const FIRST_PANEL_HEADING = 'Audio';
/**
 * The Sabha flow's heading (alpha.23), in its own space since alpha.27 (flowspace27): drawn as the library's heading
 * is, in the measured heading colour.
 */
const FLOW_HEADING = '[data-testid="column-left"] section[data-testid="sabha-flow"] > header > h2';
const LIBRARY_HEADING = '[data-testid="column-left"] [data-testid="library-sheet"] h2#library-sheet-title';

/** How a heading draws: its colour and its letters (size, weight, spacing, case). */
const headingDrawn = (win: Page, selector: string) =>
  win.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const c = getComputedStyle(el);
    return [c.color, c.fontSize, c.fontWeight, c.letterSpacing, c.textTransform];
  }, selector);

/** The library's heading as drawn (the library open), then the Sabha flow's, its space opened from its button. */
async function spaceHeadings(win: Page) {
  const library = await headingDrawn(win, LIBRARY_HEADING);
  await win.getByTestId('library-close').click();
  await win.getByTestId('sabha-flow-button').click();
  await expect(win.locator(FLOW_HEADING)).toHaveText('Sabha flow');
  return { library, flow: await headingDrawn(win, FLOW_HEADING) };
}

/** The band's blocks: each one's colour and width. */
const bandBlocks = (win: Page) =>
  win.locator('[data-band] > span').evaluateAll((spans) =>
    spans.map((s) => ({
      colour: getComputedStyle(s).backgroundColor,
      width: s.getBoundingClientRect().width,
    })),
  );

for (const id of ['dhaja', 'tiranga']) {
  test(`${id}: its header and band in its colours, the states on a panel, the band hidden from screen readers; axe passes; forced colours take the decoration away`, async () => {
    test.setTimeout(120_000);
    const a = builtIn(id);
    if (!a) throw new Error(`${id} is not a built-in appearance`);
    const { app } = await launchApp();
    const win = await operatorPage(app);
    await operatorReady(win);
    await helpOn(win);
    await chooseMenuItem(app, `appearance-${id}`);
    await expect(win.locator('html')).toHaveAttribute('data-appearance', id);
    await inAShow(win);
    const d = a.decoration;
    const header = win.getByTestId('app-header');
    expect(await style(header, 'background-color')).toBe(rgb(d.header));
    expect(await style(header.getByRole('heading', { level: 1 }), 'color')).toBe(rgb(d['on-header']));
    expect(await style(header.getByTestId('open-stream'), 'color')).toBe(rgb(d['on-header-muted']));
    // (Its What is this? beside Stream, in the header's own words and edge until alpha.27, went to the Stream panel's
    // header: ui-top11, the lead's call A. The header has no ? now; top-bar-still.spec.ts holds that.)
    // LIVE, ON AIR and the network are read on the appearance's panel, never on the header's colour.
    expect(await style(win.getByTestId('header-states'), 'background-color')).toBe(rgb(a.colours.panel));
    await expect(win.getByTestId('header-states').getByTestId('live-status')).toBeVisible();

    // The band: its colours side by side, 6 px tall, under the header; no words, and hidden from screen readers.
    const band = win.locator('[data-band]');
    await expect(band).toHaveAttribute('aria-hidden', 'true');
    await expect(band).toHaveText('');
    expect((await band.boundingBox())?.height).toBe(6);
    const blocks = await bandBlocks(win);
    expect(blocks.filter((b) => b.width > 0).map((b) => b.colour)).toEqual(d.band.map(rgb));
    const widths = blocks.filter((b) => b.width > 0).map((b) => b.width);
    expect(Math.max(...widths) - Math.min(...widths)).toBeLessThanOrEqual(1);

    // The second colour marks the chosen tab and the chosen row; headings are in theirs.
    const tab = win.locator('[role="tab"][aria-selected="true"] [data-glide]').first();
    expect(await style(tab, 'background-color')).toBe(rgb(d.second));
    expect(await style(win.locator(PANEL_HEADING).first(), 'color')).toBe(rgb(d.heading));

    await expectNoSeriousA11yIssues(win, `${id}: Pro Mode in a show`);
    await win.getByRole('button', { name: 'Simple Mode' }).dblclick();
    await expect(win.getByTestId('simple-mode')).toBeVisible();
    expect(await style(win.getByTestId('simple-mode').locator('header').first(), 'background-color')).toBe(
      rgb(d.header),
    );
    await expect(win.locator('[data-band]')).toBeVisible();
    await expectNoSeriousA11yIssues(win, `${id}: Simple Mode`);

    // Forced colours (a Windows contrast theme): the system's colours, no band.
    await win.emulateMedia({ forcedColors: 'active' });
    await win.evaluate(
      () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
    );
    await expect(win.locator('[data-band]')).toBeHidden();
    expect(
      await style(win.getByTestId('simple-mode').locator('header').first(), 'background-color'),
    ).not.toBe(rgb(d.header));
    await expectNoSeriousA11yIssues(win, `${id}: Simple Mode in forced colours`, undefined, [
      'color-contrast',
    ]);
    await win.emulateMedia({ forcedColors: 'none' });
    await app.close();
  });
}

/*
 * Black and White as at 9ed5d00: what the header, the chosen tab, the chosen row and a heading draw, and where
 * the header's parts sit. Read from that build (this test's first version, run against it with
 * DRASHTI_E2E_APP_DIR) and written here; this build must draw the same. Session 44 moved one thing on purpose:
 * the left column is one section now (the playlists have it all, the library in a sheet over them), so the
 * first section under the header is the whole column, 587 px tall at 1280 by 720 (247 before). Session 55 moved
 * three on purpose: the top bar's Themes button went (Part 12), so LIVE's line is longer, 625 px (516 before); the
 * bar of clears is 16 px less tall (Part 13), so that column is 603 px tall; and Audio's Music heading went (Part
 * 13), so the first panel heading is the Stage screen panel's; and then Ready? came into the top bar beside Stream
 * (Part 8), so LIVE's line is 521 px and the Stream button 104 px further left; and the access line's strip (Parts 3
 * and 19: kept under the top bar, so nothing moves when the line comes or goes) puts the column 24 px lower, 579 px
 * tall. Their colours are as they were. alpha.24 (uitop, the owner's "too congested") moved three on purpose: the top
 * bar's settings are one quiet group, a hairline round them and between their parts, so the Stream button sits 12 px
 * further right and LIVE's line is 530 px; and Screens is a ghost there like the others, no edge and no fill, its
 * words in the header buttons' colour (Stream's), where it was. Read from that build's run on CI's Windows. alpha.27
 * (the owner's review of 8 Dec, item 10) took Ready? out of the bar into the Tools menu: its 95 px, a hairline and two
 * 2 px gaps), and put Picture in Picture in its place (item 9: its words, 164 px, a hairline and two 2 px gaps), so at
 * 1280 Simple Mode shows its icon alone (32 px for its 134 with words: top-bar.ts). Together the Stream button sits
 * 37 px further right, Screens 103 px further right (Simple Mode's words gone after it) and LIVE's line is 567 px,
 * its end 19 px before Stream as before: so read on Mac, Windows and Black alike by rc1's and rc3's CI runs
 * (48043492249, 48108904638), 4, 1 and 4 px more than top-bar.test.ts's widths gave (Picture in Picture is 161.9 px,
 * not 164). rc1's selected log showed only LIVE's line of its three differences, so 709 and 1123 stood unread.
 * alpha.27 (ui-top11, the lead's call A, d07c760c2) took the top bar's ? beside Stream and beside Phones into the
 * Stream and Phones and tablets panels' headers: the header has no ? now, so with Help on (as read here) the group is
 * 2 × (20 px room + 2 px gap) = 44 px shorter. The group ends where it did, so Screens (after both) stays at 1124, the
 * Stream button (before both) sits 44 px further right, 757 (713 before), and LIVE's line is 44 px longer, 611 (567
 * before). Read on Mac and Windows, Black and White, by run 48208812578; every other number as at 9ed5d00 before.
 * alpha.28 (Design A, P6) moved three on purpose: the group's buttons with words take Audience and Stage's spacing
 * (top-bar.ts GROUP_BUTTON), each 10 px narrower, so at 1280 Simple Mode says its words again (125 px for its 32).
 * Stream is 86 px wide and 53 px further left, 704 (93 − 4 × 10); Screens 90 px wide, 1041, its end 93 px before 1224
 * (Simple Mode's words after it); LIVE's line 53 px shorter, 558. Read on this Mac, Black and White alike. Joined with
 * P6-P8's opener of the Picture in Picture window (the ↗ after its words, merged at 9667ecbe0), Picture in Picture is
 * 18 px wider: Stream sits 18 px further left, 686, and LIVE's line is 18 px shorter, 540; Screens, after them, stays at
 * 1041. Read on this Mac's joined alpha.28 head (22c914574), Black and White alike. alpha.28 (owner-left, the owner's
 * look of 11 Dec: the small diya before "Drashti" gone, "Both of those") made the name "Drashti" alone, 61 px (95 with
 * the diya's 24 px and its 10 px gap). With that room દૃષ્ટિ shows after it at 1280 again (top-bar.ts: from 1280, 1312
 * before), so LIVE's line starts 8 px further right, 135, and ends where it did, 532 long. Read on this Mac at
 * 2febdac98 (preci1), Black and White alike; Stream and Screens as they were. The alpha.28 UI pass (P1: audit topbar
 * T1, and the lead's ruling of 12 Dec that દૃષ્ટિ stays at 1280) gave the whole group one size: below 1376 px, as at this
 * 1280, its words are 13 px together (14 px from 1376), Audience and Stage's too (12 px before). So the group is
 * narrower: Stream 83 px wide from 711 (86 from 686), Screens 86 from 1051 (90 from 1041). દૃષ્ટિ still shows, so LIVE's
 * line still starts at 135, and is 557 long, 25 px longer than before (the group, all at 13 px, is that much narrower
 * than with Audience and Stage at 12 px and the rest at 14); and it is 22 px tall, as the states beside it (T2: LIVE
 * and Off were 18 px among 22 px badges). Read on this Mac at s60-a28-ui-p1-topbar (gate 2, 12 Dec), Black and White
 * alike. Joined with P0's Layouts (db1b76980), the window opens in Saral, the default: the name "Drashti" takes
 * Saral's title face (P0's --font-display; P1 gave the name font-display), 2 px wider, 63, so LIVE's line starts 2 px
 * further right, 137, and is 2 px shorter, 555; and the header's edge is Saral's warm lit line (--d-lit, P1's
 * operator/layout-topbar.css) in place of the look's line. Read on this Mac at s60-a28-ui-p1-topbar rebased on
 * db1b76980 (gate 7, 12 Dec), Black and White alike.
 */
const AT_9ED5D00: Record<string, unknown> = {
  // alpha.28: Black's neutrals are Signature 3's maroon-black (the owner, 11 Dec ~16:1x, after the before/after pictures:
  // "Yes, take them"; Q60-36's grey-black before): its top bar #190f12, words #f7eeee, line #3b272d, muted #dccbcd and
  // pressed #311e24, exactly as drawn on the joined alpha.28 head (checks6, 094496e0f). The accent, its 70% edge on the
  // chosen row and every place are as they were.
  black: {
    header: [
      'rgb(25, 15, 18)',
      'rgb(247, 238, 238)',
      'oklab(0.75005 0.0841047 0.145295 / 0.6)',
      [0, 0, 1280, 48],
    ],
    name: ['rgb(247, 238, 238)', [16, 12, 63, 24]],
    stream: ['rgb(220, 203, 205)', 'rgba(0, 0, 0, 0)', [711, 8, 83, 32]],
    screens: ['rgb(220, 203, 205)', 'rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0)', [1051, 8, 86, 32]],
    live: ['rgb(247, 238, 238)', [137, 13, 555, 22]],
    underline: ['rgb(138, 180, 248)'],
    row: ['oklab(0.76608 -0.0191589 -0.106575 / 0.7)', 'rgb(49, 30, 36)'],
    heading: ['rgb(220, 203, 205)'],
    // alpha.24 (the owner's QA24-ACCESS-STRIP A, 27 Nov 2026): the access line is said in the status bar, in place of
    // the version, and its strip under the top bar went, so the column is 24 px higher and taller again, 603 px.
    // alpha.25 (UI1): the left column keeps its last 4 px (pr-1) for the splitter's 24 px target, so its first section
    // is 296 px wide in the column's 300. alpha.28 (Design A) moved it on purpose, in Depth as chosen here: P1
    // (2999e6865) took Depth's 4 px inset away (full-bleed columns, --depth-gap 0), and P3 (814c4c690) made the
    // playlists 316 wide with their last 24 px empty (pr-6) for the divider's target, so the section is 292 px wide
    // from the window's edge, right under the top bar, 603 px tall. alpha.28 (owner-left, the owner's "the space on the
    // left side is uneven", 11 Dec; kept in his A2, 12 Dec: "Yes, A2") starts the column's content 24 px in, as wide as
    // the divider's reach at its end, so the section is 268 px wide from 24.
    under: [24, 48, 268, 603],
    headingText: 'Stage screen',
  },
  // White's colours as at 9ed5d00, kept for the record only: its test reads White's own colours (WHITE.colours, the
  // light cream #f3eee3 since alpha.28), so they are exact; only its places come from here.
  white: {
    header: ['rgb(248, 248, 250)', 'rgb(17, 18, 22)', 'rgb(212, 214, 220)', [0, 0, 1280, 48]],
    name: ['rgb(17, 18, 22)', [16, 12, 63, 24]],
    stream: ['rgb(67, 70, 78)', 'rgba(0, 0, 0, 0)', [711, 8, 83, 32]],
    screens: ['rgb(67, 70, 78)', 'rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0)', [1051, 8, 86, 32]],
    live: ['rgb(17, 18, 22)', [137, 13, 555, 22]],
    underline: ['rgb(29, 78, 216)'],
    row: ['oklab(0.488178 -0.0212675 -0.21611 / 0.7)', 'rgb(223, 225, 230)'],
    heading: ['rgb(67, 70, 78)'],
    // alpha.24: no access line's strip under the top bar (the owner's QA24-ACCESS-STRIP A), as in Black; alpha.25
    // (UI1): 296 px wide, the column's last 4 px kept for the splitter's target, as in Black; alpha.28 (P1, P3): 292 px
    // from the window's edge, no inset, as in Black; alpha.28 (owner-left, A2): 268 px from 24, as in Black.
    under: [24, 48, 268, 603],
    headingText: 'Stage screen',
  },
};

/*
 * Depth for every appearance (alpha.25, livelooks): Black and White chosen by name are drawn in Depth. Until alpha.28
 * the first section under the header lay 4 px in from its panel's every edge, so this test moved the recorded box by
 * that inset (inDepth); alpha.28 P1 took the inset away, so `under` above is where Depth draws it, compared as it is.
 * Everything else in the fingerprint is drawn as recorded: Depth keeps each palette's header, tabs, rows and headings.
 */

async function fingerprint(win: Page) {
  const panelHeading = PANEL_HEADING;
  // Every colour change has finished (a chosen row's colours change over 120 ms).
  await expect.poll(() => win.evaluate(() => document.getAnimations().length)).toBe(0);
  // HEADER_GAP_V1: on CI only, where the header's parts sit (passive, never a verdict: headerGapLines below).
  await headerGapLines(win);
  return win.evaluate((panelHeading) => {
    const css = (el: Element | null, p: string) => (el ? getComputedStyle(el).getPropertyValue(p) : null);
    const header = document.querySelector('[data-testid="app-header"]');
    // Session 50 put Audience and Stage beside Screens on purpose: the header's parts before them sit further left
    // by the switches' width and the gap between the header's buttons, and LIVE's line is as much shorter. That is
    // added back here, so everything else is still compared exactly as drawn at 9ed5d00.
    const switches = header?.querySelector('[data-testid="screen-switches"]') ?? null;
    const between = switches?.parentElement
      ? parseFloat(getComputedStyle(switches.parentElement).columnGap)
      : 0;
    const moved = switches
      ? switches.getBoundingClientRect().width + (Number.isNaN(between) ? 0 : between)
      : 0;
    const box = (el: Element | null, shift: { x?: number; width?: number } = {}) => {
      const r = el?.getBoundingClientRect();
      return r
        ? [
            Math.round(r.x + (shift.x ?? 0)),
            Math.round(r.y),
            Math.round(r.width + (shift.width ?? 0)),
            Math.round(r.height),
          ]
        : null;
    };
    const h1 = header?.querySelector('h1') ?? null;
    const stream = header?.querySelector('[data-testid="open-stream"]') ?? null;
    const screens =
      [...(header?.querySelectorAll('button') ?? [])].find((b) => b.textContent === 'Screens') ?? null;
    const live = document.querySelector('[data-testid="live-status"]');
    const underline = document.querySelector('[role="tab"][aria-selected="true"] [data-glide]');
    // The chosen playlist's row: the element that draws its edge.
    let row: Element | null = document.querySelector('[data-testid="playlist-node"][aria-current="true"]');
    while (row && getComputedStyle(row).borderTopWidth === '0px') row = row.parentElement;
    const heading = document.querySelector(panelHeading);
    return {
      header: [
        css(header, 'background-color'),
        css(header, 'color'),
        css(header, 'border-bottom-color'),
        box(header),
      ],
      name: [css(h1, 'color'), box(h1)],
      stream: [css(stream, 'color'), css(stream, 'background-color'), box(stream, { x: moved })],
      screens: [
        css(screens, 'color'),
        css(screens, 'border-top-color'),
        css(screens, 'background-color'),
        box(screens, { x: moved }),
      ],
      live: [css(live, 'color'), box(live, { width: moved })],
      underline: [css(underline, 'background-color')],
      row: [css(row, 'border-top-color'), css(row, 'background-color')],
      heading: [css(heading, 'color')],
      // What comes under the header: where the first panel sits (a band of 0 px must move nothing).
      under: box(document.querySelector('section')),
      // Its name as a screen reader hears it: its fold button's (in the drawer a tool's strip holds no words of its own,
      // only the button named by its aria-label: ui/Panel.tsx, GA28c's small-window :75), else its words.
      headingText: heading
        ? (heading.querySelector('button[aria-label]')?.getAttribute('aria-label') ?? heading.textContent)
        : null,
    };
  }, panelHeading);
}

test('Black draws exactly as at 9ed5d00, in Signature 3’s maroon-black since alpha.28: header, chosen tab and row, headings, and where everything sits', async () => {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  await helpOn(win);
  await chooseMenuItem(app, `appearance-${BLACK.id}`);
  await expect(win.locator('html')).toHaveAttribute('data-appearance', BLACK.id);
  await inAShow(win);
  await expect(win.locator('html')).toHaveAttribute('data-window-look', 'depth');
  const now = await fingerprint(win);
  console.info(`Black: ${JSON.stringify(now)}`);
  const black = AT_9ED5D00['black'] as Record<string, unknown>;
  // The right column's first panel heading is Audio's since alpha.28, in the same colour (P5: FIRST_PANEL_HEADING).
  expect(now).toEqual({ ...black, headingText: FIRST_PANEL_HEADING });
  // The Sabha flow's heading draws exactly as the library's does (both spaces of their own, alpha.27 flowspace27), in
  // the measured heading colour (alpha.23).
  const spaces = await spaceHeadings(win);
  expect(spaces.library).not.toBeNull();
  expect(spaces.flow).toEqual(spaces.library);
  expect(spaces.flow?.[0]).toBe((AT_9ED5D00['black'] as { heading: string[] }).heading[0]);
  await app.close();
});

/** A token's colour as the page draws it, from an element with these classes (the chosen row's edge's own). */
const drawnAs = (win: Page, className: string) =>
  win.evaluate((c) => {
    const probe = document.createElement('div');
    probe.className = c;
    document.body.append(probe);
    const colour = getComputedStyle(probe).borderTopColor;
    probe.remove();
    return colour;
  }, className);

/** A fill as the page draws it, from an element filled with this CSS colour (the chosen row's fill's own formula). */
const filledAs = (win: Page, fill: string) =>
  win.evaluate((f) => {
    const probe = document.createElement('div');
    probe.style.backgroundColor = f;
    document.body.append(probe);
    const colour = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return colour;
  }, fill);

test('White, softened to paper (Session 60, Q60-36 Q2 A), draws its new colours where White always drew everything', async () => {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  await helpOn(win);
  await chooseMenuItem(app, `appearance-${WHITE.id}`);
  await expect(win.locator('html')).toHaveAttribute('data-appearance', WHITE.id);
  await inAShow(win);
  await expect(win.locator('html')).toHaveAttribute('data-window-look', 'depth');
  const now = await fingerprint(win);
  console.info(`White: ${JSON.stringify(now)}`);
  const c = WHITE.colours;
  const was = AT_9ED5D00['white'] as Record<string, unknown[]>;
  // Where everything sits: as at 9ed5d00 (the last item of each, or the whole of `under`).
  const at = (key: string) => (was[key] ?? []).at(-1);
  expect(now).toEqual({
    // Its edge Saral's warm lit line, the default Layout's (alpha.28 UI pass, P1 on P0), in place of White's line.
    header: [rgb(c.panel), rgb(c.fg), await filledAs(win, 'var(--d-lit)'), at('header')],
    name: [rgb(c.fg), at('name')],
    stream: [rgb(c.muted), 'rgba(0, 0, 0, 0)', at('stream')],
    // A ghost in the top bar's group since alpha.24 (uitop): Stream's colours.
    screens: [rgb(c.muted), 'rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0)', at('screens')],
    live: [rgb(c.fg), at('live')],
    underline: [rgb(c.accent)],
    // The chosen row on White's chosen fill, its state colour (alpha.28 UI pass, P3, audit middle M1): panel-3 is
    // White's panel, so a chosen row filled with it did not show.
    row: [
      await drawnAs(win, 'border border-second/70'),
      await filledAs(win, 'color-mix(in srgb, var(--color-fg) 10%, var(--color-panel-3))'),
    ],
    heading: [rgb(c.muted)],
    under: was['under'],
    // The right column's first panel heading is Audio's since alpha.28, in the same colour (P5: FIRST_PANEL_HEADING).
    headingText: FIRST_PANEL_HEADING,
  });
  // The Sabha flow's heading draws exactly as the library's does (both spaces of their own, alpha.27 flowspace27), in
  // the measured heading colour (alpha.23).
  const spaces = await spaceHeadings(win);
  expect(spaces.library).not.toBeNull();
  expect(spaces.flow).toEqual(spaces.library);
  expect(spaces.flow?.[0]).toBe(rgb(c.muted));
  // Soft paper, not near-white (Q60-30 (b)): its panel at about 80 % of white's light.
  expect(c.panel).not.toBe('#f8f8fa');
  await app.close();
});

/*
 * Real colour (Session 44): each zone in its own colours (the left column, the middle, the right column, the layer
 * bar), the header and the panels' title strips in their gradients, and the layer buttons in theirs, lit with LIVE's
 * edge; Black and White draw them all as before. Read from the page as it draws them.
 */
async function zonesDrawn(win: Page) {
  return win.evaluate(() => {
    const css = (sel: string, p: string) => {
      const el = document.querySelector(sel);
      return el ? getComputedStyle(el).getPropertyValue(p) : null;
    };
    const lit = '[data-testid="layer-bar"] [data-lit="true"]';
    // A dimmed clear paints its edge on its own button, its room's whole width (alpha.27, its icon and its word; a
    // 32 px frame round its icon alone from alpha.25's UI2 B).
    const unlit = '[data-testid="layer-bar"] [data-clear-room] [data-show-control]:disabled';
    return {
      left: css('[data-testid="column-left"]', 'background-color'),
      middle: css('[data-testid="column-middle"]', 'background-color'),
      right: css('[data-testid="column-right"]', 'background-color'),
      bar: css('[data-testid="layer-bar"]', 'background-color'),
      header: css('[data-testid="app-header"]', 'background-image'),
      strip: css('[data-testid="open-playlist"] [data-strip]', 'background-image'),
      lit: [css(lit, 'background-color'), css(lit, 'border-top-color')],
      unlit: css(unlit, 'border-top-color'),
    };
  });
}

for (const id of ['saffron', 'holi', 'black', 'white']) {
  test(`${id}: each zone, the header, the title strips and the layer buttons in its colours (Session 44)`, async () => {
    const a = builtIn(id);
    if (!a) throw new Error(`${id} is not a built-in appearance`);
    const { app } = await launchApp();
    const win = await operatorPage(app);
    await operatorReady(win);
    await chooseMenuItem(app, `appearance-${id}`);
    await expect(win.locator('html')).toHaveAttribute('data-appearance', id);
    await inAShow(win);
    await win.getByTestId('library-close').click();
    // A slide live: the slide layer's button is lit.
    await slidesOf(win, KIRTAN).first().click();
    await expect(win.getByTestId('layer-bar').locator('[data-lit="true"]')).toHaveCount(1);
    const d = a.decoration;
    const gradient = (from: string, to: string) => `linear-gradient(90deg, ${rgb(from)}, ${rgb(to)})`;
    const plain = id === 'black' || id === 'white';
    // In Depth (every appearance since alpha.25): the side columns one surface up, the middle its zone's panel
    // (styles/look-depth.css, the surfaces; look-depth.spec.ts's depthOf draws the same).
    await expect(win.locator('html')).toHaveAttribute('data-window-look', 'depth');
    // Re-pinned 12 Dec 2026 (alpha.28 UI P2, with P0's Layouts: Saral, the default, warms the side columns 5 % toward
    // the look's next colour; was each its zone's panel-2 as it is). White's stay its panel-2 exactly (13 Dec, GA28b).
    expect(await zonesDrawn(win)).toEqual({
      left: await saralSide(win, a.id, a.zones.left['panel-2'], a.colours.next),
      middle: rgb(a.zones.middle.panel),
      right: await saralSide(win, a.id, a.zones.right['panel-2'], a.colours.next),
      bar: rgb(a.zones.bar.panel),
      header: plain ? 'none' : gradient(d.header, d['header-2']),
      strip: plain ? 'none' : gradient(d.strip, d['strip-2']),
      // A lit layer button's edge in LIVE's frame colour (Session 60: lighter on the comfortable dark appearances).
      lit: [rgb(d.layer), rgb(a.colours['live-edge'])],
      unlit: rgb(d['layer-edge']),
    });
    if (plain) {
      // As before: the columns and the bar in the panel, the middle the window's own, nothing else drawn.
      expect(a.zones.left.panel).toBe(a.colours.panel);
      expect(a.zones.middle.ink).toBe(a.colours.ink);
      expect(d.layer).toBe(a.colours['panel-2']);
      expect(d['layer-edge']).toBe(a.colours.line);
    } else {
      // Four zones, four colours.
      expect(
        new Set([a.zones.left.panel, a.zones.middle.ink, a.zones.right.panel, a.zones.bar.panel]).size,
      ).toBe(4);
    }
    await expectNoSeriousA11yIssues(win, `${id}: its zones in a show`);
    await app.close();
  });
}

// ---- HEADER_GAP_V1 (alpha.27 fix8, 9 Dec 2026): passive evidence for LIVE's line in the header, never a verdict ----

/**
 * rc1's CI run 48043492249 seemed to read LIVE's line 4 px longer than the header's own classes allow (its end 15 px
 * before Stream, where the header's 16 px gap, HeaderStates' padding and margin, cancelling, and the group's border and
 * padding make 19). rc3's run 48108904638 printed these lines: every gap is the classes' own, and rc1's other two
 * differences (Stream and Screens) had been cut from its selected log. Kept as evidence: on CI only, for the test that
 * asks (Black's and White's fingerprint, under p-evidence.ts's gate), one HEADER_GAP_V1 line per measurement, values
 * only, each under 2 KB. A read of the page only: no action, no wait, no expect; every step caught, so nothing reaches
 * the test and what it checks is unchanged.
 */
async function headerGapLines(win: Page): Promise<void> {
  try {
    if (!pEvidenceWanted()) return;
    const attempt = test.info().retry;
    const lines = await win.evaluate(() => {
      const n = (v: number) => Math.round(v * 1000) / 1000;
      const px = (v: string) => {
        const f = parseFloat(v);
        return Number.isNaN(f) ? v : f;
      };
      const rect = (el: Element | null) => {
        const r = el?.getBoundingClientRect();
        return r ? { x: n(r.x), right: n(r.right), width: n(r.width) } : null;
      };
      // Its box, and the room round it that the header's arithmetic counts.
      const box = (el: Element | null) => {
        if (!el) return null;
        const s = getComputedStyle(el);
        return {
          ...rect(el),
          display: s.display,
          position: s.position,
          marginLeft: px(s.marginLeft),
          marginRight: px(s.marginRight),
          paddingLeft: px(s.paddingLeft),
          paddingRight: px(s.paddingRight),
          borderLeft: px(s.borderLeftWidth),
          borderRight: px(s.borderRightWidth),
          columnGap: px(s.columnGap),
        };
      };
      // Each child: [tag, test id, display, position, x, width], so anything in the row that takes room shows.
      const kids = (el: Element | null) =>
        el
          ? [...el.children].map((c) => {
              const s = getComputedStyle(c);
              const r = c.getBoundingClientRect();
              return [
                c.tagName.toLowerCase(),
                c.getAttribute('data-testid'),
                s.display,
                s.position,
                n(r.x),
                n(r.width),
              ];
            })
          : null;
      const root = document.documentElement;
      const header = document.querySelector('[data-testid="app-header"]');
      const states = header?.querySelector('[data-header-states]') ?? null;
      const live = document.querySelector('[data-testid="live-status"]');
      const liveBox = live?.parentElement ?? null;
      const group = header?.querySelector('[data-top-group]') ?? null;
      const stream = header?.querySelector('[data-testid="open-stream"]') ?? null;
      const switches = header?.querySelector('[data-testid="screen-switches"]') ?? null;
      const right = (el: Element | null) => el?.getBoundingClientRect().right ?? NaN;
      const left = (el: Element | null) => el?.getBoundingClientRect().x ?? NaN;
      const out: [string, Record<string, unknown>][] = [
        [
          'viewport',
          {
            look: root.getAttribute('data-appearance'),
            windowLook: root.getAttribute('data-window-look'),
            innerWidth,
            clientWidth: root.clientWidth,
            dpr: devicePixelRatio,
          },
        ],
        ['header', { box: box(header) }],
        ['headerChildren', { kids: kids(header) }],
        ['h1', { box: rect(header?.querySelector('h1') ?? null) }],
        ['states', { box: box(states) }],
        ['statesChildren', { kids: kids(states) }],
        ['liveBox', { box: box(liveBox) }],
        ['live', { box: box(live), scrollWidth: live?.scrollWidth ?? null }],
        ['group', { box: box(group), crowded: group?.getAttribute('data-crowded') ?? null }],
        ['groupChildren', { kids: kids(group) }],
        ['stream', { box: box(stream), part: box(stream?.closest('[data-top-group] > *') ?? null) }],
        ['switches', { box: rect(switches) }],
        [
          'gaps',
          {
            liveEndToStream: n(left(stream) - right(live)),
            liveEndToLiveBoxEnd: n(right(liveBox) - right(live)),
            liveBoxEndToStatesEnd: n(right(states) - right(liveBox)),
            statesEndToGroup: n(left(group) - right(states)),
            groupToStream: n(left(stream) - left(group)),
          },
        ],
      ];
      return out;
    });
    for (const [what, values] of lines) {
      let line = `HEADER_GAP_V1 ${JSON.stringify({ attempt, what, ...values })}`;
      if (Buffer.byteLength(line, 'utf8') >= 2000)
        line = `HEADER_GAP_V1 ${JSON.stringify({ attempt, what, cut: true })}`;
      console.log(line);
    }
  } catch {
    // Evidence only: nothing reaches the test.
  }
}
