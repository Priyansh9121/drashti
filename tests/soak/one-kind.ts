import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import type { CDPSession, ElectronApplication, Page } from '@playwright/test';
import { DEFAULT_TIMER_LOOK, TIMER_SHOWS } from '../../src/shared/messages-and-timers/timer-look';
import designs from '../e2e/every-colour/a31-lower-thirds.json';
import {
  chooseMenuItem,
  closeLibrary,
  importAndGetIds,
  launchApp,
  openLibrary,
  openSection,
  operatorPage,
  operatorReady,
  outputPages,
  outputReady,
  type PageGlobals,
  testDisplays,
} from '../e2e/helpers/helpers';
import {
  freePort,
  streamPage,
  streamSoundPage,
  TEST_KEY,
  testFfmpeg,
} from '../e2e/helpers/shows/stream-helpers';
import { audioPage } from '../e2e/helpers/seeing/time-bar-helpers';
import { sizeOperatorWindow } from '../e2e/helpers/seeing/window-size';
import { SONGS, songWords } from './evening';
import { takeSnapshot } from './heap';
import { colour, cube, dust, hands, PLAIN, STANDING, youtube } from './long-evening';
import { forgetLoads, installMeter, type PageReading, readPage, readProcesses } from './meters';

/*
 * Which action holds memory (alpha.31, hard testing): one kind of action alone, a block of it, then everything
 * cleared, collected in every page and left to settle; then the same block again. What a kind loads once is in the
 * first; what the second adds as well, it holds. A hall, a stage and the stream live, as in the longest sabha.
 */

type Command = Parameters<PageGlobals['drashti']['engine']['dispatch']>[0];
const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
export const dispatch = (win: Page, command: Command) =>
  win.evaluate((c) => (globalThis as PageGlobals).drashti.engine.dispatch(c), command);
const must = async (win: Page, command: Command): Promise<void> => {
  const done = await dispatch(win, command);
  if (!done.ok) throw new Error(`${command.type} was refused: ${done.message}`);
};

export interface Hall {
  app: ElectronApplication;
  win: Page;
  pages: Record<string, Page>;
  cdps: Record<string, CDPSession>;
  songs: string[];
  /** The long playlist's rows: every song, video and picture. */
  playlist: string;
  rows: string[];
  videos: string[];
  sounds: string[];
  pictures: string[];
  close: () => Promise<void>;
}

/** Another room than the longest sabha's: no stage, a window of another size at so many pixels to a point. */
export interface Room {
  stage?: boolean;
  window?: { width: number; height: number };
  scale?: number;
}

