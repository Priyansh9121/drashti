import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AGAIN_MS } from '../../src/main/keeps-failing';
import { NEW_LOWER_THIRD } from '../../src/shared/lower-thirds';
import { DEFAULT_TIMER_LOOK } from '../../src/shared/timer-look';
import { networkOn } from './devices';
import { makeClip } from './hall-looks';
import {
  importAndGetIds,
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
  outputPage,
  outputPages,
  outputReady,
  type PageGlobals,
  setUpScreen,
} from './helpers';
import { instanceLines } from './log-lines';
import { setUpPlaceholderShow } from './placeholder-show';
import { freePort, setUpStream, testFfmpeg } from './stream-helpers';

/*
 * alpha.31, sudden death: each of Drashti's processes killed (kill -9) in the middle of a sabha: a slide over a playing
 * video, a lower third, a timer for the audience and music, on a hall screen and a stage screen, with the phones'
 * network on. A sampler in the main process reads the hall every 50 ms: how long it is not as it was, and that it comes
 * back by itself with the same slide, lower third, timer and video. It records meanwhile, and the Messages and Timers
 * windows are open: the recording goes on or starts again by itself, and every file of it can be read afterwards.
 * Each is killed again only more than a minute after its last time: a page that fails twice within one with a video up
 * has that video taken off, on purpose (src/main/keeps-failing.ts, the owner's Q60-50 A), and it stays off.
 *   A31_VICTIM=hall,gpu    those alone       A31_TIMES=3   how often each is killed, in rounds
 */
const ONLY = process.env['A31_VICTIM']?.split(',');
const TIMES = Number(process.env['A31_TIMES'] ?? '2');
/** The most the hall may be without its picture: its own process killed, the graphics chip's (gpu-crash.spec.ts), another. */
const OWN_MS = 3000;
const GPU_MS = 5000;
const OTHER_MS = 0;

interface Sample {
  at: number;
  hall: string;
  stage: string;
}
type Sampled = typeof globalThis & { a31Hall?: { samples: Sample[] } };

/** What a screen draws, in words, asked of its page; its video as whether it moves. */
const LOOK = `(() => {
  const root = document.querySelector('[data-testid="output-root"]');
  if (!root) return 'no page yet';
  const text = (s) => [...root.querySelectorAll(s)].map((e) => (e.textContent ?? '').trim()).filter(Boolean).join(' / ');
  const v = [...root.querySelectorAll('video[data-bg-slot]')].find((e) => e.dataset.state === 'ready');
  const g = globalThis;
  const moves = v ? v.currentTime !== g.a31Was : false;
  g.a31Was = v?.currentTime;
  g.a31Since = moves ? Date.now() : (g.a31Since ?? 0);
  const video = !v ? 'no video' : v.videoWidth === 0 ? 'video without a picture' : Date.now() - g.a31Since < 700 ? 'video plays' : 'video stands';
  return JSON.stringify({
    slide:
      text('[data-testid="stage-current"]') ||
      text('[data-layer="slide"] [data-lang]') ||
      text('[data-layer="slide"]'),
    third: text('[data-testid="lower-third-layer"]'),
    timer: text('[data-testid="audience-timer-time"]') !== '',
    video,
  });
})()`;

const startSampling = (app: ElectronApplication, hallId: number, stageId: number) =>
  app.evaluate(
    ({ BrowserWindow }, { hallId, stageId, look }) => {
      const g = globalThis as Sampled;
      const samples: Sample[] = [];
      const read = async (id: number): Promise<string> => {
        const w = BrowserWindow.fromId(id);
        if (!w || w.isDestroyed()) return 'no window';
        if (w.webContents.isCrashed()) return 'its process is gone';
        return Promise.race([
          (w.webContents.executeJavaScript(look) as Promise<string>).catch(() => 'no answer'),
          new Promise<string>((resolve) => setTimeout(() => resolve('no answer'), 400)),
        ]);
      };
      g.a31Hall = { samples };
      // On Main's own turn (e2e-main-evaluate.test.ts): a timer started inside the call itself can hang Main.
      setImmediate(() => {
        setInterval(() => {
          const at = Date.now();
          void Promise.all([read(hallId), read(stageId)]).then(([hall, stage]) => {
            samples.push({ at, hall, stage });
          });
        }, 50);
      });
    },
    { hallId, stageId, look: LOOK },
  );
const samples = (app: ElectronApplication) =>
  app.evaluate(() => {
    const all = (globalThis as Sampled).a31Hall?.samples ?? [];
    return all.splice(0).sort((a, b) => a.at - b.at);
  });

