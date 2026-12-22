import type { ElectronApplication, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { Appearance } from '../../src/shared/appearance/appearances';
import { DEFAULT_DARK, DEFAULT_LIGHT } from './approved-appearance-axis';
import consoleCatalogue from '../../src/shared/appearance/catalogues/console.json';
import { combinationAppearance } from '../../src/shared/appearance/combination-appearance.fixture';
import { parseDraftCatalogue } from '../../src/shared/appearance/draft-combination-schema';
import {
  chooseMenuItem,
  closeLibrary,
  launchApp,
  openLibrary,
  OWN_APPEARANCE,
  operatorPage,
  operatorReady,
  type PageGlobals,
} from './helpers';
import { unmeasuredWays } from './measured-ways';
import { saralSide } from './saral-sides';

/*
 * Palette-preserving Depth: every appearance uses square-clipped inner rooms and a static under-content corner ring.
 * Native ground, zone/header/band/bar paints remain, White stays pure white, and LIVE retains its measured frame/ring.
 * Existing case names remain stable acceptance identities; their historical named-flat wording is superseded below.
 * Read actual page paint and geometry; preserve the original no-new-drawing, forced-colour and scrolling guards.
 */

const rgb = (hex: string) =>
  `rgb(${[1, 3, 5].map((at) => String(parseInt(hex.slice(at, at + 2), 16))).join(', ')})`;
const CLEAR = 'rgba(0, 0, 0, 0)';
/**
 * The parts under LIVE in Pro Mode's right column (alpha.29, the Console grid, ArrangementGrid.tsx): the slots in its
 * side box under LIVE's slot, the open tool's and the Sound desk's.
 */
const UNDER_LIVE = '[data-testid="column-right"] > .arrangement-side > [data-arrangement-slot]';

/*
 * alpha.29 (lead-approved, 16 Dec, under the owner's delegation; CHANGES-29 Colour §1–3: the old appearances are gone,
 * Black and White are two of each layout's colour sets, and Follow the computer is the catalogue's Black or White by the
 * computer's setting, combination-selection.ts RUNTIME_COLOUR_POLICY): the Black and White the window shows are the
 * Console catalogue's. Main always mounts the bundled catalogues (cf6f14bd1 "Start Main with the twenty bundled colour
 * catalogues"), so the shown look is combinationAppearance of the resolved set (appearance-service.ts shown()), never
 * alpha.28's built-in BLACK and WHITE (appearances.ts; that White's ink the cream #f3eee3, combos.ts). Each one's colours
 * are its own catalogue tokens as the app maps them (combination-appearance.ts), read as appearance.spec.ts and
 * appearance-professional.spec.ts read them (b98c81478); console.json as promoted in 1d450e89c "Promote fully validated
 * Console and Daylight catalogues" (BUILD-SPEC §8.8 "Core defaults").
 */
const CATALOGUE = parseDraftCatalogue(consoleCatalogue).combinations.map(combinationAppearance);

/** A colour set of the Console catalogue, by id. */
function colourSet(id: string): Appearance {
  const a = CATALOGUE.find((one) => one.id === id);
  if (!a) throw new Error(`${id} is not in the Console catalogue`);
  return a;
}

/** One of a Console colour set's own catalogue tokens, as supplied (combination-appearance.ts keeps them on the set). */
function token(a: Appearance, name: string): string {
  const value = a.combination?.tokens[name];
  if (value === undefined) throw new Error(`${a.id} has no ${name}: it is not a Console colour set`);
  return value;
}

const BLACK = colourSet('black');
const WHITE = colourSet('white');

/**
 * The header's bottom edge and the layer bar's top edge in Saral, the default Layout, since the alpha.28 UI pass: its
 * warm lit line (--d-lit, P1's operator/layout-topbar.css), not the look's own line. alpha.28 pinned the values read for
 * its own Black and White (oklab(0.75005 …) and oklab(0.40975 …)); alpha.29 draws the same line from the shown set's
 * next colour (layouts.css: `--d-lit: color-mix(in oklab, var(--d-warm) 60%, transparent)`, --d-warm the look's next,
 * a set's --zone-right-next-text: combination-appearance.ts), resolved by the page exactly as appearance-decoration.spec.ts
 * reads the header's edge of the catalogue's Black and White (49fc0c89f).
 */
const saralLit = (win: Page, a: Appearance) =>
  win.evaluate((next) => {
    const probe = document.createElement('div');
    probe.style.backgroundColor = `color-mix(in oklab, ${next} 60%, transparent)`;
    document.body.append(probe);
    const colour = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return colour;
  }, a.colours.next);

/** Read actual Chromium computed paints, including CSS color-mix serialization. */
function channels(colour: string): [number, number, number, number] {
  // Saral's side columns are a color-mix in oklab, which Chromium gives back as oklab(L a b): turned into sRGB by
  // Oklab's own matrices and clipped to the screen's range, exactly as appearance-professional.spec.ts reads them.
  const ok = /^oklab\(([\d.e-]+) ([\d.e-]+) ([\d.e-]+)(?: \/ ([\d.e-]+))?\)$/u.exec(colour);
  if (ok) {
    const [L, a, b] = [Number(ok[1]), Number(ok[2]), Number(ok[3])];
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
    const linear = [
      4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
      -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
    ];
    const [r = 0, g = 0, bl = 0] = linear.map((v) => {
      const c = Math.min(1, Math.max(0, v));
      return (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055) * 255;
    });
    return [r, g, bl, ok[4] === undefined ? 1 : Number(ok[4])];
  }
  const srgb = /^color\(srgb ([\d.e-]+) ([\d.e-]+) ([\d.e-]+)(?: \/ ([\d.e-]+))?\)$/u.exec(colour);
  if (srgb)
    return [
      Number(srgb[1]) * 255,
      Number(srgb[2]) * 255,
      Number(srgb[3]) * 255,
      srgb[4] === undefined ? 1 : Number(srgb[4]),
    ];
  const rgb = /^rgba?\(([\d.]+), ([\d.]+), ([\d.]+)(?:, ([\d.]+))?\)$/u.exec(colour);
  if (!rgb) throw new Error(`Cannot read computed colour: ${colour}`);
  return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3]), rgb[4] === undefined ? 1 : Number(rgb[4])];
}
function composite(colour: string, under: readonly number[]): number[] {
  const [red, green, blue, alpha] = channels(colour);
  return [red, green, blue].map((value, index) => value * alpha + (under[index] ?? 0) * (1 - alpha));
}
function computedRatio(a: readonly number[], b: readonly number[]): number {
  const light = (values: readonly number[]) =>
    values.reduce((sum, channel, index) => {
      const value = channel / 255;
      return (
        sum +
        (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4) *
          ([0.2126, 0.7152, 0.0722][index] ?? 0)
      );
    }, 0);
  const [high = 0, low = 0] = [light(a), light(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
}
function shadowParts(value: string): string[] {
  const parts: string[] = [];
  let nesting = 0;
  let start = 0;
  for (let index = 0; index < value.length; index++) {
    const character = value[index];
    if (character === '(') nesting += 1;
    else if (character === ')') nesting -= 1;
    else if (character === ',' && nesting === 0) {
      parts.push(value.slice(start, index).trim());
      start = index + 1;
    }
  }
  parts.push(value.slice(start).trim());
  return parts;
}
function shadow(value: string) {
  const colour = /^(rgba?\([^)]*\)|color\([^)]*\))/u.exec(value)?.[1];
  if (!colour) throw new Error(`Cannot read computed shadow: ${value}`);
  return { colour, geometry: value.slice(colour.length).trim() };
}

