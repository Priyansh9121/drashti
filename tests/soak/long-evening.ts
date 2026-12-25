import { type ChildProcess, spawn } from 'node:child_process';
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  rmSync,
  statfsSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import type { CDPSession, ElectronApplication, Page } from '@playwright/test';
import { DEFAULT_TIMER_LOOK, TIMER_SHOWS } from '../../src/shared/messages-and-timers/timer-look';
import designs from '../e2e/every-colour/a31-lower-thirds.json';
import { beepAfterFlash, beepTimes, flashTimes, median, readFrames, readSound } from '../e2e/video/av-sync';
import { type Device, device, networkOn, pairByQr, pairingCode } from '../e2e/helpers/shows/devices';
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
import { logLines } from '../e2e/helpers/log-lines';
import { freePort, streamPage, streamSoundPage, TEST_KEY } from '../e2e/helpers/shows/stream-helpers';
import { audioPage } from '../e2e/helpers/seeing/time-bar-helpers';
import { sizeOperatorWindow } from '../e2e/helpers/seeing/window-size';
import {
  evening,
  eveningMedia,
  type Happening,
  MINUTE,
  ROUND,
  ROUNDS,
  SONGS,
  songWords,
  VIDEOS,
} from './evening';
import { type Judged, judged, type Point, warmed } from './growth';
import { type AllocatorSummary, type SnapshotSummary, summarize, takeSnapshot } from './heap';
import {
  allocators,
  chromiumErrors,
  forgetLoads,
  frames,
  installMeter,
  type LongFrame,
  madeOf,
  pageHeap,
  pageOf,
  type PageReading,
  type ProcessReading,
  readMac,
  readPage,
  readProcesses,
  soundBehind,
} from './meters';

/*
 * The longest sabha (alpha.31, hard testing): the evening of evening.ts in the real app, in real time or pressed, with a
 * hall, a stage screen, the stream live to an FFmpeg on this computer that throws it away, a phone as a remote and a
 * tablet as a stage display. Every half minute everything is measured (meters.ts) and written down at once
 * (samples.jsonl), so that a run which stops half-way still says what it saw. At three points each page is looked
 * inside (heap snapshots, Chromium's own account of its memory), so that whatever grows has a name. The verdict: what
 * would reach a limit in eight hours is red.
 */

export interface LongRun {
  /** How long it goes on (real minutes), and how many minutes of the evening pass in one of them. */
  minutes: number;
  pace: number;
  out: string;
  media: string;
  ffmpeg: string;
}

interface Sample {
  /** Real hours since the evening began, and hours of the evening. */
  hour: number;
  evening: number;
  processes: ProcessReading[];
  pages: Record<string, PageReading>;
  /** The hall's, the stage's and the stream's frames for a second and a half. */
  frames: Record<string, { count: number; longest: number; p95: number }>;
  /** The sound behind the picture (ms), where a video plays. */
  hallSound: number | null;
  streamSound: number | null;
  droppedVideo: { shown: number; dropped: number };
  mainHeapMb: number;
  mainLoopP99Ms: number;
  mainWaits: number;
  stream: { state: string; fps: number | null; dropped: number };
  phone: boolean;
  logMb: number;
  freeGb: number;
  mac: { load: number; swapGb: number };
}
interface Rest {
  hour: number;
  /** Of one core (%), each process: with nothing live, and with a slide that stands. */
  nothing: Record<string, number>;
  slide: Record<string, number>;
}
export interface Verdict {
  red: string[];
  /** What grows for certain, but reaches no limit. */
  grows: string[];
  text: string;
}

const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, Math.max(0, ms)));
/** The longest a page's step may take before it is given up and said. */
const HAND_MS = 15_000;
/** A timer that is never shown nor deleted: its look is opened again and again while the others come and go. */
export const STANDING = 'Placeholder tea break';
/**
 * Only what alpha.30 has too (A31_SOAK_PLAIN=1): its timers in letters, as it knows no others. The same evening on both,
 * to see which of the memory is new.
 */
export const PLAIN = process.env['A31_SOAK_PLAIN'] === '1';

/** In a real mandir: what may never be passed, the evening's whole length and longer. */
const LIMITS = {
  /** Of a computer with 8 GB, whose system and other programs need three. */
  all: 5000,
  main: 1000,
  gpu: 2500,
  window: 1500,
  heap: 1000,
  nodes: 100_000,
  listeners: 30_000,
  audioNodes: 500,
  canvases: 1500,
  /** Megapixels: four bytes each. */
  canvasMp: 250,
  bitmaps: 300,
  bitmapMp: 100,
  /** An app started from the Finder may have 256 open unless it asks for more. */
  files: 1000,
  mainWaits: 2000,
  hallSoundMs: 100,
  streamSoundMs: 100,
  logMb: 200,
} as const;

/** An FFmpeg standing in for YouTube, throwing away what it is sent; started again whenever it ends. */
export function youtube(ffmpeg: string, port: number): { stop(): void } {
  let child: ChildProcess | null = null;
  let over = false;
  const start = () => {
    child = spawn(
      ffmpeg,
      [
        ...['-hide_banner', '-loglevel', 'error', '-listen', '1', '-i'],
        ...[`rtmp://127.0.0.1:${String(port)}/live2/${TEST_KEY}`, '-c', 'copy', '-f', 'null', '-'],
      ],
      { stdio: 'ignore' },
    );
    child.once('exit', () => {
      if (!over) setTimeout(start, 500);
    });
  };
  start();
  return {
    stop: () => {
      over = true;
      child?.kill('SIGKILL');
    },
  };
}

type Command = Parameters<PageGlobals['drashti']['engine']['dispatch']>[0];

