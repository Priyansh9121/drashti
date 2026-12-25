import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { PageGlobals } from '../helpers/helpers';
import { helpOn } from '../helpers/help';
import { launchApp, openSection, operatorPage, operatorReady } from '../helpers/helpers';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';
import { arrangementGrid } from '../../../src/renderer/src/operator/layout/arrangement-grid';
import { arrangementColumns } from '../../../src/renderer/src/operator/layout/columns/arrangement-columns';

/*
 * The live column at every width it can have (alpha.22, the owner's report on alpha.21, 24 Nov 2026: "UI Front end
 * issue.", in his live column at its least, Next's word touched its left edge and its key ran past its right). Its
 * splitter dragged from the column's least to its most, a pixel at a time, in Pro and Simple Mode: at each width every
 * button under LIVE and in Audio (opened: the test fails if none of Audio's buttons is measured) holds its contents
 * inside its own padding (its words, icons and key whole), Back, Next and the next picture lie side by side, none over
 * another, Back and Next are the same width, and their keys show on both or on neither. At the column's first width
 * and at its most, the keys show. Only widths are measured, never the column's height. Placeholder content only.
 *
 * alpha.28 UI P5 (Direction A; the owner's "B, picture below", 11 Dec): in Pro and Simple Mode alike Next is 1.8 times
 * as wide as Back, to half a pixel, the next picture on the line under them, and both keys (← and Space) show at every
 * width, the column's least included: stricter than before, when the keys could leave a narrow column together.
 *
 * alpha.29, Pro Mode: Pro opens in the Console arrangement (68105b6ba), whose right column is the arranged grid's LIVE
 * column, LiveColumn (`live-column`, `live-still`) being Simple Mode's alone since d10581c36 (Simple Mode keeps
 * alpha.28's layout: ui29 CHANGES-29.md Layout §9). In that column (design-zones/BUILD-SPEC.md §1 `right`): LIVE's
 * block in its `live` slot (ArrangementLive.tsx `arrangement-live`), with Up next and its picture, then Back, Next and
 * Oops "under the program in a `1fr 1.6fr auto` grid" (BUILD-SPEC.md §1; 2d2aa5976, arrangement-live.css
 * `.arrangement-live-actions`), so Next is 1.6 times as wide as Back there, to the same half pixel; the open tool
 * (Audio here) in its `tool` slot under LIVE (eb8aa9072); and the Sound desk in its `desk` slot, holding the levels'
 * Sound on switches (CHANGES-29.md Layout §6). The tools' buttons, with their running statuses, are the top bar's chips
 * (ToolRail.tsx placement 'topbar'). Its splitter keeps the live column's numbers at 1280 (arrangement-columns.ts,
 * 6883eeb92, 96a5ae10b): least 300 (the column's 1024 width), most 620 (the window less the middle's 400 and the
 * playlists' least 224, up to 620), and its first width, which Enter puts back, 340 (arrangement-grid.ts console
 * [300, 340], held from 1280).
 */

/**
 * Just wide enough for the live column's most (Layout.tsx: 620, with the middle's 400, the playlists' 220 and the two
 * column splitters' 20 px each beside it: 1280 exactly, no pixel to spare).
 */
const WINDOW = { width: 1280, height: 800 } as const;

/** The live column at its least and at its most (Layout.tsx's RIGHT), in a window as wide as WINDOW. */
const LEAST = 300;
const MOST = 620;

/** The live column's first width in this window (Layout.tsx's RIGHT.initial, under 1400 px): Enter puts it back. */
const FIRST_WIDTH = 380;

/** Next's width to Back's (alpha.28 UI P5). */
const RATIO = 1.8;

/** Where a mode keeps what is measured under LIVE, and its live column's numbers. */
interface Places {
  /** The buttons whose contents are measured at each width. */
  buttons: string;
  /** What holds Back, Next and the next picture. */
  live: string;
  /** What holds Audio's body. */
  audio: string;
  /** What holds the tools' buttons, each running one's status on its own. */
  tools: string;
  least: number;
  most: number;
  first: number;
  /** Next's width to Back's. */
  ratio: number;
}

/** Simple Mode: alpha.28's live column (Layout.tsx's RIGHT), as before. */
const SIMPLE: Places = {
  buttons:
    '[data-testid="live-column"] [data-testid="live-still"] button, [data-testid="live-column"] [data-testid="audio-group"] button',
  live: '[data-testid="live-column"]',
  audio: '[data-testid="live-column"]',
  tools: '[data-testid="live-column"]',
  least: LEAST,
  most: MOST,
  first: FIRST_WIDTH,
  ratio: RATIO,
};