/** The app with its hall, its stage and its stream, and a small library of `media` (x3's evening's files). */
export async function smallHall(media: string, stream: boolean, room: Room = {}): Promise<Hall> {
  const ffmpeg = testFfmpeg();
  if (ffmpeg === null) throw new Error('no FFmpeg');
  const port = await freePort();
  const receiver = youtube(ffmpeg, port);
  const roles = room.stage === false ? (['audience'] as const) : (['audience', 'stage'] as const);
  const { app } = await launchApp(
    {
      DRASHTI_WINDOWED_OUTPUTS: '1',
      DRASHTI_EXTRA_DISPLAYS: '2',
      DRASHTI_TEST_NETWORK_LOCAL: '1',
      DRASHTI_TEST_MOTION_AT_START: 'lively',
      ...(room.scale ? { DRASHTI_TEST_GPU_COMPOSITING: 'enabled' } : {}),
    },
    undefined,
    {},
    room.scale ? [`--force-device-scale-factor=${String(room.scale)}`] : [],
  );
  const win = await operatorPage(app);
  await operatorReady(win);
  await sizeOperatorWindow(app, win, room.window ?? { width: 1440, height: 860 });
  win.setDefaultTimeout(15_000);
  const displays = await testDisplays(win);
  for (const [i, role] of roles.entries())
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
  for (let i = 0; i < 120 && outputPages(app).length < roles.length; i++) await sleep(250);
  const pages: Record<string, Page> = { operator: win };
  for (const page of outputPages(app)) {
    await outputReady(page);
    const role = await page.getByTestId('output-root').getAttribute('data-role');
    pages[role === 'stage' ? 'stage' : 'hall'] = page;
  }
  const file = (name: string) => join(media, `Placeholder ${name}`);
  const two = (n: number) => String(n + 1).padStart(2, '0');
  const six = Array.from({ length: 6 }, (_, n) => n);
  const ids = await importAndGetIds(win, [
    ...six.map((n) => file(`video ${two(n)}.mp4`)),
    ...six.map((n) => file(`song ${two(n)}.m4a`)),
    ...six.map((n) => file(`picture ${String(n + 1)}.png`)),
  ]);
  const evening = await win.evaluate(
    async ({ words, videos, pictures, standing, look }) => {
      const d = (globalThis as PageGlobals).drashti;
      const made: string[] = [];
      for (const [n, text] of words.entries()) {
        const one = await d.library.newFromWords(`Placeholder song ${String(n + 1)}`, text);
        if (!one.ok) throw new Error(one.message);
        made.push(one.id);
      }
      await d.library.setDefaultTransition({ kind: 'dissolve', durationMs: 700 });
      // The operator's window as in an evening: a long playlist open.
      const list = await d.playlists.create('Placeholder evening', null, false);
      if (!list.ok) throw new Error(list.message);
      const added = await d.playlists.addItems(list.ids[0] ?? '', null, [
        ...made.map((presentationId) => ({ kind: 'presentation' as const, presentationId })),
        ...[...videos, ...pictures].map((mediaId) => ({ kind: 'media' as const, mediaId })),
      ]);
      if (!added.ok) throw new Error(added.message);
      const rows = (await d.playlists.items(list.ids[0] ?? '')).map((i) => i.id);
      // What the volunteer's hand opens and deletes (long-evening.ts, hands and dust).
      const spare = await d.playlists.create('Placeholder spare one', null, false);
      if (!spare.ok) throw new Error(spare.message);
      const tea = await d.timers.create({
        name: standing,
        kind: 'countdown',
        durationMs: 600_000,
        targetTime: null,
        allowsOverrun: false,
        look,
      });
      if (!tea.ok) throw new Error(tea.message);
      return { songs: made, playlist: list.ids[0] ?? '', rows };
    },
    {
      words: Array.from({ length: SONGS }, (_, n) => songWords(n)),
      videos: ids.slice(0, 6),
      pictures: ids.slice(12),
      standing: STANDING,
      look: { ...DEFAULT_TIMER_LOOK, ...(PLAIN ? {} : { digits: 'flaps' as const }) },
    },
  );
  await win.getByTestId('playlist-node').filter({ hasText: 'Placeholder evening' }).click();
  if (stream) {
    const ready = await win.evaluate(
      async ({ port, key }) => {
        const d = (globalThis as PageGlobals).drashti;
        const { profiles, activeId } = await d.stream.profiles();
        const p = profiles.find((x) => x.id === activeId);
        if (!p) return 'no stream profile';
        const saved = await d.stream.saveProfile(p.id, {
          name: 'Placeholder stream',
          url: `rtmp://127.0.0.1:${String(port)}/live2`,
          preset: 'weak',
          camera: null,
          sound: null,
          soundDelayMs: 0,
          mixOwnSound: true,
        });
        if (!saved.ok) return saved.message;
        const kept = await d.stream.setKey(p.id, key);
        if (!kept.ok) return kept.message;
        await d.stream.watchPreview(true);
        const live = await d.stream.goLive({ confirmed: true });
        return live.ok ? 'ok' : live.message;
      },
      { port, key: TEST_KEY },
    );
    if (ready !== 'ok') throw new Error(`the stream: ${ready}`);
    let state = '';
    for (let i = 0; i < 240 && state !== 'live'; i++) {
      await sleep(250);
      state = await win.evaluate(
        async () => (await (globalThis as PageGlobals).drashti.stream.status()).live.state,
      );
    }
    if (state !== 'live') throw new Error(`the stream did not go live: ${state}`);
    pages['stream'] = await streamPage(app);
    pages['streamSound'] = await streamSoundPage(app);
  }
  pages['audio'] = await audioPage(app);
  const cdps: Record<string, CDPSession> = {};
  for (const [name, page] of Object.entries(pages)) {
    await page.evaluate(installMeter);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Performance.enable', { timeDomain: 'threadTicks' });
    cdps[name] = cdp;
    if (!(await forgetLoads(page))) throw new Error(`Playwright's own records of ${name} would be counted`);
  }
  return {
    app,
    win,
    pages,
    cdps,
    ...evening,
    videos: ids.slice(0, 6),
    sounds: ids.slice(6, 12),
    pictures: ids.slice(12),
    close: async () => {
      receiver.stop();
      if (stream)
        await win
          .evaluate(() => (globalThis as PageGlobals).drashti.stream.end({ confirmed: true }))
          .catch(() => undefined);
      await app.close();
    },
  };
}