export async function longEvening(run: LongRun): Promise<Verdict> {
  const { pace, out } = run;
  mkdirSync(out, { recursive: true });
  const list = evening(run.minutes * pace);
  // A31_SOAK_WHOLE=1: the whole evening's songs and videos in the playlist, however short the run.
  const rounds =
    process.env['A31_SOAK_WHOLE'] === '1'
      ? ROUNDS
      : Math.min(ROUNDS, Math.ceil((run.minutes * pace * MINUTE) / ROUND));
  const media = eveningMedia(run.ffmpeg, run.media, rounds);
  const recordings = join(out, 'recordings');
  rmSync(recordings, { recursive: true, force: true });
  mkdirSync(recordings);
  const file = (name: string) => join(out, name);
  for (const name of ['samples.jsonl', 'events.txt', 'rests.json', 'inside.json', 'report.md'])
    rmSync(file(name), { force: true });

  let began = Date.now();
  const hour = () => (Date.now() - began) / (60 * MINUTE);
  const faults: string[] = [];
  const note = (what: string) => {
    const line = `${(hour() * 60).toFixed(1).padStart(6)} min  ${what}`;
    appendFileSync(file('events.txt'), `${line}\n`);
    console.log(`x3 ${line}`);
  };
  const fault = (what: string) => {
    faults.push(`${(hour() * 60).toFixed(1)} min: ${what}`);
    note(`FAULT: ${what}`);
  };

  const port = await freePort();
  const receiver = youtube(run.ffmpeg, port);
  const { app, userData } = await launchApp({
    DRASHTI_WINDOWED_OUTPUTS: '1',
    DRASHTI_EXTRA_DISPLAYS: '2',
    DRASHTI_TEST_NETWORK_LOCAL: '1',
    // As a new Drashti starts: the lights, the showpieces.
    DRASHTI_TEST_MOTION_AT_START: 'lively',
    ...(process.env['A31_SOAK_ENV']
      ? (JSON.parse(process.env['A31_SOAK_ENV']) as Record<string, string>)
      : {}),
  });
  let stopped = '';
  app.process().once('exit', (code, signal) => {
    stopped = `Drashti stopped by itself (${String(code ?? signal)})`;
  });
  // What Chromium itself complains of: how often, on which page, and what went on.
  const errors = new Map<string, number>();
  let last = 'the start';
  let lastHand = '';
  chromiumErrors(app, (pid, words) => {
    const kind = words.replace(/0x[\da-f]+|\d{4,}/gu, '#');
    const times = (errors.get(kind) ?? 0) + 1;
    errors.set(kind, times);
    const when = `after ${last}${lastHand && `, the hand at ${lastHand}`}`;
    if (times <= (words.includes('tile memory') ? 200 : 20))
      void pageOf(app, pid)
        .catch(() => 'unknown')
        .then((page) => {
          note(`Chromium, ${page}: ${words.slice(0, 300)} (${when})`);
        });
  });
  let phone: Device | null = null;
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await sizeOperatorWindow(app, win, { width: 1440, height: 860 });
    win.setDefaultTimeout(HAND_MS);
    const s = await setUp(app, win, media, port, recordings, rounds);
    const { show } = s;
    ({ phone } = s);
    const filesAllowed = await app.evaluate(() => {
      const report = process.report.getReport() as {
        userLimits?: Record<string, { soft?: number | string }>;
      };
      return report.userLimits?.['open_files']?.soft ?? null;
    });
    note(`the main process may have ${String(filesAllowed)} files open`);
    note(
      `set up: ${String(list.length)} happenings in ${String(run.minutes)} minutes, ${String(rounds)} rounds`,
    );

    const pages: Record<string, Page> = {
      operator: win,
      hall: s.hall,
      stage: s.stage,
      audio: await audioPage(app),
      stream: await streamPage(app),
      streamSound: await streamSoundPage(app),
      phone: s.phone.page,
      tablet: s.tablet,
    };
    const cdps: Record<string, CDPSession> = {};
    for (const [name, page] of Object.entries(pages)) {
      page.on('crash', () => {
        fault(`the page of ${name} crashed`);
      });
      await page.evaluate(installMeter);
      const cdp = await page.context().newCDPSession(page);
      // By the thread's own clock: what else the computer does is not in it.
      await cdp.send('Performance.enable', { timeDomain: 'threadTicks' });
      cdps[name] = cdp;
      if (!(await forgetLoads(page)))
        note(`Playwright's records of the loads of ${name} are counted in its memory`);
    }

    // ---- what is measured --------------------------------------------------------------------------------
    const samples: Sample[] = [];
    const rests: Rest[] = [];
    const inside: {
      label: string;
      hour: number;
      snapshots: Record<string, SnapshotSummary>;
      footprint: Record<string, Record<string, number>>;
      allocators: Record<string, AllocatorSummary>;
    }[] = [];
    const recorded: { hour: number; behindMs: number; flashes: number; furthestMs: number }[] = [];
    const longFrames: (LongFrame & { page: string; minute: number })[] = [];
    let stood = 0;
    /** Hours of the evening so far: the rests are none of it. */
    const played = () => Math.max(0, Date.now() - began - stood) * (pace / (60 * MINUTE));
    /** While true nobody else touches the app: a rest is being measured, or a page looked inside. */
    let still = false;
    /** The hand is in the middle of something, or a measure is being taken: a rest and a look inside wait for it. */
    const doing = new Set<string>();
    const nobody = async (but: string): Promise<void> => {
      for (let i = 0; i < 1200 && [...doing].some((d) => d !== but); i++) await sleep(100);
    };
    const alone = async (who: string, act: () => Promise<unknown>): Promise<void> => {
      doing.add(who);
      try {
        await act();
      } finally {
        doing.delete(who);
      }
    };

    const health = () =>
      app.evaluate(() => {
        const d = (
          globalThis as unknown as {
            drashtiDiagnostics?: {
              processesGone?: { type: string; reason?: string; exitCode?: number }[];
              watchdog?: { events: { kind: string }[] };
              heapAfterCollection?: () => number;
              loopDelay?: { percentile(p: number): number; reset(): void };
            };
          }
        ).drashtiDiagnostics;
        const p99 = (d?.loopDelay?.percentile(99) ?? 0) / 1e6;
        d?.loopDelay?.reset();
        return {
          p99,
          heapMb: d?.heapAfterCollection?.() ?? 0,
          waits: process.getActiveResourcesInfo().length,
          gone: (d?.processesGone ?? []).map(
            (g) => `${g.type} ${g.reason ?? ''} ${String(g.exitCode ?? '')}`,
          ),
          watchdog: (d?.watchdog?.events ?? [])
            .filter((e) => ['crashed', 'hung', 'gave-up'].includes(e.kind))
            .map((e) => e.kind),
        };
      });
    let goneBefore = 0;
    let watchedBefore = 0;

    const measure = async (): Promise<void> => {
      const at = hour();
      const evening = played();
      const [processes, state] = await Promise.all([readProcesses(app), health()]);
      const read: Record<string, PageReading> = {};
      for (const [name, page] of Object.entries(pages)) {
        const cdp = cdps[name];
        if (!cdp) continue;
        const r = await readPage(page, cdp);
        read[name] = r;
        for (const l of r.long)
          if (l.ms >= 100) longFrames.push({ ...l, page: name, minute: (l.at - began) / MINUTE });
      }
      const [hall, stage, stream] = await Promise.all([
        frames(s.hall),
        frames(s.stage),
        frames(pages['stream'] ?? win),
      ]);
      const [hallSound, streamSound] = await Promise.all([
        soundBehind(s.hall, pages['audio'] ?? win),
        soundBehind(pages['stream'] ?? win, pages['streamSound'] ?? win),
      ]);
      const droppedVideo = await s.hall.evaluate(() => {
        const q = [...document.querySelectorAll('video')].map((v) => v.getVideoPlaybackQuality());
        return {
          shown: q.reduce((n, v) => n + v.totalVideoFrames, 0),
          dropped: q.reduce((n, v) => n + v.droppedVideoFrames, 0),
        };
      });
      const status = await win.evaluate(async () => {
        const d = (globalThis as PageGlobals).drashti;
        const [a, b] = [await d.stream.status(), await d.network.status()];
        return { live: a.live, phones: b.connected };
      });
      for (const g of state.gone.slice(goneBefore)) fault(`a process stopped: ${g}`);
      goneBefore = state.gone.length;
      for (const g of state.watchdog.slice(watchedBefore)) fault(`the watchdog: a window ${g}`);
      watchedBefore = state.watchdog.length;
      if (status.live.state !== 'live') fault(`the stream is ${status.live.state}`);
      if (status.phones < 2) fault(`${String(status.phones)} of the phone and the tablet connected`);
      const disk = statfsSync(out);
      const sample: Sample = {
        hour: at,
        evening,
        processes,
        pages: read,
        frames: { hall, stage, stream },
        hallSound,
        streamSound,
        droppedVideo,
        mainHeapMb: state.heapMb,
        mainLoopP99Ms: state.p99,
        mainWaits: state.waits,
        stream: { state: status.live.state, fps: status.live.fps, dropped: status.live.droppedFrames },
        phone: status.phones >= 2,
        logMb: logSize(userData),
        freeGb: (disk.bavail * disk.bsize) / 1024 ** 3,
        mac: await readMac(),
      };
      samples.push(sample);
      appendFileSync(file('samples.jsonl'), `${JSON.stringify(sample)}\n`);
      const mb = (name: string) => Math.round(processes.find((p) => p.name === name)?.mb ?? 0);
      const total = Math.round(processes.reduce((n, p) => n + p.mb, 0));
      console.log(
        `x3 ${(at * 60).toFixed(1).padStart(6)} min  all ${String(total)} MB (main ${String(mb('main'))}, gpu ${String(mb('gpu'))}, operator ${String(mb('index'))}, hall ${String(mb('output 1'))}), nodes ${String(read['operator']?.nodes ?? 0)}/${String(read['hall']?.nodes ?? 0)}, hall canvases ${String(read['hall']?.canvases ?? 0)} of ${(read['hall']?.canvasMp ?? 0).toFixed(0)} MP, sound ${String(hallSound)}/${String(streamSound)} ms, hall frame ${String(hall.longest)} ms, stream ${status.live.state}, free ${sample.freeGb.toFixed(1)} GB; operator’s longest ${JSON.stringify(read['operator']?.long.map((l) => [l.ms, l.before, l.styles]) ?? [])}; the Mac: load ${String(sample.mac.load)}, swap ${String(sample.mac.swapGb)} GB`,
      );
      if (sample.freeGb < 8) throw new Error('less than 8 GB free on the disk: the run stops itself');
    };

    /** Each process's work over a while in which nothing happens (% of one core). */
    const atRest = async (ms: number): Promise<Record<string, number>> => {
      await app.evaluate(({ app: a }) => a.getAppMetrics().length);
      await sleep(ms);
      const all = await readProcesses(app);
      const own: Record<string, number> = {};
      for (const p of all) own[p.name] = Math.round(((own[p.name] ?? 0) + p.cpu) * 10) / 10;
      return own;
    };

    const lookInside = async (label: string): Promise<void> => {
      still = true;
      await nobody('hand');
      const from = Date.now();
      try {
        const all = await readProcesses(app);
        const pids = Object.fromEntries(all.map((p) => [p.name, p.pid]));
        for (const [name, page] of Object.entries(pages)) {
          const cdp = cdps[name];
          const heap = file(`${label}-${name}.heapsnapshot`);
          // The phone's and the tablet's are pages of a browser of their own, not windows of Drashti.
          if (page !== s.phone.page && page !== s.tablet) await pageHeap(app, page, heap);
          else if (cdp) await takeSnapshot(cdp, heap);
        }
        const heaps = Date.now();
        const footprint: Record<string, Record<string, number>> = {};
        for (const p of all) if (p.mb > 40) footprint[p.name] = await madeOf(p.pid);
        const prints = Date.now();
        inside.push({
          label,
          hour: hour(),
          snapshots: {},
          footprint,
          allocators: await allocators(app, out, label, hour(), pids),
        });
        note(
          `the heaps took ${String(heaps - from)} ms, the footprints ${String(prints - heaps)}, the allocators ${String(Date.now() - prints)}`,
        );
        writeFileSync(file('inside.json'), JSON.stringify(inside));
        // What waited while the pages were looked into is not theirs.
        for (const [name, page] of Object.entries(pages)) {
          const cdp = cdps[name];
          if (cdp) await readPage(page, cdp);
        }
      } finally {
        still = false;
        stood += Date.now() - from;
      }
      note(`looked inside (${label}), ${String(Math.round((Date.now() - from) / 1000))} s`);
    };

    /**
     * The heaps, summed up by kind once the evening is over: reading one of 200 MB holds everything here for a minute and
     * a half on a busy computer. With A31_SOAK_KEEP=1 the files stay, to see what holds a thing.
     */
    const sumUp = (): void => {
      for (const look of inside)
        for (const name of Object.keys(pages)) {
          const heap = file(`${look.label}-${name}.heapsnapshot`);
          if (!existsSync(heap)) continue;
          look.snapshots[name] = summarize(heap, `${look.label}-${name}`, look.hour * 60);
          if (process.env['A31_SOAK_KEEP'] !== '1') rmSync(heap, { force: true });
        }
      writeFileSync(file('inside.json'), JSON.stringify(inside));
    };

    /** Twelve seconds of the flash and the beep, recorded as the stream sends them: sound against picture for the hall at home. */
    const soundCheck = async (): Promise<void> => {
      const before = new Set(readdirSync(recordings));
      await dispatch(win, {
        type: 'setBackground',
        background: { kind: 'media', mediaId: show.flash, media: 'video', fit: 'fill', loop: true },
        slideOff: true,
      });
      await sleep(6000);
      const on = await win.evaluate(() => (globalThis as PageGlobals).drashti.stream.startRecording());
      if (!on.ok) throw new Error(`no recording: ${on.message}`);
      await sleep(14_000);
      await win.evaluate(() => (globalThis as PageGlobals).drashti.stream.stopRecording());
      let made = '';
      for (let i = 0; i < 30 && made === ''; i++) {
        await sleep(500);
        const state = await win.evaluate(
          async () => (await (globalThis as PageGlobals).drashti.stream.status()).recording.state,
        );
        if (state === 'off') made = readdirSync(recordings).find((f) => !before.has(f)) ?? '';
      }
      if (made === '') throw new Error('no recording was kept');
      const path = join(recordings, made);
      const flashes = flashTimes(readFrames(run.ffmpeg, path));
      const behind = beepAfterFlash(flashes, beepTimes(readSound(run.ffmpeg, path)));
      const middle = median(behind);
      if (middle === null || behind.length < 6)
        throw new Error(
          `${String(flashes.length)} flashes and ${String(behind.length)} beeps with them in a recording of 14 s`,
        );
      const furthest = Math.max(...behind.map((b) => Math.abs(b - middle)));
      recorded.push({
        hour: hour(),
        behindMs: Math.round(middle * 1000),
        flashes: behind.length,
        furthestMs: Math.round(furthest * 1000),
      });
      note(
        `recorded: the sound ${String(Math.round(middle * 1000))} ms behind the picture, ${String(behind.length)} flashes, the furthest ${String(Math.round(furthest * 1000))} ms from that`,
      );
      rmSync(path, { force: true });
    };

    /** A step whose failure is said, and the evening goes on. */
    const tried = async (what: string, act: () => Promise<unknown>): Promise<void> => {
      try {
        await act();
      } catch (error) {
        if (stopped) return;
        fault(`${what}: ${(error as Error).message.split('\n').slice(0, 6).join(' | ').slice(0, 600)}`);
      }
    };

    const rest = async (n: number): Promise<void> => {
      still = true;
      await nobody('');
      still = true;
      const from = Date.now();
      const span = pace === 1 ? 20_000 : 10_000;
      try {
        for (const type of ['hideAudienceTimer', 'hideLowerThird', 'clearStageMessage', 'clearAll'] as const)
          await dispatch(win, { type });
        await sleep(5000);
        const nothing = await atRest(span);
        // The showpieces: only while nothing is live, for the mouse.
        await tried('a playlist deleted and brought back', () => dust(win));
        await tried('Simple Mode and back', () => cube(win));
        await tried('another colour', () => colour(app, win, n));
        await dispatch(win, { type: 'goLive', presentationId: show.songs[0] ?? '', slideIndex: 0 });
        await win.mouse.move(700, 850);
        await sleep(6000);
        const slide = await atRest(span);
        rests.push({ hour: hour(), nothing, slide });
        writeFileSync(file('rests.json'), JSON.stringify(rests));
        note(`rest: nothing live ${said(nothing)}; a slide standing ${said(slide)}`);
        await tried('sound against picture in a recording', soundCheck);
      } finally {
        still = false;
        stood += Date.now() - from;
      }
    };

    // ---- the evening ---------------------------------------------------------------------------------------
    const timerMs = Math.max(12_000, 90_000 / pace);
    let timers: string[] = [];
    let timerOff = null as NodeJS.Timeout | null;
    let late = 0;
    let slides = 0;
    const counts: Partial<Record<Happening['what'], number>> = {};
    const act = async (h: Happening): Promise<void> => {
      switch (h.what) {
        case 'song': {
          const n = h.n % show.songs.length;
          await dispatch(win, { type: 'clearLayer', layer: 'audio' });
          await dispatch(win, {
            type: 'setBackground',
            background: {
              kind: 'media',
              mediaId: show.pictures[h.n % 8] ?? '',
              media: 'image',
              fit: 'fill',
              loop: false,
            },
          });
          await must(win, { type: 'playItem', playlistId: show.playlist, itemId: show.songItems[n] ?? '' });
          await must(win, {
            type: 'playAudio',
            audio: {
              id: `placeholder-song-${String(h.n)}`,
              title: `Placeholder song ${String(h.n + 1)}`,
              mediaId: show.sounds[n] ?? '',
              volume: 0.8,
              loop: false,
            },
          });
          slides++;
          break;
        }
        case 'next':
          slides++;
          await dispatch(win, { type: 'next' });
          // One in twenty-five while the second volunteer looks through the phone's pages.
          if (h.n % 25 === 7)
            for (const tab of ['playlist', 'chat', 'show'])
              await s.phone.page.getByTestId(`remote-tab-${tab}`).click({ timeout: 5000 });
          break;
        case 'video':
          await dispatch(win, { type: 'clearLayer', layer: 'audio' });
          await must(win, {
            type: 'playItem',
            playlistId: show.playlist,
            itemId: show.videoItems[h.n % show.videoItems.length] ?? '',
          });
          break;
        case 'timer': {
          const shown = PLAIN ? {} : { digits: TIMER_SHOWS[h.n % TIMER_SHOWS.length] ?? 'sand' };
          const id = await win.evaluate(
            async ({ look, n, timerMs }) => {
              const d = (globalThis as PageGlobals).drashti;
              const made = await d.timers.create({
                name: `Placeholder timer ${String(n + 1)}`,
                kind: 'countdown',
                durationMs: timerMs,
                targetTime: null,
                allowsOverrun: false,
                look,
              });
              if (!made.ok) throw new Error(made.message);
              return made.id;
            },
            {
              n: h.n,
              timerMs,
              look: {
                ...DEFAULT_TIMER_LOOK,
                ...shown,
                label: 'Placeholder begins in',
                place: h.n % 4 === 3 ? ('top-right' as const) : ('full' as const),
                atZero: (['stay', 'message', 'gone', 'wallpaper'] as const)[h.n % 4] ?? 'stay',
                stage: true,
              },
            },
          );
          await must(win, { type: 'startTimer', timerId: id });
          await must(win, { type: 'showAudienceTimer', timerId: id });
          timerOff = setTimeout(() => {
            void tried('a timer taken down', async () => {
              await dispatch(win, { type: 'hideAudienceTimer' });
              timers = [...timers, id];
              // The last three stay in the library, whose pictures are made ahead (ShowsAhead.tsx).
              while (timers.length > 3)
                await win.evaluate(
                  (old) => (globalThis as PageGlobals).drashti.timers.remove(old),
                  timers.shift() ?? '',
                );
            });
          }, timerMs + 5000);
          break;
        }
        case 'lowerThird': {
          const design = designs[(h.n * 7) % designs.length];
          await must(win, {
            type: 'showLowerThird',
            lowerThird: {
              id: `placeholder-lt-${String(h.n)}`,
              lines: [
                `Placeholder ${['One', 'Two and a longer name', 'નમૂના નામ'][h.n % 3] ?? ''}`,
                'Placeholder role',
                '',
              ],
              look: {
                text: '#ffffff',
                band: '#101828',
                bandOpacity: 1,
                font: 'Noto Sans',
                weight: 700,
                size: 5,
                align: 'left',
                bottom: 8,
                style: `lt30-${design?.id ?? 'ST-01'}`,
              },
              where: 'both',
              animation: 'slide-left-steady',
            },
          } as Command);
          break;
        }
        case 'lowerThirdOff':
          await dispatch(win, { type: 'hideLowerThird' });
          break;
        case 'message':
          await must(win, {
            type: 'showMessage',
            message: { id: 'placeholder-parking', text: `Placeholder car ${String(h.n)} please move` },
          });
          break;
        case 'messageOff':
          await dispatch(win, { type: 'hideMessage', messageId: 'placeholder-parking' });
          break;
        case 'stageMessage':
          await must(win, { type: 'setStageMessage', text: `Placeholder note ${String(h.n)}`, flash: true });
          break;
        case 'stageMessageOff':
          await dispatch(win, { type: 'clearStageMessage' });
          break;
        case 'rest':
          await rest(h.n);
          break;
      }
    };

    began = Date.now();
    waits.length = 0;
    const length = run.minutes * MINUTE;
    let over = false;
    const conductor = async (): Promise<void> => {
      for (const h of list) {
        const due = () => began + stood + h.at / pace;
        while (Date.now() < due() && !stopped) await sleep(Math.min(500, due() - Date.now()));
        if (stopped) return;
        while (still) await sleep(100);
        late = Math.max(late, Date.now() - due());
        counts[h.what] = (counts[h.what] ?? 0) + 1;
        last = `${h.what} ${String(h.n)}`;
        await tried(`${h.what} ${String(h.n)}`, () => act(h));
      }
      while (Date.now() < began + stood + length && !stopped) await sleep(250);
    };
    const sampler = async (): Promise<void> => {
      let next = Date.now() + 5000;
      while (!over && !stopped) {
        await sleep(Math.min(500, Math.max(50, next - Date.now())));
        if (Date.now() < next || still) continue;
        next = Math.max(next + 30_000, Date.now() + 5000);
        await alone('meter', measure);
      }
    };
    /** What the volunteer's hand does meanwhile, one thing after another; and the three looks inside. */
    const hand = async (): Promise<void> => {
      const all = hands(win);
      const looks = [0.12, 0.55].map((part) => ({ at: part * run.minutes * pace, done: false }));
      let next = Date.now() + 4000;
      for (let i = 0; !over && !stopped;) {
        await sleep(250);
        if (still) continue;
        const look = looks.find((l) => !l.done && played() * 60 >= l.at);
        if (look) {
          look.done = true;
          await alone('hand', () =>
            tried('a look inside', () => lookInside(look === looks[0] ? 'warm' : 'middle')),
          );
        } else if (Date.now() >= next) {
          const one = all[i++ % all.length];
          if (one)
            await alone('hand', () =>
              tried(`the hand: ${one.what}`, async () => {
                lastHand = one.what;
                try {
                  await one.act();
                } catch (error) {
                  // What it left open must not stand before all that comes after.
                  await win.keyboard.press('Escape');
                  throw error;
                }
              }),
            );
          next = Date.now() + (pace === 1 ? 45_000 : 7000);
        }
      }
    };
    const both = Promise.all([sampler(), hand()]);
    // Said where it happens, and heard at the end.
    both.catch(() => undefined);
    await conductor();
    over = true;
    if (timerOff) await sleep(timerMs + 6000);
    await both;
    if (stopped) faults.push(stopped);
    else {
      await tried('the last rest', () => rest(99));
      await tried('the last look inside', () => lookInside('end'));
      await tried('the last measures', measure);
    }
    sumUp();
    note(
      `over: ${String(slides)} slides, ${JSON.stringify(counts)}, the latest ${String(Math.round(late))} ms after its time`,
    );

    return judge({
      run,
      samples,
      rests,
      recorded,
      longFrames,
      faults,
      inside,
      counts,
      slides,
      late,
      began,
      errors,
      file,
      userData,
    });
  } finally {
    receiver.stop();
    await phone?.close().catch(() => undefined);
    if (!stopped) {
      await app
        .windows()[0]
        ?.evaluate(() => (globalThis as PageGlobals).drashti.stream.end({ confirmed: true }))
        .catch(() => undefined);
      await app.close().catch(() => undefined);
    }
    rmSync(recordings, { recursive: true, force: true });
  }
}

