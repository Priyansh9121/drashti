import { expect, test, type Locator, type Page } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  importAndGetIds,
  launchApp,
  openLibrary,
  operatorPage,
  operatorReady,
  type PageGlobals,
} from '../helpers/helpers';
import { makeClip } from '../helpers/seeing/hall-looks';
import { testFfmpeg } from '../helpers/shows/stream-helpers';

/*
 * Two faults a recording of an older iMac showed (alpha.33, 29 Dec 2026). A frame drawn round rows in the library's
 * Media list chose every word of the window as well, where in the Presentations list it did not; and videos had a dark
 * square for a picture until the mouse had rested on each. Placeholder pictures only.
 */

/** Presses at a place of the list, draws a frame to another and lets go: whether one was drawn, and the words chosen. */
async function drag(win: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await win.mouse.move(from.x, from.y);
  await win.mouse.down();
  await win.mouse.move(to.x, to.y, { steps: 12 });
  // Two frames on: what the last move brought is drawn.
  const { framed, during } = await win.evaluate(async () => {
    for (let i = 0; i < 2; i++) await new Promise((drawn) => requestAnimationFrame(drawn));
    return {
      framed: document.querySelector('[data-testid="select-box"]') !== null,
      during: String(getSelection()),
    };
  });
  await win.mouse.up();
  const after = await win.evaluate(() => String(getSelection()));
  await win.evaluate(() => getSelection()?.removeAllRanges());
  return { framed, words: `${during}${after}` };
}

async function mediaListOpen() {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-a33-media-list-'));
  const pictures = spawnSync(testFfmpeg() ?? 'ffmpeg', [
    ...['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=320x180:r=10', '-frames:v', '4'],
    join(dir, 'Placeholder picture %d.png'),
  ]);
  expect(pictures.status, pictures.stderr.toString()).toBe(0);
  const { app } = await launchApp({ DRASHTI_TEST_NO_TEST_SLIDES: '1' });
  const win = await operatorPage(app);
  await operatorReady(win);
  await importAndGetIds(win, [
    ...[1, 2, 3, 4].map((n) => join(dir, `Placeholder picture ${String(n)}.png`)),
    ...[1, 2, 3].map((n) => makeClip(join(dir, `Placeholder film ${String(n)}.mp4`), 'h264', 2 + n)),
  ]);
  await openLibrary(win);
  await win.getByTestId('library-tab-media').click();
  const media = win.getByTestId('media-list');
  await expect(media.getByTestId('media-row')).toHaveCount(7);
  return { app, win, media };
}

test('each video of the Media list has its picture, the mouse on none of them', async () => {
  test.setTimeout(120_000);
  const { app, win, media } = await mediaListOpen();
  try {
    await win.mouse.move(2, 2);
    await expect
      .poll(
        () =>
          media
            .getByTestId('video-hover')
            .locator('img')
            .evaluateAll((all) => all.filter((img) => (img as HTMLImageElement).naturalWidth > 0).length),
        { timeout: 20_000 },
      )
      .toBe(3);
  } finally {
    await app.close();
  }
});

