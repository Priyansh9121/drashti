import { type CDPSession, type ElectronApplication, expect, type Page, test } from '@playwright/test';
import {
  DEFAULT_TIMER_LOOK,
  TIMER_SHOWS,
  type TimerShow,
} from '../../../../src/shared/messages-and-timers/timer-look';
import { songWords } from '../../../soak/evening';
import { installMeter, readPage } from '../../../soak/meters';
import {
  importAndGetIds,
  launchApp,
  letTimePass,
  openSection,
  operatorPage,
  operatorReady,
  outputPages,
  outputReady,
  type PageGlobals,
  testDisplays,
} from '../../helpers/helpers';
import { makeTestVideo } from '../../helpers/shows/test-media';
import { dispatch } from '../../helpers/seeing/time-bar-helpers';

/*
 * What the animated timers were drawn from is let go of by every page that drew them, not by the hall's alone: the
 * stage screen's, whose clock goes on, and the operator's window after its gallery of timers. Once while a slide stands,
 * and once while a video plays, which may last an hour: a stage screen counts its end four times a second, and that is no
 * change of the show. One animated timer stays in the library, as in every mandir that uses them: its own pictures stay
 * ready for it.
 */

async function screens(app: ElectronApplication, win: Page): Promise<{ hall: Page; stage: Page }> {
  const displays = await testDisplays(win);
  for (const [i, role] of (['audience', 'stage'] as const).entries())
    await win.evaluate(
      async ({ role, display }) => {
        const d = (globalThis as PageGlobals).drashti;
        const made = await d.screens.createGroup(`Placeholder ${role}`);
        if (!made.ok) throw new Error(made.message);
        const id = made.snapshot.groups.find((g) => g.name === `Placeholder ${role}`)?.id ?? '';
        if (role !== 'audience') await d.screens.setGroupRole(id, role);
        const used = await d.screens.assignDisplay(id, display, { coverOperator: true });
        if (!used.ok) throw new Error(used.message);
        if ((await d.screens.pending()) !== null) await d.screens.keep();
      },
      { role, display: displays[i]?.id ?? -1 },
    );
  await expect.poll(() => outputPages(app).length, { timeout: 30_000 }).toBe(2);
  const byRole = new Map<string, Page>();
  for (const page of outputPages(app)) {
    await outputReady(page);
    byRole.set((await page.getByTestId('output-root').getAttribute('data-role')) ?? '', page);
  }
  const [hall, stage] = [byRole.get('audience'), byRole.get('stage')];
  if (!hall || !stage) throw new Error('no hall or no stage screen');
  return { hall, stage };
}