/** Drashti's processes by what they are. */
const processes = (app: ElectronApplication) =>
  app.evaluate(({ app: drashti, BrowserWindow }) => {
    const all: Record<string, number> = {};
    const pages = new Map(
      BrowserWindow.getAllWindows()
        .filter((w) => !w.isDestroyed())
        .map((w) => [w.webContents.getOSProcessId(), { id: w.id, url: w.webContents.getURL() }]),
    );
    for (const m of drashti.getAppMetrics()) {
      if (m.type === 'Browser') continue;
      const page = pages.get(m.pid);
      let name = page
        ? page.url.includes('output.html')
          ? `output ${String(page.id)}`
          : (/([\w-]+)\.html/u.exec(page.url)?.[1] ?? 'page')
        : m.type === 'GPU'
          ? 'gpu'
          : (m.name ?? m.type);
      while (all[name] !== undefined) name += '’';
      all[name] = m.pid;
    }
    return all;
  });

/** How long, from the kill on, the screen was not as it was before (its last sample unlike it), and what it was. */
function away(all: Sample[], which: 'hall' | 'stage', before: string, killedAt: number) {
  const after = all.filter((s) => s.at >= killedAt);
  const bad = after.filter((s) => s[which] !== before);
  const last = bad.at(-1);
  const seen = [...new Set(bad.map((s) => s[which]))];
  if (!last) return { ms: 0, seen, back: true };
  const back = after.find((s) => s.at > last.at);
  return { ms: (back?.at ?? Date.now()) - (bad[0]?.at ?? 0), seen, back: back !== undefined };
}