/**
 * How the window draws its parts now (the mode's own root: Pro Mode's or Simple Mode's).
 *
 * alpha.29, Pro Mode: the Console arrangement's grid (68105b6ba DEFAULT_ARRANGEMENT 'console'; 6883eeb92,
 * ArrangementGrid.tsx), read where each part now is, exactly as appearance-professional.spec.ts's Depth palette reads it
 * (b98c81478): `column-left` and `column-middle` are the grid's slots, each painting its zone's catalogue surface
 * (arrangement-grid.css `.arrangement-slot[data-zone=…] { background: var(--zone-…-surface) }`); `column-right`
 * (`.arrangement-right`) paints nothing of its own, its LIVE slot straight inside it being its paint (on the right zone's
 * surface). Each column's inner room, with no inset: the list column (`.arrangement-list-column`,
 * ArrangementLeftColumn.tsx), the middle's `main`, LIVE's slot; Depth's inner viewport (`[data-depth-column-content]`,
 * Layout.tsx) is not in the grid, so the square clip is the column's own: the left slot's `overflow: hidden`
 * (arrangement-grid.css `.arrangement-slot`), the middle's and the right column's `overflow: clip` (look-depth.css). The
 * splitter's line is the grid's list divider, laid over the columns at their boundary (`data-arrangement-divider="list"`,
 * 96a5ae10b), no longer the left column's next sibling; it is `bg-field` in the divider's own zone, the left (app.css,
 * arrangement-columns.ts). Simple Mode keeps alpha.28's columns (Layout.tsx; CHANGES-29 Layout §9), read as before.
 */
function drawnNow(win: Page) {
  return win.evaluate(() => {
    const st = (sel: string) => {
      const el = document.querySelector(sel);
      return el ? getComputedStyle(el) : null;
    };
    const grid = document.querySelector('[data-testid="arrangement-grid"]') !== null;
    const column = (id: string) => {
      const el = document.querySelector(`[data-testid="${id}"]`);
      if (!el) return null;
      const s = getComputedStyle(el);
      // The static ring is below content; the square inner room keeps that content out of its arcs.
      const corners = getComputedStyle(el, '::before');
      const room = el.querySelector(
        grid
          ? ':scope > .arrangement-list-column, :scope > main, :scope > [data-arrangement-slot="live"]'
          : ':scope > [data-depth-column-content], :scope > main',
      );
      const inner = room ? getComputedStyle(room) : null;
      // Pro Mode: the right column's paint is its LIVE slot's; the square clip is each column's own (above).
      const paint = grid && id === 'column-right' ? inner : s;
      const clip = grid ? s : inner;
      return [
        paint ? paint.backgroundColor : null,
        s.borderLeftWidth,
        s.borderRightWidth,
        s.borderLeftColor,
        s.borderTopLeftRadius,
        s.backgroundClip,
        corners.borderTopLeftRadius,
        corners.boxShadow,
        corners.zIndex,
        corners.pointerEvents,
        inner ? [inner.marginTop, inner.marginRight, inner.marginBottom, inner.marginLeft].join(' ') : null,
        clip ? [clip.overflowX, clip.overflowY].join(' ') : null,
      ];
    };
    const header = st('[data-header]');
    // The bar's zone: Pro Mode's first is the grid's bar slot round the layer bar (ArrangementGrid.tsx; 6d21cc92d),
    // painting the bar's surface as the layer bar does (arrangement-grid.css, arrangement-bottom.css).
    const bar = st('[data-zone="bar"]');
    const footer = st('footer[aria-label="Status"]');
    // The parts under LIVE: alpha.28's live-rest sections; Pro Mode's (alpha.29) the slots under LIVE's in the right
    // column, the open tool's and the Sound desk's (UNDER_LIVE, said again here: the page sees no name of this file).
    const sections = [
      ...document.querySelectorAll(
        grid
          ? '[data-testid="column-right"] > .arrangement-side > [data-arrangement-slot]'
          : '[data-testid="live-rest"] > div > *',
      ),
    ].map((el) => {
      const s = getComputedStyle(el);
      return [s.borderTopWidth, s.borderBottomWidth, s.borderTopLeftRadius, s.marginLeft].join(' ');
    });
    const playlists = document.querySelector('section[aria-label="Playlists"]')?.getBoundingClientRect();
    return {
      look: document.documentElement.dataset['windowLook'] ?? null,
      // The ground under the bars and in the gaps (look-depth.css), as a colour this page draws.
      ground: (() => {
        const probe = document.createElement('div');
        probe.style.backgroundColor = 'var(--depth-ground)';
        document.body.append(probe);
        const colour = getComputedStyle(probe).backgroundColor;
        probe.remove();
        return colour;
      })(),
      header: header ? [header.backgroundColor, header.borderBottomColor] : null,
      bar: bar ? [bar.backgroundColor, bar.borderTopColor] : null,
      footer: footer ? [footer.backgroundColor, footer.borderTopColor] : null,
      left: column('column-left'),
      middle: column('column-middle'),
      right: column('column-right'),
      // The splitter between the left column and the middle: its line at rest (Pro Mode: the grid's list divider).
      splitter:
        st(
          grid
            ? '[data-arrangement-divider="list"] > [role="separator"] > span'
            : '[data-testid="column-left"] + [role="separator"] > span',
        )?.backgroundColor ?? null,
      sections: [...new Set(sections)],
      // The left column's panel starts its gap in from the window's edge. alpha.29, Pro Mode (lead-approved, 16 Dec):
      // its header line, the Library and Sabha flow pills, as far in from the window's edge as from the divider's line,
      // [start, end] in whole pixels against the left column's box (a28-owner-left.spec.ts measures the same row).
      playlistsAt: grid
        ? (() => {
            const left = document.querySelector('[data-testid="column-left"]');
            const pills = ['library-button', 'sabha-flow-button']
              .map((id) => left?.querySelector(`[data-testid="${id}"]`))
              .filter((el): el is HTMLElement => el instanceof HTMLElement && el.getClientRects().length > 0)
              .map((el) => el.getBoundingClientRect());
            if (!left || pills.length !== 2) return null;
            const box = left.getBoundingClientRect();
            return [
              Math.round(Math.min(...pills.map((r) => r.left)) - box.left),
              Math.round(box.right - Math.max(...pills.map((r) => r.right))),
            ];
          })()
        : playlists
          ? Math.round(playlists.x)
          : null,
      popDirect:
        document
          .querySelector('[data-testid="column-middle"]')
          ?.lastElementChild?.getAttribute('data-testid') === 'pop-place',
    };
  });
}

