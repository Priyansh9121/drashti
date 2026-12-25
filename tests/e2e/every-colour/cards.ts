import { expect, type ElectronApplication, type Page } from '@playwright/test';
import { settled } from '../helpers/a11y';
import type { PageGlobals } from '../helpers/helpers';
import { KIRTAN, PLAYLIST, setUpPlaceholderShow } from '../helpers/shows/placeholder-show';

/*
 * What cards-move.spec.ts and its film share: a show with somewhere to continue and two recent playlists, nothing on
 * the screens, and a movement held at a moment of it.
 */

export const RECENT = ['Placeholder youth sabha', 'Placeholder mandal'] as const;

/** Today, as an operator who used three playlists finds it from "Drashti", with nothing live. */
export async function cardsShow(win: Page): Promise<void> {
  const show = await setUpPlaceholderShow(win);
  await win.evaluate(
    async ({ show: made, recent }) => {
      const d = (globalThis as PageGlobals).drashti;
      for (const [i, name] of recent.entries()) {
        const next = await d.playlists.create(name, null, false);
        if (!next.ok) throw new Error(next.message);
        const id = next.ids[0] ?? '';
        const added = await d.playlists.addItems(id, null, [
          { kind: 'presentation', presentationId: i === 0 ? made.kirtanId : made.welcomeId },
          { kind: 'media', mediaId: made.pictureMediaId },
          { kind: 'presentation', presentationId: i === 0 ? made.welcomeId : made.kirtanId },
        ]);
        if (!added.ok) throw new Error(added.message);
        await d.playlists.opened(id);
      }
      await d.playlists.opened(made.playlistId);
      const row = (await d.playlists.items(made.playlistId)).find(
        (item) => item.kind === 'presentation' && item.presentationId === made.kirtanId,
      );
      if (!row) throw new Error('no kirtan row');
      await d.engine.dispatch({
        type: 'goLive',
        presentationId: made.kirtanId,
        slideIndex: 1,
        playlist: { playlistId: made.playlistId, itemId: row.id },
      });
    },
    { show, recent: RECENT },
  );
  await expect
    .poll(() =>
      win.evaluate(async () => (await (globalThis as PageGlobals).drashti.playlists.today()).continueAt),
    )
    .not.toBeNull();
  await clearAll(win);
}

export const clearAll = async (win: Page) => {
  await win.evaluate(() => (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'clearAll' }));
};

export async function openToday(win: Page): Promise<void> {
  await win.getByTestId('drashti-home').click();
  await expect(win.getByTestId('today')).toBeVisible();
}

export const NAMES = { PLAYLIST, KIRTAN };

/**
 * Every movement under way (in `within`, or anywhere) held at `at` ms from its start, once one has begun; how many there
 * are. Endless ones (a light while something is waited for) are held too; the light over the bar is not, which has a pace
 * of its own (light-pace.ts).
 */
export async function holdAt(win: Page, at: number, within = 'html'): Promise<number> {
  return win.evaluate(
    async ({ at: ms, within: where }) => {
      const mine = () =>
        document.getAnimations().filter((a) => {
          const target = (a.effect as KeyframeEffect | null)?.target;
          return target?.closest(where) != null && !target.closest('[data-touch-layer]');
        });
      for (let i = 0; i < 60 && mine().length === 0; i++)
        await new Promise((done) => requestAnimationFrame(done));
      const held = mine();
      for (const a of held) a.pause();
      for (const a of held) a.currentTime = ms;
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      return held.length;
    },
    { at, within },
  );
}
/**
 * Asked before the press that starts it, and answered once a movement in `within` has begun: held at `at` ms, how many
 * animations it is made of. The page itself watches for it, so a slow computer never looks too late. `all`: what is held
 * with it, where more moves than what it is told by (the words beside the fan).
 */
export const catchAt = (win: Page, at: number, within: string, all = within): Promise<number> =>
  win.evaluate(
    ({ at: ms, within: where, all: held }) =>
      new Promise<number>((done, fail) => {
        const until = performance.now() + 15_000;
        const look = () => {
          const of = (what: string) =>
            document
              .getAnimations()
              .filter((a) => (a.effect as KeyframeEffect | null)?.target?.closest(what) != null);
          if (of(where).length > 0) {
            const mine = of(held);
            for (const a of mine) a.pause();
            for (const a of mine) a.currentTime = ms;
            done(mine.length);
          } else if (performance.now() > until) fail(new Error(`nothing moved in ${where}`));
          else requestAnimationFrame(look);
        };
        look();
      }),
    { at, within, all },
  );
/** Let what was held go on to its end; the light over the bar rests on, as it does once something was live. */
export const letGo = async (win: Page) => {
  await win.evaluate(() => {
    for (const a of document.getAnimations())
      if (
        a.playState === 'paused' &&
        a.effect?.getTiming().iterations !== Infinity &&
        !(a.effect as KeyframeEffect | null)?.target?.closest('[data-touch-layer]')
      )
        a.play();
  });
  await settled(win);
};

/**
 * The main process answers on `channel` `ms` late, as a busy one does (quick-ticks.spec.ts). 0 puts it back, lets what
 * still waits be answered now, and says how often it was asked.
 */
export const answersLate = (app: ElectronApplication, channel: string, ms: number) =>
  app.evaluate(
    ({ ipcMain }, { channel: on, ms: late }) => {
      type Handler = (...args: unknown[]) => unknown;
      const handlers = (ipcMain as unknown as { _invokeHandlers?: Map<string, Handler> })._invokeHandlers;
      const kept = globalThis as {
        a31Answers?: Map<string, Handler>;
        a31Asked?: number;
        a31Waiting?: (() => void)[];
      };
      kept.a31Answers ??= new Map();
      const run = kept.a31Answers.get(on) ?? handlers?.get(on);
      if (!handlers || !run) throw new Error(`No handler to hold back for ${on}`);
      kept.a31Answers.set(on, run);
      const asked = kept.a31Asked ?? 0;
      kept.a31Asked = 0;
      handlers.set(
        on,
        late === 0
          ? run
          : async (...args: unknown[]) => {
              kept.a31Asked = (kept.a31Asked ?? 0) + 1;
              await new Promise<void>((resolve) => {
                // eslint-disable-next-line no-restricted-syntax -- in the main process: held back, as a busy one is
                setTimeout(resolve, late);
                (kept.a31Waiting ??= []).push(resolve);
              });
              return run(...args);
            },
      );
      if (late === 0) for (const go of kept.a31Waiting?.splice(0) ?? []) go();
      return asked;
    },
    { channel, ms },
  );
