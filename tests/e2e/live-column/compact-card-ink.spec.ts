import { expect, test, type Page } from '@playwright/test';
import {
  closeLibrary,
  launchApp,
  openLibrary,
  operatorPage,
  operatorReady,
  type PageGlobals,
} from '../helpers/helpers';
import { chooseView } from '../helpers/seeing/playlist-view';
import { DEFAULT_DARK } from '../helpers/seeing/approved-appearance-axis';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

/* Console retains real English/Gujarati card extracts. Its approved one-line ellipsis replaces the retired
 * G/N three-line overlay; visible glyph ink must still fit vertically and full text remains accessible. */
const ARRANGEMENTS = [['A', 'console']] as const;
const SIZES = [
  { width: 1024, height: 645 },
  { width: 1280, height: 720 },
] as const;
/** Long extracts exercise intentional ellipsis; their full words stay in title and accessible name. */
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

/** Measure real text ranges, retaining the original half-pixel ink and complete-line bounds. */
const cardLines = (win: Page) =>
  win.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>("[data-playlist-layout='grid'] [data-testid='slide-line']")]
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
        // One middle for each row, as it is: rounded, it moved a line that begins on a part of a pixel out of its own box.
        const rows = [...new Map(glyphs.map((g) => [Math.round(g.mid), g.mid])).values()];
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
          whiteSpace: getComputedStyle(line).whiteSpace,
          overflow: getComputedStyle(line).textOverflow,
          title: line.title,
          words: line.textContent,
          accessible: line.closest('[data-testid="slide-thumb"]')?.getAttribute('aria-label'),
          whole: rows.filter(inside).length,
          cut: rows.filter(across).length,
        };
      }),
  );

test('Console cards keep English and Gujarati ink inside one complete extract line', async () => {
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
    expect(
      await win.evaluate((id) => (globalThis as PageGlobals).drashti.appearance.choose(id), DEFAULT_DARK.id),
    ).toEqual({ ok: true });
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
          await chooseView(win.getByTestId('slide-grid'), 'grid');
          const cell = `${letter} ${String(size.width)} × ${String(size.height)} ${lang}`;
          await expect
            .poll(async () => (await cardLines(win)).length, { message: `${cell}: compact card lines` })
            .toBeGreaterThan(0);
          const lines = await cardLines(win);
          expect(lines.length, `${cell}: actual rendered card extracts`).toBeGreaterThan(0);
          for (const [i, line] of lines.entries()) {
            expect(line.rows, `${cell}: one approved extract row`).toBe(1);
            expect(line.whiteSpace).toBe('nowrap');
            expect(line.overflow).toBe('ellipsis');
            expect(line.title).toBe(line.words);
            expect(line.accessible).toContain(line.words);
            if (line.over > 0.5)
              found.push(`${cell} card ${String(i + 1)}: ink ${line.over.toFixed(2)} px past its box`);
            if (line.whole < line.rows || line.cut > 0)
              found.push(
                `${cell} card ${String(i + 1)}: ${String(line.whole)} whole and ${String(line.cut)} cut of ${String(line.rows)} lines`,
              );
          }
        }
      }
    }
    expect(found, 'every Console extract holds its ink, one line whole').toEqual([]);
  } finally {
    await app.close();
  }
});
