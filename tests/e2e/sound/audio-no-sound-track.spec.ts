import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { playbackPosition } from '../../../src/shared/video-and-sound/media';
import { CROSSFADE_GO_LEAD_MS } from '../../../src/shared/video-and-sound/video-cue';
import type { PageGlobals } from '../helpers/helpers';
import { importAndGetIds, launchApp, letTimePass, operatorPage, operatorReady } from '../helpers/helpers';
import { streamSoundPage, testFfmpeg } from '../helpers/shows/stream-helpers';
import { pEvidencePrint } from '../helpers/p-evidence';
import { makeTestVideo } from '../helpers/shows/test-media';
import { audioPage, backgroundTiming, dispatch, snapshot } from '../helpers/seeing/time-bar-helpers';
import { cueReady, recordEngineCrossfades } from '../helpers/shows/video-cue-helpers';
import { openPlaylistDoor } from '../helpers/menu-more';

/*
 * pip10 (alpha.27, the owner's review item 3 and the Intel Mac's lag): the sound window plays every video's sound with
 * an <audio> of the same file, its picture track off (render/video/audio-only-tracks.ts). A video file with no sound track
 * then left that player with nothing to play: measured on the dev Mac (9 Dec 2026), stuck at its metadata, neither
 * playing nor resting, it kept 116 % of a core busy in the sound window and 82 % in the browser process for as long as
 * the video played. Now the sound window lets go of such a file at once (render/video/playback.ts), and a cue of one is
 * ready all the same; a file with sound plays there as before, decoding no pictures. The stream's sound page plays
 * Drashti's own sound the same way (program/sound.ts) and lets go alike.
 */

interface Heard {
  found: boolean;
  /** The file it holds; null once let go. */
  src?: string | null;
  paused?: boolean;
  time?: number;
  /** Its pictures' tracks selected (none: it decodes no picture); null where it has no such list. */
  picturesSelected?: number | null;
  videoBytes?: number | null;
  audioBytes?: number | null;
}

/** A sound page's player of a file (the hall's sound window, or the stream's sound page): its key names the file. */
const heard = (audio: Page, id: string): Promise<Heard> =>
  audio.evaluate((id) => {
    type Tracked = HTMLMediaElement & {
      videoTracks?: ArrayLike<{ selected: boolean }>;
      webkitVideoDecodedByteCount?: number;
      webkitAudioDecodedByteCount?: number;
    };
    const a = document.querySelector<Tracked>(`audio[data-key*="${id}"]`);
    if (!a) return { found: false };
    return {
      found: true,
      src: a.getAttribute('src'),
      paused: a.paused,
      time: a.currentTime,
      picturesSelected: a.videoTracks ? Array.from(a.videoTracks).filter((t) => t.selected).length : null,
      videoBytes: a.webkitVideoDecodedByteCount ?? null,
      audioBytes: a.webkitAudioDecodedByteCount ?? null,
    };
  }, id);

/** LIVE's picture of a file moving, in the operator window. */
const moving = (win: Page, id: string) =>
  expect
    .poll(
      () =>
        win
          .locator(`video[data-media-id="${id}"]`)
          .first()
          .evaluate((v: HTMLVideoElement) => !v.paused && v.currentTime > 0.5)
          .catch(() => false),
      { message: 'its picture plays as before' },
    )
    .toBe(true);

async function start() {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const audio = await audioPage(app);
    const dir = mkdtempSync(join(tmpdir(), 'drashti-no-sound-track-'));
    const files = [
      await makeTestVideo(win, join(dir, 'Placeholder silent.mp4'), { seconds: 10, hue: 30, h264: true }),
      await makeTestVideo(win, join(dir, 'Placeholder silent.webm'), { seconds: 10, hue: 120 }),
      await makeTestVideo(win, join(dir, 'Placeholder tone.webm'), { seconds: 10, hue: 240, tone: 440 }),
    ];
    const [mp4 = '', webm = '', tone = ''] = await importAndGetIds(win, files);
    return { app, win, audio, mp4, webm, tone };
  } catch (error) {
    await app.close();
    throw error;
  }
}

