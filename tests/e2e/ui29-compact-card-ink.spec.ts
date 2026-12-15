import { expect, test, type Page } from '@playwright/test';
import {
  closeLibrary,
  launchApp,
  openLibrary,
  operatorPage,
  operatorReady,
  type PageGlobals,
} from './helpers';
import { sizeOperatorWindow } from './window-size';

/*
 * D025 (A29-OPEN-ITEMS-SWEEP; SC-BASICS-REPORT.md "Open issues" 4): in G (Big LIVE) and N (Video watch) a compact card's
 * words lie over its picture, clamped to three 13 px lines (arrangement-playlists.css). Their 11 px type's glyph box is
 * 15 px tall, so each line's ink stood 1 px over the line box at its top and its foot, and the first line's top and the
 * last line's foot lay 1 px outside the box that clips the words (128 lines in the BASICS probe, point 4 review). No
 * visible cut, but the box must hold the ink: every card line's glyphs inside its own padding box, and three lines
 * still shown whole, in English and in Gujarati (whose marks above and below the line reach furthest), at CI's
 * window and at 1280 × 720, as the BASICS probe measured.
 */

const ARRANGEMENTS = [
  ['G', 'big-live'],
  ['N', 'video-watch'],
] as const;
const SIZES = [
  { width: 1024, height: 645 },
  { width: 1280, height: 720 },
] as const;
/** Long enough that every card's words wrap to the three lines the card clamps them to. */
const DECKS = {
  en: {
    title: 'Card ink · long verses',
    line: 'Shriji, your grace surrounds us every single morning where seva fills the mandir with a quiet joy',
  },
  gu: {
    title: 'કાર્ડ શાહી · લાંબા પદ',
    line: 'શ્રીજી, તમારી કૃપા દરેક સવારે અમને ઘેરી લે છે જ્યાં સેવા મંદિરને શાંત આનંદથી ભરી દે છે',
  },
} as const;

const words = (line: string) =>
  Array.from({ length: 8 }, (_, i) => `${String(i + 1)}. ${line}\n${line}`).join('\n\n');

async function openDeck(win: Page, title: string) {
  const library = await openLibrary(win);
  await library.getByTestId('presentation-row').filter({ hasText: title }).click();
  await closeLibrary(win);
}

/**
 * Each compact card line: how far the glyphs of its shown lines reach past its own padding box, how many of its line
 * boxes it shows whole, how many it cuts across, and how many its words make before the clamp (lines past the third
 * lie wholly under the box, hidden by it, and are not counted as ink).
 */
const cardLines = (win: Page) =>
  win.evaluate(() =>
    [
      ...document.querySelectorAll<HTMLElement>(
        "[data-playlist-filmstrip='compact'] [data-testid='slide-line']",
      ),
    ]
      .filter((line) => line.getClientRects().length > 0)
      .map((line) => {
        const box = line.getBoundingClientRect();
        const top = box.top + line.clientTop;
        const bottom = top + line.clientHeight;
        const lineHeight = parseFloat(getComputedStyle(line).lineHeight);
        const range = document.createRange();
        range.selectNodeContents(line);
        const glyphs = [...range.getClientRects()]
          .filter((r) => r.width > 0.5)
          .map((r) => ({ t: r.top, b: r.bottom, mid: (r.top + r.bottom) / 2 }));
        const rows = [...new Set(glyphs.map((g) => Math.round(g.mid)))];
        const lineBox = (mid: number) => ({ t: mid - lineHeight / 2, b: mid + lineHeight / 2 });
        const inside = (mid: number) => {
          const l = lineBox(mid);
          return l.t >= top - 0.5 && l.b <= bottom + 0.5;
        };
        const across = (mid: number) => {
          const l = lineBox(mid);
          return (l.t < top - 0.5 && l.b > top + 0.5) || (l.t < bottom - 0.5 && l.b > bottom + 0.5);
        };
        const shown = glyphs.filter((g) => inside(g.mid));
        return {
          over: Math.max(0, ...shown.map((g) => Math.max(top - g.t, g.b - bottom))),
          rows: rows.length,
          whole: rows.filter(inside).length,
          cut: rows.filter(across).length,
        };
      }),
  );

test('G and N: a compact card’s words keep their ink inside the card line’s own box, three lines whole', async () => {
  test.setTimeout(240_000);
  const { app } = await launchApp({ DRASHTI_TEST_MOTION_AT_START: 'off' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    for (const deck of Object.values(DECKS)) {
      const made = await win.evaluate(
        async ([title, text]) => (globalThis as PageGlobals).drashti.library.newFromWords(title, text),
        [deck.title, words(deck.line)] as const,
      );
      expect(made.ok, `deck ${deck.title} made`).toBe(true);
    }
    const found: string[] = [];
    for (const [lang, deck] of Object.entries(DECKS)) {
      await openDeck(win, deck.title);
      for (const size of SIZES) {
        await sizeOperatorWindow(app, win, size);
        for (const [letter, id] of ARRANGEMENTS) {
          expect(
            await win.evaluate(
              (choice) => (globalThis as PageGlobals).drashti.appearance.choose(choice),
              `arrangement:${id}`,
            ),
          ).toEqual({ ok: true });
          await expect(win.getByTestId('arrangement-grid')).toHaveAttribute('data-arrangement', id);
          if ((await win.getByTestId('slide-thumb').count()) === 0) await openDeck(win, deck.title);
          const cell = `${letter} ${String(size.width)} × ${String(size.height)} ${lang}`;
          await expect
            .poll(async () => (await cardLines(win)).length, { message: `${cell}: compact card lines` })
            .toBeGreaterThan(0);
          const lines = await cardLines(win);
          expect(
            lines.filter((line) => line.rows >= 3).length,
            `${cell}: the cards' words wrap to three lines`,
          ).toBeGreaterThan(0);
          for (const [i, line] of lines.entries()) {
            if (line.over > 0.5)
              found.push(`${cell} card ${String(i + 1)}: ink ${line.over.toFixed(2)} px past its box`);
            if (line.whole < Math.min(line.rows, 3) || line.cut > 0)
              found.push(
                `${cell} card ${String(i + 1)}: ${String(line.whole)} whole and ${String(line.cut)} cut of ${String(line.rows)} lines`,
              );
          }
        }
      }
    }
    expect(found, 'every compact card line holds its ink, three lines whole').toEqual([]);
  } finally {
    await app.close();
  }
});