const said = (all: Record<string, number>): string =>
  Object.entries(all)
    .filter(([, v]) => v >= 0.5)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([k, v]) => `${k} ${String(v)}`)
    .join(', ') || 'none';

function logSize(userData: string): number {
  const dir = join(userData, 'logs');
  if (!existsSync(dir)) return 0;
  return readdirSync(dir).reduce((n, f) => {
    try {
      return n + sizeMb(join(dir, f));
    } catch {
      return n;
    }
  }, 0);
}
const sizeMb = (path: string): number => statSync(path).size / 1024 ** 2;

/** How long each press waited for its answer: from the window's side, through the main process and back. */
const waits: { what: string; at: number; ms: number }[] = [];
const dispatch = async (win: Page, command: Command) => {
  const at = Date.now();
  try {
    return await win.evaluate((c) => (globalThis as PageGlobals).drashti.engine.dispatch(c), command);
  } finally {
    waits.push({ what: command.type, at, ms: Date.now() - at });
  }
};
/** What a press waited, kind by kind; and the longest ten, with the minute of the clock each came at. */
function waited(began: number): string[] {
  const minute = (at: number): string => ((at - began) / MINUTE).toFixed(1);
  const kinds = [...new Set(waits.map((w) => w.what))].sort();
  return [
    '| | presses | a usual one (ms) | one in a hundred takes longer than | the longest |',
    '|---|---:|---:|---:|---:|',
    ...kinds.map((what) => {
      const ms = waits
        .filter((w) => w.what === what)
        .map((w) => w.ms)
        .sort((a, b) => a - b);
      const of = (part: number): string => String(ms[Math.min(ms.length - 1, Math.floor(ms.length * part))]);
      return `| ${what} | ${String(ms.length)} | ${of(0.5)} | ${of(0.99)} | ${of(1)} |`;
    }),
    '',
    `The longest: ${[...waits]
      .sort((a, b) => b.ms - a.ms)
      .slice(0, 10)
      .map((w) => `${w.what} ${String(w.ms)} ms at ${minute(w.at)} min`)
      .join(', ')}.`,
  ];
}
async function must(win: Page, command: Command): Promise<void> {
  const done = await dispatch(win, command);
  if (!done.ok) throw new Error(`${command.type} was refused: ${done.message}`);
}