test('A video with no sound track: the sound window lets go of its file at once; one with sound plays there, decoding no pictures', async () => {
  test.setTimeout(120_000);
  const { app, win, audio, mp4, webm, tone } = await start();
  try {
    for (const [codec, id] of [
      ['H.264', mp4],
      ['VP8', webm],
    ] as const) {
      await dispatch(win, {
        type: 'setBackground',
        background: { kind: 'media', mediaId: id, media: 'video', fit: 'fill', loop: true },
      });
      await moving(win, id);
      await expect
        .poll(() => heard(audio, id), {
          message: `${codec} with no sound track: the sound window lets go of it`,
        })
        .toMatchObject({ found: true, src: null, paused: true });
      await letTimePass(win, 1500, 'nothing loads it again while the video plays');
      expect(await heard(audio, id)).toMatchObject({ found: true, src: null, paused: true });
    }
    await dispatch(win, {
      type: 'setBackground',
      background: { kind: 'media', mediaId: tone, media: 'video', fit: 'fill', loop: true },
    });
    await expect
      .poll(async () => {
        const h = await heard(audio, tone);
        return h.found && h.paused === false && (h.time ?? 0) > 1;
      })
      .toBe(true);
    const first = await heard(audio, tone);
    await letTimePass(win, 1500, 'its sound plays on');
    const later = await heard(audio, tone);
    expect(later.src, 'a file with sound is kept').not.toBeNull();
    expect(later.picturesSelected, 'its pictures’ tracks off').toBe(0);
    // Chromium may decode its first picture before its track goes off (one frame's bytes, once): none while it plays.
    expect(later.videoBytes, 'no pictures decoded while it plays').toBe(first.videoBytes);
    expect(later.audioBytes ?? 0, 'its sound decoded on').toBeGreaterThan(first.audioBytes ?? 0);
  } finally {
    await app.close();
  }
});

test('A cued video with no sound track is ready on every page and goes', async () => {
  test.setTimeout(120_000);
  const { app, win, audio, mp4 } = await start();
  try {
    await dispatch(win, { type: 'setBackground', background: { kind: 'color', color: '#205020' } });
    expect((await dispatch(win, { type: 'cueVideo', mediaId: mp4 })).ok).toBe(true);
    await cueReady(win);
    expect(
      (await snapshot(win)).videoCue?.required.some((page) => page.startsWith('sound:')),
      'the sound window takes part',
    ).toBe(true);
    expect(await heard(audio, mp4)).toMatchObject({ found: true, src: null });
    await win.getByRole('button', { name: 'Go cued video', exact: true }).click();
    await moving(win, mp4);
    expect(await heard(audio, mp4)).toMatchObject({ found: true, src: null, paused: true });
  } finally {
    await app.close();
  }
});

/** A sound page's meter (dBFS, -100 for silence), or null where it has none. */
const meter = async (page: Page): Promise<number | null> => {
  const level = await page.locator('body').getAttribute('data-level');
  return level === null ? null : Number(level);
};

interface GainGlobals {
  fadeGains?: { t: number; gains: number[] }[];
  fadeGainsOff?: () => void;
}

/**
 * Every crossfade gain on a sound page as it changes, [outgoing, incoming] in their players' order, from now until
 * stopGains (a minute at most), as video-cue-crossfade.spec.ts reads them. Begun before the cue is ready: the playlist's
 * own crossfade may come before the test reads the cue ready, and is judged the same (crossfadeOn).
 */
