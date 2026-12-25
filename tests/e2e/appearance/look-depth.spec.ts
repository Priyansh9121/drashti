import type { ElectronApplication, Page } from '@playwright/test';
import { settled } from '../helpers/a11y';
import { expect, test } from '@playwright/test';
import type { Appearance } from '../../../src/shared/appearance/colours/appearances';
import { contrastRatio } from '../../../src/shared/words/contrast';
import { activePaint, DEFAULT_DARK, DEFAULT_LIGHT } from '../helpers/seeing/approved-appearance-axis';
import { cssPaint30 } from '../helpers/seeing/css-paint';
import {
  chooseMenuItem,
  closeLibrary,
  launchApp,
  openLibrary,
  OWN_APPEARANCE,
  operatorPage,
  operatorReady,
  type PageGlobals,
} from '../helpers/helpers';
import { unmeasuredWays } from '../helpers/seeing/measured-ways';
import { barGround, paintsBehind, panelsDrawn, panelsOf } from '../helpers/seeing/panel-paints';

/*
 * Palette-preserving Depth: every appearance uses square-clipped inner rooms and a static under-content corner ring.
 * The ground, the panels, the top bar and LIVE's one red frame are the shown colour's own (alpha.31).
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

/** What a computer in dark or in light opens in: the owner's first dark and first light colour (23 Dec 2026). */
const BLACK = DEFAULT_DARK;
const WHITE = DEFAULT_LIGHT;

/**
 * The layer bar's top edge in Saral, the default Layout, since the alpha.28 UI pass: its warm lit line (--d-lit, P1's
 * operator/top-bar/layout-topbar.css), not the look's own line, from the shown colour's next (layouts.css: `--d-lit:
 * color-mix(in oklab, var(--d-warm) 60%, transparent)`, --d-warm the look's next), resolved by the page. The header's
 * bottom edge was the same until alpha.31, whose metal trim is an image over a clear border.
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
      // [start, end] in whole pixels against the left column's box (owner-left.spec.ts measures the same row).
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
 * What the native palette draws in Depth, in both Follow bases and a named choice: `lit` is Saral's lit line in the shown
 * colour (saralLit). alpha.29, Pro Mode: the square clip is each column's own, the left slot's `hidden` and the middle's
 * and right column's `clip` (drawnNow); Simple Mode's inner viewports clip as before. alpha.31: each column is one glass
 * over the moving light, or solid in a colour with none (panel-paints.ts); the right column's is its own, so LIVE's slot
 * in it, read here in Pro Mode, is clear on the light.
 */
const depthOf = (
  a: Appearance,
  own: Awaited<ReturnType<typeof panelsOf>>,
  lit: string,
  mode: 'pro' | 'simple' = 'pro',
) => {
  const paint = activePaint(a.id);
  // alpha.28 UI (Direction A, ui29 R3): full-bleed square columns, no ring (::before content: none), no inset.
  const panel = (colour: string, clip = 'clip clip', inset = '0px') => [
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
    Array(4).fill(inset).join(' '),
    clip,
  ];
  const [glass = ''] = own.panel;
  const [list = ''] = own.zones.left;
  return {
    look: 'depth',
    ground: rgb(paint.bg),
    header: [barGround(a.id), CLEAR],
    // Simple Mode's bar is itself the zone, so its top edge is the colour's own trim (barTrim below); Pro Mode's is its
    // slot's.
    bar: [glass, mode === 'pro' ? lit : CLEAR],
    // No status bar since alpha.28.1 (the owner: "also remove this line from bottom"); its gold top edge went with it.
    footer: null,
    // The room round the middle's own content, 8 px on every side, and round all three columns' in Simple Mode (the
    // owner's "more room" of 20 Dec 2026: --depth-gap, console-look.css).
    left: panel(list, mode === 'pro' ? 'hidden hidden' : 'clip clip', mode === 'pro' ? '0px' : '8px'),
    // In a colour of glass the middle is its ground, seen through the column, but under Today, which is a pane.
    middle: panel(
      own.glass && own.zones.middle.length === 1 ? CLEAR : (own.zones.middle[0] ?? ''),
      'clip clip',
      '8px',
    ),
    right: panel(
      mode === 'pro' && (own.light || own.glass) ? CLEAR : glass,
      'clip clip',
      mode === 'pro' ? '0px' : '8px',
    ),
    // The divider at rest: "one faint line. Never a bright outline" (the owner's approved DESIGN.md, 19 Dec 2026), the
    // colour's own; pointed at or held it is 3:1 (approved-look.test.ts).
    splitter: cssPaint30(paint.ln),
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
    // alpha.31: 15 at both ends, the tray's 12 px of room and the keys 3 px inside it (the owner's "a few spacing would
    // be good"; ui-top-lines.spec.ts).
    playlistsAt: mode === 'pro' ? [15, 15] : 24,
    popDirect: true,
  };
};