interface Show {
  playlist: string;
  songs: string[];
  songItems: string[];
  videoItems: string[];
  sounds: string[];
  pictures: string[];
  flash: string;
}

/** The library, the screens, the stream, the phone and the tablet. */
async function setUp(
  app: ElectronApplication,
  win: Page,
  media: ReturnType<typeof eveningMedia>,
  port: number,
  recordings: string,
  rounds: number,
): Promise<{ show: Show; hall: Page; stage: Page; phone: Device; tablet: Page }> {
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
  for (let i = 0; i < 120 && outputPages(app).length < 2; i++) await sleep(250);
  const byRole = new Map<string, Page>();
  for (const page of outputPages(app)) {
    await outputReady(page);
    byRole.set((await page.getByTestId('output-root').getAttribute('data-role')) ?? '', page);
  }
  const [hall, stage] = [byRole.get('audience'), byRole.get('stage')];
  if (!hall || !stage) throw new Error('no hall or no stage screen');

  await win.evaluate(
    async ({ name, look }) => {
      const made = await (globalThis as PageGlobals).drashti.timers.create({
        name,
        kind: 'countdown',
        durationMs: 600_000,
        targetTime: null,
        allowsOverrun: false,
        look,
      });
      if (!made.ok) throw new Error(made.message);
    },
    { name: STANDING, look: { ...DEFAULT_TIMER_LOOK, ...(PLAIN ? {} : { digits: 'flaps' as const }) } },
  );

  const ids = await importAndGetIds(win, [...media.videos, ...media.songs, ...media.pictures, media.flash]);
  const [videos, sounds, pictures] = [
    ids.slice(0, media.videos.length),
    ids.slice(media.videos.length, media.videos.length + media.songs.length),
    ids.slice(-9, -1),
  ];
  const words = Array.from({ length: Math.min(SONGS, 3 * rounds) }, (_, n) => songWords(n));
  const show = await win.evaluate(
    async ({ words, videos, wall }) => {
      const d = (globalThis as PageGlobals).drashti;
      const songs: string[] = [];
      for (const [n, text] of words.entries()) {
        const made = await d.library.newFromWords(`Placeholder song ${String(n + 1)}`, text);
        if (!made.ok) throw new Error(made.message);
        songs.push(made.id);
      }
      await d.library.setDefaultTransition({ kind: 'dissolve', durationMs: 700 });
      const list = await d.playlists.create('Placeholder evening', null, false);
      if (!list.ok) throw new Error(list.message);
      const playlist = list.ids[0] ?? '';
      const items = [
        ...songs.map((presentationId) => ({ kind: 'presentation' as const, presentationId })),
        ...videos.map((mediaId) => ({ kind: 'media' as const, mediaId })),
      ];
      const added = await d.playlists.addItems(playlist, null, items);
      if (!added.ok) throw new Error(added.message);
      const rows = (await d.playlists.items(playlist)).map((i) => i.id);
      for (const name of ['Placeholder spare one', 'Placeholder spare two'])
        await d.playlists.create(name, null, false);
      const wallpaper = await d.wallpapers.add([wall], null);
      if (wallpaper.ok) await d.wallpapers.choose(wallpaper.ids[0] ?? null);
      return {
        playlist,
        songs,
        songItems: rows.slice(0, songs.length),
        videoItems: rows.slice(songs.length),
      };
    },
    { words, videos, wall: pictures[0] ?? '' },
  );
  if (show.videoItems.length !== videos.length || videos.length < Math.min(VIDEOS, 2 * rounds))
    throw new Error('not every song and video is in the playlist');

  // Conversions and thumbnails first: they are not the evening's.
  await win.getByTestId('playlist-node').filter({ hasText: 'Placeholder evening' }).click();

  await app.evaluate(({ dialog }, into) => {
    dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [into] });
  }, recordings);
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
      const folder = await d.stream.pickFolder();
      if (!folder.ok) return folder.message;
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

  const { base } = await networkOn(win);
  const phone = await device('chromium');
  await pairByQr(phone.page, base, await pairingCode(win, 'remote', 'Placeholder phone'), '/remote');
  await phone.page.locator('[data-testid="connection"][data-state="online"]').waitFor({ state: 'visible' });
  const second = await phone.browser.newContext({ viewport: { width: 1024, height: 768 }, bypassCSP: true });
  const tablet = await second.newPage();
  await pairByQr(tablet, base, await pairingCode(win, 'stage', 'Placeholder tablet'), '/stage');
  return { show: { ...show, sounds, pictures, flash: ids.at(-1) ?? '' }, hall, stage, phone, tablet };
}

