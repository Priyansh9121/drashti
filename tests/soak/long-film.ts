import { spawnSync } from 'node:child_process';
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  renameSync,
  rmSync,
  statfsSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import type { CDPSession, Page } from '@playwright/test';
import {
  beepAfterFlash,
  beepTimes,
  firstSoundTime,
  flashTimes,
  framesFrom,
  median,
  type Sound,
} from '../e2e/video/av-sync';
import {
  importAndGetIds,
  launchApp,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  type PageGlobals,
  setUpScreen,
} from '../e2e/helpers/helpers';
import { freePort, streamPage, streamSoundPage, TEST_KEY } from '../e2e/helpers/shows/stream-helpers';
import { audioPage } from '../e2e/helpers/seeing/time-bar-helpers';
import { fitted, type Judged, judged, type Point, warmed } from './growth';
import { youtube } from './long-evening';
import {
  chromiumErrors,
  forgetLoads,
  installMeter,
  pageOf,
  type PageReading,
  type ProcessReading,
  readMac,
  readPage,
  readProcesses,
  soundBehind,
} from './meters';

/*
 * One film without a stop (alpha.31, hard testing): a discourse of an hour and more in the hall, on the stream and in
 * its recording, which is one file. What an evening of short videos cannot show: sound that drifts from its picture by a
 * little each minute, and a recording that long. The film flashes and beeps once a second, its own second written in it
 * by nothing but its place, so the recording says for itself where its picture and its sound are.
 */

const MINUTE = 60_000;
/** The film's piece that is repeated: 64 s are whole frames of the picture (30 a second) and of the sound (1024 samples). */
const PIECE_S = 64;
/** A line of the sound drifting from its picture may not reach this in three hours, the longest film (ms). */
const SOUND_MS = 100;
const FILM_HOURS = 3;
/** In a recording: as the evening's (tests/soak/long-evening.ts). */
const RECORDED_MS = 84;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** A film of so many seconds, made once and kept in `dir`. */
export function film(ffmpeg: string, dir: string, seconds: number): string {
  mkdirSync(dir, { recursive: true });
  const make = (name: string, args: string[]): string => {
    const out = join(dir, name);
    if (existsSync(out)) return out;
    const part = join(dir, `part ${name}`);
    const r = spawnSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y', ...args, part], {
      stdio: 'pipe',
    });
    if (r.status !== 0)
      throw new Error(`FFmpeg could not make ${name}: ${r.stderr.toString().slice(0, 300)}`);
    renameSync(part, out);
    return out;
  };
  const piece = make('Placeholder film piece.mp4', [
    ...['-f', 'lavfi', '-i'],
    `testsrc2=size=1280x720:rate=30,lutyuv=y=val*0.3,drawbox=x=0:y=0:w=iw:h=ih:color=white:t=fill:enable='between(mod(t,1),0.5,0.599)'`,
    ...['-t', String(PIECE_S), '-an', '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p'],
    ...['-maxrate', '1500k', '-bufsize', '3000k', '-g', '30', '-bf', '0'],
  ]);
  return make(`Placeholder film ${String(seconds)}.mp4`, [
    ...['-stream_loop', '-1', '-i', piece, '-f', 'lavfi', '-i'],
    `aevalsrc=exprs='if(between(mod(t,1),0.5,0.599),0.5*sin(2*PI*1000*t),0)':s=48000`,
    ...['-map', '0:v', '-map', '1:a', '-t', String(seconds), '-c:v', 'copy', '-c:a', 'aac', '-b:a', '128k'],
  ]);
}

/** What a piece of a file says: its sound behind its picture (ms), its flashes' times (s, the file's), how many. */
export interface Piece {
  at: number;
  behindMs: number;
  furthestMs: number;
  flashes: number[];
}