interface Kind {
  /** Once, the n-th time. */
  once: (h: Hall, n: number) => Promise<unknown>;
  /** How often in a block, and how many warm it up. */
  times: number;
  warm: number;
  /** How long it settles before it is read (ms); 20 s where left out. */
  settle?: number;
  /** About how often in an hour of x3's evening. */
  anHour: number;
}

const pick = <T>(all: readonly T[], n: number): T => all[n % all.length] as T;
const timer = async (h: Hall, n: number, digits: (typeof TIMER_SHOWS)[number]) => {
  const id = await h.win.evaluate(
    async ({ look, n }) => {
      const made = await (globalThis as PageGlobals).drashti.timers.create({
        name: `Placeholder timer ${String(n)}`,
        kind: 'countdown',
        durationMs: 60_000,
        targetTime: null,
        allowsOverrun: false,
        look,
      });
      if (!made.ok) throw new Error(made.message);
      return made.id;
    },
    { n, look: { ...DEFAULT_TIMER_LOOK, digits, label: 'Placeholder begins in', stage: true } },
  );
  await must(h.win, { type: 'startTimer', timerId: id });
  await must(h.win, { type: 'showAudienceTimer', timerId: id });
  // Up as soon as the hall draws it, and a second to be seen.
  await h.pages['hall']
    ?.locator('[data-layer="timer"] canvas[data-timer-show]')
    .first()
    .waitFor({ state: 'attached', timeout: 10_000 })
    .catch(() => undefined);
  await sleep(1000);
  await dispatch(h.win, { type: 'hideAudienceTimer' });
  await sleep(400);
  await h.win.evaluate((id) => (globalThis as PageGlobals).drashti.timers.remove(id), id);
};
const message = 'placeholder-parking';