// ---- the volunteer's hand ------------------------------------------------------------------------------

/** Things a volunteer does in the window while the show goes on. */
export function hands(win: Page): { what: string; act: () => Promise<unknown> }[] {
  /** The mouse over the bar and the columns: the light in the metal follows it. */
  const light = async () => {
    for (const y of [26, 120, 430, 700]) {
      await win.mouse.move(40, y);
      await win.mouse.move(1400, y, { steps: 40 });
    }
  };
  return [
    { what: 'the light follows the mouse', act: light },
    {
      what: 'the library opened, searched and closed',
      act: async () => {
        const library = await openLibrary(win);
        const search = library.getByRole('searchbox').first();
        if (await search.count()) {
          await search.fill('song 1');
          await search.fill('');
        }
        await closeLibrary(win);
      },
    },
    { what: 'the light again', act: light },
    {
      what: 'the gallery of timers',
      act: async () => {
        await openSection(win, 'timers');
        const row = win.getByTestId('timers').getByTestId('timer-row').filter({ hasText: STANDING });
        await row.getByRole('button', { name: 'How it looks for the audience…' }).click();
        const look = win.getByTestId('timer-look');
        for (const show of PLAIN ? [] : ['volcano', 'lotus', 'liquid'])
          await look.getByTestId(`timer-digits-${show}`).hover();
        await win.keyboard.press('Escape');
        await look.waitFor({ state: 'detached' });
      },
    },
    { what: 'the lower thirds’ section', act: () => openSection(win, 'lower-thirds') },
    { what: 'the messages’ section', act: () => openSection(win, 'messages') },
    {
      what: 'the playlist scrolled',
      act: async () => {
        await win.getByTestId('open-playlist').hover();
        await win.mouse.wheel(0, 3000);
        await win.mouse.wheel(0, -3000);
      },
    },
  ];
}