const watchGains = (page: Page) =>
  page.evaluate(() => {
    const g = globalThis as GainGlobals;
    g.fadeGainsOff?.();
    const trace: { t: number; gains: number[] }[] = [];
    g.fadeGains = trace;
    const until = performance.now() + 60_000;
    const observer = new MutationObserver(() => {
      if (performance.now() >= until) {
        observer.disconnect();
        return;
      }
      const gains = [...document.querySelectorAll<HTMLElement>('audio[data-crossfade-gain]')].map((el) =>
        Number(el.dataset['crossfadeGain']),
      );
      if (gains.length === 2 && gains.every(Number.isFinite)) trace.push({ t: Date.now(), gains });
    });
    observer.observe(document.body, {
      subtree: true,
      attributes: true,
      attributeFilter: ['data-crossfade-gain'],
    });
    g.fadeGainsOff = () => {
      observer.disconnect();
    };
  });

/** The gains watchGains kept, its watching over. */
const stopGains = (page: Page) =>
  page.evaluate(() => {
    const g = globalThis as GainGlobals;
    g.fadeGainsOff?.();
    return g.fadeGains ?? [];
  });

/**
 * Next in the playlist, a 2 s crossfade: on each sound page the incoming sound's gain rises on the engine's time. The
 * playlist may crossfade by itself first, once every page has said its cue ready but before the test reads that (pc1m,
 * CI's Mac, K24: LIVE's word came in the 0.4 s before the engine's own Go, and the test waited for a cue already gone):
 * that crossfade is judged the same, its gains watched from before.
 */
async function crossfadeOn(win: Page, pages: { name: string; page: Page }[]): Promise<void> {
  await recordEngineCrossfades(win);
  const since = Date.now();
  for (const { page } of pages) await watchGains(page);
  const overtaken = await cueReady(win, { overtakenSince: since });
  if (!overtaken) await dispatch(win, { type: 'next' });
  const fade = overtaken ?? (await snapshot(win)).videoCrossfade;
  if (!fade) throw new Error('No engine crossfade');
  expect(fade.durationMs).toBe(2000);
  await expect.poll(async () => (await snapshot(win)).videoCrossfade ?? null, { timeout: 10_000 }).toBeNull();
  const expected = (now: number) => Math.max(0, Math.min(1, (now - fade.at) / fade.durationMs));
  for (const { name, page } of pages) {
    // From its Go on (sent a second ahead of the crossfade, the engine's as a press's), as when watched from the press.
    const trace = (await stopGains(page)).filter((f) => f.t >= fade.at - CROSSFADE_GO_LEAD_MS);
    expect(trace.length, `${name}: both gains seen through the fade`).toBeGreaterThan(20);
    expect(
      trace.some((f) => (f.gains[1] ?? 0) > 0.75),
      `${name}: the incoming sound came up`,
    ).toBe(true);
    let previous = -1;
    for (const frame of trace) {
      const incoming = frame.gains[1] ?? -1;
      expect((frame.gains[0] ?? -1) + incoming, `${name}: the two gains`).toBeCloseTo(1, 2);
      expect(incoming, `${name}: the incoming sound only rises`).toBeGreaterThanOrEqual(previous - 0.001);
      // Each page's diagnostics update every 50 ms; the audio thread runs the scheduled ramp itself.
      expect(Math.abs(incoming - expected(frame.t)), `${name}: on the engine's time`).toBeLessThanOrEqual(
        0.04,
      );
      previous = incoming;
    }
  }
}

/** The hall's sound of the background video where the engine has it now (s, the wrap allowed for). */
async function offBy(win: Page, audio: Page, id: string): Promise<number> {
  const timing = await backgroundTiming(win);
  const at = await audio.evaluate((id) => {
    const a = document.querySelector<HTMLMediaElement>(`audio[data-key*="${id}"]`);
    return a ? { time: a.currentTime, duration: a.duration, now: Date.now() } : null;
  }, id);
  if (!at) throw new Error('no player');
  const off = Math.abs(at.time - playbackPosition(timing, at.duration, at.now));
  return Math.min(off, at.duration - off);
}

