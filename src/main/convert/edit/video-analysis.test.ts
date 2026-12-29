import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import type * as Fs from 'node:fs';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { MediaRepo } from '../../db/media/media';
import { openDatabase, type Db } from '../../db/base/database';
import { sha256File } from '../../import/media/media-store';
import { filesIn } from '../../library/backup/backup';
import type { DetailsRow } from '../../media/playing/media-details';
import { testFfmpeg } from '../../testing/processes/ffmpeg-here';
import { ConvertService, type CopyOptions, type FitResult } from '../plan/convert-service';
import { VideoAnalysisService } from './video-analysis';

/** Windows, where a scanner reads a file just made: while `on`, what is in the work folder is not removed. */
const held = vi.hoisted(() => ({ on: false }));
vi.mock('node:fs', async (importOriginal) => {
  const real = await importOriginal<typeof Fs>();
  return {
    ...real,
    rmSync: (...args: Parameters<typeof Fs.rmSync>) => {
      if (held.on && /video-analysis[\\/]parts[\\/]/u.test(String(args[0])))
        throw Object.assign(new Error('EBUSY: placeholder answer'), { code: 'EBUSY' });
      real.rmSync(...args);
    },
  };
});

const ffmpeg = testFfmpeg({ linux: true });
let dir = '';
let db: Db;
let conversions: ConvertService;
let analysis: VideoAnalysisService;
const cleanup: (() => void)[] = [];
afterEach(() => {
  held.on = false;
  for (const close of cleanup.splice(0).reverse()) close();
  if (dir) rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

async function start(silent = false) {
  dir = mkdtempSync(join(tmpdir(), 'drashti-video-analysis-'));
  const source = join(dir, 'placeholder.mp4');
  const args = [
    '-hide_banner',
    '-loglevel',
    'error',
    '-y',
    '-threads',
    '1',
    '-filter_complex_threads',
    '1',
    '-f',
    'lavfi',
    '-i',
    'color=red:s=160x90:r=25:d=1',
    '-f',
    'lavfi',
    '-i',
    'color=blue:s=160x90:r=25:d=1',
    ...(silent ? [] : ['-f', 'lavfi', '-i', 'sine=f=120:r=8000:d=2']),
    '-filter_complex',
    '[0:v][1:v]concat=n=2:v=1:a=0[v]',
    '-map',
    '[v]',
    ...(silent ? [] : ['-map', '2:a', '-c:a', 'aac']),
    '-c:v',
    'libx264',
    '-preset',
    'ultrafast',
    '-pix_fmt',
    'yuv420p',
    '-threads',
    '1',
    source,
  ];
  const made = spawnSync(ffmpeg, args);
  expect(made.status).toBe(0);
  const { sha256: digest } = await sha256File(source);
  db = openDatabase(join(dir, 'library.sqlite'));
  cleanup.push(() => db.close());
  db.prepare(
    "INSERT INTO media (id, kind, name, path, sha256, duration_ms, playable) VALUES ('m', 'video', 'Placeholder clip', 'placeholder.mp4', ?, 2000, 1)",
  ).run(digest);
  const row = (id: string) => new MediaRepo(db).about(id);
  conversions = new ConvertService({
    db,
    mediaDir: dir,
    ffmpegPath: () => ffmpeg,
    busy: () => null,
    showBusy: () => false,
    freeBytes: () => 100 * 1024 ** 3,
    changed: () => undefined,
    libraryChanged: () => undefined,
    log: () => undefined,
  });
  cleanup.push(() => conversions.close());
  analysis = new VideoAnalysisService({ mediaDir: dir, conversions, row });
  cleanup.push(() => analysis.close());
  return { source, digest, row };
}
async function ready(audio: number | null = 0) {
  await vi.waitFor(
    () => {
      const result = analysis.get('m', audio);
      if (!result.ok) throw new Error(result.message);
      if (result.analysis.state === 'failed') throw new Error(result.analysis.message ?? 'Failed analysis.');
      expect(result.analysis.state).toBe('ready');
    },
    { timeout: 10_000 },
  );
  const result = analysis.get('m', audio);
  if (!result.ok) throw new Error(result.message);
  return result.analysis;
}
it('uses bundled scene/tile/PCM filters through one idle queue and reuses a durable bounded cache', async () => {
  const { source, digest, row } = await start();
  const queued = vi.spyOn(conversions, 'saveCopy');
  expect(analysis.get('m')).toMatchObject({ ok: true, analysis: { state: 'preparing' } });
  const result = await ready();
  expect(result.scenes).toEqual([1000]);
  expect(result.waveform?.peaks.length).toBe(4096);
  expect(result.waveform?.peaks.some(([low, high]) => Math.abs(low) > 0.01 || high > 0.01)).toBe(true);
  expect(result.storyboard).toMatch(/^data:image\/jpeg;base64,/u);
  // Two readings: the pictures (cuts and storyboard together), then the sound.
  expect(queued).toHaveBeenCalledTimes(2);
  for (const call of queued.mock.calls) {
    expect(call[3]).toMatchObject({ waitForShow: true, strictPriority: true });
    expect(call[3].background).toBe(false);
  }
  expect((await sha256File(source)).sha256).toBe(digest);
  analysis.close();
  analysis = new VideoAnalysisService({ mediaDir: dir, conversions, row });
  expect(analysis.get('m')).toMatchObject({ ok: true, analysis: { state: 'ready', scenes: [1000] } });
  expect(queued).toHaveBeenCalledTimes(2);
  const cache = readdirSync(join(dir, 'video-analysis')).filter(
    (name) => name.endsWith('.json') && name !== 'requests.json',
  );
  expect(cache.length).toBeLessThanOrEqual(200);
  analysis.get('m', null);
  const withoutSound = await ready(null);
  expect(withoutSound.waveform).toBeNull();
  expect(withoutSound.storyboard).toBe(result.storyboard);
  expect(queued).toHaveBeenCalledTimes(2);
  expect(readFileSync(join(dir, 'video-analysis', cache[0] ?? '')).length).toBeLessThan(2 * 1024 ** 2);
}, 15_000);
it('prepares a video though what it was made of is still held (Windows, alpha.33)', async () => {
  await start();
  held.on = true;
  analysis.get('m');
  const result = await ready();
  expect(result.scenes).toEqual([1000]);
  expect(result.waveform?.peaks.length).toBe(4096);
});

it('labels a silent source without an audio decode and never modifies its markers', async () => {
  await start(true);
  const points = {
    startMs: 100,
    endMs: 1800,
    markers: [{ id: 'own', name: 'Placeholder point', atMs: 700 }],
  };
  const repo = new MediaRepo(db);
  repo.setMarkers('m', points);
  const queued = vi.spyOn(conversions, 'saveCopy');
  analysis.get('m');
  expect((await ready()).waveform).toBeNull();
  expect(queued).toHaveBeenCalledTimes(1);
  expect(repo.markersOf('m')).toEqual(points);
}, 15_000);

it.each([
  ['m4a', 'aac'],
  ['wav', 'pcm_s16le'],
])(
  'makes a %s song’s waveform alone, for the music’s time line, beside the music but never beside a show',
  async (extension, codec) => {
    dir = mkdtempSync(join(tmpdir(), 'drashti-song-waveform-'));
    const source = join(dir, `placeholder.${extension}`);
    // A second as good as silent, then a loud one.
    const made = spawnSync(ffmpeg, [
      ...['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=f=220:r=44100:d=2'],
      ...['-af', "volume='if(lt(t,1),0.01,1)':eval=frame", '-c:a', codec, source],
    ]);
    expect(made.status).toBe(0);
    const { sha256: digest } = await sha256File(source);
    db = openDatabase(join(dir, 'library.sqlite'));
    cleanup.push(() => db.close());
    // Its length is not known to the library yet: it is read with it.
    db.prepare(
      "INSERT INTO media (id, kind, name, path, sha256, playable) VALUES ('m', 'audio', 'Placeholder song', ?, ?, 1)",
    ).run(`placeholder.${extension}`, digest);
    const asked: (boolean | undefined)[] = [];
    let slideUp = true;
    conversions = new ConvertService({
      db,
      mediaDir: dir,
      ffmpegPath: () => ffmpeg,
      busy: () => null,
      // The music plays all along: only what may not go beside it is held by it.
      showBusy: (butMusic) => {
        asked.push(butMusic);
        return slideUp || butMusic !== true;
      },
      freeBytes: () => 100 * 1024 ** 3,
      changed: () => undefined,
      libraryChanged: () => undefined,
      log: () => undefined,
    });
    cleanup.push(() => conversions.close());
    const row = (id: string) => new MediaRepo(db).about(id);
    analysis = new VideoAnalysisService({ mediaDir: dir, conversions, row });
    cleanup.push(() => analysis.close());
    const queued = vi.spyOn(conversions, 'saveCopy');
    expect(analysis.get('m')).toMatchObject({
      ok: true,
      analysis: { state: 'waiting', note: 'Waits while the show is on, then carries on by itself.' },
    });
    slideUp = false;
    const song = await ready();
    expect(asked).toContain(true);
    expect(song.scenes).toEqual([]);
    expect(song.storyboard).toBeNull();
    expect(song.durationMs).toBeGreaterThan(1900);
    const peaks = song.waveform?.peaks ?? [];
    expect(peaks).toHaveLength(512);
    const loudest = (from: number, to: number) => Math.max(...peaks.slice(from, to).map(([, high]) => high));
    expect(loudest(20, 220)).toBeLessThan(0.02);
    expect(loudest(300, 480)).toBeGreaterThan(0.05);
    expect(queued).toHaveBeenCalledTimes(1);
    // After whatever else waits.
    const options = queued.mock.calls[0]?.[3];
    expect([options?.background, options?.besideMusic, options?.strictPriority]).toEqual([true, true, true]);
    // Kept with the media: the next start reads it, and FFmpeg is not asked again.
    analysis.close();
    analysis = new VideoAnalysisService({ mediaDir: dir, conversions, row });
    expect(analysis.get('m')).toMatchObject({ ok: true, analysis: { state: 'ready' } });
    expect(queued).toHaveBeenCalledTimes(1);
    expect(readdirSync(join(dir, 'video-analysis'))).toContain(`${digest}-song-v1.json`);
    // It is made again as the song plays, so no backup takes it; a video's, which its editor waits for, goes along.
    writeFileSync(join(dir, 'video-analysis', `${digest}-0-v1.json`), '{}');
    const backedUp = (await filesIn(dir)).map((file) => file.path);
    expect(backedUp).not.toContain(join('video-analysis', `${digest}-song-v1.json`));
    expect(backedUp).toContain(join('video-analysis', `${digest}-0-v1.json`));
  },
  15_000,
);

it('reads a song about 25 times as fast as it plays: slower than the disk could, and never minutes for one song', async () => {
  await start(true);
  const source = join(dir, 'long.wav');
  const args = ['-v', 'error', '-f', 'lavfi', '-i', 'sine=330:d=50:r=48000', '-ac', '2', source];
  expect(spawnSync(ffmpeg, args).status).toBe(0);
  const { sha256 } = await sha256File(source);
  db.prepare(
    "INSERT INTO media (id, kind, name, path, sha256, duration_ms, playable) VALUES ('l', 'audio', 'Placeholder song', 'long.wav', ?, 50000, 1)",
  ).run(sha256);
  const state = () => {
    const result = analysis.get('l');
    return result.ok ? result.analysis.state : result.message;
  };
  const from = performance.now();
  await vi.waitFor(() => expect(state()).toBe('ready'), { timeout: 20_000 });
  const took = performance.now() - from;
  // Two seconds of a Mac that is not busy. FFmpeg's own -readrate made it 26.
  expect(took).toBeGreaterThan(1500);
  expect(took).toBeLessThan(15_000);
}, 30_000);

it('does not try a song that cannot be read again at every start', async () => {
  const { row } = await start(true);
  writeFileSync(join(dir, 'broken.wav'), 'Placeholder: no sound at all');
  db.prepare(
    "INSERT INTO media (id, kind, name, path, sha256, playable) VALUES ('s', 'audio', 'Placeholder song', 'broken.wav', ?, 1)",
  ).run('b'.repeat(64));
  const state = () => {
    const result = analysis.get('s');
    return result.ok ? result.analysis.state : result.message;
  };
  const asked = () => readFileSync(join(dir, 'video-analysis', 'requests.json'), 'utf8');
  state();
  expect(asked()).toContain('"s"');
  await vi.waitFor(() => expect(state()).toBe('failed'), { timeout: 10_000 });
  expect(asked()).toBe('[]');
  analysis.close();
  const queued = vi.spyOn(conversions, 'saveCopy');
  analysis = new VideoAnalysisService({ mediaDir: dir, conversions, row });
  analysis.resume();
  expect(queued).not.toHaveBeenCalled();
}, 15_000);

it('drops a song that still waits for a video’s request once two hundred stand there, never the one being read nor a video', async () => {
  dir = mkdtempSync(join(tmpdir(), 'drashti-analysis-full-'));
  const queued: { options: CopyOptions; end(result: FitResult): void }[] = [];
  const stopped: string[] = [];
  const service = () => {
    const made = new VideoAnalysisService({
      mediaDir: dir,
      row: (id) =>
        ({
          kind: id.startsWith('song') ? 'audio' : 'video',
          path: `${id}.m4a`,
          sha256: createHash('sha256').update(id).digest('hex'),
          deleted: false,
          missing: false,
          durationMs: 1000,
        }) as unknown as DetailsRow,
      conversions: {
        saveCopy: (_source, _dest, _info, options) => {
          const done = new Promise<FitResult>((end) => queued.push({ options, end }));
          return { id: String(queued.length - 1), done };
        },
        cancelFile: (id) => {
          stopped.push(id);
          queued[Number(id)]?.end({ ok: false, message: 'Stopped.', stopped: true });
          return true;
        },
      },
    });
    cleanup.push(() => made.close());
    return made;
  };
  const songs = service();
  for (let song = 0; song < 200; song++) expect(songs.get(`song ${String(song)}`).ok).toBe(true);
  queued[0]?.options.progress?.(0);
  expect(songs.get('video of today')).toMatchObject({ ok: true, analysis: { state: 'waiting' } });
  // The one waiting longest, but not the one being read; it is not tried at the next start either.
  expect(stopped).toEqual(['1']);
  await vi.waitFor(() => {
    const kept = readFileSync(join(dir, 'video-analysis', 'requests.json'), 'utf8');
    expect(kept).toContain('"video of today"');
    expect(kept).toContain('"song 0"');
    expect(kept).not.toContain('"song 1"');
  });
  // It is asked for again when it plays: another waits for its place, none is dropped for a song.
  expect(songs.get('song 1').ok).toBe(false);

  const videos = service();
  for (let video = 0; video < 200; video++) expect(videos.get(`video ${String(video)}`).ok).toBe(true);
  expect(videos.get('video of today').ok).toBe(false);
  expect(stopped).toEqual(['1']);
}, 15_000);