/** A playlist goes as gold dust, and is gathered back. */
export async function dust(win: Page): Promise<void> {
  const row = win.getByTestId('playlist-node').filter({ hasText: 'Placeholder spare one' });
  await row.click({ button: 'right' });
  await win.getByRole('menuitem', { name: 'Delete…' }).click();
  await win.getByRole('alertdialog').getByRole('button', { name: 'Delete', exact: true }).click();
  await row.waitFor({ state: 'detached' });
  await sleep(1800);
  await win.getByRole('button', { name: /^Undo/u }).first().click();
  await row.waitFor({ state: 'visible' });
  await sleep(1800);
}

/** Pro to Simple and back, two sides of a cube. */
export async function cube(win: Page): Promise<void> {
  const turn = async (simple: boolean, timeout?: number): Promise<void> => {
    await win.locator('.console-mode-group').getByRole('button').first().dblclick({ timeout });
    await win.getByTestId('simple-mode').waitFor({ state: simple ? 'visible' : 'detached', timeout });
    await sleep(1500);
  };
  try {
    await turn(true);
    await turn(false);
  } catch (error) {
    // It is told; but in Simple Mode nothing after it could be done.
    await sleep(5000);
    if (await win.getByTestId('simple-mode').isVisible()) await turn(false, 90_000);
    throw error;
  }
}

/** A colour spreads from its card: another each time, whichever this build offers. */
export async function colour(app: ElectronApplication, win: Page, n: number): Promise<void> {
  await chooseMenuItem(app, 'appearance-window');
  const dialog = win.getByTestId('appearance-dialog');
  try {
    const all = dialog.locator('[role="radio"][data-choice][aria-checked="false"]');
    await all.first().waitFor({ state: 'visible' });
    await all.nth((7 * n + 3) % (await all.count())).click();
    await sleep(1500);
  } finally {
    await win.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached' });
  }
}

// ---- the verdict -----------------------------------------------------------------------------------------

