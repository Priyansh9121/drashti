import {
  barDrawn,
  barGround,
  filledAs,
  keyFace,
  panelsDrawn,
  panelsOf,
} from '../helpers/seeing/panel-paints';
import { approvedConsoleVars30, quietAnywhere } from '../../../src/shared/appearance/colours/approved-look';
import { contrastRatio } from '../../../src/shared/words/contrast';
import {
  ACTIVE_APPEARANCES,
  activePaint,
  DEFAULT_DARK,
  DEFAULT_LIGHT,
  expectedRolePaint,
} from '../helpers/seeing/approved-appearance-axis';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { Appearance } from '../../../src/shared/appearance/colours/appearances';
import { expectNoSeriousA11yIssues } from '../helpers/a11y';
import {
  chooseMenuItem,
  launchApp,
  openLibrary,
  operatorPage,
  operatorReady,
  slidesOf,
} from '../helpers/helpers';
import { helpOn } from '../helpers/help';
import { pEvidenceWanted } from '../helpers/p-evidence';
import { KIRTAN, PLAYLIST, setUpPlaceholderShow } from '../helpers/shows/placeholder-show';

/*
 * More colourful appearances (Session 42): Dhaja and Tiranga draw their header and their band in their own
 * colours, with LIVE and the other states on a panel of their own in the header; the band is decoration only
 * (hidden from screen readers, no words) and goes in forced colours with the rest of the decoration; axe passes,
 * in Pro Mode and Simple Mode. Black draws exactly as at 9ed5d00 (the values below were read from that build),
 * whatever the colourful ones now draw; White, softened to paper in Session 60 (the owner's Q60-36, Q2 A), draws its
 * own new colours where White always drew everything. Placeholder content only.
 *
 * alpha.29: Dhaja and Tiranga are gone with the old appearances and no colour set has a band (their tests retired
 * below, a lead-approved supersede, 16 Dec). alpha.31: nothing draws a band any more, one's own colour neither.
 */

const CLEAR = 'rgba(0, 0, 0, 0)';
/** The quiet words of a colour on its panels, 7:1 where its light is strongest too: the small headings' (alpha.31). */
const quietWords = (a: Appearance) => approvedConsoleVars30(activePaint(a.id))['--console-quiet-s1'] ?? '';

/** "#rrggbb" as getComputedStyle writes it. */
const rgb = (hex: string) =>
  `rgb(${[1, 3, 5].map((at) => String(parseInt(hex.slice(at, at + 2), 16))).join(', ')})`;

/*
 * alpha.29 (CHANGES-29 Colour §1–2: the old appearances are gone, Black and White's among them; each layout has its own
 * colour sets, the same ten defaults among them): the colour sets the menu lists in Console, the arrangement Pro opens
 * in (68105b6ba), as the app presents them (appearance-service.ts listFor: combinations.list(arrangement)
 * .map(combinationAppearance); bc490edcf, 0a52754d5). What a set draws is read from its own catalogue tokens, as the
 * app maps them (combination-appearance.ts) or as it paints them by name (token below).
 */
const CATALOGUE = ACTIVE_APPEARANCES;

/** A colour set of the Console catalogue, by id. */
function colourSet(id: string): Appearance {
  const a = CATALOGUE.find((one) => one.id === id);
  if (!a) throw new Error(`${id} is not in the Console catalogue`);
  return a;
}

/** One of a set's own catalogue tokens ("--zone-left-surface", "--clear-slide-edge", …), as supplied. */
function token(a: Appearance, name: string): string {
  return expectedRolePaint(a.id, name);
}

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

/*
 * Retired, a lead-approved supersede (16 Dec, under the owner's delegation): alpha.29 has no decorated look to draw a
 * band. The test blocks "dhaja: …" and "tiranga: its header and band in its colours, the states on a panel, the band
 * hidden from screen readers; axe passes; forced colours take the decoration away" (one per look, from
 * `for (const id of ['dhaja', 'tiranga'])`, with their helper `bandBlocks`) are removed: Dhaja and Tiranga, the
 * Session 42 "more colourful appearances", went with the old appearances (CHANGES-29.md Colour §1 "The old appearances
 * are gone", §4 every other old appearance -> Black or White by that setting). Main starts with the bundled colour
 * catalogues alone (cf6f14bd1 "Start Main with the twenty bundled colour catalogues", on bc490edcf "Prepare strict
 * catalogue service mount"; 0fa3a7e34 sc-pstart), so `appearance-dhaja` and `appearance-tiranga` are no menu items, and
 * the two ids are read as legacy ids, Follow the computer's Black or White (59c653fd4 "Persist arrangement choices";
 * legacy-appearance-ids.v1.json). No catalogue set has a band (`band: []`, combination-appearance.ts).
 */

