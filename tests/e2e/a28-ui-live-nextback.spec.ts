import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { launchApp, operatorPage, operatorReady, type PageGlobals } from './helpers';
import { sizeOperatorWindow } from './window-size';

/*
 * Back | Next, Up next under them, Oops beside LIVE (alpha.28 UI P5, Direction A; the owner's "B, picture below", 11
 * Dec). Next is 1.8 times as wide as Back; the next picture leaves the row for the line under it, in Pro Mode as Up
 * next's line (picture, "Up next · …", the live zoom's buttons and the ?) and in Simple Mode as its words line; Oops
 * moves to the LIVE word's line. The lead's condition: the LIVE block keeps its height at every size, so the numbers
 * the under-700 px work (P4e) measured hold. Pinned here part by part, each as it was until alpha.28:
 *
 * - the LIVE word's line, 24 px (h-6; Oops there is 24 high, as the ? beside it);
 * - Back and Next's row, 48 px (its 8 px over and the 40 px buttons; the next picture was 31.5 px high inside it);
 * - Pro Mode: the line under it, 34 px, as Oops's line was (its 6 px over and Oops's 28 px);
 * - Simple Mode: the words line under it, 26 px for a line of words, as it was (6 px over, 20 px lines; the 26 px
 *   picture beside the first line);
 * - each straight under the one before, nothing between.
 *
 * At the owner's MacBook size, at 1400 px wide (LIVE 420 from there, P3b), at 1008 × 681 and at CI's 1024 × 645, both
 * under 700 px tall. Placeholder content only.
 */

const SIZES = [
  { width: 1512, height: 982 },
  { width: 1400, height: 900 },
  { width: 1008, height: 681 },
  { width: 1024, height: 645 },
] as const;

const NOTHING_NEXT = 'Nothing next · Choose a row';

/** The LIVE block's lines and parts, in the live column, to the tenth of a pixel. */
const block = (win: Page) =>
  win.evaluate(() => {
    const column = document.querySelector('[data-testid="live-column"]');
    const box = (selector: string) => column?.querySelector(selector)?.getBoundingClientRect() ?? null;
    const tenth = (n: number) => Math.round(n * 10) / 10;
    const head = column?.querySelector('#live-preview-title')?.parentElement?.getBoundingClientRect() ?? null;
    const row = box('[role="group"][aria-label="Next and Back"]');
    const line = box('[data-testid="up-next"]') ?? box('[data-testid="next-line"]');
    const back = box('[data-testid="show-back"]');
    const next = box('[data-testid="show-next"]');
    const picture = box('[data-testid="next-up"]');
    const oops = box('[data-testid="show-oops"]');
    if (!head || !row || !line || !back || !next || !picture) return null;
    return {
      head: tenth(head.height),
      row: tenth(row.height),
      line: tenth(line.height),
      under: tenth(line.top - row.bottom),
      picture: tenth(picture.height),
      // Next's width against 1.8 times Back's, to half a pixel.
      ratio: Math.abs(next.width - 1.8 * back.width) <= 0.5,
      // The next picture first on the line, from Back's left edge.
      pictureAtBack: Math.abs(picture.left - back.left) <= 0.5,
      // Oops on the LIVE word's line, inside it (Pro Mode's; Simple Mode has none).
      oopsInHead: oops ? oops.top >= head.top - 0.5 && oops.bottom <= head.bottom + 0.5 : null,
    };
  });

/** What the line under Back and Next says, in its seen words. */
const says = (win: Page, pro: boolean) =>
  win
    .getByTestId('live-column')
    .getByTestId(pro ? 'up-next-words' : 'next-caption')
    .evaluate((el) => el.textContent.replace(/\s+/gu, ' ').trim());

const goLive = (win: Page, last: boolean) =>
  win.evaluate(async (last) => {
    const d = (globalThis as PageGlobals).drashti;
    const [p] = await d.library.listPresentations();
    const slideIndex = last ? (p?.slideCount ?? 1) - 1 : 0;
    await d.engine.dispatch({ type: 'goLive', presentationId: p?.id ?? '', slideIndex });
  }, last);