/** Whether Simple Mode's bar has the colour's own metal along its top (alpha.31, shine.css), and how wide a line. */
const barTrim = (win: Page, id: string) =>
  win.getByTestId('simple-buttons').evaluate((bar, metal) => {
    const probe = document.createElement('div');
    probe.style.backgroundImage = `linear-gradient(90deg, ${metal})`;
    document.body.append(probe);
    const wanted = getComputedStyle(probe).backgroundImage;
    probe.remove();
    const drawn = getComputedStyle(bar);
    return [wanted.includes('gradient(') && drawn.borderImageSource === wanted, drawn.borderTopWidth];
  }, activePaint(id).ems);

/**
 * What would cost a computer without a graphics chip a new way of drawing (appearance-drawing.spec's rules): a blur
 * round a rounded corner, a gradient but the primary's and the decoration's, a layer of its own. The measured ways of the
 * new look are allowed, each by its exact name (measured-ways.ts). Said softly below: a way that is not still fails the test,
 * and what comes after it is checked all the same.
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
        // The moving light is named as such, and whether the page says a graphics chip is there (measured-ways.ts).
        const light = el.closest('.light31') !== null;
        const chip = document.documentElement.dataset['chip'] === 'yes';
        const name = light
          ? `the moving light${chip ? '' : ', without a chip'}: ${el.tagName.toLowerCase()}${pseudo ?? ''}`
          : // The window's name is its heading's letters, whichever part of it wears the metal (styles/shine.css).
            `${el.matches('h1 [data-press31]') ? 'h1' : (el.getAttribute('data-testid') ?? el.tagName.toLowerCase())}${pseudo ?? ''}`;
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
        if (st.willChange !== 'auto') found.push(`${name}: a layer of its own (${st.willChange})`);
      }
    }
    return [...new Set(found)];
  });
  return unmeasuredWays(ways);
}

/**
 * Pro Mode's LIVE edges, the Console's (alpha.29, ARR-CONSOLE, lead-approved 16 Dec; liveEdges says where each comes
 * from) at 1280 × 720: Back at the picture's left edge, Oops last in the row at its right and on Back's line, Next the
 * row's gap from each, Up next's card and the LIVE word from the picture's left edge, the next picture inside its card,
 * no levels under LIVE, the Sound desk's one row in from the desk's edges with 8 px between its two lines, the ten tools
 * down the middle of their rail, and nothing reaching past the rail's room or LIVE's.
 *
 * alpha.31, the owner's approved look ("a few spacing would be good", 22 Dec 2026, and his "more room" of 20 Dec): 8 px
 * between Back, Next and Oops (6 before), the levels 12 px in (8 before), Up next a card with 6 px round its picture (a
 * plain line before), and the tools down the rail at the window's right (in the top bar before).
 */
const CONSOLE_EDGES = {
  back: 0,
  oops: [0, 0],
  oopsWords: 0,
  next: 8,
  backToNext: 8,
  upNextCard: 0,
  nextUp: 6,
  liveWord: 0,
  levels: null,
  levelsRow: [12, 12],
  levelsApart: 0,
  levelsLine: [0, 0],
  tools: { count: 10, left: [4], right: [4] },
  sideways: 0,
  liveSideways: 0,
};
/**
 * CI's 1024 × 645. Under 700 px tall LIVE's picture is held to 216 px in the middle of its room, so the open tool keeps
 * its own (the approved step of 21 Dec, arrangement-live.css): the row under it and Up next's card keep the whole 280,
 * so they reach 32 px past the picture on each side, evenly.
 */