test('each of its processes killed in the middle of a sabha: the hall has its picture back by itself, and the rest never leaves it', async () => {
  test.setTimeout(900_000);
  const { app, userData } = await launchApp({
    DRASHTI_WINDOWED_OUTPUTS: '1',
    DRASHTI_EXTRA_DISPLAYS: '1',
    DRASHTI_TEST_FAKE_DEVICES: '1',
  });
  const win: Page = await operatorPage(app);
  await operatorReady(win);
  await setUpScreen(win, 'Placeholder hall', 0);
  await outputReady(await outputPage(app));
  await setUpScreen(win, 'Placeholder stage', 1);
  await win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    const group = (await d.screens.get()).groups.find((g) => g.name === 'Placeholder stage');
    const set = await d.screens.setGroupRole(group?.id ?? '', 'stage');
    if (!set.ok) throw new Error(set.message);
  });
  await expect.poll(() => outputPages(app).length).toBe(2);
  await networkOn(win);
  const show = await setUpPlaceholderShow(win);
  const recordings = mkdtempSync(join(tmpdir(), 'drashti-deaths-recorded-'));
  const ffmpeg = testFfmpeg();
  if (ffmpeg) await setUpStream(app, win, await freePort(), recordings);
  // Read from the disk, as the operator window's page goes too.
  const recording = () =>
    (JSON.parse(readFileSync(join(userData, 'stream-state.json'), 'utf8')) as { recording: boolean })
      .recording;
  const recorded = () =>
    readdirSync(recordings)
      .filter((f) => f.endsWith('.mkv'))
      .reduce((n, f) => n + statSync(join(recordings, f)).size, 0);
  const clip = makeClip(
    join(mkdtempSync(join(tmpdir(), 'drashti-deaths-')), 'Placeholder loop.mp4'),
    'h264',
    20,
  );
  const [mediaId = ''] = await importAndGetIds(win, [clip]);
  await win.evaluate(
    async ({ kirtanId, mediaId, third, look }) => {
      const d = (globalThis as PageGlobals).drashti;
      const made = await d.timers.create({
        name: 'Placeholder in a corner',
        kind: 'countdown',
        durationMs: 3_600_000,
        targetTime: null,
        allowsOverrun: false,
        look,
      });
      if (!made.ok) throw new Error(made.message);
      const music = await d.music.create('Placeholder music');
      if (!music.ok) throw new Error(music.message);
      const list = (await d.music.view()).playlists[0]?.id ?? '';
      await d.music.addTracks(list, [mediaId], null);
      await d.music.setOptions(list, { loop: true, shuffle: false });
      for (const command of [
        {
          type: 'setBackground',
          background: { kind: 'media', mediaId, media: 'video', fit: 'fill', loop: true },
        },
        { type: 'goLive', presentationId: kirtanId, slideIndex: 1 },
        {
          type: 'showLowerThird',
          lowerThird: { ...third, id: 'deaths-third', lines: ['Placeholder name', 'Placeholder title', ''] },
        },
        { type: 'startTimer', timerId: made.id },
        { type: 'showAudienceTimer', timerId: made.id },
      ]) {
        const done = await d.engine.dispatch(command as never);
        if (!done.ok) throw new Error(`${command.type}: ${JSON.stringify(done)}`);
      }
    },
    {
      kirtanId: show.kirtanId,
      mediaId,
      third: NEW_LOWER_THIRD,
      // In a corner, over the slide: the hall has all of them at once.
      look: { ...DEFAULT_TIMER_LOOK, place: 'top-right' as const, over: 'content' as const },
    },
  );
  const ids = await app.evaluate(async ({ BrowserWindow }) => {
    const found = { hall: 0, stage: 0 };
    for (const w of BrowserWindow.getAllWindows()) {
      if (!w.webContents.getURL().includes('output.html')) continue;
      const role = (await w.webContents.executeJavaScript(
        `document.querySelector('[data-testid="output-root"]')?.dataset.role ?? ''`,
      )) as string;
      if (role === 'stage') found.stage = w.id;
      else found.hall = w.id;
    }
    return found;
  });
  expect(ids.hall * ids.stage).toBeGreaterThan(0);
  await win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    await d.tools.open('messages', null);
    await d.tools.open('timers', null);
  });
  if (ffmpeg) {
    await win.evaluate(() => (globalThis as PageGlobals).drashti.stream.startRecording());
    await expect.poll(recorded, { timeout: 30_000 }).toBeGreaterThan(10_000);
  } else console.log('No FFmpeg here: nothing is recorded in this run');
  await startSampling(app, ids.hall, ids.stage);

  /** The hall as it should be: everything up, and the video playing; the same for two seconds. */
  const steady = async (): Promise<{ hall: string; stage: string }> => {
    let now = { hall: '', stage: '' };
    await expect
      .poll(
        async () => {
          await samples(app);
          await letTimePass(win, 2000, 'the hall stands as it is');
          const all = await samples(app);
          const last = all.at(-1);
          now = { hall: last?.hall ?? '', stage: last?.stage ?? '' };
          const steadily = all.every((s) => s.hall === now.hall && s.stage === now.stage);
          const whole =
            /"slide":"Placeholder.*"third":"[^"]+".*"timer":true.*video plays/u.test(now.hall) &&
            /"slide":"Placeholder/u.test(now.stage);
          if (all.length > 10 && steadily && whole) return 'as it should be';
          // Else what it was, for whoever reads why this failed.
          const [halls, stages] = [all.map((s) => s.hall), all.map((s) => s.stage)].map((l) => [
            ...new Set(l),
          ]);
          return { asked: all.length, halls, stages };
        },
        { timeout: 40_000, message: 'the hall for two seconds' },
      )
      .toBe('as it should be');
    return now;
  };
  const before = await steady();
  console.log(`The hall: ${before.hall}\nThe stage: ${before.stage}`);

  // A page gone twice within a minute with a video up: Drashti takes the video off and says so (keeps-failing.ts). What
  // else is up stays. The test puts it back, for the next process.
  const videosOff = () =>
    instanceLines(userData).filter((l) => /within a minute: .*(?:taken off|cleared)/u.test(l)).length;
  let off = 0;
  const videoBack = async () => {
    await app.evaluate(async ({ BrowserWindow }, mediaId) => {
      const operator = BrowserWindow.getAllWindows().find((w) =>
        w.webContents.getURL().includes('index.html'),
      );
      await operator?.webContents.executeJavaScript(
        `drashti.engine.dispatch({ type: 'setBackground', background: { kind: 'media', mediaId: ${JSON.stringify(mediaId)}, media: 'video', fit: 'fill', loop: true } })`,
      );
    }, mediaId);
    await expect
      .poll(async () => (await samples(app)).at(-1)?.hall, { message: 'the video is back', timeout: 20_000 })
      .toBe(before.hall);
  };

  const wrong: string[] = [];
  const all = Object.keys(await processes(app));
  console.log(`Its processes: ${all.join(', ')}`);
  const lastKilled = new Map<string, number>();
  for (let time = 1; time <= TIMES; time++) {
    for (const raw of all) {
      const name =
        raw === `output ${String(ids.hall)}` ? 'hall' : raw === `output ${String(ids.stage)}` ? 'stage' : raw;
      if (ONLY && !ONLY.some((o) => name.includes(o))) continue;
      // The same one again only after the minute in which a page's second failure takes the video off (keeps-failing.ts).
      const mayBeKilled = (lastKilled.get(raw) ?? 0) + AGAIN_MS + 1000;
      await expect.poll(() => Date.now() >= mayBeKilled, { intervals: [500], timeout: 0 }).toBe(true);
      const pid = (await processes(app))[raw];
      if (pid === undefined) {
        // One that comes only when it is needed.
        console.log(`${name}: not running the ${String(time)}. time`);
        continue;
      }
      await samples(app);
      const killedAt = Date.now();
      lastKilled.set(raw, killedAt);
      process.kill(pid, 'SIGKILL');
      await expect
        .poll(async () => (await processes(app))[raw] !== pid, { message: `${name} never went` })
        .toBe(true);
      // Its page's own handle goes with it (Playwright): time by the main process's sampler.
      const hallMay = name === 'hall' ? OWN_MS : name === 'gpu' ? GPU_MS : OTHER_MS;
      const stageMay = name === 'stage' ? OWN_MS : name === 'gpu' ? GPU_MS : OTHER_MS;
      const seen: Sample[] = [];
      const until = killedAt + Math.max(6000, hallMay + 2000);
      await expect
        .poll(
          async () => {
            seen.push(...(await samples(app)));
            return Date.now() >= until;
          },
          { intervals: [500], timeout: 0 },
        )
        .toBe(true);
      const videoOff = videosOff() > off;
      off = videosOff();
      const look = (drawn: string) =>
        videoOff ? drawn.replace(/"video":"[^"]*"/u, '"video":"taken off"') : drawn;
      const drawn = seen.map((s) => ({ ...s, hall: look(s.hall), stage: look(s.stage) }));
      const hall = away(drawn, 'hall', look(before.hall), killedAt);
      const stage = away(drawn, 'stage', look(before.stage), killedAt);
      const back = (await processes(app))[raw];
      if (ffmpeg) {
        const was = recorded();
        const goesOn = await expect
          .poll(() => recording() && recorded() > was, { timeout: 20_000 })
          .toBe(true)
          .then(
            () => true,
            () => false,
          );
        if (!goesOn) wrong.push(`${name} killed: 20 s later nothing is being recorded any more`);
      }
      console.log(
        `${name} killed (${String(time)})${videoOff ? ', its video taken off' : ''}: hall away ${String(hall.ms)} ms${hall.seen.length ? ` (${hall.seen.join(' > ')})` : ''}; stage away ${String(stage.ms)} ms${stage.seen.length ? ` (${stage.seen.join(' > ')})` : ''}; runs again: ${String(back !== undefined)}`,
      );
      if (!hall.back || hall.ms > hallMay)
        wrong.push(
          `${name} killed: the hall was not as it was for ${String(hall.ms)} ms${hall.back ? '' : ' and never came back'} (${hall.seen.join(' > ')})`,
        );
      if (!stage.back || stage.ms > stageMay)
        wrong.push(
          `${name} killed: the stage screen was not as it was for ${String(stage.ms)} ms${stage.back ? '' : ' and never came back'} (${stage.seen.join(' > ')})`,
        );
      if (videoOff) await videoBack();
    }
  }
  if (ffmpeg) {
    // Asked by the main process: Playwright cannot stay with the operator's page once its process has gone.
    await app.evaluate(async ({ BrowserWindow }) => {
      const operator = BrowserWindow.getAllWindows().find((w) =>
        w.webContents.getURL().includes('index.html'),
      );
      await operator?.webContents.executeJavaScript('drashti.stream.stopRecording()');
    });
    await expect.poll(recording, { timeout: 30_000 }).toBe(false);
    for (const file of readdirSync(recordings)) {
      const read = spawnSync(ffmpeg, ['-v', 'error', '-i', join(recordings, file), '-f', 'null', '-'], {
        encoding: 'utf8',
      });
      const length = /Duration: ([\d:.]+)/u.exec(
        spawnSync(ffmpeg, ['-i', join(recordings, file)], { encoding: 'utf8' }).stderr,
      )?.[1];
      console.log(
        `Recorded: ${file}, ${String(statSync(join(recordings, file)).size)} bytes, ${String(length)}`,
      );
      if (read.status !== 0) wrong.push(`the recording ${file} cannot be read: ${read.stderr.slice(0, 300)}`);
    }
  }
  for (const line of instanceLines(userData).filter((l) => /\[(?:error|warn)\]/u.test(l)))
    console.log(line.slice(0, 220));
  await app.close();
  expect(wrong, wrong.join('\n')).toEqual([]);
});