/**
 * Pro Mode: the approved Console's right column, LIVE in its live slot, Audio in the tool slot and Sound switches in
 * the desk. Tools occupy the side rail. Next remains1.6 times Back; derive all live bounds/defaults from the shared
 * layout function, including its rail budget, then measure every real width in that range.
 */
const proColumns = arrangementColumns(arrangementGrid('console', WINDOW.width), WINDOW.width);
const proLive = proColumns.dividers.find((divider) => divider.column === 'live');
if (!proLive) throw new Error('Missing approved Console live bounds');
const PRO: Places = {
  buttons:
    '[data-arrangement-slot="live"] [data-testid="arrangement-live"] button, [data-arrangement-slot="desk"] button, [data-arrangement-slot="tool"] [data-testid="audio-group"] button',
  live: '[data-arrangement-slot="live"]',
  audio: '[data-arrangement-slot="tool"]',
  tools: '[data-arrangement-slot="rail"] [data-testid="tool-rail-scroll"]',
  least: proLive.min,
  most: proLive.max,
  first: proLive.defaultValue,
  ratio: 1.6,
};

interface Measured {
  /** What is wrong at this width, in words that stay the same from width to width. */
  faults: string[];
  /** The sizes behind each fault, at this width. */
  sizes: Record<string, string>;
  /** Back's and Next's keys, each shown or not. */
  keys: { back: boolean; next: boolean };
  /** How many buttons of Audio's body were measured (none: Audio folded, or its buttons gone). */
  audio: number;
  /** The test ids of the buttons whose contents were measured (Back's, Next's, Oops'). */
  measured: string[];
}

/**
 * What at this width runs past its own padding, lies over another of Back, Next and the next picture, or where Next is
 * not its mode's ratio times as wide as Back. Each button's contents are its children in the flow (its words, icons and key), each one's
 * box (a text's own box) inside the button's box less its edge and padding, to half a pixel.
 */
const measure = (win: Page, places: Places) =>
  win.evaluate(
    ({ buttons, live, tools, ratio }): Measured => {
      const faults: string[] = [];
      const sizes: Record<string, string> = {};
      let audio = 0;
      const measured: string[] = [];
      const named = (el: Element) =>
        el.getAttribute('data-testid') ??
        el.getAttribute('aria-label') ??
        el.textContent.trim().replace(/\s+/g, ' ').slice(0, 30);
      const shown = (el: Element) => el.getClientRects().length > 0;
      for (const button of document.querySelectorAll(buttons)) {
        if (!(button instanceof HTMLElement) || !shown(button)) continue;
        const box = button.getBoundingClientRect();
        const style = getComputedStyle(button);
        const inLeft = box.left + parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft);
        const inRight = box.right - parseFloat(style.borderRightWidth) - parseFloat(style.paddingRight);
        let left = Infinity;
        let right = -Infinity;
        for (const part of button.childNodes) {
          let rect: DOMRect | null = null;
          if (part instanceof Element) {
            const position = getComputedStyle(part).position;
            if (!shown(part) || position === 'absolute' || position === 'fixed') continue;
            rect = part.getBoundingClientRect();
          } else if (part.nodeType === Node.TEXT_NODE && (part.nodeValue ?? '').trim() !== '') {
            const range = document.createRange();
            range.selectNodeContents(part);
            rect = range.getBoundingClientRect();
          }
          if (!rect || rect.width === 0) continue;
          left = Math.min(left, rect.left);
          right = Math.max(right, rect.right);
        }
        if (left === Infinity) continue;
        // What was measured: Audio's body (its header's toggle, ? and + show folded too), and each button by its test id.
        if (button.closest('[data-testid="audio-group"] [data-testid="music-panel"]')) audio++;
        const id = button.getAttribute('data-testid');
        if (id !== null) measured.push(id);
        if (left < inLeft - 0.5 || right > inRight + 0.5) {
          const fault = `${named(button)}'s contents run past its padding`;
          faults.push(fault);
          sizes[fault] =
            `${(right - left).toFixed(1)} px of contents in ${(inRight - inLeft).toFixed(1)} px inside its padding, ` +
            `the button ${box.width.toFixed(1)} px`;
        }
      }
      // A running tool's status on its button's one line, inside it (alpha.28, ui29 P4c, in place of alpha.27's line of
      // rooms, each a 24 px target: the owner's review of 8 Dec, item 1, a second line was an empty box under the
      // sliders). The button is the target, at its 28 px; the status may never take a second line or run out of it.
      // Where the tools' buttons are: Simple Mode's live column, Pro Mode's top bar (alpha.29).
      for (const mark of document.querySelectorAll<HTMLElement>(`${tools} [data-tool-status]`)) {
        const button = mark.closest('button');
        if (!button) {
          faults.push(`${named(mark)} is in no tool's button`);
          continue;
        }
        const outer = button.getBoundingClientRect();
        const box = mark.getBoundingClientRect();
        if (box.top < outer.top - 0.5 || box.bottom > outer.bottom + 0.5)
          faults.push(`${named(button)}'s status takes a second line`);
        if (box.left < outer.left - 0.5 || box.right > outer.right + 0.5)
          faults.push(`${named(button)}'s status runs out of it`);
        if (outer.height < 24) {
          const fault = "a running tool's button is under 24 px";
          faults.push(fault);
          sizes[fault] = `${outer.height.toFixed(1)} px`;
        }
      }
      // Back, Next and the next picture: side by side, none over another, Back and Next the same width.
      const row = ['show-back', 'show-next', 'next-up']
        .map((id) => document.querySelector(`${live} [data-testid="${id}"]`))
        .filter((el): el is Element => el !== null && shown(el))
        .map((el) => ({ el, box: el.getBoundingClientRect() }));
      row.forEach(({ el, box }, i) => {
        for (const other of row.slice(i + 1)) {
          const across = Math.min(box.right, other.box.right) - Math.max(box.left, other.box.left);
          const down = Math.min(box.bottom, other.box.bottom) - Math.max(box.top, other.box.top);
          if (across > 0.5 && down > 0.5)
            faults.push(`${named(el)} and ${named(other.el)} lie over each other`);
        }
      });
      const [back, next, picture] = row;
      if (!back || !next || !picture) {
        faults.push('Back, Next or the next picture is not shown');
        return { faults, sizes, keys: { back: false, next: false }, audio, measured };
      }
      // Next 1.8 times Back's width (alpha.28 UI P5; Simple Mode), 1.6 times in Pro Mode's arranged LIVE (BUILD-SPEC §1).
      if (Math.abs(next.box.width - ratio * back.box.width) > 0.5) {
        const fault = `Next is not ${String(ratio)} times as wide as Back`;
        faults.push(fault);
        sizes[fault] = `Back ${back.box.width.toFixed(1)} px, Next ${next.box.width.toFixed(1)} px`;
      }
      const keyShown = (button: Element) => {
        const key = button.querySelector('kbd');
        return key !== null && shown(key);
      };
      return { faults, sizes, keys: { back: keyShown(back.el), next: keyShown(next.el) }, audio, measured };
    },
    { buttons: places.buttons, live: places.live, tools: places.tools, ratio: places.ratio },
  );