/**
 * The side columns in Depth as Saral, the default Layout, warms them (saralSide): re-pinned 12 Dec 2026 (alpha.28 UI P2,
 * with P0's Layouts; was each its zone's panel-2 as it is). White's stay its panel-2 exactly (13 Dec, GA28b).
 *
 * alpha.29: so in Simple Mode, whose columns are still alpha.28's on bg-panel (Layout.tsx; layout-left.css warms
 * --color-panel). Pro Mode's columns are the Console grid's slots, each painting its zone's catalogue surface as supplied
 * (drawnNow; appearance-service.ts now(): "Curated paints are supplied verbatim", bc490edcf), so no Saral warmth and no
 * exception for White (no slot paints --color-panel), as appearance-professional.spec.ts reads them (b98c81478). A set's
 * panel-2 is that surface (combination-appearance.ts).
 */
const sidesOf = async (win: Page, a: Appearance, mode: 'pro' | 'simple' = 'pro') =>
  mode === 'pro'
    ? { left: rgb(a.zones.left['panel-2']), right: rgb(a.zones.right['panel-2']) }
    : {
        left: await saralSide(win, a.id, a.zones.left['panel-2'], a.colours.next),
        right: await saralSide(win, a.id, a.zones.right['panel-2'], a.colours.next),
      };

/**
 * What the native palette draws in Depth, in both Follow bases and a named/custom choice: `lit` is Saral's lit line in
 * the shown set's colour (saralLit). alpha.29, Pro Mode: the square clip is each column's own, the left slot's `hidden`
 * and the middle's and right column's `clip` (drawnNow); Simple Mode's inner viewports clip as before.
 */
const depthOf = (
  a: Appearance,
  ground: string,
  sides: { left: string; right: string },
  lit: string,
  mode: 'pro' | 'simple' = 'pro',
) => {
  // alpha.28 UI (Direction A, ui29 R3): full-bleed square columns, no ring (::before content: none), no inset.
  const panel = (colour: string, clip = 'clip clip') => [
    colour,
    '0px',
    '0px',
    CLEAR,
    '0px',
    'padding-box',
    '0px',
    'none',
    'auto',
    'auto',
    '0px 0px 0px 0px',
    clip,
  ];
  return {
    look: 'depth',
    ground,
    header: [rgb(a.decoration.header), lit],
    bar: [rgb(a.zones.bar.panel), lit],
    // No status bar since alpha.28.1 (the owner: "also remove this line from bottom"); its gold top edge went with it.
    footer: null,
    left: panel(sides.left, mode === 'pro' ? 'hidden hidden' : 'clip clip'),
    middle: panel(rgb(a.zones.middle.panel)),
    right: panel(sides.right),
    // The control edge's line at rest (the a11y follow-up to A11Y-01; it was clear).
    splitter: rgb(a.colours.field),
    // Each section under LIVE (the Tools box) at the picture's edges: px-3 less the 4 px inset (alpha.27, ui-live11).
    // Their edges are the LIVE picture's: px-3, with no inset to take off since alpha.28's full-bleed columns. Their
    // corner is a row's (--radius-row, --radius-md): Saral's 10 px since the alpha.28 UI pass (styles/layouts.css; 8
    // before), the Layout CI draws. alpha.29, Pro Mode (ARR-CONSOLE, lead-approved 16 Dec): the parts under LIVE are the
    // grid's slots under LIVE's in the right column, the open tool's and the Sound desk's (UNDER_LIVE), each full-bleed
    // and square, with no edge of its own (arrangement-grid.css `.arrangement-slot` and its `tool`/`desk` rules give none;
    // no Depth rule names them, look-depth.css; the desk's 3 px line is its Sound desk's own, sound-desk.css, inside it).
    sections: mode === 'pro' ? ['0px 0px 0px 0px'] : ['0px 0px 10px 12px'],
    // The playlists start 24 px in since alpha.28 (0 before): the left column's start, as wide as its divider's reach
    // at its end, so what it holds runs evenly to both edges, 32 px from each at its default 316 (the owner, 11 Dec
    // 2026: "the space on the left side is uneven"; kept in his A2, 12 Dec: "Yes, A2"). Layout.tsx leftColumnStart.
    // alpha.29, Pro Mode (lead-approved, 16 Dec): the approved mock's 8 px at both ends (design-zones mock .lhead 8 px,
    // as D and the Wallpaper row), equal, in place of alpha.28's 32/32; sc-run1 makes the app match. Simple Mode keeps
    // alpha.28's left column (CHANGES-29 Layout 9).
    playlistsAt: mode === 'pro' ? [8, 8] : 24,
    popDirect: true,
  };
};

/**
 * What would cost a computer without a graphics chip a new way of drawing (appearance-drawing.spec's rules): a blur
 * round a rounded corner, a gradient but the primary's and the decoration's, a layer of its own. The measured ways of the
 * new look are allowed, each by its exact name (measured-ways.ts).
 */
async function newWaysToDraw(win: Page) {
  const ways = await win.evaluate(() => {
    const found: string[] = [];
    const parts = (list: string) => {
      const out: string[] = [];
      let depth = 0;
      let part = '';
      for (const ch of list) {
        if (ch === '(') depth += 1;
        if (ch === ')') depth -= 1;
        if (ch === ',' && depth === 0) {
          out.push(part);
          part = '';
        } else part += ch;
      }
      if (part.trim() !== '') out.push(part);
      return out;
    };
    for (const el of document.querySelectorAll('body *')) {
      if (el.closest('[data-testid="scene"], [data-chip-warm-up], [data-touch-layer]')) continue;
      for (const pseudo of [null, '::before', '::after']) {
        const st = getComputedStyle(el, pseudo);
        if (pseudo !== null && st.content === 'none') continue;
        const name = `${el.getAttribute('data-testid') ?? el.tagName.toLowerCase()}${pseudo ?? ''}`;
        const corner = Math.max(
          ...[
            st.borderTopLeftRadius,
            st.borderTopRightRadius,
            st.borderBottomLeftRadius,
            st.borderBottomRightRadius,
          ].map((r) => Number.parseFloat(r) || 0),
        );
        if (st.boxShadow !== 'none')
          for (const shadow of parts(st.boxShadow)) {
            if (shadow.includes('inset')) continue;
            const [, , blur = 0, spread = 0] = [
              ...shadow.replace(/rgba?\([^)]*\)|color\([^)]*\)/gu, '').matchAll(/(-?[\d.]+)px/gu),
            ].map((m) => Number(m[1]));
            if (blur > 0 && spread + corner > 0)
              found.push(`${name}: a blur round a ${String(corner)} px corner (${shadow.trim()})`);
          }
        if (st.backgroundImage.includes('gradient(')) {
          const allowed =
            pseudo === null &&
            (el.getAttribute('data-variant') === 'primary' ||
              el.matches('[data-header], [data-strip], [data-decoration]'));
          if (!allowed) found.push(`${name}: ${st.backgroundImage}`);
        }
        if (st.willChange !== 'auto') found.push(`${name}: a layer of its own`);
      }
    }
    return [...new Set(found)];
  });
  return unmeasuredWays(ways);
}

/**
 * Pro Mode's LIVE edges, the Console's (alpha.29, ARR-CONSOLE, lead-approved 16 Dec; liveEdges says where each comes
 * from), the same at 1280 × 720 and CI's 1024 × 645: Back at the picture's left edge, Oops last in the row at its right
 * and on Back's line, Next 6 px from each (the row's gap), the next picture and the LIVE word from the picture's left
 * edge, no levels under LIVE, the Sound desk's one row 8 px in from the desk's edges with 8 px between its two lines,
 * the top bar's chips edge to edge in their toolbar, and nothing reaching past the toolbar's room or LIVE's.
 */
