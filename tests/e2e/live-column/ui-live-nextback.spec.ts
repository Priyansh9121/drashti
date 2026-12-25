import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { launchApp, operatorPage, operatorReady, type PageGlobals } from '../helpers/helpers';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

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
 *
 * alpha.29, Pro Mode: the Console arrangement's LIVE (68105b6ba, d10581c36: no live column in Pro Mode since; its LIVE
 * is ArrangementLive's `arrangement-live`, 2d2aa5976). BUILD-SPEC.md §1: "LIVE: program, Up next, LIVE's warning
 * lines, Back · Next · Oops", "Back, Next and Oops sit under the program in a `1fr 1.6fr auto` grid", the warning
 * lines "between Up next and Back · Next · Oops". So, pinned part by part as the arrangement draws them
 * (arrangement-live.css, 2d2aa5976):
 *
 * - the LIVE word's line, 24 px, as before (LivePreview's h-6), Oops no longer on it;
 * - Up next's line under the picture: its 6 px over and the 26 px next picture, 32 px (`height: auto`, its least 30);
 * - straight under it (no warning lines up), Back · Next · Oops's row, 44 px: its 6 px over, the 30 px buttons (the
 *   approved mock's `.tb`, design-zones/mock.src.html:125) and its 8 px under; Next 1.6 times as wide as Back, Oops
 *   last in the row;
 * - the next picture first on Up next's line, from Back's left edge (both 12 px in), as before.
 *
 * The same at every size and whatever is next.
 *
 * alpha.31 (styles/look.css, "Up next": the picture of what comes, large enough to read; the owner's "i like the
 * designs", 23 Dec): the next picture and its line grow with the window's height, and nothing else in the block does.
 * Pro Mode's picture is 56 px on a 68 px line from 820 px tall, 40.5 on 52.5 under that and 31.5 on 40 under 700 (16
 * px go to the open tool there), 6 px in from its card's edge; Simple Mode's is 40.5 on 48 from 820 px tall, 26 on 26
 * under that, as before.
 */

const SIZES = [
  { width: 1512, height: 982 },
  { width: 1400, height: 900 },
  { width: 1280, height: 720 },
  { width: 1008, height: 681 },
  { width: 1024, height: 645 },
] as const;

/** The next picture's height and its line's, in a window this tall (alpha.31's "Up next", above). */
const upNext = (pro: boolean, height: number) =>
  height >= 820
    ? pro
      ? { picture: 56, line: 68 }
      : { picture: 40.5, line: 48 }
    : pro
      ? height >= 700
        ? { picture: 40.5, line: 52.5 }
        : { picture: 31.5, line: 40 }
      : { picture: 26, line: 26 };

const NOTHING_NEXT = 'Nothing next · Choose a row';

/** Where each Mode's LIVE block is: Simple Mode's live column, Pro Mode's Console arrangement's LIVE (alpha.29). */
const LIVE_BLOCK = { pro: 'arrangement-live', simple: 'live-column' } as const;

/**
 * The LIVE block's lines and parts, to the tenth of a pixel. Simple Mode's in its live column: its words line under
 * Back and Next, Next 1.8 times Back. Pro Mode's in the arrangement's LIVE: Up next's line over Back · Next · Oops's
 * row (`under` from Up next's foot to the row's top), Next 1.6 times Back, Oops in the row after Next (BUILD-SPEC §1).
 */
