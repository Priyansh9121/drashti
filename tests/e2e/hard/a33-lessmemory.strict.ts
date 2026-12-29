import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { songWords } from '../../soak/evening';
import { readProcesses } from '../../soak/meters';
import { dispatch } from '../helpers/seeing/hall-looks';
import {
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  type PageGlobals,
  setUpScreen,
} from '../helpers/helpers';

/*
 * What is not needed is not held (alpha.33; the owner, 30 Dec 2026: "memory is still an issue for us"). An open playlist
 * of forty songs: the small pictures of slides far out of sight are not drawn, and those that come into sight are there
 * in the very frame they come.
 */

const SONGS = 40;

async function longPlaylist(): Promise<{ app: ElectronApplication; win: Page; songs: string[] }> {
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_TEST_MOTION_AT_START: 'lively' });
  const win = await operatorPage(app);
  await operatorReady(win);
  await setUpScreen(win, 'Main Hall', 0);
  await outputReady(await outputPage(app));
  const songs = await win.evaluate(
    async (words) => {
      const { library, playlists } = (globalThis as PageGlobals).drashti;
      const made: string[] = [];
      for (const [n, text] of words.entries()) {
        const one = await library.newFromWords(`Placeholder song ${String(n + 1)}`, text);
        if (!one.ok) throw new Error(one.message);
        made.push(one.id);
      }
      const list = await playlists.create('Placeholder evening', null, false);
      if (!list.ok) throw new Error(list.message);
      const added = await playlists.addItems(
        list.ids[0] ?? '',
        null,
        made.map((presentationId) => ({ kind: 'presentation' as const, presentationId })),
      );
      if (!added.ok) throw new Error(added.message);
      return made;
    },
    Array.from({ length: SONGS }, (_, n) => songWords(n)),
  );
  await win.getByTestId('playlist-node').filter({ hasText: 'Placeholder evening' }).click();
  await expect
    .poll(() => win.getByTestId('slide-thumb').count(), { timeout: 30_000 })
    .toBeGreaterThan(SONGS * 13 - 1);
  await letTimePass(win, 3000, 'the list is drawn');
  return { app, win, songs };
}

interface Boxes {
  all: number;
  drawn: number;
  /** In sight now, and how many of those have nothing in them. */
  seen: number;
  empty: number;
  named: number;
  elements: number;
}
/** The boxes of the slides' small pictures, in the first frame after the list has been put at `part` of its length. */
const boxes = (win: Page, part?: number): Promise<Boxes> =>
  win.evaluate(
    (part) =>
      new Promise<Boxes>((done) => {
        const list = document.querySelector('[data-testid="playlist-items"]');
        if (!list) throw new Error('no open playlist');
        const read = () => {
          const { top, bottom } = list.getBoundingClientRect();
          const all = [...list.querySelectorAll('[data-slide-preview]')];
          const seen = all.filter((box) => {
            const at = box.getBoundingClientRect();
            return at.height > 0 && at.bottom > top && at.top < bottom;
          });
          done({
            all: all.length,
            drawn: all.filter((box) => box.childElementCount > 0).length,
            seen: seen.length,
            empty: seen.filter((box) => box.childElementCount === 0).length,
            named: list.querySelectorAll('[data-testid="slide-thumb"][aria-label*="Placeholder"]').length,
            elements: document.querySelectorAll('*').length,
          });
        };
        if (part === undefined) read();
        else
          requestAnimationFrame(() => {
            list.scrollTop = part * (list.scrollHeight - list.clientHeight);
            // The next frame's own work is done before this: what it is about to show is what is read.
            requestAnimationFrame(read);
          });
      }),
    part,
  );

test('of a long playlist only the slides near sight are drawn, and those in sight always', async () => {
  test.setTimeout(240_000);
  const { app, win, songs } = await longPlaylist();
  const said: Record<string, Boxes> = { 'as it opens': await boxes(win) };
  for (const part of [0.5, 1, 0.25, 0.75, 0]) said[`at ${String(part)}`] = await boxes(win, part);
  // Wound through by hand, a step a frame: nothing in sight is ever empty for long, and what is left behind goes.
  // And so with a page that has no moment to spare, as on an older computer: 30 ms of work in every frame.
  const wound = (busyMs: number) =>
    win.evaluate(
      (busyMs) =>
        new Promise<number>((done) => {
          const list = document.querySelector('[data-testid="playlist-items"]');
          if (!list) throw new Error('no open playlist');
          let n = 0;
          let most = 0;
          list.scrollTop = 0;
          const step = () => {
            const until = performance.now() + busyMs;
            const { top, bottom } = list.getBoundingClientRect();
            let empty = 0;
            for (const box of list.querySelectorAll('[data-slide-preview]')) {
              const at = box.getBoundingClientRect();
              if (at.height > 0 && at.bottom > top && at.top < bottom && box.childElementCount === 0) empty++;
            }
            most = Math.max(most, empty);
            list.scrollTop += 60;
            while (performance.now() < until);
            if (n++ < 150) requestAnimationFrame(step);
            else done(most);
          };
          requestAnimationFrame(step);
        }),
      busyMs,
    );
  const empties = { 'as it is': await wound(0), 'on a busy page': await wound(30) };
  // A song far below goes live by another hand: its row comes into view with its picture.
  await dispatch(win, { type: 'goLive', presentationId: songs[SONGS - 4] ?? '', slideIndex: 5 });
  await expect(
    win.locator('[data-testid="slide-thumb"][aria-current="true"] [data-slide-preview] > *').first(),
  ).toBeVisible();
  await letTimePass(win, 2500, 'what is far is let go');
  said['after it all'] = await boxes(win);
  const window = (await readProcesses(app)).find((p) => p.name === 'index');
  console.log(JSON.stringify({ said, empties, window: Math.round(window?.mb ?? 0) }));
  await app.close();
  for (const [when, one] of Object.entries(said)) {
    expect(one.seen, `slides in sight ${when}`).toBeGreaterThan(3);
    expect(one.empty, `slides in sight with no picture ${when}`).toBe(0);
    expect(one.named, `rows that say their words ${when}`).toBe(one.all);
  }
  expect(empties, 'slides in sight with no picture as the list is wound').toEqual({
    'as it is': 0,
    'on a busy page': 0,
  });
  expect(said['as it opens']?.drawn, 'slides drawn as the list opens').toBeLessThan(160);
  expect(said['after it all'].drawn, 'slides drawn after it all').toBeLessThan(260);
});