const CONSOLE_EDGES = {
  back: 0,
  oops: [0, 0],
  oopsWords: 0,
  next: 6,
  backToNext: 6,
  nextUp: 0,
  liveWord: 0,
  levels: null,
  levelsRow: [8, 8],
  levelsApart: 8,
  levelsLine: 0,
  tools: [0, 0],
  sideways: 0,
  liveSideways: 0,
};

/**
 * Back's left edge and Next's right edge, each against the live picture's own (0: in line with it), the next picture's
 * left edge against the picture's (on the line under Back and Next since alpha.28 UI P5, in Pro and Simple Mode), Oops
 * on the LIVE word's line, that line's end at the picture's right edge (Oops, or the ? after it), and the picture's box. a24-lookgap put Depth's picture back at the width and place it has in a flat look (356 x
 * 202 in CI's 380 px live column), 4 px past the row under it on each side (lead 2's lookcheck); the row and Oops's
 * line reach the inner viewport's room back too, so they line up with the picture again, as in a flat look.
 *
 * alpha.29, Pro Mode (ARR-CONSOLE, lead-approved 16 Dec: rewritten to the Console layout, equally strict): LIVE is the
 * Console arrangement's (68105b6ba; ArrangementLive.tsx, 2d2aa5976; no live column in Pro Mode since d10581c36), read
 * from source and as a28-ui-live-nextback.spec.ts reads it (77053ae96):
 * - the picture, the LIVE word's line and Up next's line keep their px-3 (LivePreview.tsx, NextBack.tsx), and
 *   Back · Next · Oops are one row under Up next (BUILD-SPEC §1: "Back, Next and Oops sit under the program in a
 *   `1fr 1.6fr auto` grid"; arrangement-live.css `.arrangement-live-actions`: padding 4px 12px 8px, gap 6px; Depth's
 *   `:has(> show-back)` padding-inline is the same 12 px, look-depth.css). So Back starts at the picture's left edge (0),
 *   Oops, last in the row, ends at its right (0) and its middle is Back's (0: the row's 32 px buttons, arrangement-live
 *   .css), Next ends 6 px before Oops (`next`, the row's gap) and starts 6 px after Back (`backToNext`); Oops's words
 *   are centred in it (its key out of the flow, its padding 6 px each side: arrangement-live.css), as before.
 * - the Audio and Video levels are in the Sound desk under the open tool (the grid's `desk` slot, SoundDesk.tsx), one row
 *   at every height (sound-desk.css `[data-testid='sound-levels']`: two equal columns, gap 8px, padding 4px 8px): the
 *   row from the desk's left edge (Audio's line) to its right (Video's switch), 8 px in at each (`levelsRow`), Audio's
 *   switch ending 8 px before Video's line (`levelsApart`), both on one line (`levelsLine`, 0).
 * - the tools are the top bar's chips (`tools`; a28-ui-tools.spec.ts, 13f6bd24a): its Tools toolbar's buttons, More's
 *   included where it folds, side by side with no gap and nothing round them (tool-rail-placement.css `.placed-tools
 *   [role='toolbar']`: flex, gap 0; each chip 60 px), so the first starts at the toolbar's left edge and the last ends at
 *   its right (0 and 0), and nothing reaches past the toolbar's room (`sideways`, 0). LIVE's own slot never reaches past
 *   its room either (`liveSideways`, 0: what alpha.28's live-scroll held for the live column).
 * Simple Mode keeps alpha.28's live column, read as before.
 */