/** Fourteen seconds of a file from second `at` on, by the file's own times. */
export function pieceOf(ffmpeg: string, file: string, at: number): Piece {
  const read = (args: string[]) => {
    const r = spawnSync(
      ffmpeg,
      ['-hide_banner', '-nostdin', '-copyts', '-ss', String(at), '-t', '14', '-i', file, ...args],
      { maxBuffer: 256 * 1024 * 1024, timeout: 120_000 },
    );
    if (r.status !== 0) throw new Error(`second ${String(at)} of the film could not be read back`);
    return r;
  };
  const frames = framesFrom(
    read(['-an', '-vf', 'scale=32:18,format=gray,showinfo', '-f', 'null', '-']).stderr.toString(),
  );
  const heard = read(['-vn', '-af', 'ashowinfo', '-ac', '1', '-ar', '48000', '-f', 'f32le', 'pipe:1']);
  const start = firstSoundTime(heard.stderr.toString());
  if (start === null) throw new Error(`no sound at second ${String(at)}`);
  const bytes = new Uint8Array(heard.stdout.length - (heard.stdout.length % 4));
  bytes.set(heard.stdout.subarray(0, bytes.length));
  const sound: Sound = { start, rate: 48_000, samples: new Float32Array(bytes.buffer) };
  const flashes = flashTimes(frames);
  const behind = beepAfterFlash(flashes, beepTimes(sound));
  const middle = median(behind);
  if (middle === null || behind.length < 6)
    throw new Error(
      `at second ${String(at)}: ${String(flashes.length)} flashes, ${String(behind.length)} beeps with them`,
    );
  return {
    at,
    behindMs: Math.round(middle * 1000),
    furthestMs: Math.round(Math.max(...behind.map((b) => Math.abs(b - middle))) * 1000),
    flashes,
  };
}

interface FilmSample {
  hour: number;
  hallSound: number | null;
  streamSound: number | null;
  /** How far the hall's picture and its sound are behind the computer's clock since the film's start (ms). */
  hallLate: number | null;
  processes: ProcessReading[];
  pages: Record<string, PageReading>;
  mac: { load: number; swapGb: number };
}

/** Where the film stands in the hall, less the computer's clock (s). */
const placeInHall = (hall: Page): Promise<number | null> =>
  hall.evaluate(() => {
    const v = [...document.querySelectorAll('video')].find(
      (el) => !el.paused && !el.ended && el.currentTime > 3,
    );
    return v ? v.currentTime - Date.now() / 1000 : null;
  });