test('A crossfade from a video with no sound track into one with sound, and back: on both sound pages the incoming sound fades in on time; the meters read silence for the silent ones', async () => {
  test.setTimeout(180_000);
  const { app, win, audio, mp4, webm, tone } = await start();
  try {
    // Drashti's own sound in the stream's page too (its preview kept running: nothing is sent anywhere).
    await win.evaluate(async () => {
      const d = (globalThis as PageGlobals).drashti;
      const { profiles, activeId } = await d.stream.profiles();
      const p = profiles.find((x) => x.id === activeId);
      if (!p) throw new Error('no profile');
      const saved = await d.stream.saveProfile(p.id, {
        name: p.name,
        url: p.url,
        preset: p.preset,
        camera: null,
        sound: null,
        soundDelayMs: 0,
        mixOwnSound: true,
      });
      if (!saved.ok) throw new Error(saved.message);
      await d.stream.watchPreview(true);
    });
    const stream = await streamSoundPage(app);
    const pages = [
      { name: 'the hall', page: audio },
      { name: 'the stream', page: stream },
    ];
    const made = await win.evaluate(
      async (ids) => {
        const d = (globalThis as PageGlobals).drashti;
        const created = await d.playlists.create('Placeholder silent and sound', null, false);
        if (!created.ok) throw new Error(created.message);
        const id = created.ids[0] ?? '';
        const added = await d.playlists.addItems(
          id,
          null,
          ids.map((mediaId) => ({ kind: 'media', mediaId })),
        );
        if (!added.ok) throw new Error(added.message);
        for (const item of added.ids.slice(0, 2)) await d.playlists.setWhenEnds(item, 'next');
        return { id, items: added.ids };
      },
      [mp4, tone, webm],
    );
    await win.getByTestId('playlist-node').filter({ hasText: 'Placeholder silent and sound' }).click();
    await win.getByRole('button', { name: 'Playlist actions' }).click();
    await openPlaylistDoor(win, 'How it plays');
    await win.getByRole('menuitem', { name: 'Crossfade…', exact: true }).click();
    await win.getByLabel('Crossfade seconds', { exact: true }).fill('2');
    await win.getByRole('button', { name: 'Save crossfade', exact: true }).click();
    await dispatch(win, { type: 'playItem', playlistId: made.id, itemId: made.items[0] });
    // Any check from here that fails prints each sound page's players and the engine's crossfade first (soundPagesNote:
    // evidence only). GA29i's Mac 2/5 failed one of them once, its run cancelled before its error text.
    try {
      // The silent H.264 up: each sound page lets go of it, its meter there and reading silence.
      for (const { name, page } of pages) {
        await expect
          .poll(() => heard(page, mp4), { message: `${name}: let go of the silent video` })
          .toMatchObject({ found: true, src: null, paused: true });
        await expect.poll(() => meter(page), { message: `${name}: its meter reads silence` }).toBe(-100);
      }
      // Into the one with sound.
      await crossfadeOn(win, pages);
      for (const { name, page } of pages) {
        await expect
          .poll(
            async () => {
              const h = await heard(page, tone);
              return h.found && h.src !== null && h.paused === false;
            },
            { message: `${name}: the sound plays` },
          )
          .toBe(true);
        await expect
          .poll(async () => (await meter(page)) ?? -100, { message: `${name}: its meter hears it` })
          .toBeGreaterThan(-60);
      }
      await expect
        .poll(() => offBy(win, audio, tone), { message: "the hall's sound on the engine's time" })
        .toBeLessThan(0.15);
      // And back, into the silent VP8.
      await crossfadeOn(win, pages);
      for (const { name, page } of pages) {
        await expect
          .poll(() => heard(page, webm), { message: `${name}: let go of the silent video` })
          .toMatchObject({ found: true, src: null, paused: true });
        await expect
          .poll(() => meter(page), { message: `${name}: its meter reads silence again` })
          .toBe(-100);
      }
    } catch (error) {
      await soundPagesNote(win, pages);
      throw error;
    }
  } finally {
    await app.close();
  }
});