/** The strip of an old appearance's colours under the top bar went in alpha.31: no colour's page has one. */
const noBand = (win: Page) => expect(win.locator('[data-band]')).toHaveCount(0);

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
 * operator/top-bar/layout-topbar.css) in place of the look's line. Read on this Mac at s60-a28-ui-p1-topbar rebased on
 * db1b76980 (gate 7, 12 Dec), Black and White alike.
 */
/*
 * alpha.29 (CHANGES-29 Colour §1: the old appearances are gone, Signature 3's maroon-black Black and the paper White
 * among them; §2: Black and White are now two of each layout's ten default colour sets) draws Black and White in the
 * Console catalogue's sets, so their colours are read from those sets' own tokens (drawnFor below), and nothing of the
 * old values above stands. Where everything sits moved on purpose with the arranged header and grid (4dd45994e,
 * badcdf7ba; BUILD-SPEC.md §2 A, and its lead ruling of 14 Dec 12:4x, "the later approved 54 px single-row top bar
 * applies in every arrangement"), at 1280 × 720 as before:
 * - header: 54 px tall (header-arrangement.css `height: 54px`; arrangement-grid.ts topHeight 54), the window's width.
 * - name: 12 px in (the header's `padding-inline: 12px`), its 24 px line centred in the 54 (15), 63 wide as before.
 * - stream and screens (with the switches' room added back, as before): 32 px controls centred in the 54 (11); Stream
 *   its icon alone, 32 wide (header-arrangement.css: below 1440 a control with words shows its icon, 32 px); Stream
 *   from 1071 and Screens from 1171, 60 wide, read on this Mac at b94824101 (sc-run3 b3.log:96 and :225), Black and
 *   White alike.
 * - live: LIVE's line from 213 (read as above), its 22 px centred in the 54 (16), and its end 8 px before the header's
 *   tools (the header's grid `gap: 8px`; HeaderStates' padding and margin cancel, as they did when it ended 19 px before
 *   Stream). Its length is the room the tools leave, so it is held by that end, not as a width: at 1280 the tools fold
 *   QR, MIDI and OSC into More (below 1440, eb8aa9072), which is still the owner's question (SC-SPECS-REPORT.md, needs
 *   owner a11y-keyboard:179), so no width here says whether 1280 folds.
 * - under: the left column's section right under the header (54), from the window's edge (0), its list column's whole
 *   258 at 1280 (arrangement-columns.ts; 6883eeb92, 96a5ae10b). It was 234 while the column kept its last 24 px for
 *   the divider's target (arrangement-grid.css `padding-inline-end: 24px`); since 7fcb0cb5f3 (the lead's ruling of 16
 *   Dec, option 2) the column keeps no gutter where it ends at its line, and the section's own 8 px end (its padding,
 *   inside its box: arrangement-left.css) stands under the target, so the section is the column's full width. 588
 *   tall, the window's 720 less the header's 54, the wall row's 36 and the bottom strip's 42 (arrangement-grid.ts rows
 *   54 · 1fr · 36 · 42).
 *
 * alpha.31 (the owner's approved Console and its colours, 19 to 23 Dec 2026) moved them on purpose, the numbers above
 * being alpha.29's: a top bar of 56 px with the diya's tile before the name, its buttons keys of smoked glass, the word
 * Screens again at 1280 (the ten tools are in the rail now, not in the bar), and the left column 280 px wide between the
 * bar and the wallpaper's 48 px and the show bar's 54 px: 720 - 56 - 48 - 54 = 562 tall. Read on this Mac at 21b7dcfff,
 * dark and light alike. 25 Dec: the switch of four colours stands before Pro and Simple, at 1280 its one round key: 32 px,
 * 3 px clear of the keys and the bar's 6 px between things, so Stream and Screens stand 41 px further left (938 and 1082
 * before); the word Screens has the count of them close before it, so it gave up 6 px of its own room at its start (1041
 * and 68 wide before). The keys from Stream to Stage lie in one tray (operator/top-bar/top-cards.css), 3 px past them on every
 * side. And the left column has a key at its edge that folds it (operator/layout/ArrangementGrid.tsx), 24 px round its divider.
 * alpha.32 (28 Dec 2026, the owner: "whichever animation is selected shows there as well"): Pro and Simple have the
 * switch chosen in Appearance between them, not a knob under one of them, and a new install's is drawn (Ink): 46 px more,
 * so the tray, Stream, Screens and the four colours' key stand 46 px further left (822, 897, 1047 and 1118 before).
 */