export async function longFilm(run: {
  minutes: number;
  out: string;
  media: string;
  ffmpeg: string;
}): Promise<{ red: string[]; text: string }> {
  const { out } = run;
  mkdirSync(out, { recursive: true });
  const recordings = join(out, 'recordings');
  rmSync(recordings, { recursive: true, force: true });
  mkdirSync(recordings);
  const lines = join(out, 'samples.jsonl');
  rmSync(lines, { force: true });
  const seconds = Math.round(run.minutes * 60);
  // Longer than what is measured: it does not end meanwhile.
  const source = film(run.ffmpeg, run.media, Math.ceil((seconds + 120) / PIECE_S) * PIECE_S);
  const own = [30, seconds / 2, seconds - 30].map((at) => pieceOf(run.ffmpeg, source, Math.floor(at)));
  console.log(
    `x3 film: its own sound behind its picture ${own.map((p) => String(p.behindMs)).join(', ')} ms`,
  );

  const red: string[] = [];
  const port = await freePort();
  const receiver = youtube(run.ffmpeg, port);
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1' });
  const errors = new Map<string, number>();
  chromiumErrors(app, (pid, words) => {
    errors.set(words, (errors.get(words) ?? 0) + 1);
    if (words.includes('tile memory'))
      void pageOf(app, pid)
        .catch(() => 'unknown')
        .then((page) => {
          console.log(`x3 film  Chromium, ${page}: ${words.slice(0, 300)}`);
        });
  });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpScreen(win);
    const hall = await outputPage(app);
    await outputReady(hall);
    const [mediaId = ''] = await importAndGetIds(win, [source]);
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
        const live = await d.stream.goLive({ confirmed: true });
        return live.ok ? 'ok' : live.message;
      },
      { port, key: TEST_KEY },
    );
    if (ready !== 'ok') throw new Error(`the stream: ${ready}`);
    const status = () =>
      win.evaluate(async () => {
        const s = await (globalThis as PageGlobals).drashti.stream.status();
        return { live: s.live.state, recording: s.recording.state };
      });
    for (let i = 0; i < 240 && (await status()).live !== 'live'; i++) await sleep(250);
    if ((await status()).live !== 'live') throw new Error('the stream did not go live');

    const [audio, stream, streamSound] = [
      await audioPage(app),
      await streamPage(app),
      await streamSoundPage(app),
    ];
    const pages: Record<string, Page> = { operator: win, hall, audio, stream, streamSound };
    const cdps: Record<string, CDPSession> = {};
    for (const [name, page] of Object.entries(pages)) {
      await page.evaluate(installMeter);
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Performance.enable', { timeDomain: 'threadTicks' });
      cdps[name] = cdp;
      await forgetLoads(page);
    }

    await win.evaluate(async (id) => {
      const done = await (globalThis as PageGlobals).drashti.engine.dispatch({
        type: 'setBackground',
        background: { kind: 'media', mediaId: id, media: 'video', fit: 'fill', loop: false },
        slideOff: true,
      });
      if (!done.ok) throw new Error(done.message);
    }, mediaId);
    await sleep(6000);
    const on = await win.evaluate(() => (globalThis as PageGlobals).drashti.stream.startRecording());
    if (!on.ok) throw new Error(`no recording: ${on.message}`);
    const began = Date.now();
    const samples: FilmSample[] = [];
    let first: number | null = null;
    for (let n = 1; Date.now() - began < seconds * 1000; n++) {
      await sleep(Math.max(0, began + Math.min(n * 30_000, seconds * 1000) - Date.now()));
      const place = await placeInHall(hall);
      first ??= place;
      const read: Record<string, PageReading> = {};
      for (const [name, page] of Object.entries(pages)) {
        const cdp = cdps[name];
        if (cdp) read[name] = await readPage(page, cdp);
      }
      const now = await status();
      const sample: FilmSample = {
        hour: (Date.now() - began) / (60 * MINUTE),
        hallSound: await soundBehind(hall, audio),
        streamSound: await soundBehind(stream, streamSound),
        hallLate: place === null || first === null ? null : Math.round((first - place) * 1000),
        processes: await readProcesses(app),
        pages: read,
        mac: await readMac(),
      };
      samples.push(sample);
      appendFileSync(lines, `${JSON.stringify(sample)}\n`);
      const mb = Math.round(sample.processes.reduce((sum, p) => sum + p.mb, 0));
      console.log(
        `x3 film ${(sample.hour * 60).toFixed(1).padStart(6)} min  sound behind picture: hall ${String(sample.hallSound)}, stream ${String(sample.streamSound)} ms; the hall behind the clock ${String(sample.hallLate)} ms; all ${String(mb)} MB; stream ${now.live}, ${now.recording}; the Mac: load ${String(sample.mac.load)}, swap ${String(sample.mac.swapGb)} GB`,
      );
      if (place === null)
        red.push(`the film did not play in the hall at ${(sample.hour * 60).toFixed(1)} min`);
      if (now.live !== 'live' || now.recording !== 'recording')
        red.push(
          `at ${(sample.hour * 60).toFixed(1)} min the stream was ${now.live}, the recording ${now.recording}`,
        );
      const disk = statfsSync(out);
      if ((disk.bavail * disk.bsize) / 1024 ** 3 < 8) throw new Error('less than 8 GB free on the disk');
    }
    const recordedS = (Date.now() - began) / 1000;
    await win.evaluate(() => (globalThis as PageGlobals).drashti.stream.stopRecording());
    for (let i = 0; i < 240 && (await status()).recording !== 'off'; i++) await sleep(500);
    const files = readdirSync(recordings);
    if (files.length !== 1)
      red.push(`${String(files.length)} recordings instead of one: ${files.join(', ')}`);

    // ---- the recording, every tenth of it -----------------------------------------------------------------
    const pieces: Piece[] = [];
    const file = join(recordings, files[0] ?? '');
    for (let i = 0; i <= 10; i++) {
      const at = Math.floor(10 + (i * (recordedS - 40)) / 10);
      try {
        pieces.push(pieceOf(run.ffmpeg, file, at));
      } catch (error) {
        red.push(`the recording, ${(error as Error).message}`);
      }
    }
    for (const p of pieces)
      if (Math.abs(p.behindMs) > RECORDED_MS)
        red.push(
          `in the recording at ${(p.at / 60).toFixed(0)} min the sound is ${String(p.behindMs)} ms behind`,
        );

    // ---- the lines ----------------------------------------------------------------------------------------
    const from = warmed(samples.at(-1)?.hour ?? 0);
    const points = (of: (s: FilmSample) => number | null): Point[] =>
      samples.flatMap((s): Point[] => {
        const v = of(s);
        return v === null ? [] : [[s.hour, v]];
      });
    /** Where in its second a flash comes, by the recording's own clock, less the first piece's (ms). */
    const phase = (p: Piece): number => {
      const of = (x: Piece | undefined) => (x?.flashes[Math.floor(x.flashes.length / 2)] ?? 0) % 1;
      const d = of(p) - of(pieces[0]);
      return Math.round((d > 0.5 ? d - 1 : d < -0.5 ? d + 1 : d) * 1000);
    };
    const words: string[] = [];
    const drift = (name: string, all: Point[]) => {
      const line = fitted(all, 0, FILM_HOURS);
      const middle = median(all.map(([, v]) => v));
      if (!line || middle === null) {
        red.push(`${name}: not measured`);
        return;
      }
      const furthest = Math.max(...all.map(([, v]) => Math.abs(v)));
      const say = `${name}: ${middle.toFixed(0)} ms in the middle, the furthest ${furthest.toFixed(0)}, ${line.perHour.toFixed(1)} ms an hour (within ${line.unsure.toFixed(1)}), ${line.then.toFixed(0)} after three hours`;
      words.push(say);
      if (
        Math.abs(middle) >= SOUND_MS ||
        (Math.abs(line.perHour) > line.unsure && Math.abs(line.then) >= SOUND_MS)
      )
        red.push(say);
    };
    drift(
      'the hall’s sound behind its picture',
      points((s) => s.hallSound),
    );
    drift(
      'the stream’s sound behind its picture',
      points((s) => s.streamSound),
    );
    drift(
      'the hall behind the computer’s clock',
      points((s) => s.hallLate),
    );
    drift(
      'the recording’s sound behind its picture',
      pieces.map((p): Point => [p.at / 3600, p.behindMs]),
    );
    const memory: Judged[] = [];
    for (const name of [...new Set(samples.flatMap((s) => s.processes.map((p) => p.name)))]) {
      const j = judged(
        name,
        'MB',
        points((s) => {
          const all = s.processes.filter((p) => p.name === name);
          return all.length === 0 ? null : all.reduce((sum, p) => sum + p.mb, 0);
        }),
        name === 'gpu' ? 2500 : 1500,
        from,
        8,
      );
      if (j) memory.push(j);
      // In less than half an hour the line is the warm-up's: only what was reached counts then.
      if (j && (run.minutes < 30 ? j.most >= j.limit : j.red))
        red.push(`memory of ${name}: ${j.perHour.toFixed(0)} MB an hour, at most ${j.most.toFixed(0)}`);
    }
    const text = [
      `# One film of ${String(run.minutes)} minutes`,
      '',
      red.length === 0 ? '**Nothing is red.**' : `**RED (${String(red.length)}):**`,
      ...red.map((r) => `- ${r}`),
      '',
      `The film's own sound behind its picture: ${own.map((p) => String(p.behindMs)).join(', ')} ms (start, middle, end).`,
      '',
      ...words.map((w) => `- ${w}`),
      '',
      '| the recording at (min) | sound behind picture (ms) | the furthest from that (ms) | flashes | the film against the recording’s clock (ms) |',
      '|---:|---:|---:|---:|---:|',
      ...pieces.map(
        (p) =>
          `| ${(p.at / 60).toFixed(1)} | ${String(p.behindMs)} | ${String(p.furthestMs)} | ${String(p.flashes.length)} | ${String(phase(p))} |`,
      ),
      '',
      `Chromium's own complaints: ${[...errors].map(([words, n]) => `${String(n)} times ${words}`).join('; ') || 'none'}.`,
      '',
      '| memory (MB) | from | to | an hour | unsure by | most |',
      '|---|---:|---:|---:|---:|---:|',
      ...memory.map(
        (j) =>
          `| ${j.name} | ${j.from.toFixed(0)} | ${j.to.toFixed(0)} | ${j.perHour.toFixed(1)} | ${j.unsure.toFixed(1)} | ${j.most.toFixed(0)} |`,
      ),
    ].join('\n');
    writeFileSync(join(out, 'report.md'), text);
    if (red.length === 0) rmSync(recordings, { recursive: true, force: true });
    return { red, text };
  } finally {
    receiver.stop();
    await app.close();
  }
}