/** A 6 s clip with a 440 Hz tone, made by the bundled FFmpeg with these codecs and this container. */
function soundClip(ffmpeg: string, file: string, args: string[]): string {
  execFileSync(ffmpeg, [
    '-hide_banner',
    '-loglevel',
    'error',
    '-nostdin',
    '-f',
    'lavfi',
    '-i',
    'color=c=0x205080:s=320x180:r=30:d=6',
    '-f',
    'lavfi',
    '-i',
    'sine=frequency=440:sample_rate=48000:duration=6',
    '-map',
    '0:v',
    '-map',
    '1:a',
    '-ac',
    '2',
    ...args,
    '-y',
    file,
  ]);
  return file;
}

test('A video WITH a sound track is never let go, whatever its container: its sound track known at its metadata, kept and heard', async () => {
  // review11 (alpha.27): the let-go rests on Chromium listing a file's tracks before its metadata event; a file with
  // sound whose list were still empty then would be silenced in the hall. Read here as each player's metadata comes.
  test.setTimeout(240_000);
  const ffmpeg = testFfmpeg();
  if (!ffmpeg) throw new Error('A test video needs the bundled FFmpeg (node scripts/fetch-ffmpeg.mjs).');
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const audio = await audioPage(app);
    const dir = mkdtempSync(join(tmpdir(), 'drashti-sound-track-'));
    const h264 = ['-c:v', 'libx264', '-preset', 'ultrafast', '-profile:v', 'baseline', '-pix_fmt', 'yuv420p'];
    const aac = ['-c:a', 'aac', '-b:a', '128k'];
    const clips = [
      {
        name: 'H.264 + AAC MP4, its index first',
        file: soundClip(ffmpeg, join(dir, 'Placeholder index first.mp4'), [
          ...h264,
          ...aac,
          '-movflags',
          '+faststart',
        ]),
      },
      {
        name: 'H.264 + AAC MP4, its index last',
        file: soundClip(ffmpeg, join(dir, 'Placeholder index last.mp4'), [...h264, ...aac]),
      },
      {
        name: 'H.264 + AAC MOV',
        file: soundClip(ffmpeg, join(dir, 'Placeholder camera.mov'), [...h264, ...aac, '-f', 'mov']),
      },
      {
        name: 'VP8 + Opus WebM',
        file: await makeTestVideo(win, join(dir, 'Placeholder tone.webm'), {
          seconds: 6,
          hue: 240,
          tone: 440,
        }),
      },
    ];
    const indexLast = readFileSync(clips[1]?.file ?? '');
    expect(indexLast.indexOf('moov'), 'its index after its data').toBeGreaterThan(indexLast.indexOf('mdat'));
    const encoders = execFileSync(ffmpeg, ['-hide_banner', '-encoders'], { encoding: 'utf8' });
    const hevc = await audio.evaluate(() =>
      document.createElement('video').canPlayType('video/mp4; codecs="hvc1.1.6.L93.B0"'),
    );
    if (/\blibx265\b/.test(encoders) && hevc !== '')
      clips.push({
        name: 'HEVC + AAC MP4',
        file: soundClip(ffmpeg, join(dir, 'Placeholder phone.mp4'), [
          '-c:v',
          'libx265',
          '-preset',
          'ultrafast',
          '-tag:v',
          'hvc1',
          '-pix_fmt',
          'yuv420p',
          '-x265-params',
          'log-level=error',
          ...aac,
          '-movflags',
          '+faststart',
        ]),
      });
    else
      test.info().annotations.push({
        type: 'HEVC not here',
        description: `libx265 in this FFmpeg: ${String(/\blibx265\b/.test(encoders))}; this Chromium plays HEVC: "${hevc}"`,
      });
    const silent = await makeTestVideo(win, join(dir, 'Placeholder between.mp4'), {
      seconds: 6,
      hue: 30,
      h264: true,
    });
    const [between = '', ...ids] = await importAndGetIds(win, [silent, ...clips.map((c) => c.file)]);
    // Each sound player's sound tracks as its metadata comes: a listener on the way down runs before its own.
    await audio.evaluate(() => {
      const seen: { key: string; tracks: number | null }[] = [];
      (globalThis as { atMetadata?: typeof seen }).atMetadata = seen;
      document.addEventListener(
        'loadedmetadata',
        (event) => {
          const a = event.target as HTMLMediaElement & { audioTracks?: { length: number } };
          if (a.tagName === 'AUDIO')
            seen.push({ key: a.dataset['key'] ?? '', tracks: a.audioTracks?.length ?? null });
        },
        true,
      );
    });
    const up = (mediaId: string) =>
      dispatch(win, {
        type: 'setBackground',
        background: { kind: 'media', mediaId, media: 'video', fit: 'fill', loop: true },
      });
    for (const [i, { name }] of clips.entries()) {
      const id = ids[i] ?? '';
      // Silence first (a video with no sound track, its player let go, the meter still read): then this one.
      await up(between);
      await expect.poll(() => meter(audio), { message: `before ${name}: silence` }).toBe(-100);
      await up(id);
      await expect
        .poll(
          async () => {
            const h = await heard(audio, id);
            return (
              h.found && h.src !== null && h.paused === false && (h.time ?? 0) > 1 && (h.audioBytes ?? 0) > 0
            );
          },
          { message: `${name}: kept, and its sound plays`, timeout: 15_000 },
        )
        .toBe(true);
      await expect
        .poll(async () => (await meter(audio)) ?? -100, { message: `${name}: heard` })
        .toBeGreaterThan(-60);
      const at = await audio.evaluate(
        (id) =>
          ((globalThis as { atMetadata?: { key: string; tracks: number | null }[] }).atMetadata ?? []).filter(
            (m) => m.key.includes(id),
          ),
        id,
      );
      expect(at.length, `${name}: its metadata came`).toBeGreaterThan(0);
      for (const m of at)
        expect(m.tracks, `${name}: its sound track known at its metadata`).toBeGreaterThan(0);
      await letTimePass(win, 1000, 'kept as it plays on');
      expect((await heard(audio, id)).src, `${name}: still kept`).not.toBeNull();
    }
  } finally {
    await app.close();
  }
});