const PLACES = {
  header: [0, 0, 1280, 56],
  name: [50, 14, 60, 26],
  stream: [851, 11, 32, 32],
  screens: [1001, 11, 62, 32],
  tray: [776, 8, 290, 38],
  four: [1072, 11, 32, 32],
  live: [215, 13, 28],
  liveEnd: 8,
  under: [0, 56, 280, 562],
  fold: [268, 66, 24, 24],
} as const;

/*
 * Depth for every appearance (alpha.25, livelooks): Black and White chosen by name are drawn in Depth. Until alpha.28
 * the first section under the header lay 4 px in from its panel's every edge, so this test moved the recorded box by
 * that inset (inDepth); alpha.28 P1 took the inset away, so `under` above is where Depth draws it, compared as it is.
 * Everything else in the fingerprint is drawn as recorded: Depth keeps each palette's header, tabs, rows and headings.
 */

async function fingerprint(win: Page) {
  const panelHeading = PANEL_HEADING;
  // Every colour change has finished (a chosen row's colours change over 120 ms). The moving light never does: it is the
  // colour's own, behind everything, and no control's (appearance-moving.spec.ts).
  await expect
    .poll(() =>
      win.evaluate(
        () =>
          document
            .getAnimations()
            .filter(
              (a) => !(a.effect as KeyframeEffect | null)?.target?.closest('.light31, [data-touch-layer]'),
            ).length,
      ),
    )
    .toBe(0);
  // HEADER_GAP_V1: on CI only, where the header's parts sit (passive, never a verdict: headerGapLines below).
  await headerGapLines(win);
  return win.evaluate((panelHeading) => {
    const css = (el: Element | null, p: string) => (el ? getComputedStyle(el).getPropertyValue(p) : null);
    const header = document.querySelector('[data-testid="app-header"]');
    // Session 50 put Audience and Stage beside Screens on purpose: the header's parts before them sit further left
    // by the switches' width and the gap between the header's buttons, and LIVE's line is as much shorter. That is
    // added back here, so everything else is still compared exactly as drawn at 9ed5d00. (alpha.29: LIVE's line is
    // held by where it ends before the header's tools, PLACES, so it needs nothing added back.)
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
    const tray = header?.querySelector('[data-top-keys]') ?? null;
    const live = document.querySelector('[data-testid="live-status"]');
    const liveBox = box(live);
    const liveRect = live?.getBoundingClientRect();
    // The group of keys, 8 px past the bar's own 8 (header-arrangement.css): where LIVE's line runs up to (PLACES).
    const group = header?.querySelector('[data-top-group]') ?? null;
    // The chosen tab's key, under the tab itself (alpha.30's one sliding pill, a key since alpha.31).
    const tab = document.querySelector('[role="tab"][aria-selected="true"]')?.getBoundingClientRect();
    const pill = document.querySelector('[role="tablist"] [data-console-choice-pill]');
    const at = pill?.getBoundingClientRect();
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
      // What Stream and Screens lie in, and the four colours' key after them.
      tray: [css(tray, 'background-color'), box(tray)],
      four: box(header?.querySelector('[data-day-small]') ?? null),
      // LIVE's line: its colour; where it starts and how tall it is; and how far before the group's room it ends (PLACES).
      live: [
        css(live, 'color'),
        liveBox ? [liveBox[0], liveBox[1], liveBox[3]] : null,
        liveRect && group ? Math.round(group.getBoundingClientRect().x - 8 - liveRect.right) : null,
      ],
      tab: [
        tab !== undefined &&
          at !== undefined &&
          Math.abs(tab.x - at.x) < 1 &&
          Math.abs(tab.width - at.width) < 1,
        css(pill, 'background-image'),
      ],
      row: [css(row, 'border-top-color'), css(row, 'background-color')],
      heading: [css(heading, 'color')],
      // What comes under the header: where the left column's own panel sits, and the key that folds it.
      under: box(document.querySelector('[data-testid="column-left"] section')),
      fold: box(document.querySelector('[data-testid="left-fold"]')),
      // Its name as a screen reader hears it: its fold button's (in the drawer a tool's strip holds no words of its own,
      // only the button named by its aria-label: ui/panels/Panel.tsx, GA28c's small-window :75), else its words.
      headingText: heading
        ? (heading.querySelector('button[aria-label]')?.getAttribute('aria-label') ?? heading.textContent)
        : null,
    };
  }, panelHeading);
}