const block = (win: Page, pro = false) => {
  const at = { id: pro ? LIVE_BLOCK.pro : LIVE_BLOCK.simple, pro };
  return win.evaluate(({ id, pro }) => {
    const column = document.querySelector(`[data-testid="${id}"]`);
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
      under: tenth(pro ? row.top - line.bottom : line.top - row.bottom),
      picture: tenth(picture.height),
      // Next's width against 1.6 (Pro Mode) or 1.8 (Simple Mode) times Back's, to half a pixel.
      ratio: Math.abs(next.width - (pro ? 1.6 : 1.8) * back.width) <= 0.5,
      // The next picture first on the line, from Back's left edge (Pro Mode: its card is, the picture 6 px in).
      pictureAtBack:
        Math.abs((pro ? line.left : picture.left) - back.left) <= 0.5 &&
        (!pro || Math.abs(picture.left - line.left - 6) <= 0.5),
      // Oops on the LIVE word's line, inside it (alpha.28's Pro Mode; Simple Mode has none).
      oopsInHead: oops ? oops.top >= head.top - 0.5 && oops.bottom <= head.bottom + 0.5 : null,
      // Oops in Back · Next · Oops's row, inside it, after Next (alpha.29's Pro Mode).
      oopsInRow: oops
        ? oops.top >= row.top - 0.5 && oops.bottom <= row.bottom + 0.5 && oops.left >= next.right - 0.5
        : null,
    };
  }, at);
};

/** What the line by Back and Next says, in its seen words. */
const says = (win: Page, pro: boolean) =>
  win
    .getByTestId(pro ? LIVE_BLOCK.pro : LIVE_BLOCK.simple)
    .getByTestId(pro ? 'up-next-words' : 'next-caption')
    .evaluate((el) => el.textContent.replace(/\s+/gu, ' ').trim());

const goLive = (win: Page, last: boolean) =>
  win.evaluate(async (last) => {
    const d = (globalThis as PageGlobals).drashti;
    const [p] = await d.library.listPresentations();
    const slideIndex = last ? (p?.slideCount ?? 1) - 1 : 0;
    await d.engine.dispatch({ type: 'goLive', presentationId: p?.id ?? '', slideIndex });
  }, last);

/** Each Mode's claim (Pro Mode's in the Console arrangement since alpha.29: BUILD-SPEC.md §1). */
const TITLES = {
  pro: "Pro Mode: Up next under LIVE, Back | Next | Oops under it, the LIVE block's lines at the arrangement's heights at every size",
  simple:
    "Simple Mode: Back | Next, the next picture under them, Oops beside LIVE, the LIVE block's lines as high as before at every size",
} as const;

for (const mode of ['pro', 'simple'] as const) {
  test(TITLES[mode], async () => {
    const { app } = await launchApp();
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      const pro = mode === 'pro';
      if (!pro) {
        await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
        await expect(win.getByTestId('simple-mode')).toBeVisible();
      }
      for (const size of SIZES) {
        // Owner's room matrix:8px compact gaps,10px in the larger window,38px show controls.
        const gap = size.width < 1200 || size.height < 780 ? 8 : 10;
        const expected = {
          head: 24,
          row: pro ? 2 * gap + 42 : gap + 38,
          ...upNext(pro, size.height),
          under: pro ? 0 : 10,
          ratio: true,
          pictureAtBack: true,
          oopsInHead: pro ? false : null,
          oopsInRow: pro ? true : null,
        };
        const where = `${String(size.width)} × ${String(size.height)}`;
        await sizeOperatorWindow(app, win, size);
        // Something up with a slide after it: Up next names it.
        await goLive(win, false);
        await expect
          .poll(() => says(win, pro), { message: `${where}: what is next, named` })
          .toMatch(pro ? /^Up next \S.*slide 2/u : /slide 2/u);
        await expect
          .poll(() => block(win, pro), { message: `${where}: with a slide next` })
          .toEqual(expected);
        // The last slide up, nothing after it: it says what to do, and nothing moves.
        await goLive(win, true);
        await expect
          .poll(() => says(win, pro), { message: `${where}: nothing next` })
          .toBe(pro ? `Up next ${NOTHING_NEXT}` : NOTHING_NEXT);
        await expect.poll(() => block(win, pro), { message: `${where}: nothing next` }).toEqual(expected);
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
    // DESIGN.md: long names shorten with…; the exact full name remains on hover and in the picture's accessible name.
    await expect(line.getByTestId('next-caption')).toHaveAttribute('title', `${name}, slide 2`);
    await expect(line.getByTestId('next-caption')).toContainText('…');
    await expect(line.getByTestId('next-caption')).toContainText(', slide 2');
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