/**
 * Where a sound page's player of a file did not play in time (reh1 mac-R04, 16 Dec: CI's Mac only, both tries; never
 * seen on Windows, on alpha.28's Mac or on the dev Mac): a P_EVIDENCE_V1 line for each sound page, with each of its
 * players as it was then (its key's start, whether it holds its file, paused, ready and network states, error, time, its
 * sound tracks and crossfade gain), and the engine's background and crossfade. Evidence only: the test has failed by
 * then, and nothing here throws into it or changes what it checks.
 */
async function soundPagesNote(win: Page, pages: { name: string; page: Page }[]): Promise<void> {
  const engine = await snapshot(win).catch(() => null);
  pEvidencePrint('sound-pages', {
    kind: 'engine',
    background: JSON.stringify(engine?.layers.background ?? null).slice(0, 600),
    crossfade: JSON.stringify(engine?.videoCrossfade ?? null).slice(0, 400),
  });
  for (const { name, page } of pages) {
    const players = await page
      .evaluate(() =>
        [...document.querySelectorAll<HTMLMediaElement>('audio')].slice(0, 6).map((a) => ({
          key: (a.dataset['key'] ?? '').slice(0, 80),
          file: a.getAttribute('src') !== null,
          p: a.paused,
          r: a.readyState,
          n: a.networkState,
          e: a.error?.code ?? null,
          t: Math.round(a.currentTime * 100) / 100,
          tracks: (a as HTMLMediaElement & { audioTracks?: { length: number } }).audioTracks?.length ?? null,
          gain: a.dataset['crossfadeGain'] ?? null,
        })),
      )
      .catch((error: unknown) => String(error).slice(0, 120));
    pEvidencePrint('sound-pages', { kind: 'page', page: name, players });
  }
}