function liveEdges(win: Page) {
  return win.evaluate(() => {
    const pro = document.querySelector('[data-testid="arrangement-grid"]') !== null;
    const box = (id: string) =>
      document.querySelector(`[data-testid="column-right"] [data-testid="${id}"]`)?.getBoundingClientRect() ??
      null;
    const rect = (selector: string) => document.querySelector(selector)?.getBoundingClientRect() ?? null;
    const picture = box('live-preview');
    const step = (a: number | undefined, b: number | undefined) =>
      a === undefined || b === undefined ? null : Math.round((a - b) * 10) / 10;
    const middle = (r: DOMRect) => r.top + r.height / 2;
    // Pro Mode: the Sound desk's levels, in the right column's desk slot.
    const desk = pro ? rect('[data-testid="column-right"] [data-arrangement-slot="desk"]') : null;
    const level = (id: string) =>
      pro
        ? rect(`[data-testid="column-right"] [data-arrangement-slot="desk"] [data-testid="${id}"]`)
        : box(id);
    // Pro Mode: the top bar's Tools toolbar (in the grid's top slot, ArrangementTools.tsx `topbar`) and its buttons
    // (More's too where it folds; its menu is outside the toolbar, ToolRail.tsx).
    const toolbar = pro
      ? document.querySelector(
          '[data-arrangement-slot="top"] [data-arrangement-tools="topbar"] [role="toolbar"][aria-label="Tools"]',
        )
      : null;
    const chips = toolbar
      ? [...toolbar.querySelectorAll('button')].map((b) => b.getBoundingClientRect())
      : [];
    const bar = toolbar?.getBoundingClientRect();
    return {
      picture: picture
        ? [picture.x, picture.width, picture.height].map((v) => Math.round(v * 10) / 10)
        : null,
      back: step(box('show-back')?.left, picture?.left),
      // Oops beside the LIVE word (alpha.28 UI P5): its line's last control (Oops, or the ? after it with Help on) ends at
      // the picture's right edge, and Oops's middle is the LIVE word's middle (0 and 0). Pro Mode (alpha.29): Oops last
      // in Back · Next · Oops's row, at the picture's right edge, its middle Back's.
      oops: (() => {
        const oops = box('show-oops');
        const word = document
          .querySelector('[data-testid="column-right"] #live-preview-title')
          ?.getBoundingClientRect();
        const ask = box('what-is-this-live');
        const back = box('show-back');
        if (!oops || !word || !picture) return null;
        const end = Math.max(oops.right, ask?.right ?? -Infinity);
        const beside = pro ? back : word;
        if (!beside) return null;
        return [step(picture.right, end), Math.round((middle(oops) - middle(beside)) * 10) / 10 || 0];
      })(),
      // Pro Mode (alpha.29): Next ends the row's gap before Oops, which ends the row.
      next: pro
        ? step(box('show-oops')?.left, box('show-next')?.right)
        : step(picture?.right, box('show-next')?.right),
      // Pro Mode (alpha.29): Next starts the row's gap after Back.
      backToNext: pro ? step(box('show-next')?.left, box('show-back')?.right) : null,
      // The next picture first on the line under Back and Next: its left edge against the picture's (alpha.28 UI P5;
      // in the row's middle, between Back and Next, from alpha.27, the owner's review of 8 Dec, item 2).
      nextUp: (() => {
        const up = box('next-up');
        if (!picture || !up) return null;
        return Math.round((up.left - picture.left) * 10) / 10 || 0;
      })(),
      // Oops's icon and word in its middle, its see-through key's room given back before them (alpha.27, ui-live11:
      // 15 px left of its middle until then), to the whole pixel.
      oopsWords: (() => {
        const oops = document.querySelector('[data-testid="column-right"] [data-testid="show-oops"]');
        const key = oops?.querySelector('kbd');
        if (!oops?.firstChild || !key) return null;
        const seen = document.createRange();
        seen.setStartBefore(oops.firstChild);
        seen.setEndBefore(key);
        const words = seen.getBoundingClientRect();
        const own = oops.getBoundingClientRect();
        return Math.round(words.left + words.width / 2 - (own.left + own.width / 2)) || 0;
      })(),
      // The LIVE word's line, the Audio and Video lines (each name's left edge, each Sound on switch's right edge) and
      // the Tools box under them at the picture's edges too (alpha.27, ui-live11's audit: 4 px inside them, and the
      // Tools box 4 px outside, on each side, until then).
      liveWord: step(
        document.querySelector('[data-testid="column-right"] #live-preview-title')?.getBoundingClientRect()
          .left,
        picture?.left,
      ),
      // Pro Mode (alpha.29): none under LIVE; its levels are the Sound desk's row (levelsRow, levelsApart, levelsLine).
      levels: pro
        ? null
        : ['audio', 'video'].map((kind) => [
            step(box(`sound-level-${kind}`)?.left, picture?.left),
            step(picture?.right, box(`sound-mute-${kind}`)?.right),
          ]),
      // Below 700 px tall the levels share one row (alpha.28, ui29 P4e, the owner's "Compact LIVE block"), Simple Mode's
      // Record first in it: the row from the picture's left edge (Record's, else Audio's line) to its right (Video's
      // switch), and Audio's line ending before Video's begins (px between them, more than nothing). Pro Mode
      // (alpha.29): the Sound desk's one row at every height, from the desk's left edge (Audio's line) to its right
      // (Video's switch).
      levelsRow: pro
        ? [
            step(level('sound-level-audio')?.left, desk?.left),
            step(desk?.right, level('sound-mute-video')?.right),
          ]
        : [
            step(
              (box('start-recording') ?? box('stop-recording') ?? box('sound-level-audio'))?.left,
              picture?.left,
            ),
            step(picture?.right, box('sound-mute-video')?.right),
          ],
      levelsApart: step(level('sound-level-video')?.left, level('sound-mute-audio')?.right),
      // Pro Mode (alpha.29): Audio's and Video's lines on one line in the desk.
      levelsLine: pro ? step(level('sound-level-video')?.top, level('sound-level-audio')?.top) : null,
      // Pro Mode (alpha.29): the top bar's chips, from the toolbar's left edge to its right.
      tools: pro
        ? [step(chips[0]?.left, bar?.left), step(bar?.right, chips[chips.length - 1]?.right)]
        : (() => {
            const sections = document.querySelectorAll(
              '[data-testid="column-right"] [data-testid="live-rest"] > div > *',
            );
            const tools = sections[sections.length - 1]?.getBoundingClientRect();
            return [step(tools?.left, picture?.left), step(picture?.right, tools?.right)];
          })(),
      // Nothing reaches past the live column's room: it never scrolls sideways (a scrolling LIVE column would). Pro Mode
      // (alpha.29): nothing reaches past the top bar's Tools toolbar's room.
      sideways: (() => {
        const scroller = pro ? toolbar : document.querySelector('[data-testid="live-scroll"]');
        return scroller ? scroller.scrollWidth - scroller.clientWidth : null;
      })(),
      // Pro Mode (alpha.29): nor past LIVE's own slot's.
      liveSideways: (() => {
        const slot = pro
          ? document.querySelector('[data-testid="column-right"] > [data-arrangement-slot="live"]')
          : null;
        return slot ? slot.scrollWidth - slot.clientWidth : null;
      })(),
    };
  });
}

/**
 * What draws over a column's rounded corners (the alpha.25 list's item 15; copylook's review of ee108ee50, SHOULD-2):
 * at every whole pixel of each corner that lies outside its arc (by a pixel or more, past the arc's own soft edge),
 * everything the window draws there over the column's ring of the ground: whatever has a colour, a picture or an edge
 * of its own there, found by its box and its own rounded corners (not by the pointer: what takes none, or is hidden from
 * it, is seen too), clipped by what it scrolls in, and above the ring in the column's own stacking (the ring is the
 * column's ::before or ::after, at its z-index: over it, only what lies higher; under it, all the column holds). LIVE's
 * rows cut by the column's foot are seen like anything else.
 */