interface Seen {
  run: LongRun;
  samples: Sample[];
  rests: Rest[];
  recorded: { hour: number; behindMs: number; flashes: number; furthestMs: number }[];
  longFrames: (LongFrame & { page: string; minute: number })[];
  faults: string[];
  inside: {
    label: string;
    snapshots: Record<string, SnapshotSummary>;
    footprint: Record<string, Record<string, number>>;
    allocators: Record<string, AllocatorSummary>;
  }[];
  counts: Partial<Record<Happening['what'], number>>;
  slides: number;
  late: number;
  began: number;
  errors: ReadonlyMap<string, number>;
  file: (name: string) => string;
  userData: string;
}

const n1 = (v: number): string => (Math.abs(v) >= 100 ? String(Math.round(v)) : v.toFixed(1));

function judge(seen: Seen): Verdict {
  const { run, samples, rests, recorded, longFrames, faults } = seen;
  const { pace } = run;
  // By hours of the evening: what grows with the slides and the videos grows as fast in a pressed run.
  const from = warmed(samples.at(-1)?.hour ?? 0) * pace;
  const lines: Judged[] = [];
  const line = (name: string, unit: string, limit: number, of: (s: Sample) => number | null | undefined) => {
    const points = samples.flatMap((s): Point[] => {
      const v = of(s);
      return v === null || v === undefined ? [] : [[s.evening, v]];
    });
    const j = judged(name, unit, points, limit, from, 8);
    if (j) lines.push(j);
  };
  const names = [...new Set(samples.flatMap((s) => s.processes.map((p) => p.name)))];
  const sum = (s: Sample, of: (p: ProcessReading) => number, name?: string) => {
    const all = s.processes.filter((p) => name === undefined || p.name === name);
    return all.length === 0 ? null : all.reduce((n, p) => n + of(p), 0);
  };
  line('memory, all of Drashti', 'MB', LIMITS.all, (s) => sum(s, (p) => p.mb));
  for (const name of names) {
    const limit = name === 'main' ? LIMITS.main : name === 'gpu' ? LIMITS.gpu : LIMITS.window;
    line(`memory, ${name}`, 'MB', limit, (s) => sum(s, (p) => p.mb, name));
    line(`open files, ${name}`, '', LIMITS.files, (s) => sum(s, (p) => p.files, name));
  }
  line('the main process’s heap after a collection', 'MB', LIMITS.heap, (s) => s.mainHeapMb);
  line('timers, sockets and the like held by the main process', '', LIMITS.mainWaits, (s) => s.mainWaits);
  for (const page of Object.keys(samples[0]?.pages ?? {})) {
    const of = (pick: (r: PageReading) => number) => (s: Sample) => {
      const r = s.pages[page];
      return r ? pick(r) : null;
    };
    line(
      `${page}: heap`,
      'MB',
      LIMITS.heap,
      of((r) => r.heapMb),
    );
    line(
      `${page}: nodes`,
      '',
      LIMITS.nodes,
      of((r) => r.nodes),
    );
    line(
      `${page}: listeners`,
      '',
      LIMITS.listeners,
      of((r) => r.listeners),
    );
    line(
      `${page}: canvases`,
      '',
      LIMITS.canvases,
      of((r) => r.canvases),
    );
    line(
      `${page}: canvases’ size`,
      'MP',
      LIMITS.canvasMp,
      of((r) => r.canvasMp),
    );
    line(
      `${page}: picture bitmaps`,
      '',
      LIMITS.bitmaps,
      of((r) => r.bitmaps),
    );
    line(
      `${page}: picture bitmaps’ size`,
      'MP',
      LIMITS.bitmapMp,
      of((r) => r.bitmapMp),
    );
    line(
      `${page}: audio nodes`,
      '',
      LIMITS.audioNodes,
      of((r) => r.audioNodes),
    );
  }
  line('the hall’s sound from its picture', 'ms', LIMITS.hallSoundMs, (s) =>
    s.hallSound === null ? null : Math.abs(s.hallSound),
  );
  line('the stream’s sound from its picture', 'ms', LIMITS.streamSoundMs, (s) =>
    s.streamSound === null ? null : Math.abs(s.streamSound),
  );
  line('the log', 'MB', LIMITS.logMb, (s) => s.logMb);

  const red = lines
    // One reading of the sound beside its picture may fall into a jump: their middle and the line are judged.
    .filter((l) => (l.unit === 'ms' ? l.to >= l.limit || (l.perHour > l.unsure && l.then >= l.limit) : l.red))
    .map(
      (l) =>
        `${l.name}: ${n1(l.from)} to ${n1(l.to)} ${l.unit}, ${n1(l.perHour)} (within ${n1(l.unsure)}) an hour, ${n1(l.then)} after eight hours, at most ${n1(l.most)}; its limit is ${String(l.limit)}`,
    );
  // At rest it may not work more at the end than at the start.
  const first = rests[0];
  const last = rests.at(-1);
  if (first && last && rests.length > 1)
    for (const what of ['nothing', 'slide'] as const)
      for (const [name, was] of Object.entries(first[what])) {
        const is = last[what][name] ?? 0;
        if (is > was * 1.5 + 8)
          red.push(
            `${name} works ${String(is)} % of a core at rest (${what === 'nothing' ? 'nothing live' : 'a slide standing'}) at the end, ${String(was)} % after the first round`,
          );
      }
  for (const r of recorded)
    if (Math.abs(r.behindMs) > 84)
      red.push(
        `in the recording after ${r.hour.toFixed(2)} hours the sound is ${String(r.behindMs)} ms behind its picture (84 at most)`,
      );
  if (recorded.length === 0) red.push('no recording could be read: sound against picture at home is unknown');
  red.push(...[...new Set(faults.map((f) => f.replace(/^[\d.]+ min: /u, '')))].slice(0, 40));
  const wanted = evening(run.minutes * pace);
  for (const what of ['song', 'next', 'video', 'timer', 'lowerThird', 'message'] as const) {
    const all = wanted.filter((h) => h.what === what).length;
    if ((seen.counts[what] ?? 0) < all)
      red.push(`${String(seen.counts[what] ?? 0)} of ${String(all)}: ${what}`);
  }
  const warnings = logLines(seen.userData).filter((l) => l.includes('[error]'));
  const grows = lines.filter((l) => l.grows && !l.red && l.unit !== 'ms');

  // ---- in words -----------------------------------------------------------------------------------------
  const table = (all: readonly Judged[]) => [
    '| What | from | to | an hour | unsure by | after 8 h | most | limit |',
    '|---|---:|---:|---:|---:|---:|---:|---:|',
    ...all.map(
      (l) =>
        `| ${l.red ? '**RED** ' : l.grows ? 'grows: ' : ''}${l.name}${l.unit ? ` (${l.unit})` : ''} | ${n1(l.from)} | ${n1(l.to)} | ${n1(l.perHour)} | ${n1(l.unsure)} | ${n1(l.then)} | ${n1(l.most)} | ${String(l.limit)} |`,
    ),
  ];
  const third = (part: number) => {
    const own = samples.slice(
      Math.floor((part * samples.length) / 3),
      Math.floor(((part + 1) * samples.length) / 3),
    );
    const mid = (v: number[]) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)] ?? 0;
    return `| ${['first', 'middle', 'last'][part] ?? ''} third | ${String(mid(own.map((s) => s.frames['hall']?.longest ?? 0)))} | ${String(Math.max(0, ...own.map((s) => s.frames['hall']?.longest ?? 0)))} | ${String(own.reduce((n, s) => n + (s.pages['hall']?.over100 ?? 0), 0))} | ${String(own.reduce((n, s) => n + (s.pages['operator']?.over100 ?? 0), 0))} | ${String(mid(own.map((s) => Math.round(s.mainLoopP99Ms))))} |`;
  };
  /** What a page's own thread worked in a third of the evening, of one core: in all, its scripts, styles and layout. */
  const worked = (page: string) => {
    const at = [0, 1, 2, 3].map((i) => samples[Math.round((i * (samples.length - 1)) / 3)]);
    const of = (i: number) => {
      const [was, is] = [at[i], at[i + 1]];
      const [a, b] = [was?.pages[page], is?.pages[page]];
      if (!was || !is || !a || !b || is.hour <= was.hour) return '';
      const part = (k: 'taskS' | 'scriptS' | 'styleS' | 'layoutS') =>
        ((b[k] - a[k]) / ((is.hour - was.hour) * 36)).toFixed(1);
      return `${part('taskS')} (${part('scriptS')}, ${part('styleS')}, ${part('layoutS')})`;
    };
    return `| ${page} | ${of(0)} | ${of(1)} | ${of(2)} |`;
  };
  const text = [
    `# The longest sabha: ${String(run.minutes)} minutes, ${pace === 1 ? 'in real time' : `pressed ${String(pace)} times`}`,
    '',
    `${String(seen.slides)} slides, ${JSON.stringify(seen.counts)}; ${String(samples.length)} samples; the latest happening ${String(Math.round(seen.late))} ms after its time; ${String(warnings.length)} errors in the log.`,
    '',
    red.length === 0 ? '**Nothing is red.**' : `**RED (${String(red.length)}):**`,
    ...red.map((r) => `- ${r}`),
    '',
    `Hours are the evening's (${String(pace)} to one of the clock's). The line is fitted from hour ${from.toFixed(2)} on.`,
    '',
    ...table(lines.filter((l) => l.red || l.grows)),
    '',
    '## Everything',
    '',
    ...table(lines.filter((l) => !l.red && !l.grows)),
    '',
    '## At rest (% of one core)',
    '',
    ...rests.map(
      (r) =>
        `- ${(r.hour * 60).toFixed(0)} min: nothing live ${said(r.nothing)}; a slide standing ${said(r.slide)}`,
    ),
    '',
    '## Sound against picture in what the stream records',
    '',
    ...recorded.map(
      (r) =>
        `- ${(r.hour * 60).toFixed(0)} min: ${String(r.behindMs)} ms behind (${String(r.flashes)} flashes, the furthest ${String(r.furthestMs)} ms from that)`,
    ),
    '',
    '## How long a press waited for its answer',
    '',
    ...waited(seen.began),
    '',
    '## Frames',
    '',
    '| | hall, a usual longest wait (ms) | the longest | frames over 100 ms, hall | operator | main’s loop p99 (ms) |',
    '|---|---:|---:|---:|---:|---:|',
    ...[0, 1, 2].map(third),
    '',
    '## What each page’s own thread worked (% of one core: all of it; its scripts, styles, layout)',
    '',
    '| | first third | middle third | last third |',
    '|---|---:|---:|---:|',
    ...Object.keys(samples[0]?.pages ?? {}).map(worked),
    '',
    'The longest frames of a page’s own thread:',
    '',
    ...[...longFrames]
      .sort((a, b) => b.ms - a.ms)
      .slice(0, 25)
      .map(
        (l) =>
          `- ${l.page} ${String(l.ms)} ms at ${l.minute.toFixed(1)} min (${String(l.before)} before it drew, ${String(l.styles)} styles, layout and paint): ${l.who}`,
      ),
    '',
    '## What Chromium itself complained of',
    '',
    ...(seen.errors.size === 0
      ? ['Nothing.']
      : [...seen.errors].sort((a, b) => b[1] - a[1]).map(([words, n]) => `- ${String(n)} times: ${words}`)),
    '',
    ...insideWords(seen.inside),
  ].join('\n');
  writeFileSync(seen.file('report.md'), text);
  if (warnings.length > 0) writeFileSync(seen.file('log-errors.txt'), warnings.join('\n'));
  return { red, grows: grows.map((l) => `${l.name}: ${n1(l.perHour)} ${l.unit} an hour`), text };
}