/**
 * What a colour draws where Black and White always drew everything, from the approved list's own paints (alpha.31): the
 * top bar in its own paint and words, its edge the metal trim (an image, so the border's colour is clear), its buttons in
 * one tray of smoked glass so the metal shows through it, and clear themselves; what is live said in the bar's words while nothing is; the chosen tab a
 * key standing in its tray; the chosen row its own solid tint and no edge; a panel's heading in the quiet words; each in
 * its place (PLACES). A colour of glass (25 Dec 2026) has no colour under its bar, which is a pane over its silk, and its
 * bar's tray is a pane of white light.
 */
async function drawnFor(win: Page, a: Appearance) {
  const paint = activePaint(a.id);
  const words = rgb(paint.hdt);
  // The other end of the grey its words are, at 20 %, written as the sheet does (buttons.css), to the last figure.
  // On a bar of glass a clear pane where its words are light, a white one where they are dark (glass-material.css).
  const pane =
    contrastRatio(paint.hdt, '#ffffff') < contrastRatio(paint.hdt, '#000000')
      ? 'oklch(1 0 0 / 0.08)'
      : 'oklch(1 0 0 / 0.44)';
  const smoked = await filledAs(
    win,
    'mat' in paint ? pane : `rgb(from oklch(from ${paint.hdt} calc(1 - l) 0 0) r g b / 20%)`,
  );
  return {
    header: [barGround(a.id), words, CLEAR, PLACES.header],
    name: [words, PLACES.name],
    stream: [words, CLEAR, PLACES.stream],
    screens: [words, CLEAR, CLEAR, PLACES.screens],
    tray: [smoked, PLACES.tray],
    four: PLACES.four,
    live: [words, PLACES.live, PLACES.liveEnd],
    tab: [true, await keyFace(win)],
    row: [CLEAR, rgb(approvedConsoleVars30(paint)['--console-selected'] ?? '')],
    // It folds its tool, so it is a key: the quiet word that reads on every ground of the colour, a key's too.
    heading: [rgb(quietAnywhere(paint))],
    under: PLACES.under,
    fold: PLACES.fold,
    // The right column's first panel heading is Audio's since alpha.28, in the same colour (P5: FIRST_PANEL_HEADING).
    headingText: FIRST_PANEL_HEADING,
  };
}

test('Black, the Console catalogue’s since alpha.29, draws its own colours where Black always drew them: header, chosen tab and row, headings, and where everything sits', async () => {
  const black = DEFAULT_DARK;
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  await helpOn(win);
  await chooseMenuItem(app, `appearance-${black.id}`);
  await expect(win.locator('html')).toHaveAttribute('data-appearance', black.id);
  await inAShow(win);
  await expect(win.locator('html')).toHaveAttribute('data-window-look', 'depth');
  const now = await fingerprint(win);
  console.info(`Black: ${JSON.stringify(now)}`);
  expect(now).toEqual(await drawnFor(win, black));
  await noBand(win);
  // The Sabha flow's heading draws exactly as the library's does (both spaces of their own, alpha.27 flowspace27), in
  // the measured heading colour (alpha.23).
  const spaces = await spaceHeadings(win);
  expect(spaces.library).not.toBeNull();
  expect(spaces.flow).toEqual(spaces.library);
  expect(spaces.flow?.[0]).toBe(rgb(quietWords(black)));
  await app.close();
});

test('White, the Console catalogue’s since alpha.29 (the paper White gone with the old appearances), draws its new colours where White always drew everything', async () => {
  const white = DEFAULT_LIGHT;
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  await helpOn(win);
  await chooseMenuItem(app, `appearance-${white.id}`);
  await expect(win.locator('html')).toHaveAttribute('data-appearance', white.id);
  await inAShow(win);
  await expect(win.locator('html')).toHaveAttribute('data-window-look', 'depth');
  const now = await fingerprint(win);
  console.info(`White: ${JSON.stringify(now)}`);
  const c = white.colours;
  expect(now).toEqual(await drawnFor(win, white));
  await noBand(win);
  // The Sabha flow's heading draws exactly as the library's does (both spaces of their own, alpha.27 flowspace27), in
  // the measured heading colour (alpha.23).
  const spaces = await spaceHeadings(win);
  expect(spaces.library).not.toBeNull();
  expect(spaces.flow).toEqual(spaces.library);
  expect(spaces.flow?.[0]).toBe(rgb(quietWords(white)));
  // Not alpha.27's near-white #f8f8fa (Q60-30 (b)). The paper White itself went with the old appearances (CHANGES-29
  // Colour §1, "White beige"); its panel is now the catalogue's own.
  expect(c.panel).not.toBe('#f8f8fa');
  await app.close();
});