test('a frame round rows of the library chooses rows, never the window’s words', async () => {
  test.setTimeout(150_000);
  const { app, win, media } = await mediaListOpen();
  try {
    await win.evaluate(async () => {
      const { library } = (globalThis as PageGlobals).drashti;
      for (let i = 1; i <= 5; i++) await library.newFromWords(`Placeholder song ${String(i)}`, 'Placeholder');
    });
    const tryAll = async (list: Locator, row: string, tried: string) => {
      const measured = async () => {
        await expect(list).toBeVisible();
        const clear = win.getByTestId('library-sheet').getByTestId('chosen-clear');
        if (await clear.isVisible()) await clear.click();
        await expect(win.getByTestId('chosen-clear')).toHaveCount(0);
        // The other tab's list still comes in for a moment after its press: measured once it stands.
        let was = '';
        await expect
          .poll(async () => {
            const now = JSON.stringify(await list.locator(row).first().boundingBox());
            const stands = now === was;
            was = now;
            return stands;
          })
          .toBe(true);
        const box = await list.boundingBox();
        const first = await list.locator(row).first().boundingBox();
        if (!box || !first) throw new Error('no list');
        return { box, first, middle: first.y + first.height / 2 };
      };
      type Measured = Awaited<ReturnType<typeof measured>>;
      const places: Record<string, (m: Measured) => { x: number; y: number }> = {
        'the list’s edge': ({ box, middle }) => ({ x: box.x + 3, y: middle }),
        'between two rows': ({ first }) => ({ x: first.x + first.width / 2, y: first.y + first.height + 1 }),
        'under the last row': ({ box }) => ({ x: box.x + box.width / 2, y: box.y + box.height - 12 }),
      };
      const ends: Record<string, (m: Measured) => { x: number; y: number }> = {
        down: ({ first, middle }) => ({ x: first.x + first.width - 20, y: middle + 160 }),
        'over the middle': ({ box, middle }) => ({ x: box.x + box.width + 300, y: middle + 160 }),
        'out at the top': ({ box }) => ({ x: box.x + 40, y: 4 }),
      };
      const wrong: string[] = [];
      let frames = 0;
      for (const [from, place] of Object.entries(places))
        for (const [to, end] of Object.entries(ends)) {
          const m = await measured();
          const at = place(m);
          const on = await win.evaluate(({ x, y }) => {
            const el = document.elementFromPoint(x, y);
            return `${el?.tagName ?? ''} ${el?.getAttribute('data-testid') ?? el?.className.toString().slice(0, 40) ?? ''}`;
          }, at);
          const drawn = await drag(win, at, end(m));
          if (drawn.framed) frames += 1;
          console.log(
            JSON.stringify({ tried, from, on, to, framed: drawn.framed, words: drawn.words.length }),
          );
          if (drawn.words !== '')
            wrong.push(`${tried}, from ${from}, ${to}: ${JSON.stringify(drawn.words.slice(0, 60))}`);
        }
      expect.soft(frames, `${tried}: frames were drawn`).toBe(9);
      // Pressed a little beside the list, on its own words or between them: no frame, and no words either.
      const sheet = win.getByTestId('library-sheet');
      for (const what of ['title', 'above the rows', 'chosen']) {
        const m = await measured();
        await drag(win, { x: m.box.x + 3, y: m.middle }, { x: m.first.x + 60, y: m.middle + 60 });
        const on =
          what === 'title'
            ? await sheet.locator('#library-sheet-title').boundingBox()
            : what === 'chosen'
              ? await sheet.getByTestId('chosen-bar').locator('span').first().boundingBox()
              : { x: m.box.x, y: (await list.boundingBox())?.y ?? 0, width: 20, height: -6 };
        if (!on) throw new Error(`no ${what}`);
        const at = { x: on.x + 8, y: on.y + on.height / 2 };
        const drawn = await drag(win, at, { x: m.box.x + m.box.width + 300, y: m.middle + 160 });
        console.log(JSON.stringify({ tried, from: what, framed: drawn.framed, words: drawn.words.length }));
        if (drawn.words !== '')
          wrong.push(`${tried}, from ${what}: ${JSON.stringify(drawn.words.slice(0, 60))}`);
      }
      // Words chosen before are let go as a frame begins.
      const m = await measured();
      await win.evaluate(() => getSelection()?.selectAllChildren(document.body));
      const kept = await drag(win, { x: m.box.x + 3, y: m.middle }, { x: m.first.x + 60, y: m.middle + 60 });
      if (kept.words !== '') wrong.push(`${tried}: words chosen before stay chosen under the frame`);
      return wrong;
    };
    const wrong = await tryAll(media, '[data-testid="media-row"]', 'Media');
    await win.getByTestId('library-tab-presentations').click();
    const songs = win.getByTestId('presentation-list');
    wrong.push(...(await tryAll(songs, '[data-testid="presentation-row"]', 'Presentations')));
    expect(wrong).toEqual([]);
  } finally {
    await app.close();
  }
});