for (const over of ['a slide', 'a video'] as const)
  test(`Two minutes after the last animated timer the hall, the stage and the window have back what they took, under ${over}`, async () => {
    test.setTimeout(900_000);
    const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_EXTRA_DISPLAYS: '2' });
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      const { hall, stage } = await screens(app, win);
      const pages: Record<string, Page> = { window: win, hall, stage };
      const cdps: Record<string, CDPSession> = {};
      for (const [name, page] of Object.entries(pages)) {
        await page.evaluate(installMeter);
        cdps[name] = await page.context().newCDPSession(page);
        await cdps[name].send('Performance.enable');
      }
      const kept = async (): Promise<Record<string, number>> => {
        const mp: Record<string, number> = {};
        for (const [name, page] of Object.entries(pages)) {
          const cdp = cdps[name];
          if (!cdp) continue;
          await cdp.send('HeapProfiler.collectGarbage');
          const r = await readPage(page, cdp);
          mp[name] = Math.round(r.canvasMp + r.bitmapMp);
        }
        return mp;
      };
      const song = await win.evaluate(async (text) => {
        const made = await (globalThis as PageGlobals).drashti.library.newFromWords('Placeholder song', text);
        if (!made.ok) throw new Error(made.message);
        return made.id;
      }, songWords(0));
      const film = test.info().outputPath('Placeholder film.webm');
      if (over === 'a video')
        await makeTestVideo(win, film, { seconds: 400, fps: 10, width: 640, height: 360 });
      const [mediaId] = over === 'a video' ? await importAndGetIds(win, [film]) : [];
      const playlist = await win.evaluate(
        async ({ presentationId, mediaId }) => {
          const d = (globalThis as PageGlobals).drashti;
          const list = await d.playlists.create('Placeholder evening', null, false);
          if (!list.ok) throw new Error(list.message);
          const playlistId = list.ids[0] ?? '';
          await d.playlists.addItems(playlistId, null, [
            { kind: 'presentation', presentationId },
            ...(mediaId === undefined ? [] : [{ kind: 'media' as const, mediaId }]),
          ]);
          const [slide, video] = (await d.playlists.items(playlistId)).map((i) => i.id);
          return { playlistId, itemId: slide ?? '', video: video ?? '' };
        },
        { presentationId: song, mediaId },
      );
      await dispatch(win, { type: 'playItem', playlistId: playlist.playlistId, itemId: playlist.itemId });
      await letTimePass(win, 5000, 'the slide has come');
      const before = await kept();

      const up = async (digits: TimerShow): Promise<string> => {
        const timer = await win.evaluate(
          async (look) => {
            const made = await (globalThis as PageGlobals).drashti.timers.create({
              name: 'Placeholder timer',
              kind: 'countdown',
              durationMs: 300_000,
              targetTime: null,
              allowsOverrun: false,
              look,
            });
            if (!made.ok) throw new Error(made.message);
            return made.id;
          },
          {
            ...DEFAULT_TIMER_LOOK,
            digits,
            label: 'Placeholder begins in',
            place: 'full' as const,
            stage: true,
          },
        );
        await dispatch(win, { type: 'startTimer', timerId: timer });
        await dispatch(win, { type: 'showAudienceTimer', timerId: timer });
        await expect(hall.locator('canvas[data-timer-show]')).toHaveAttribute('data-timer-show', digits);
        await letTimePass(win, 3000, 'it is drawn');
        return timer;
      };
      const [first = 'sand', ...others] = TIMER_SHOWS.slice(0, 7);
      await up(first);
      await dispatch(win, { type: 'hideAudienceTimer' });
      // Its pictures are made ahead for the next time too, once a page has a moment for it, which may be late on a busy
      // computer: all of them are its own. The two screens are of one size, so what one has of it the other may have.
      const own: Record<string, number> = {};
      for (let i = 0; i < 9; i++) {
        await letTimePass(win, 15_000, 'its own pictures are made ahead');
        const now = await kept();
        console.log(`x3 letgo: the first alone ${JSON.stringify(now)}`);
        for (const [name, mp] of Object.entries(now)) own[name] = Math.max(own[name] ?? 0, mp);
      }
      own['hall'] = own['stage'] = Math.max(own['hall'] ?? 0, own['stage'] ?? 0);
      for (const [i, digits] of others.entries()) {
        const timer = await up(digits);
        if (over === 'a video' && i === others.length - 1)
          await dispatch(win, {
            type: 'playItem',
            playlistId: playlist.playlistId,
            itemId: playlist.video,
          });
        await dispatch(win, { type: 'hideAudienceTimer' });
        await win.evaluate((id) => (globalThis as PageGlobals).drashti.timers.remove(id), timer);
      }
      // The gallery in the timer's look: every show drawn, small.
      await openSection(win, 'timers');
      await win
        .getByTestId('timers')
        .getByTestId('timer-row')
        .first()
        .getByRole('button', { name: 'How it looks for the audience…' })
        .click();
      await expect(win.getByTestId('timer-look')).toBeVisible();
      await letTimePass(win, 8000, 'the gallery draws its pictures');
      await win.keyboard.press('Escape');
      await expect(win.getByTestId('timer-look')).toHaveCount(0);
      const took = await kept();
      console.log(
        `x3 letgo, ${over}: before ${JSON.stringify(before)}, the first alone ${JSON.stringify(own)}, took ${JSON.stringify(took)}`,
      );
      let after: Record<string, number> = took;
      for (let i = 1; i <= 8; i++) {
        await letTimePass(win, 15_000, `${over} stays`);
        after = await kept();
        console.log(`x3 letgo: ${String(i * 15)} s ${JSON.stringify(after)}`);
      }
      for (const name of Object.keys(pages))
        expect
          .soft((after[name] ?? 0) - (own[name] ?? 0), `megapixels ${name} keeps of ${JSON.stringify(took)}`)
          .toBeLessThanOrEqual(6);
    } finally {
      await app.close();
    }
  });
