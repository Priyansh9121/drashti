import { expect, test } from '@playwright/test';
import type { Locator } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PLAY_WORDS } from '../../../src/renderer/src/music/play-words';
import type { PageGlobals } from '../helpers/helpers';
import { importAndGetIds, launchApp, openSection, operatorPage, operatorReady } from '../helpers/helpers';
import { makeTestTone } from '../helpers/shows/test-media';

/*
 * Play's and Pause's words in Audio's row "Play the music" (music/play-words.ts, Session 51), measured where they are
 * drawn (alpha.27 U5: the rail review's N5 and N7). Each word's room is worked out from the row's parts as
 * ui/buttons/Button.tsx sizes them and from the font's advances (tests/rules/look/lists-and-live/music-play-row.test.ts), and skips.spec.ts proves
 * one window, 1024 × 645. Here the row is drawn at each word's room and a pixel under it. At its room the words show,
 * the row is on one line, its parts need no more than the room and only a step less, and the button has the lg sizes
 * that sum counts. A pixel under, the words are for screen readers only and the button is a 40 px square, the row
 * still on one line. A button with more padding or border, a wider part or gap, or another font, and a room no longer
 * holds its row, or holds it well over, and this fails.
 */

/** Audio's row "Play the music" drawn at a width: its parts, the words and the button. */
interface Drawn {
  /** Each of the row's parts: its width and its middle from the top, px. */
  parts: { width: number; middle: number }[];
  /** The row's parts side by side with its gaps, px: the room they need (loop and shuffle's ml-auto aside). */
  need: number;
  scrollWidth: number;
  clientWidth: number;
  /** The words' own width: 1 px while they are for screen readers only (play-words.ts, wordsHidden). */
  words: number;
  button: {
    width: number;
    height: number;
    padding: string;
    border: string;
    gap: string;
    font: string;
    icon: number;
  };
}

const drawnAt = (row: Locator, word: 'Pause' | 'Play', width: number): Promise<Drawn> =>
  row.evaluate(
    (el, { word, width }) => {
      el.style.width = `${String(width)}px`;
      const parts = [...el.children].map((part) => {
        const box = part.getBoundingClientRect();
        return { width: box.width, middle: box.top + box.height / 2 };
      });
      const gap = parseFloat(getComputedStyle(el).columnGap);
      const button = el.querySelector<HTMLElement>(`[data-testid="music-${word.toLowerCase()}"]`);
      const words = [...(button?.querySelectorAll<HTMLElement>('span') ?? [])].find(
        (s) => s.textContent === word,
      );
      if (!button || !words) throw new Error(`no ${word} button with its words`);
      const style = getComputedStyle(button);
      const box = button.getBoundingClientRect();
      return {
        parts,
        need: parts.reduce((sum, part) => sum + part.width, 0) + gap * (parts.length - 1),
        scrollWidth: el.scrollWidth,
        clientWidth: el.clientWidth,
        words: words.offsetWidth,
        button: {
          width: box.width,
          height: box.height,
          padding: `${style.paddingLeft} ${style.paddingRight}`,
          border: `${style.borderLeftWidth} ${style.borderRightWidth}`,
          gap: style.columnGap,
          font: `${style.fontWeight} ${style.fontSize}`,
          icon: button.querySelector('svg')?.getBoundingClientRect().width ?? 0,
        },
      };
    },
    { word, width },
  );

/** Every part of the row on one line: each part's middle level with the first's. */
const oneLine = (drawn: Drawn) =>
  drawn.parts.every((part) => Math.abs(part.middle - (drawn.parts[0]?.middle ?? 0)) < 2);

test('Play’s and Pause’s words show at their room and are hidden a pixel under it, the row on one line either way (U5)', async () => {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-play-words-'));
  const [one = '', two = ''] = await importAndGetIds(win, [
    makeTestTone(join(dir, 'Placeholder words one.wav'), { seconds: 20, hz: 330 }),
    makeTestTone(join(dir, 'Placeholder words two.wav'), { seconds: 12, hz: 550 }),
  ]);
  const listId = await win.evaluate(
    async ({ one, two }) => {
      const d = (globalThis as PageGlobals).drashti;
      const list = await d.music.create('Placeholder words');
      if (!list.ok || !list.id) throw new Error('not made');
      await d.music.addTracks(list.id, [one, two], null);
      return list.id;
    },
    { one, two },
  );
  await win.evaluate((id) => (globalThis as PageGlobals).drashti.music.play(id, 0), listId);
  await openSection(win, 'audio');
  const row = win.getByTestId('music-panel').getByRole('group', { name: 'Play the music' });
  // The window's font, its medium face with these words, there before anything is measured.
  const faces = await win.evaluate(
    async () => (await document.fonts.load('500 16px "Noto Sans"', 'Pause Play')).length,
  );
  expect(faces, 'Noto Sans Medium loaded').toBeGreaterThan(0);
  // A room is in rem, which a width query reads from the root's font size.
  const rem = await win.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
  for (const word of ['Pause', 'Play'] as const) {
    if (word === 'Play') {
      // Paused: Play in Pause's place, with the track's skips still beside it.
      await row.evaluate((el) => {
        el.style.width = '';
      });
      await row.getByTestId('music-pause').click();
    }
    await expect(row.getByTestId(`music-${word.toLowerCase()}`)).toBeVisible();
    // The skips as the row's sum counts them, pressable once the track's length is known.
    for (const name of ['Back 15 s', 'Forward 15 s'])
      await expect(row.getByRole('button', { name })).toBeEnabled({ timeout: 15_000 });
    const room = parseFloat(PLAY_WORDS[word].room) * rem;

    const at = await drawnAt(row, word, room);
    const said = `${word}, the row ${String(room)} px wide (its room): ${JSON.stringify(at)}`;
    expect(at.parts, said).toHaveLength(5);
    expect(at.words, `${said}: the words show`).toBeGreaterThan(1);
    expect(oneLine(at), `${said}: one line`).toBe(true);
    expect(at.scrollWidth, said).toBeLessThanOrEqual(at.clientWidth);
    // Its room holds the row with its words, and only a step over it (as music-play-row.test.ts works it out).
    expect(at.need, `${said}: the room the row needs`).toBeLessThanOrEqual(room);
    expect(room - at.need, `${said}: the room over what it needs`).toBeLessThan(4);
    // ui/buttons/Button.tsx's lg sizes, which that sum counts: 40 px tall, px-4, a 1 px border, gap-2, an 18 px icon, and
    // the words medium at 16 px.
    expect(at.button, said).toMatchObject({
      height: 40,
      padding: '16px 16px',
      border: '1px 1px',
      gap: '8px',
      font: '500 16px',
      icon: 18,
    });

    const under = await drawnAt(row, word, room - 1);
    const saidUnder = `${word}, the row ${String(room - 1)} px wide (a pixel under its room): ${JSON.stringify(under)}`;
    expect(under.words, `${saidUnder}: the words for screen readers only`).toBeLessThanOrEqual(1);
    expect(oneLine(under), `${saidUnder}: one line`).toBe(true);
    expect(under.scrollWidth, saidUnder).toBeLessThanOrEqual(under.clientWidth);
    expect(under.button, saidUnder).toMatchObject({ width: 40, height: 40, padding: '0px 0px', icon: 18 });
  }
  await app.close();
});