/*
 * Real colour (Session 44): each zone in its own colours (the left column, the middle, the right column, the layer
 * bar), the header and the panels' title strips in their gradients, and the layer buttons in theirs, lit with LIVE's
 * edge; Black and White draw them all as before. Read from the page as it draws them.
 *
 * alpha.29: the Console catalogue's sets (CATALOGUE above), each zone painted in its own catalogue surface on the
 * arranged grid's slots (arrangement-grid.css: `.arrangement-slot[data-zone=…] { background: var(--zone-…-surface) }`;
 * the right column is a frame round its slots, so its colour is read on its first, LIVE's), the bottom strip in the bar's
 * (arrangement-bottom.css). Each clear in the bottom strip has its own 1 px edge, `--clear-<slug>-edge`, and LIVE's
 * dot when lit (BUILD-SPEC.md §1, the bottom rule: "each has a 1 px `--clear-<slug>-edge` and a dot"; 6d606bdb4,
 * 6d21cc92d), on no fill of its own (arrangement-bottom.css: the clears transparent on the strip).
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
      header: css('[data-testid="app-header"]', 'background-image'),
      strip: css('[data-testid="open-playlist"] [data-strip]', 'background-image'),
      lit: [css(lit, 'background-color'), css(lit, 'border-top-color')],
      // The lit clear's LIVE dot, in its corner (LayerBar.tsx ClearButton: its last mark).
      litMark: css(`${lit} > span[aria-hidden="true"]:last-child`, 'background-color'),
      unlit: css(unlit, 'border-top-color'),
    };
  });
}

/*
 * Saffron (Mandir, one of the ten defaults), Holi's namesake in the catalogue (Festival's Holi Register: alpha.28's holi
 * is a legacy id now, legacy-appearance-ids.v1.json), Black and White (CHANGES-29 Colour §2).
 */
for (const id of [DEFAULT_DARK.id, 's55', DEFAULT_LIGHT.id, 's37']) {
  test(`${id}: each zone, the header, the title strips and the layer buttons in its colours (Session 44)`, async () => {
    const a = colourSet(id);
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
    const paint = activePaint(id);
    // In Depth (every appearance since alpha.25).
    await expect(win.locator('html')).toHaveAttribute('data-window-look', 'depth');
    // Each panel one glass over the moving light, or solid in a colour with none (panel-paints.ts).
    const { light, zones: panels } = await panelsOf(win, id);
    expect(await panelsDrawn(win)).toEqual(panels);
    const { header, ...zones } = await zonesDrawn(win);
    // On the light at its strongest the red is 2 to 1: LIVE's frame and its dot stand in a thin line of the ground there.
    const edges = await win.evaluate(() => {
      const frame = document.querySelector('[data-testid="live-corners"][data-lit="true"]');
      const dot = document.querySelector('#live-preview-title[data-lit="true"] [data-testid="live-dot"]');
      if (!frame || !dot) throw new Error('LIVE’s frame or dot is not lit');
      return [getComputedStyle(frame, '::before').boxShadow, getComputedStyle(dot).boxShadow];
    });
    if (light) expect(edges).toEqual(Array(2).fill(`${rgb(paint.bg)} 0px 0px 0px 1px`));
    // The top bar in the colour's own metal or shade.
    expect(header).toMatch(barDrawn(id));
    expect(zones).toEqual({
      // The open playlist's title has no band of its own: the picture's calm middle.
      strip: 'none',
      // A lit layer button: a key like the others, no edge, and LIVE's red on its dot.
      lit: [await filledAs(win, 'var(--k3-face-b)'), CLEAR],
      litMark: rgb(paint.live),
      // One that is off has no edge of its own either: it lies flat in the bar (ui2-bar-spacing.spec.ts).
      unlit: CLEAR,
    });
    // The zones are the catalogue's surfaces as supplied (combination-appearance.ts: "Compatibility names use only the
    // selected entry's supplied paints"), never worked out.
    expect([a.zones.left.panel, a.zones.middle.panel, a.zones.right.panel, a.zones.bar.panel]).toEqual(
      ['left', 'middle', 'right', 'bar'].map((zone) => token(a, `--zone-${zone}-surface`)),
    );
    // The approved Console uses the palette's same panel paint across its four regions.
    expect(
      new Set([a.zones.left.panel, a.zones.middle.panel, a.zones.right.panel, a.zones.bar.panel]).size,
    ).toBe(1);
    await noBand(win);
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