export const KINDS: Record<string, Kind> = {
  nothing: { times: 60, warm: 5, anHour: 0, once: () => sleep(1000) },
  /** Time alone: a slide stands, the stream is live, the stage's clock goes, and nobody touches anything. */
  standing: {
    times: 12,
    warm: 3,
    anHour: 60,
    once: async (h, n) => {
      if (n === 0) await must(h.win, { type: 'goLive', presentationId: pick(h.songs, 0), slideIndex: 0 });
      await sleep(60_000);
    },
  },
  slides: {
    times: 80,
    warm: 12,
    anHour: 200,
    once: async (h, n) => {
      await must(h.win, { type: 'goLive', presentationId: pick(h.songs, n), slideIndex: n % 4 });
      await sleep(800);
    },
  },
  /** The whole long playlist, row after row, by its rows and Next, as an evening goes through it. */
  playlist: {
    times: 100,
    warm: 16,
    anHour: 230,
    once: async (h, n) => {
      if (n % 4 === 0)
        await must(h.win, { type: 'playItem', playlistId: h.playlist, itemId: pick(h.rows, (n / 4) * 31) });
      else await dispatch(h.win, { type: 'next' });
      await sleep(1000);
    },
  },
  pictures: {
    times: 60,
    warm: 12,
    anHour: 15,
    once: async (h, n) => {
      if (n % 6 === 0) await must(h.win, { type: 'goLive', presentationId: pick(h.songs, n), slideIndex: 0 });
      await must(h.win, {
        type: 'setBackground',
        background: { kind: 'media', mediaId: pick(h.pictures, n), media: 'image', fit: 'fill', loop: false },
      });
      await sleep(800);
    },
  },
  videos: {
    times: 60,
    warm: 6,
    anHour: 10,
    once: async (h, n) => {
      await must(h.win, {
        type: 'setBackground',
        background: { kind: 'media', mediaId: pick(h.videos, n), media: 'video', fit: 'fill', loop: false },
        slideOff: true,
      });
      await sleep(1500);
    },
  },
  /** The long playlist's six videos by Next, each loaded ahead while the one before plays. */
  nextVideos: {
    times: 60,
    warm: 6,
    anHour: 10,
    once: async (h, n) => {
      const first = h.rows.length - h.pictures.length - h.videos.length;
      if (n % h.videos.length === 0)
        await must(h.win, { type: 'playItem', playlistId: h.playlist, itemId: pick(h.rows, first) });
      else await must(h.win, { type: 'next' });
      await sleep(1500);
    },
  },
  lowerThirds: {
    times: 45,
    warm: 12,
    anHour: 60,
    once: async (h, n) => {
      await must(h.win, {
        type: 'showLowerThird',
        lowerThird: {
          id: `placeholder-lt-${String(n)}`,
          lines: [
            `Placeholder ${pick(['One', 'Two and a longer name', 'નમૂના નામ'], n)}`,
            'Placeholder role',
            '',
          ],
          look: {
            ...{ text: '#ffffff', band: '#101828', bandOpacity: 1, font: 'Noto Sans', weight: 700, size: 5 },
            ...{ align: 'left', bottom: 8, style: `lt30-${pick(designs, n * 7).id}` },
          },
          where: 'both',
          animation: 'slide-left-steady',
        },
      } as Command);
      await sleep(900);
      await dispatch(h.win, { type: 'hideLowerThird' });
      await sleep(600);
    },
  },
  timers: {
    times: 40,
    warm: 20,
    // A minute after a timer has gone its drawings are let go of.
    settle: 75_000,
    anHour: 10,
    once: (h, n) => timer(h, n, pick(TIMER_SHOWS, n)),
  },
  oneTimer: {
    times: 30,
    warm: 5,
    settle: 75_000,
    anHour: 10,
    once: (h, n) => timer(h, n, (process.env['A31_TIMER'] ?? 'flaps') as (typeof TIMER_SHOWS)[number]),
  },
  music: {
    times: 80,
    warm: 6,
    anHour: 15,
    once: async (h, n) => {
      await must(h.win, {
        type: 'playAudio',
        audio: {
          id: `placeholder-song-${String(n)}`,
          title: `Placeholder song ${String(n)}`,
          mediaId: pick(h.sounds, n),
          volume: 0.8,
          loop: false,
        },
      });
      await sleep(800);
    },
  },
  tools: {
    times: 50,
    warm: 8,
    anHour: 60,
    once: async (h, n) => {
      const one = n % 4;
      if (one === 0) {
        await openLibrary(h.win);
        await closeLibrary(h.win);
      } else await openSection(h.win, pick(['timers', 'lower-thirds', 'messages'] as const, one));
      await sleep(400);
    },
  },
  appearance: {
    times: 30,
    warm: 3,
    anHour: 5,
    once: async (h) => {
      await chooseMenuItem(h.app, 'appearance-window');
      const dialog = h.win.getByTestId('appearance-dialog');
      await dialog.locator('[role="radio"][data-choice]').first().waitFor({ state: 'visible' });
      await h.win.keyboard.press('Escape');
      await dialog.waitFor({ state: 'detached' });
    },
  },
  simple: { times: 12, warm: 2, anHour: 2, once: (h) => cube(h.win) },
  /** All that the volunteer's hand does in the longest sabha: library, gallery of timers, tools, playlist, mouse. */
  hands: {
    times: 35,
    warm: 7,
    anHour: 80,
    once: async (h, n) => {
      try {
        await pick(hands(h.win), n).act();
      } catch (error) {
        await h.win.keyboard.press('Escape');
        throw error;
      }
      await sleep(300);
    },
  },
  dust: { times: 10, warm: 1, anHour: 2, once: (h) => dust(h.win) },
  colours: { times: 10, warm: 1, anHour: 2, once: (h, n) => colour(h.app, h.win, n) },
  messages: {
    times: 40,
    warm: 8,
    anHour: 25,
    once: async (h, n) => {
      if (n % 2 === 0) {
        await must(h.win, {
          type: 'showMessage',
          message: { id: message, text: `Placeholder car ${String(n)}` },
        });
        await sleep(500);
        await dispatch(h.win, { type: 'hideMessage', messageId: message });
      } else {
        await must(h.win, { type: 'setStageMessage', text: `Placeholder note ${String(n)}`, flash: true });
        await sleep(500);
        await dispatch(h.win, { type: 'clearStageMessage' });
      }
      await sleep(300);
    },
  },
};