/** Widths as runs: 336–356, 360. */
function runs(widths: readonly number[]): string {
  const out: string[] = [];
  let i = 0;
  while (i < widths.length) {
    let j = i;
    while (j + 1 < widths.length && widths[j + 1] === (widths[j] ?? 0) + 1) j++;
    const from = widths[i] ?? 0;
    const to = widths[j] ?? 0;
    out.push(from === to ? String(from) : `${String(from)}–${String(to)}`);
    i = j + 1;
  }
  return out.join(', ');
}

/**
 * The live column dragged by its splitter from its least to its most, a pixel at a time, `buttons` measured at each
 * width: every fault with the widths it is seen at and its sizes at the first of them, the widths where Back's or
 * Next's key is not shown (P5: both at every width), and where `required` (test ids) or Audio's buttons were not
 * measured.
 */
async function sweep(
  win: Page,
  places: Places,
  required: readonly string[],
): Promise<{ faults: string[]; keysAt: number[] }> {
  await win.evaluate(() => document.fonts.ready.then(() => undefined));
  const splitter = win.getByRole('separator', { name: 'Resize the live column', exact: true });
  // The columns are laid out for the page's width already: sizeOperatorWindow waits for that (alpha.28; CI's Mac can
  // bring the window's resize event to the columns late).
  await expect(splitter, 'the live column can be widened to its most').toHaveAttribute(
    'aria-valuemax',
    String(places.most),
  );
  await expect(splitter).toHaveAttribute('aria-valuemin', String(places.least));
  await splitter.focus();
  await splitter.press('Home');
  await expect(splitter).toHaveAttribute('aria-valuenow', String(places.least));
  const box = await splitter.boundingBox();
  if (!box) throw new Error('the live column’s splitter is not on the screen');
  const x = Math.round(box.x + box.width / 2);
  const y = Math.round(box.y + box.height / 2);
  const seen = new Map<string, { widths: number[]; sizes: string }>();
  const keysAt: number[] = [];
  const noBackKey: number[] = [];
  const noNextKey: number[] = [];
  const noAudio: number[] = [];
  const unmeasured = new Map<string, number[]>();
  await win.mouse.move(x, y);
  await win.mouse.down();
  for (let width = places.least; width <= places.most; width++) {
    // Leftwards widens the live column, a pixel at a time.
    await win.mouse.move(x - (width - places.least), y);
    await expect(splitter).toHaveAttribute('aria-valuenow', String(width));
    const at = await measure(win, places);
    for (const fault of at.faults) {
      const known = seen.get(fault);
      if (known) known.widths.push(width);
      else seen.set(fault, { widths: [width], sizes: at.sizes[fault] ?? '' });
    }
    if (at.keys.back && at.keys.next) keysAt.push(width);
    // Both keys at every width (P5): Back keeps its ← at the column's least, as Next its Space.
    if (!at.keys.back) noBackKey.push(width);
    if (!at.keys.next) noNextKey.push(width);
    // Audio open, and its buttons among those measured, at every width: a folded Audio would pass unmeasured.
    if (at.audio === 0) noAudio.push(width);
    // Back's and Next's own contents (the owner's fault) measured at every width, whatever holds them.
    for (const id of required)
      if (!at.measured.includes(id)) unmeasured.set(id, [...(unmeasured.get(id) ?? []), width]);
  }
  await win.mouse.up();
  const faults = [...seen].map(
    ([fault, { widths, sizes }]) =>
      `${fault} with the live column at ${runs(widths)} px${sizes ? ` (at ${String(widths[0])}: ${sizes})` : ''}`,
  );
  if (noBackKey.length > 0) faults.push(`Back's key is not shown at ${runs(noBackKey)} px`);
  if (noNextKey.length > 0) faults.push(`Next's key is not shown at ${runs(noNextKey)} px`);
  if (noAudio.length > 0) faults.push(`none of Audio's buttons was measured at ${runs(noAudio)} px`);
  for (const [id, widths] of unmeasured)
    faults.push(`${id}'s contents were not measured at ${runs(widths)} px`);
  return { faults, keysAt };
}