/** What grew from the first look inside to the last, page by page, by name. */
function insideWords(inside: Seen['inside']): string[] {
  const a = inside[0];
  const b = inside.at(-1);
  if (!a || !b || a === b) return [];
  const out: string[] = [`## What grew inside, from “${a.label}” to “${b.label}”`, ''];
  for (const [page, end] of Object.entries(b.snapshots)) {
    const start = a.snapshots[page];
    if (!start) continue;
    const loose = (x: SnapshotSummary) => Object.values(x.detached).reduce((n, k) => n + k.count, 0);
    out.push(
      `**${page}**: heap ${n1(start.totalMb)} to ${n1(end.totalMb)} MB, nodes cut loose ${String(loose(start))} to ${String(loose(end))}.`,
      ...Object.entries(end.kinds)
        .map(([name, k]) => ({
          name,
          count: k.count - (start.kinds[name]?.count ?? 0),
          kb: (k.bytes - (start.kinds[name]?.bytes ?? 0)) / 1024,
        }))
        .sort((x, y) => y.kb - x.kb)
        .slice(0, 8)
        .filter((k) => k.kb > 50)
        .map((k) => `- ${k.name.replace(/\|/gu, '/')}: ${String(k.count)} more, ${n1(k.kb)} KB`),
      '',
    );
  }
  for (const [name, end] of Object.entries(b.footprint)) {
    const start = a.footprint[name] ?? {};
    const more = Object.entries(end)
      .map(([what, mb]) => ({ what, by: mb - (start[what] ?? 0) }))
      .filter((x) => Math.abs(x.by) >= 5)
      .sort((x, y) => y.by - x.by);
    if (more.length > 0)
      out.push(
        `${name} (footprint, MB): ${more.map((x) => `${x.what} ${x.by > 0 ? '+' : ''}${n1(x.by)}`).join(', ')}`,
      );
  }
  out.push('');
  for (const [name, end] of Object.entries(b.allocators)) {
    const start = a.allocators[name]?.allocators ?? {};
    const more = Object.entries(end.allocators)
      .map(([what, mb]) => ({ what, by: mb - (start[what] ?? 0) }))
      .filter((x) => Math.abs(x.by) >= 5)
      .sort((x, y) => y.by - x.by)
      .slice(0, 8);
    if (more.length > 0)
      out.push(
        `${name} (Chromium’s account, MB): ${more.map((x) => `${x.what} ${x.by > 0 ? '+' : ''}${n1(x.by)}`).join(', ')}`,
      );
  }
  return out;
}