/** Chromium's own account of each process, four names deep, what is over half a megabyte. */
export async function allocated(
  app: ElectronApplication,
  file: string,
  pids: Record<string, number>,
): Promise<Record<string, Record<string, number>>> {
  await app.evaluate(async ({ contentTracing }, path) => {
    await contentTracing.startRecording({
      included_categories: ['disabled-by-default-memory-infra'],
      excluded_categories: ['*'],
      memory_dump_config: { triggers: [{ mode: 'detailed', periodic_interval_ms: 1500 }] },
    });
    await new Promise((resolve) => setTimeout(resolve, 6000));
    await contentTracing.stopRecording(path);
  }, file);
  interface Dump {
    ph?: string;
    pid?: number;
    args?: { dumps?: { allocators?: Record<string, { attrs?: Record<string, { value?: string }> }> } };
  }
  const { traceEvents } = JSON.parse(readFileSync(file, 'utf8')) as { traceEvents: Dump[] };
  rmSync(file, { force: true });
  return Object.fromEntries(
    Object.entries(pids).map(([name, pid]) => {
      const last = traceEvents.findLast((e) => e.ph === 'v' && e.pid === pid && e.args?.dumps?.allocators);
      const all: Record<string, number> = {};
      for (const [key, dump] of Object.entries(last?.args?.dumps?.allocators ?? {})) {
        // What a name deeper than four adds is in its parent already.
        if (key.split('/').length > 4) continue;
        // Each buffer and each page has its own name: summed under one.
        const kind = key.replace(/mailbox_[^/]*/gu, 'mailbox').replace(/0x[\da-f]+|[\da-f]{16,}|\d+/giu, '#');
        const mb = Number.parseInt(dump.attrs?.['size']?.value ?? '0', 16) / 1024 ** 2;
        all[kind] = (all[kind] ?? 0) + mb;
      }
      return [name, Object.fromEntries(Object.entries(all).filter(([, mb]) => mb >= 0.5))];
    }),
  );
}

export interface Reading {
  mb: Record<string, number>;
  pages: Record<string, PageReading>;
  allocators: Record<string, Record<string, number>>;
}

/** Everything off, collected (not with A31_COLLECT=0), settled: what each process and page still holds. */
export async function held(h: Hall, out: string, label: string, settle = 20_000): Promise<Reading> {
  for (const type of ['hideAudienceTimer', 'hideLowerThird', 'clearStageMessage', 'clearAll'] as const)
    await dispatch(h.win, { type });
  await sleep(settle);
  const collect = async () => {
    if (process.env['A31_COLLECT'] === '0') return;
    for (const cdp of Object.values(h.cdps)) await cdp.send('HeapProfiler.collectGarbage');
  };
  await collect();
  await sleep(2000);
  await collect();
  await sleep(3000);
  const processes = await readProcesses(h.app);
  const mb: Record<string, number> = {};
  for (const p of processes) mb[p.name] = (mb[p.name] ?? 0) + p.mb;
  const pages: Record<string, PageReading> = {};
  for (const [name, page] of Object.entries(h.pages)) {
    const cdp = h.cdps[name];
    if (cdp) pages[name] = await readPage(page, cdp);
  }
  const pids = Object.fromEntries(processes.filter((p) => p.mb > 40).map((p) => [p.name, p.pid]));
  const allocators = await allocated(h.app, join(out, `${label}.trace.json`), pids).catch(() => ({}));
  // Last, as it costs the page memory of its own: what is alive in one page, to be compared by kind of object.
  const look = h.cdps[process.env['A31_LOOK'] ?? ''];
  if (look) await takeSnapshot(look, join(out, `${label}.heapsnapshot`));
  return { mb, pages, allocators };
}