/** Back's and Next's keys at the live column's first width and at its most. */
async function keysAtFirstAndMost(win: Page, places: Places): Promise<void> {
  const splitter = win.getByRole('separator', { name: 'Resize the live column', exact: true });
  for (const [key, width] of [
    ['Enter', String(places.first)],
    ['End', String(places.most)],
  ] as const) {
    await splitter.focus();
    await splitter.press(key);
    await expect(splitter).toHaveAttribute('aria-valuenow', width);
    for (const id of ['show-back', 'show-next'])
      await expect(
        win.locator(places.live).getByTestId(id).locator('kbd'),
        `${id}'s key with the live column at ${width} px`,
      ).toBeVisible();
  }
}

test('Pro Mode: at every width of the live column, Back, Next, the next picture, Oops, the Sound on switches and Audio’s buttons each hold their contents inside their padding, Next 1.6 times as wide as Back and side by side, and both keys shown at every width', async () => {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  await helpOn(win);
  await sizeOperatorWindow(app, win, WINDOW);
  // Oops beside Back and Next in LIVE's own slot (alpha.29: BUILD-SPEC.md §1, "Back, Next and Oops sit under the
  // program"; ArrangementTransport.tsx `live-transport`).
  await expect(win.locator(PRO.live).getByTestId('live-transport').getByTestId('show-oops')).toBeVisible();
  // Audio, a tool folded at each start (alpha.22), opened to measure its buttons: in the open tool's place under LIVE.
  await openSection(win, 'audio');
  await expect(win.locator(PRO.audio).getByTestId('music-empty').getByRole('button')).toHaveCount(3);
  const { faults, keysAt } = await sweep(win, PRO, ['show-back', 'show-next', 'show-oops']);
  expect(faults, 'what runs past its padding or lies over another, and where').toEqual([]);
  expect(keysAt.length, 'Back’s and Next’s keys show somewhere').toBeGreaterThan(0);
  await keysAtFirstAndMost(win, PRO);
  await app.close();
});

test('Simple Mode: at every width of the live column, Back, Next, the next picture, Record, the Sound on switches and Audio’s buttons each hold their contents inside their padding, Next 1.8 times as wide as Back and side by side, and both keys shown at every width', async () => {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  await helpOn(win);
  await sizeOperatorWindow(app, win, WINDOW);
  await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
  await expect(win.getByTestId('simple-mode')).toBeVisible();
  await expect(win.getByTestId('live-column').getByTestId('show-next')).toBeVisible();
  // Simple Mode's Audio opens as before; opened here in case it was left folded.
  await openSection(win, 'audio');
  await expect(win.getByTestId('live-column').getByTestId('music-empty').getByRole('button')).toHaveCount(3);
  const { faults, keysAt } = await sweep(win, SIMPLE, ['show-back', 'show-next']);
  expect(faults, 'what runs past its padding or lies over another, and where').toEqual([]);
  expect(keysAt.length, 'Back’s and Next’s keys show somewhere').toBeGreaterThan(0);
  await keysAtFirstAndMost(win, SIMPLE);
  await app.close();
});