function overCorners(win: Page) {
  return win.evaluate(() => {
    const found: string[] = [];
    const px = (v: string) => Number.parseFloat(v) || 0;
    const clear = (c: string) => c === 'transparent' || /^rgba\([^)]*,\s*0\)$/u.test(c);
    const named = (el: Element) => el.getAttribute('data-testid') ?? el.tagName.toLowerCase();
    /** Whether (x, y) lies inside a box with these rounded corners (the CSS radii, each [x, y]). */
    const inRounded = (b: DOMRect, st: CSSStyleDeclaration, x: number, y: number) => {
      if (x < b.left || x > b.right || y < b.top || y > b.bottom) return false;
      const radii = (v: string) => {
        const [rx = 0, ry = rx] = v.split(' ').map(px);
        return [Math.min(rx, b.width / 2), Math.min(ry, b.height / 2)] as const;
      };
      for (const [r, cx, cy, sx, sy] of [
        [radii(st.borderTopLeftRadius), b.left, b.top, 1, 1],
        [radii(st.borderTopRightRadius), b.right, b.top, -1, 1],
        [radii(st.borderBottomLeftRadius), b.left, b.bottom, 1, -1],
        [radii(st.borderBottomRightRadius), b.right, b.bottom, -1, -1],
      ] as const) {
        const [rx, ry] = r;
        if (rx <= 0 || ry <= 0) continue;
        const ox = cx + sx * rx;
        const oy = cy + sy * ry;
        if ((x - ox) * sx >= 0 || (y - oy) * sy >= 0) continue;
        if (((x - ox) / rx) ** 2 + ((y - oy) / ry) ** 2 > 1) return false;
      }
      return true;
    };
    /** What an element draws at (x, y) of its own (a colour, a picture, an edge), or null. */
    const drawsAt = (el: Element, st: CSSStyleDeclaration, b: DOMRect, x: number, y: number) => {
      if (!clear(st.backgroundColor)) return st.backgroundColor;
      if (st.backgroundImage !== 'none') return st.backgroundImage;
      if (/^(img|video|canvas|iframe|svg)$/u.test(el.tagName.toLowerCase())) return el.tagName.toLowerCase();
      for (const [side, near] of [
        ['Top', y - b.top],
        ['Bottom', b.bottom - y],
        ['Left', x - b.left],
        ['Right', b.right - x],
      ] as const) {
        const width = px(st.getPropertyValue(`border-${side.toLowerCase()}-width`));
        const colour = st.getPropertyValue(`border-${side.toLowerCase()}-color`);
        if (
          width > 0 &&
          !clear(colour) &&
          st.getPropertyValue(`border-${side.toLowerCase()}-style`) !== 'none' &&
          near < width
        )
          return `its ${side.toLowerCase()} edge ${colour}`;
      }
      return null;
    };
    /** Whether an element starts a stacking context (a positioned auto parent lets a high child escape). */
    const stacks = (el: Element, st: CSSStyleDeclaration) => {
      const parent = el.parentElement ? getComputedStyle(el.parentElement).display : '';
      return (
        (st.zIndex !== 'auto' && (st.position !== 'static' || /flex|grid/u.test(parent))) ||
        /^(fixed|sticky)$/u.test(st.position) ||
        Number(st.opacity) < 1 ||
        st.transform !== 'none' ||
        st.filter !== 'none' ||
        st.isolation === 'isolate' ||
        st.willChange !== 'auto' ||
        st.mixBlendMode !== 'normal'
      );
    };
    for (const id of ['column-left', 'column-middle', 'column-right']) {
      const column = document.querySelector(`[data-testid="${id}"]`);
      if (!(column instanceof HTMLElement)) continue;
      const box = column.getBoundingClientRect();
      const st = getComputedStyle(column);
      // Detect actual paint stacking for either ring placement, including the old covering-ring regressions.
      // drawnNow/depthOf separately require the installed ::before/-1 ring and square four-pixel inner room.
      const ring = ['::before', '::after']
        .map((pseudo) => getComputedStyle(column, pseudo))
        .find(
          (part) =>
            part.content !== 'none' &&
            part.content !== 'normal' &&
            part.content !== '' &&
            px(part.borderTopLeftRadius) > 0,
        );
      if (!ring) {
        // alpha.28 UI (Direction A): full-bleed square columns have no corner for anything to draw over (the ring's
        // absence is pinned by drawnNow/depthOf); only a rounded column with no ring would be a fault.
        if (px(st.borderTopLeftRadius) > 0) found.push(`${id}: rounded with no corner ring`);
        continue;
      }
      if (ring.pointerEvents !== 'none') {
        found.push(`${id}: corner ring is not pointer-free`);
        continue;
      }
      const ringZ = Number(ring.zIndex) || 0;
      const r = px(ring.borderTopLeftRadius);
      // The padding box (where the ring lies).
      const pad = {
        left: box.left + px(st.borderLeftWidth),
        right: box.right - px(st.borderRightWidth),
        top: box.top + px(st.borderTopWidth),
        bottom: box.bottom - px(st.borderBottomWidth),
      };
      // Every whole pixel's middle in each corner's r x r square that lies a pixel or more outside its arc.
      const points: [number, number][] = [];
      for (const [cx, cy, sx, sy] of [
        [pad.left, pad.top, 1, 1],
        [pad.right, pad.top, -1, 1],
        [pad.left, pad.bottom, 1, -1],
        [pad.right, pad.bottom, -1, -1],
      ] as const)
        for (let i = 0; i < r; i++)
          for (let j = 0; j < r; j++) {
            const dx = i + 0.5;
            const dy = j + 0.5;
            if (Math.hypot(r - dx, r - dy) >= r + 1) points.push([cx + sx * dx, cy + sy * dy]);
          }
      // What the column holds whose box reaches a corner.
      const near = (b: DOMRect) =>
        b.width > 0 &&
        b.height > 0 &&
        ((b.left < pad.left + r && b.right > pad.left) || (b.right > pad.right - r && b.left < pad.right)) &&
        ((b.top < pad.top + r && b.bottom > pad.top) || (b.bottom > pad.bottom - r && b.top < pad.bottom));
      for (const el of column.querySelectorAll('*')) {
        const b = el.getBoundingClientRect();
        if (!near(b)) continue;
        const own = getComputedStyle(el);
        if (own.visibility === 'hidden' || own.display === 'contents') continue;
        // Its place in the column's stacking: the outermost stacking context up to the column; a positioned auto
        // ancestor alone does not trap a high child. Hidden through transparent ancestors; clipped by scrollports.
        let z: number | 'flow' = 'flow';
        let shown = true;
        const clips: Element[] = [];
        for (let at: Element | null = el; at && at !== column; at = at.parentElement) {
          const s = getComputedStyle(at);
          if (Number(s.opacity) === 0) shown = false;
          if (stacks(at, s)) z = s.zIndex === 'auto' ? 0 : Number(s.zIndex);
          else if (s.position !== 'static' && z === 'flow') z = 0;
          if (at !== el && (s.overflowX !== 'visible' || s.overflowY !== 'visible')) clips.push(at);
        }
        if (!shown) continue;
        const above = z === 'flow' ? ringZ < 0 : ringZ < 0 ? z >= ringZ : z > ringZ;
        if (!above) continue;
        for (const [x, y] of points) {
          if (!inRounded(b, own, x, y)) continue;
          if (clips.some((c) => !inRounded(c.getBoundingClientRect(), getComputedStyle(c), x, y))) continue;
          const what = drawsAt(el, own, b, x, y);
          if (what === null) continue;
          found.push(`${id} at ${x.toFixed(1)},${y.toFixed(1)}: ${named(el)} ${what}`);
          break;
        }
      }
    }
    return found;
  });
}

const turnComputer = (app: ElectronApplication, source: 'light' | 'dark') =>
  app.evaluate(({ nativeTheme }, s) => {
    nativeTheme.themeSource = s;
  }, source);