for (const mode of ['pro', 'simple'] as const) {
  test(`${mode === 'pro' ? 'Pro' : 'Simple'} Mode: Back | Next, the next picture under them, Oops beside LIVE, the LIVE block's lines as high as before at every size`, async () => {
    const { app } = await launchApp();
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      const pro = mode === 'pro';
      if (!pro) {
        await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
        await expect(win.getByTestId('simple-mode')).toBeVisible();
      }
      const expected = {
        head: 24,
        row: 48,
        line: pro ? 34 : 26,
        under: 0,
        picture: 26,
        ratio: true,
        pictureAtBack: true,
        oopsInHead: pro ? true : null,
      };
      for (const size of SIZES) {
        const where = `${String(size.width)} × ${String(size.height)}`;
        await sizeOperatorWindow(app, win, size);
        // Something up with a slide after it: Up next names it.
        await goLive(win, false);
        await expect
          .poll(() => says(win, pro), { message: `${where}: what is next, named` })
          .toMatch(pro ? /^Up next \S.*slide 2/u : /slide 2/u);
        await expect.poll(() => block(win), { message: `${where}: with a slide next` }).toEqual(expected);
        // The last slide up, nothing after it: it says what to do, and nothing moves.
        await goLive(win, true);
        await expect
          .poll(() => says(win, pro), { message: `${where}: nothing next` })
          .toBe(pro ? `Up next ${NOTHING_NEXT}` : NOTHING_NEXT);
        await expect.poll(() => block(win), { message: `${where}: nothing next` }).toEqual(expected);
      }
    } finally {
      await app.close();
    }
  });
}

/*
 * Simple Mode's words beside the picture never make the line taller (Codex's UI review of 11 Dec, P2): words that fit
 * one line at the line's whole width (before P5) but not beside the 26 px picture and its gap kept the line at one line,
 * 26 px. The words are measured in the window's own font, so the case is real on any system.
 */
test("Simple Mode: words that fit the line's whole width but not beside the picture keep it one line high", async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
    await expect(win.getByTestId('simple-mode')).toBeVisible();
    await sizeOperatorWindow(app, win, { width: 1024, height: 645 });
    await goLive(win, false);
    const line = win.getByTestId('live-column').getByTestId('next-line');
    await expect(line).toContainText('slide 2');
    // A name whose caption ("<name>, slide 2") is wider than the room beside the picture, and narrower than the line.
    const name = await line.evaluate((el) => {
      const style = getComputedStyle(el);
      const whole = el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      const picture = el.querySelector('[data-testid="next-up"]')?.getBoundingClientRect().width ?? 0;
      const beside = whole - picture - 8;
      const probe = document.createElement('span');
      probe.style.cssText = 'position:absolute;visibility:hidden;white-space:nowrap';
      el.append(probe);
      const width = (text: string) => {
        probe.textContent = `${text}, slide 2`;
        return probe.getBoundingClientRect().width;
      };
      let text = 'Placeholder';
      for (const word of 'Evening Kirtan Morning Sabha Reading Bhajan Katha Aarti Prarthana Dhun Utsav'.split(
        ' ',
      )) {
        const next = `${text} ${word}`;
        if (width(next) > whole - 4) break;
        text = next;
      }
      // Letters one at a time until the words pass the room beside the picture, still short of the whole line.
      while (width(text) <= beside + 4) text = `${text}a`;
      const fits = width(text) < whole - 2;
      probe.remove();
      return fits ? text : '';
    });
    expect(name, 'a name between the two widths').not.toBe('');
    const id = await win.evaluate(
      async () =>
        (await (globalThis as PageGlobals).drashti.engine.snapshot()).state.live.presentationId ?? '',
    );
    // Simple Mode refuses a rename (main's Simple Mode guard): renamed in Pro Mode, then back.
    await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('pro'));
    await expect(win.getByTestId('simple-mode')).toHaveCount(0);
    const renamed = await win.evaluate(
      ({ id, name }) => (globalThis as PageGlobals).drashti.library.renamePresentation(id, name),
      { id, name },
    );
    expect(renamed, 'the live presentation renamed').toMatchObject({ ok: true });
    await expect
      .poll(() =>
        win.evaluate(async () =>
          (await (globalThis as PageGlobals).drashti.library.listPresentations()).map((p) => p.name),
        ),
      )
      .toContain(name);
    await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
    await expect(win.getByTestId('simple-mode')).toBeVisible();
    // Put up again (its first slide), so what is next is worked out afresh with the new name.
    await win.evaluate(
      (id) =>
        (globalThis as PageGlobals).drashti.engine.dispatch({
          type: 'goLive',
          presentationId: id,
          slideIndex: 0,
        }),
      id,
    );
    await expect(line.getByTestId('next-caption')).toContainText(name);
    await expect
      .poll(async () => (await block(win))?.line, { message: 'the words line, one line high' })
      .toBe(26);
    // The seen words' own box keeps to the line (what is clipped takes no room: missing-sound-file's music strip).
    const kept = await line.evaluate((el) => {
      const words = el.querySelector('[data-testid="next-caption"]')?.getBoundingClientRect();
      const box = el.getBoundingClientRect();
      return words ? words.top >= box.top - 0.5 && words.bottom <= box.bottom + 0.5 : false;
    });
    expect(kept, 'the words inside the line').toBe(true);
    // All of the words are still said: the picture's name, and its title on hover.
    await expect(line.getByTestId('next-up')).toHaveAttribute('aria-label', `Next up: ${name}, slide 2`);
  } finally {
    await app.close();
  }
});