const SHORT_EDGES = {
  ...CONSOLE_EDGES,
  back: -32,
  oops: [-32, 0],
  upNextCard: -32,
  nextUp: -26,
};
const SHORT_PICTURE = 216;

/**
 * A border this wide as Chromium says it: in whole pixels of the screen, so 3 px is 4 of them at 150 % (2.66667 px) and
 * 3 at 125 % (2.4 px), and 3 px itself at one or two pixels to a pixel (DRASHTI_E2E_DPR).
 */
async function lineOf(win: Page, px: number): Promise<string> {
  const scale = await win.evaluate(() => devicePixelRatio);
  return `${String(Number((Math.floor(px * scale) / scale).toFixed(5)))}px`;
}

/**
 * Back's left edge and Next's right edge, each against the live picture's own (0: in line with it), the next picture's
 * left edge against the picture's (on the line under Back and Next since alpha.28 UI P5, in Pro and Simple Mode), Oops
 * on the LIVE word's line, that line's end at the picture's right edge (Oops, or the ? after it), and the picture's box. a24-lookgap put Depth's picture back at the width and place it has in a flat look (356 x
 * 202 in CI's 380 px live column), 4 px past the row under it on each side (lead 2's lookcheck); the row and Oops's
 * line reach the inner viewport's room back too, so they line up with the picture again, as in a flat look.
 *
 * alpha.29, Pro Mode (ARR-CONSOLE, lead-approved 16 Dec: rewritten to the Console layout, equally strict): LIVE is the
 * Console arrangement's (68105b6ba; ArrangementLive.tsx, 2d2aa5976; no live column in Pro Mode since d10581c36), read
 * from source and as ui-live-nextback.spec.ts reads it (77053ae96):
 * - the picture, the LIVE word's line and Up next's line keep their px-3 (LivePreview.tsx, NextBack.tsx), and
 *   Back · Next · Oops are one row under Up next (BUILD-SPEC §1: "Back, Next and Oops sit under the program in a
 *   `1fr 1.6fr auto` grid"; arrangement-live.css `.arrangement-live-actions`: padding 4px 12px 8px, gap 6px; Depth's
 *   `:has(> show-back)` padding-inline is the same 12 px, look-depth.css). So Back starts at the picture's left edge (0),
 *   Oops, last in the row, ends at its right (0) and its middle is Back's (0: the row's 32 px buttons, arrangement-live
 *   .css), Next ends 6 px before Oops (`next`, the row's gap) and starts 6 px after Back (`backToNext`); Oops's words
 *   are centred in it (its key out of the flow, its padding 6 px each side: arrangement-live.css), as before.
 * - the Audio and Video levels are in the Sound desk under the open tool (the grid's `desk` slot, SoundDesk.tsx), each a
 *   row of its own since alpha.31, Audio's over Video's (sound-desk.css `[data-testid='sound-levels']`): both from the
 *   desk's left edge to its right, 8 px in at each (`levelsRow`), touching where the window is under 860 px tall
 *   (`levelsApart`), and their rails under each other, as long as each other (`levelsLine`, 0 and 0).
 * - the tools are down the rail at the window's right since alpha.30's approved Console (`tools`; the top bar's chips
 *   before): every one of its toolbar's buttons in from the rail's edges by the same at both sides, which no button
 *   leaves, and nothing reaches past the rail's room (`sideways`, 0). LIVE's own slot never reaches past its room either
 *   (`liveSideways`, 0: what alpha.28's live-scroll held for the live column).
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
      // `+ 0`: at 125 and 150 % a difference of -0.00001 px rounds to -0, which is not 0 to toMatchObject.
      a === undefined || b === undefined ? null : Math.round((a - b) * 10) / 10 + 0;
    const middle = (r: DOMRect) => r.top + r.height / 2;
    // Pro Mode: the Sound desk's levels, in the right column's desk slot.
    const desk = pro ? rect('[data-testid="column-right"] [data-arrangement-slot="desk"]') : null;
    const level = (id: string) =>
      pro
        ? rect(`[data-testid="column-right"] [data-arrangement-slot="desk"] [data-testid="${id}"]`)
        : box(id);
    // Pro Mode: the rail's Tools toolbar (in the grid's rail slot, ArrangementTools.tsx `rail`) and its buttons.
    const toolbar = pro
      ? document.querySelector(
          '[data-arrangement-slot="rail"] [data-arrangement-tools="rail"] [role="toolbar"][aria-label="Tools"]',
        )
      : null;
    const chips = toolbar
      ? [...toolbar.querySelectorAll('button')].map((b) => b.getBoundingClientRect())
      : [];
    // The rail itself: the pane the tools stand on is free of its edges (operator/tools/tool-pill.css).
    const bar = toolbar?.closest('.placed-tools')?.getBoundingClientRect();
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
      // Up next's own card against the picture's left edge (Pro Mode).
      upNextCard: pro ? step(box('up-next')?.left, picture?.left) : null,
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
      // (alpha.31): the Sound desk's two rows at every height, from the desk's left edge (Audio's switch) to its right
      // (how loud Video is).
      levelsRow: pro
        ? [
            step(level('sound-mute-audio')?.left, desk?.left),
            step(
              desk?.right,
              rect('[data-arrangement-slot="desk"] [data-testid="sound-level-video"] output')?.right,
            ),
          ]
        : [
            step(
              (box('start-recording') ?? box('stop-recording') ?? box('sound-level-audio'))?.left,
              picture?.left,
            ),
            step(picture?.right, box('sound-mute-video')?.right),
          ],
      levelsApart: pro
        ? step(level('sound-level-video')?.top, level('sound-level-audio')?.bottom)
        : step(level('sound-level-video')?.left, level('sound-mute-audio')?.right),
      // Pro Mode (alpha.31): Audio's rail and Video's under each other in the desk, from end to end.
      levelsLine: pro
        ? (['left', 'right'] as const).map((end) =>
            step(level('sound-level-video-slider')?.[end], level('sound-level-audio-slider')?.[end]),
          )
        : null,
      // Pro Mode: the rail's buttons, the furthest in and out on each side against the rail's own edges: the same number
      // twice on a side only where all ten stand in one line.
      tools: pro
        ? chips.length === 0
          ? null
          : {
              count: chips.length,
              left: [...new Set(chips.map((c) => step(c.left, bar?.left)))],
              right: [...new Set(chips.map((c) => step(bar?.right, c.right)))],
            }
        : (() => {
            const sections = document.querySelectorAll(
              '[data-testid="column-right"] [data-testid="live-rest"] > div > *',
            );
            const tools = sections[sections.length - 1]?.getBoundingClientRect();
            return [step(tools?.left, picture?.left), step(picture?.right, tools?.right)];
          })(),
      // Nothing reaches past the live column's room: it never scrolls sideways (a scrolling LIVE column would). Pro Mode
      // Mode: nothing reaches past the rail's.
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
  // Follow light and dark show the owner's first light and first dark colour (WHITE, BLACK above).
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
    const own = await panelsOf(win, a.id);
    expect(await panelsDrawn(win), `${a.name}: every panel, and what is behind it`).toEqual(own.zones);
    expect(pro, `${a.name}: Pro Mode`).toEqual(depthOf(a, own, await saralLit(win, a)));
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
    expect.soft(await newWaysToDraw(win), `${a.name}: nothing live`).toEqual([]);
    expect(await overCorners(win), `${a.name}: the columns' corners`).toEqual([]);

    // A slide live. alpha.31 (the owner's approved picture, 22 Dec 2026): one clean red frame round the live picture, 3 px
    // in the colour's own red with no blur and no light beside it (before: a 2 px frame, a ring round it and a white
    // line inside), and the live row marked by a bar of that red down its start, no longer tinted.
    const thumbs = win.getByTestId('slide-thumb');
    await expect(thumbs.first()).toBeVisible();
    await thumbs.first().click();
    await expect(thumbs.first()).toHaveAttribute('aria-current', 'true');
    const preview = win.getByTestId('live-preview');
    await expect(preview).toHaveClass(/border-live-edge/u);
    const live = await win.evaluate(() => {
      const preview = document.querySelector('[data-testid="live-preview"]');
      // LIVE's frame line, drawn above the picture by the corners' box since GA28b (warm-up.spec :491): the frame's
      // own 2 px border under the picture paints nothing.
      const line = document.querySelector('[data-testid="live-corners"][data-lit="true"]');
      const row = document.querySelector('[data-testid="slide-thumb"][aria-current="true"]');
      if (!preview || !line || !row) throw new Error('Missing real LIVE picture, frame or row');
      const frame = getComputedStyle(line, '::before');
      const bar = getComputedStyle(row);
      return {
        picture: getComputedStyle(preview).boxShadow,
        frame: [frame.borderTopColor, frame.borderTopWidth, frame.borderTopStyle],
        round: frame.boxShadow,
        row: [bar.boxShadow, bar.backgroundImage, bar.backgroundSize, bar.backgroundRepeat],
      };
    });
    const paint = activePaint(a.id);
    const red = rgb(paint.live);
    expect(live.frame, `${a.name}: one red frame`).toEqual([red, await lineOf(win, 3), 'solid']);
    // Under the frame, wholly behind it, the picture's own line in the same red; nothing else, and no blur.
    expect(live.picture, `${a.name}: the picture's own line`).toBe(`${red} 0px 0px 0px 2px`);
    expect(live.row, `${a.name}: the live row`).toEqual([
      'none',
      `linear-gradient(${red}, ${red})`,
      '4px 100%',
      'no-repeat',
    ]);
    // On the light at its strongest the red is 2 to 1, so there a line of the ground goes round the frame.
    expect(live.round, `${a.name}: round the frame`).toBe(
      own.light ? `${rgb(paint.bg)} 0px 0px 0px 1px` : 'none',
    );
    for (const under of own.light ? [paint.bg, paint.s1] : [paint.s1])
      expect(contrastRatio(paint.live, under), `${a.name}: the frame on ${under}`).toBeGreaterThanOrEqual(3);
    expect.soft(await newWaysToDraw(win), `${a.name}: in a show`).toEqual([]);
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
    // alpha.31, Pro Mode: SHORT_EDGES, the Sound desk's levels a row each at every height.
    await win.setViewportSize({ width: 1024, height: 645 });
    await expect
      .poll(() => liveEdges(win), { message: `${a.name}: the standing Console LIVE at 1024 × 645` })
      .toMatchObject(SHORT_EDGES);
    expect((await liveEdges(win)).picture?.[1], `${a.name}: its picture at 1024 × 645`).toBe(SHORT_PICTURE);
    expect(
      (await liveEdges(win)).levelsApart,
      `${a.name}: Audio's line ends before Video's`,
    ).toBeGreaterThanOrEqual(0);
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
  const black = depthOf(BLACK, await panelsOf(win, BLACK.id), await saralLit(win, BLACK), 'simple');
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
  expect(
    await paintsBehind(win, '[data-testid="column-middle"]'),
    'Simple Mode: the colour’s own ground behind the middle',
  ).toEqual((await panelsOf(win, BLACK.id)).zones.middle);
  expect(await barTrim(win, BLACK.id), 'Simple Mode: its bar under a line of the colour’s metal').toEqual([
    true,
    await lineOf(win, 2),
  ]);
  // The mode's own arrival over (a chosen row's shadow grows into its place).
  await settled(win);
  expect.soft(await newWaysToDraw(win), 'Simple Mode').toEqual([]);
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
    depthOf(BLACK, await panelsOf(win, BLACK.id), await saralLit(win, BLACK)),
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