test('B · Depth while the window follows the computer, in Pro Mode and Simple Mode, light and dark; flat in one chosen by name and in forced colours', async () => {
  test.setTimeout(120_000);
  // Follow the computer (CI's Black job would start every other Drashti in Black, chosen by name).
  const { app } = await launchApp(OWN_APPEARANCE);
  const win = await operatorPage(app);
  await win.setViewportSize({ width: 1280, height: 720 });
  await operatorReady(win);
  // The live picture's box in each Depth base, to hold against a flat look's below.
  const pictures: (number[] | null)[] = [];
  // alpha.29: Follow light and dark show the Console catalogue's White and Black (WHITE, BLACK above).
  for (const [source, a] of [
    ['light', WHITE],
    ['dark', BLACK],
  ] as const) {
    await turnComputer(app, source);
    await expect(win.locator('html')).toHaveAttribute('data-appearance', a.id);
    await expect(win.locator('html')).toHaveAttribute('data-window-look', 'depth');
    // B's Pro Mode is the Console arrangement's, where the list's inset is 8/8 (depthOf's playlistsAt). R and T
    // (inner-spine, paired-bays) keep the owner-approved 58 px rail and so their list's 8/32 (arrangement-qt.fixture.json;
    // the lead's ruling of 16 Dec), and only there: B never draws them.
    await expect(win.getByTestId('arrangement-grid')).toHaveAttribute('data-arrangement', 'console');
    const pro = await drawnNow(win);
    expect(pro.ground, `${a.name}: native ground`).toBe(rgb(a.colours.ink));
    // WHITE-GROUND (lead-approved, 16 Dec, under the owner's delegation): White's ground is the catalogue White's own,
    // exactly, no longer alpha.28's cream rgb(243, 238, 227) ("this is tooo white"), which went with the old appearances
    // (CHANGES-29 Colour §1, §4; BUILD-SPEC §8.8 "Core defaults": White's `--zone-left-surface`; console.json as promoted
    // in 1d450e89c). Read from console.json: the token the app paints the ground with (look-depth.css --depth-ground =
    // --color-ink, a set's ink its left zone's surface, combination-appearance.ts), as appearance-professional.spec.ts.
    if (a.id === 'white')
      expect(
        pro.ground,
        'White stays exactly the catalogue White’s own ground (its --zone-left-surface, console.json)',
      ).toBe(rgb(token(colourSet('white'), '--zone-left-surface')));
    expect(pro, `${a.name}: Pro Mode`).toEqual(
      depthOf(a, pro.ground, await sidesOf(win, a), await saralLit(win, a)),
    );
    // That style is each section's own: live-rest > div > * is every section under LIVE, with no box round them (the
    // review of s60-rows-ui2, M1: with one, the set above still matched, on one element; alpha.27 U6). alpha.29, Pro
    // Mode: each part under LIVE one of UNDER_LIVE, exactly two, the open tool's slot then the Sound desk's
    // (ArrangementGrid.tsx: Console's sound area is the right column's, arrangement-grid.ts).
    expect(
      await win
        .locator(UNDER_LIVE)
        .evaluateAll((slots) => slots.map((slot) => slot.getAttribute('data-arrangement-slot'))),
      `${a.name}: Pro Mode, each part under LIVE one of ${UNDER_LIVE}`,
    ).toEqual(['tool', 'desk']);
    expect(await newWaysToDraw(win), `${a.name}: nothing live`).toEqual([]);
    expect(await overCorners(win), `${a.name}: the columns' corners`).toEqual([]);

    // A slide live: the live picture's red frame with a light red ring round it, no blur; the live row tinted inside.
    const thumbs = win.getByTestId('slide-thumb');
    await expect(thumbs.first()).toBeVisible();
    await thumbs.first().click();
    await expect(thumbs.first()).toHaveAttribute('aria-current', 'true');
    const preview = win.getByTestId('live-preview');
    await expect(preview).toHaveClass(/border-live-edge/u);
    const live = await win.evaluate(() => {
      const preview = document.querySelector('[data-testid="live-preview"]');
      // The right column's paint: alpha.29's Pro Mode draws it on LIVE's slot (drawnNow), alpha.28's on the column.
      const column =
        preview?.closest('[data-testid="column-right"] > [data-arrangement-slot="live"]') ??
        preview?.closest('[data-testid="column-right"]');
      if (!preview || !column) throw new Error('Missing real LIVE picture or column');
      const style = getComputedStyle(preview);
      // LIVE's frame line, drawn above the picture by the corners' box since GA28b (warm-up.spec :491): the frame's
      // own 2 px border under the picture paints nothing.
      const line = document.querySelector('[data-testid="live-corners"]');
      if (!line) throw new Error('Missing LIVE frame line');
      const frame = getComputedStyle(line, '::before');
      return {
        picture: style.boxShadow,
        frame: frame.borderTopColor,
        frameWidth: frame.borderTopWidth,
        frameStyle: frame.borderTopStyle,
        surface: getComputedStyle(column).backgroundColor,
        row: getComputedStyle(
          document.querySelector('[data-testid="slide-thumb"][aria-current="true"]') ?? document.body,
        ).boxShadow,
      };
    });
    const pictureShadows = shadowParts(live.picture);
    expect(pictureShadows, `${a.name}: one inset light and one external ring`).toHaveLength(2);
    const inset = shadow(pictureShadows[0] ?? '');
    const ring = shadow(pictureShadows[1] ?? '');
    expect(inset.geometry, `${a.name}: inset light has no blur`).toBe('0px 1px 0px 0px inset');
    expect(channels(inset.colour).slice(0, 3), `${a.name}: white inset light`).toEqual([255, 255, 255]);
    expect(ring.geometry, `${a.name}: fixed four-pixel ring has no blur`).toBe('0px 0px 0px 4px');
    // LIVE-RING (lead-approved, 16 Dec, under the owner's delegation), in place of the ring's exact colour (LIVE's edge
    // at 45 % in dark sets, #d42a31 at 75/255 in light ones): since 51a6f7ce93 ("LIVE's frame stays the set's own;
    // Depth's ring round it reaches 3:1") a zone whose surface that ring falls under 3:1 on gives it the zone's LIVE mark
    // at the least opacity that reaches 3:1 (set-words.ts liveRing, --set-live-ring-<zone>). The ring is in LIVE's red
    // family, exactly one of LIVE's own reds: its edge (--zone-right-live-edge), the light sets' LIVE red #d42a31, or the
    // zone's LIVE mark as LIVE's frame draws it; at an opacity of its own; and it stands at least 3:1 on the slot it
    // sits on (below).
    const paintedRing = channels(ring.colour);
    expect(
      [token(a, '--zone-right-live-edge'), a.colours['live-edge'], '#d42a31']
        .map((red) => channels(rgb(red)).slice(0, 3))
        .concat([channels(live.frame).slice(0, 3)]),
      `${a.name}: the ring in LIVE's red family (${live.picture})`,
    ).toContainEqual(paintedRing.slice(0, 3).map((c) => Math.round(c)));
    expect(paintedRing[3], `${a.name}: the ring's own opacity`).toBeGreaterThan(0);
    expect(paintedRing[3], `${a.name}: the ring's own opacity`).toBeLessThanOrEqual(1);
    // The right column's surface is Saral's side (sidesOf: P2's layout-left.css, P0's mix), as depthOf's `right` above
    // (alpha.29, Pro Mode: its LIVE slot's catalogue surface as supplied, sidesOf).
    expect(live.surface, `${a.name}: native right-column surface`).toBe((await sidesOf(win, a)).right);
    const under = channels(live.surface).slice(0, 3);
    expect(
      computedRatio(composite(ring.colour, under), under),
      `${a.name}: the ring stands at least 3:1 on LIVE's slot (51a6f7ce93)`,
    ).toBeGreaterThanOrEqual(3);
    expect(live.frame, `${a.name}: native LIVE frame`).toBe(rgb(a.colours['live-edge']));
    expect(live.frameWidth).toBe('2px');
    expect(live.frameStyle).toBe('solid');
    expect(
      computedRatio(composite(live.frame, under), under),
      `${a.name}: actual LIVE frame`,
    ).toBeGreaterThanOrEqual(3);
    expect(live.row, `${a.name}: the live row`).toMatch(
      /^rgba\(212, 42, 49, 0\.\d+\) 0px 0px 0px \d+px inset$/u,
    );
    expect(await newWaysToDraw(win), `${a.name}: in a show`).toEqual([]);
    expect(await overCorners(win), `${a.name}: the columns' corners in a show`).toEqual([]);
    // Back and Next in line with the live picture's edges, Oops at the end of the LIVE word's line, the next picture
    // from the picture's left edge on Up next's line (alpha.28 UI P5). alpha.29, Pro Mode: the Console's LIVE
    // (CONSOLE_EDGES): Back · Next · Oops one row across the picture, Oops last; the levels in the Sound desk's row; the
    // tools the top bar's chips.
    const edges = await liveEdges(win);
    expect(
      edges,
      `${a.name}: Back at the picture's left edge and Oops, last in their row, at its right, Next up from its left edge`,
    ).toMatchObject(CONSOLE_EDGES);
    pictures.push(edges.picture);
    // At CI's short size the LIVE block is compact and stands (alpha.28, ui29 P4e; until then the whole column scrolled
    // there): its rows at the picture's edges there too, the levels as one row across them, nothing scrolling sideways.
    // alpha.29, Pro Mode: the Console's LIVE as at 1280 (CONSOLE_EDGES), the Sound desk's levels one row at every height.
    await win.setViewportSize({ width: 1024, height: 645 });
    await expect
      .poll(() => liveEdges(win), { message: `${a.name}: the standing Console LIVE at 1024 × 645` })
      .toMatchObject(CONSOLE_EDGES);
    expect((await liveEdges(win)).levelsApart, `${a.name}: Audio's line ends before Video's`).toBeGreaterThan(
      0,
    );
    expect(await overCorners(win), `${a.name}: the columns' corners at 1024 × 645`).toEqual([]);
    await win.setViewportSize({ width: 1280, height: 720 });
    await win.evaluate(() =>
      (
        globalThis as unknown as { drashti: { engine: { dispatch(c: unknown): Promise<unknown> } } }
      ).drashti.engine.dispatch({ type: 'clearAll' }),
    );
  }

  // Simple Mode: the same look.
  await win.getByRole('button', { name: 'Simple Mode' }).dblclick();
  await expect(win.getByTestId('simple-mode')).toBeVisible();
  const simple = await drawnNow(win);
  expect(simple.ground, 'Simple Mode: native ground').toBe(rgb(BLACK.colours.ink));
  expect(simple.popDirect, 'Simple Mode: popup remains the direct last child').toBe(true);
  const black = depthOf(
    BLACK,
    simple.ground,
    await sidesOf(win, BLACK, 'simple'),
    await saralLit(win, BLACK),
    'simple',
  );
  expect(simple, 'Simple Mode').toMatchObject({
    look: 'depth',
    header: black.header,
    bar: black.bar,
    footer: black.footer,
    left: black.left,
    middle: black.middle,
    right: black.right,
    splitter: black.splitter,
  });
  expect(await newWaysToDraw(win), 'Simple Mode').toEqual([]);
  expect(await overCorners(win), "Simple Mode: the columns' corners").toEqual([]);
  // Simple Mode's Back and Next in line with its live picture, the next picture from its left edge (it has no Oops).
  expect(
    await liveEdges(win),
    "Simple Mode: Back and Next at the picture's edges, Next up from its left edge",
  ).toMatchObject({
    back: 0,
    oops: null,
    oopsWords: null,
    next: 0,
    nextUp: 0,
    liveWord: 0,
    levels: [
      [0, 0],
      [0, 0],
    ],
    tools: [0, 0],
    sideways: 0,
  });
  await chooseMenuItem(app, 'switch-mode');
  await expect(win.getByTestId('simple-mode')).toHaveCount(0);

  // Forced colours (a Windows contrast theme): the system's colours, and none of Depth's insets or rows. Depth's
  // own columns have no border now, so the inner viewport's 4 px margin is what says whether Depth applies.
  // alpha.29, Pro Mode: the left column's inner room is the grid's list column (drawnNow).
  const inset = () =>
    win.getByTestId('column-left').evaluate((el) => {
      const room = el.querySelector(
        ':scope > [data-depth-column-content], :scope > .arrangement-list-column',
      );
      return [getComputedStyle(el).borderLeftWidth, room ? getComputedStyle(room).marginLeft : null];
    });
  // alpha.28 UI (Direction A): full-bleed columns, no border gap and no inset.
  expect(await inset(), 'Depth: no border gap, no inner inset').toEqual(['0px', '0px']);
  await win.emulateMedia({ forcedColors: 'active' });
  await expect.poll(inset).toEqual(['0px', '0px']);
  await win.emulateMedia({ forcedColors: 'none' });

  // Named Black keeps its palette and uses the same Depth structure; Follow preserves exact picture geometry.
  await chooseMenuItem(app, `appearance-${BLACK.id}`);
  await expect(win.locator('html')).toHaveAttribute('data-window-look', 'depth');
  const named = await drawnNow(win);
  expect(named.ground, 'named Black: native ground').toBe(rgb(BLACK.colours.ink));
  expect(named, 'named Black: native palette and full Depth structure').toEqual(
    depthOf(BLACK, named.ground, await sidesOf(win, BLACK), await saralLit(win, BLACK)),
  );
  expect(await overCorners(win), 'named Black: protected corners').toEqual([]);
  const namedEdges = await liveEdges(win);
  // alpha.29, Pro Mode: the Console's LIVE (CONSOLE_EDGES).
  expect(
    namedEdges,
    'named Black: Back and Oops retain the picture edges in their row, Next up from its left edge',
  ).toMatchObject(CONSOLE_EDGES);
  expect(pictures, 'the exact live-picture box is unchanged between Follow and named Black').toEqual([
    namedEdges.picture,
    namedEdges.picture,
  ]);
  await chooseMenuItem(app, 'appearance-follow');
  await expect(win.locator('html')).toHaveAttribute('data-window-look', 'depth');
  await app.close();
});