/** Every process is told that memory is short: what goes was a cache with a limit of its own, what stays is held. */
export async function pressed(h: Hall, out: string): Promise<Reading> {
  for (const cdp of Object.values(h.cdps))
    await cdp.send('Memory.simulatePressureNotification', { level: 'critical' });
  return held(h, out, 'pressed', 10_000);
}

/** One kind: warmed up, then `rounds` equal blocks, each read after it. */
export async function oneKind(
  h: Hall,
  name: string,
  out: string,
  rounds = 2,
  times = KINDS[name]?.times ?? 60,
): Promise<{ times: number; readings: Reading[]; faults: string[] }> {
  const kind = KINDS[name];
  if (!kind) throw new Error(`no kind ${name}`);
  const faults: string[] = [];
  let n = 0;
  const block = async (many: number) => {
    // Each block the very same things: what a thing loads once is in the first.
    for (let i = 0; i < many; i++, n++)
      await kind.once(h, i).catch((e: unknown) => {
        faults.push(`${name} ${String(n)}: ${(e as Error).message.split('\n')[0] ?? ''}`);
      });
  };
  await block(kind.warm);
  const readings = [await held(h, out, `${name}-0`, kind.settle)];
  for (let round = 1; round <= rounds; round++) {
    await block(times);
    readings.push(await held(h, out, `${name}-${String(round)}`, kind.settle));
  }
  return { times, readings, faults };
}

const r = (v: number) => String(Math.round(v));

/** In words: each process at each reading, and what the last block added. */
export function toldOf(name: string, times: number, readings: Reading[]): string {
  const kind = KINDS[name];
  const names = Object.keys(readings.at(-1)?.mb ?? {}).filter((p) => (readings.at(-1)?.mb[p] ?? 0) > 40);
  const all = readings.map((x) => Object.values(x.mb).reduce((a, b) => a + b, 0));
  const each = (v: number[]) => (((v.at(-1) ?? 0) - (v[0] ?? 0)) / Math.max(1, v.length - 1) / times) * 100;
  const lines = [
    `KIND ${name}, ${String(times)} times a block: all ${all.map(r).join(' ')} MB; the last block ${r((all.at(-1) ?? 0) - (all.at(-2) ?? 0))} MB, ${((((all.at(-1) ?? 0) - (all.at(-2) ?? 0)) / times) * (kind?.anHour ?? 0)).toFixed(0)} an hour of an evening`,
  ];
  for (const p of names) {
    const mb = readings.map((x) => x.mb[p] ?? 0);
    lines.push(`  ${p}: ${mb.map(r).join(' ')} MB, ${each(mb).toFixed(1)} per 100`);
  }
  for (const page of Object.keys(readings[0]?.pages ?? {})) {
    const of = (f: (p: PageReading) => number) =>
      readings.map((x) => (x.pages[page] ? r(f(x.pages[page])) : '-')).join('/');
    lines.push(
      `  page ${page}: heap ${of((p) => p.heapMb)} nodes ${of((p) => p.nodes)} listeners ${of((p) => p.listeners)} canvases ${of((p) => p.canvases)} (${of((p) => p.canvasMp)} MP) bitmaps ${of((p) => p.bitmaps)} (${of((p) => p.bitmapMp)} MP) audio nodes ${of((p) => p.audioNodes)}`,
    );
  }
  for (const p of names) {
    const [a, b, c] = readings.slice(-3).map((x) => x.allocators[p] ?? {});
    if (!a || !b || !c) continue;
    const grew = [...new Set([...Object.keys(b), ...Object.keys(c)])]
      .map((k) => ({ k, v: [a[k] ?? 0, b[k] ?? 0, c[k] ?? 0] }))
      .filter(({ v }) => Math.max(...v) - Math.min(...v) >= 3)
      .sort((x, y) => Math.abs((y.v[2] ?? 0) - (y.v[1] ?? 0)) - Math.abs((x.v[2] ?? 0) - (x.v[1] ?? 0)));
    if (grew.length > 0)
      lines.push(
        `  in ${p}: ${grew
          .slice(0, 14)
          .map(({ k, v }) => `${k} ${v.map(r).join('/')}`)
          .join(', ')}`,
      );
  }
  return lines.join('\n');
}