/*
 * What lies at the left column's corners while it is up (copylook's review of ee108ee50, MUST-1): the Library sheet
 * (over the playlists, from the column's top to its foot) and an Undo line (the column's foot), each with a background
 * of its own. Nothing draws over the columns' rounded corners then either (overCorners).
 */
test('B · Depth: nothing draws over the columns’ corners with the Library open or an Undo line up, light and dark', async () => {
  const { app } = await launchApp(OWN_APPEARANCE);
  const win = await operatorPage(app);
  await win.setViewportSize({ width: 1280, height: 720 });
  await operatorReady(win);
  // A playlist with a presentation in it, open: its row is what an Undo line brings back.
  await win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    const [a] = await d.library.listPresentations();
    if (!a) throw new Error('Missing placeholder presentation');
    const made = await d.playlists.create('Placeholder corners', null, false);
    if (!made.ok) throw new Error(made.message);
    await d.playlists.addItems(made.ids[0] ?? '', null, [{ kind: 'presentation', presentationId: a.id }]);
  });
  await win
    .getByTestId('playlist-node')
    .filter({ hasText: /^Placeholder corners/u })
    .click();
  const items = win.getByTestId('playlist-item');
  await expect(items).toHaveCount(1);
  // alpha.30: following the computer shows White and gold in light, Royal navy and gold in dark.
  for (const [source, a] of [
    ['light', DEFAULT_LIGHT],
    ['dark', DEFAULT_DARK],
  ] as const) {
    await turnComputer(app, source);
    await expect(win.locator('html')).toHaveAttribute('data-appearance', a.id);
    await expect(win.locator('html')).toHaveAttribute('data-window-look', 'depth');
    await openLibrary(win);
    expect(await overCorners(win), `${a.name}: the Library open`).toEqual([]);
    await closeLibrary(win);
    // An Undo line: the playlist's row deleted, its Undo at the column's foot.
    await items.first().click();
    await win.keyboard.press('Delete');
    await expect(win.getByTestId('undo-removal')).toBeVisible();
    expect(await overCorners(win), `${a.name}: an Undo line up`).toEqual([]);
    await win.getByTestId('undo-removal').getByRole('button', { name: /Undo/u }).click();
    await expect(items).toHaveCount(1);
  }
  await app.close();
});
