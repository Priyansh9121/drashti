import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import type { ElectronApplication, Page } from '@playwright/test';
import type { PageGlobals } from '../helpers/helpers';
import { importAndGetIds, launchApp, letTimePass, operatorPage, operatorReady } from '../helpers/helpers';
import { streamPage } from '../helpers/shows/stream-helpers';
import { makeTestVideo } from '../helpers/shows/test-media';
import { dispatch, snapshot } from '../helpers/seeing/time-bar-helpers';
import { cueFacts, cueReady } from '../helpers/shows/video-cue-helpers';
import { skipOnCiEpyc7763 } from '../helpers/software-gl-crash-runner';

/*
 * K24, sc-midjoin (alpha.29, 16 Dec; pc1m on CI's Mac, audio-no-sound-track.spec.ts:234, 1 run of 4): a playlist's next
 * video was never said ready by picture:2 for 19.7 s, and the hall sat on the last frame of the video before it, paused
 * at its end, where it should have crossed to the next one. sc-run3-2's reading: a page whose show is first drawn in
 * the middle of a crossfade joins it as a pair (render/wallpaper/BackgroundMedia.tsx, joinPair), and the cue after it is then
 * refused (render/wallpaper/background-slots.ts: pairDone, cue). Made to happen every time here. With no hall screen the stream's
 * page warms up itself, black meanwhile, and says a cue ready at once while it does (render/video/start/warming-cue.ts). Its
 * warm-up is held (DRASHTI_TEST_GPU_SAID=late, as warm-up.spec.ts does) and ends when Main tells it that it draws
 * without a graphics chip. That word comes a quarter of a second into the crossfade (TOLD_MS), so the page's show is
 * first drawn there. Then: does the stream's page show the video it joined, moving; does it prepare the next one; does
 * the playlist cross to it; and what does the stream's own picture show, frame by frame (its page captured as
 * program/capture.ts captures it).
 */

/**
 * The crossfade the stream's page is first drawn in: the longest a playlist takes (playlist-playback.ts, 10 s). Its
 * page, told a second in, was first drawn 8.5 s into it on CI's 4-CPU Windows (GA29f's Black 3/3, 17 Dec), past the 6 s
 * it had been: the crossfade over before the page drew, nothing of it was tested. Now told sooner (TOLD_MS), too.
 */
const CROSSFADE_MS = 10_000;
/** How far into the crossfade the stream's page is told to draw (ms): still mid-way when it first does. */
const TOLD_MS = 250;
/** Each video's length: twice the crossfade (a crossfade takes at most half of each video) and the 4 s between them. */
const SECONDS = (2 * CROSSFADE_MS) / 1000 + 4;
/** How long the stream's page may take to say the next cue ready once it is cued (the lead's bar). */
const CUE_READY_MS = 5000;
/** Each test video's flat colour, hsl(hue 60% 35%) as test-media.ts makes it: first, second, third. */
const COLOURS = {
  A: [143, 89, 36],
  B: [36, 36, 143],
  C: [36, 143, 36],
} as const;

/** The pages a cue names (`picture:` or `sound:` and the contents' id), each with its page's file. */
async function pagesById(app: ElectronApplication): Promise<Record<string, string>> {
  return app.evaluate(({ webContents }) =>
    Object.fromEntries(
      webContents.getAllWebContents().map((w) => {
        const url = w.getURL();
        return [String(w.id), url.slice(url.lastIndexOf('/') + 1, url.lastIndexOf('/') + 33)];
      }),
    ),
  );
}

/** The stream page's background as drawn: its pair and dissolve, and each slot's picture, state and part in it. */
const slotsOf = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('[data-layer="background"][data-kind="media"]')].map(
      (root) => ({
        crossfade: root.dataset['videoCrossfade'] ?? null,
        fading: root.dataset['fading'] ?? null,
        slots: [...root.querySelectorAll<HTMLElement>('[data-bg-wrap]')].map((wrap) => {
          const el = wrap.querySelector<HTMLElement>('[data-bg-slot]');
          const v = el instanceof HTMLVideoElement ? el : null;
          return {
            fade: wrap.dataset['bgFade'] ?? null,
            opacity: wrap.style.opacity,
            slot: (el?.dataset['bgSlot'] ?? '').slice(0, 8),
            state: el?.dataset['state'] ?? null,
            media: (el?.dataset['mediaId'] ?? '').slice(0, 8),
            ready: v?.readyState ?? null,
            paused: v?.paused ?? null,
            ms: v ? Math.round(v.currentTime * 1000) : null,
          };
        }),
      }),
    ),
  );

interface Played {
  found: boolean;
  /** Over the window: frames the page presented of it, its own animation frames, and how far the video moved (s). */
  presented?: number;
  raf?: number;
  moved?: number;
  ms?: number;
  paused?: boolean;
}

/** Begin watching how a page plays one video: its presented frames, its own animation frames, and its position. */
const watchPlaying = (page: Page, mediaId: string) =>
  page.evaluate((mediaId) => {
    const videos = [...document.querySelectorAll<HTMLVideoElement>(`video[data-media-id="${mediaId}"]`)];
    // The one playing (a Screens card's or a leaving copy may be there too, paused).
    const v = videos.find((x) => !x.paused) ?? videos[0];
    const g = globalThis as unknown as { midJoinPlayed?: () => Played };
    if (!v) {
      g.midJoinPlayed = () => ({ found: false });
      return;
    }
    let presented = -1;
    let first = -1;
    let raf = 0;
    let on = true;
    const frame: VideoFrameRequestCallback = (_now, m) => {
      if (first < 0) first = m.presentedFrames;
      presented = m.presentedFrames;
      if (on) v.requestVideoFrameCallback(frame);
    };
    v.requestVideoFrameCallback(frame);
    const tick = () => {
      raf++;
      if (on) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    const from = v.currentTime;
    const began = performance.now();
    g.midJoinPlayed = () => {
      on = false;
      return {
        found: true,
        presented: first < 0 ? 0 : presented - first,
        raf,
        moved: Math.round((v.currentTime - from) * 1000) / 1000,
        ms: Math.round(performance.now() - began),
        paused: v.paused,
      };
    };
  }, mediaId);

const playedSince = (page: Page) =>
  page.evaluate(
    () => (globalThis as unknown as { midJoinPlayed?: () => Played }).midJoinPlayed?.() ?? { found: false },
  );

/** How the stream's page and LIVE each play one video over 2 s, each against its own page's frame rate. */
async function played(stream: Page, win: Page, mediaId: string): Promise<[Played, Played]> {
  await Promise.all([watchPlaying(stream, mediaId), watchPlaying(win, mediaId)]);
  await letTimePass(win, 2000, 'two seconds of the video playing on each page, its frames counted');
  return Promise.all([playedSince(stream), playedSince(win)]);
}

/** One frame of the stream's own picture: when (epoch ms), its mean colour, and the white bar's column (-1: none). */
interface Seen {
  t: number;
  rgb: [number, number, number];
  bar: number;
}

const W = 160;
/** Expectations that let the test go on, so every one that fails is told with the evidence. */
const soft = expect.configure({ soft: true });
const H = 90;

/** Capture the stream's page as program/capture.ts does, keeping each frame's colour and bar in the page. */
async function captureOwnFrames(program: Page): Promise<void> {
  const why = await program.evaluate(
    async ({ w, h }) => {
      const g = globalThis as unknown as { midJoinFrames?: Seen[] };
      const frames: Seen[] = [];
      g.midJoinFrames = frames;
      const display = await navigator.mediaDevices.getDisplayMedia({
        video: { width: 1920, height: 1080, frameRate: 30 },
        audio: false,
      });
      const track = display.getVideoTracks()[0];
      if (!track) return 'no video track';
      interface Reader {
        read(): Promise<{ value?: VideoFrame; done: boolean }>;
      }
      const Processor = (
        globalThis as unknown as {
          MediaStreamTrackProcessor: new (o: { track: MediaStreamTrack }) => {
            readable: { getReader(): Reader };
          };
        }
      ).MediaStreamTrackProcessor;
      const reader = new Processor({ track }).readable.getReader();
      const canvas = new OffscreenCanvas(w, h);
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return 'no 2d context';
      void (async () => {
        for (;;) {
          const { value: frame, done } = await reader.read();
          if (done || !frame) break;
          ctx.drawImage(frame, 0, 0, w, h);
          frame.close();
          const d = ctx.getImageData(0, 0, w, h).data;
          const rgb: [number, number, number] = [0, 0, 0];
          const columns = new Array<number>(w).fill(0);
          for (let i = 0; i < d.length; i += 4) {
            const r = d[i] ?? 0;
            const gr = d[i + 1] ?? 0;
            const b = d[i + 2] ?? 0;
            rgb[0] += r;
            rgb[1] += gr;
            rgb[2] += b;
            const x = (i / 4) % w;
            columns[x] = (columns[x] ?? 0) + Math.min(r, gr, b);
          }
          const n = w * h;
          let bar = -1;
          let best = 0;
          for (let x = 0; x < w; x++) {
            const v = (columns[x] ?? 0) / h;
            if (v > best) {
              best = v;
              bar = x;
            }
          }
          frames.push({
            t: Date.now(),
            rgb: [Math.round(rgb[0] / n), Math.round(rgb[1] / n), Math.round(rgb[2] / n)],
            bar: best > 150 ? bar : -1,
          });
        }
      })();
      return '';
    },
    { w: W, h: H },
  );
  expect(why, 'the stream’s page captures its own picture').toBe('');
}

const framesOf = (program: Page) =>
  program.evaluate(() => (globalThis as unknown as { midJoinFrames?: Seen[] }).midJoinFrames ?? []);

/** What a frame shows: K black (the warm-up's), A/B/C one video whole, or a/b/c mostly that one (a dissolve). */
function shows(f: Seen): string {
  if (Math.max(...f.rgb) < 16) return 'K';
  let best = '?';
  let far = Infinity;
  for (const [name, c] of Object.entries(COLOURS)) {
    const d = Math.hypot(f.rgb[0] - c[0], f.rgb[1] - c[1], f.rgb[2] - c[2]);
    if (d < far) {
      far = d;
      best = name;
    }
  }
  return far <= 40 ? best : far <= 100 ? best.toLowerCase() : '?';
}

/** The frame grid: each 250 ms from `from`, what most of its frames show, the bar's column and the frame count. */
function grid(frames: Seen[], from: number): string {
  const cells = new Map<number, Seen[]>();
  for (const f of frames) {
    const i = Math.floor((f.t - from) / 250);
    cells.set(i, [...(cells.get(i) ?? []), f]);
  }
  return [...cells.keys()]
    .sort((a, b) => a - b)
    .map((i) => {
      const fs = cells.get(i) ?? [];
      const count = new Map<string, number>();
      for (const f of fs) count.set(shows(f), (count.get(shows(f)) ?? 0) + 1);
      const most = [...count.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '-';
      return `${(i / 4).toFixed(2)}:${most}${String(fs.at(-1)?.bar ?? -1)}x${String(fs.length)}`;
    })
    .join(' ');
}

test('the stream’s page, its show first drawn in the middle of a playlist’s crossfade, shows that video moving, prepares the next one within 5 s, and the playlist crosses to it on the stream too (K24, sc-midjoin)', async () => {
  skipOnCiEpyc7763('ui29-stream-mid-crossfade-join');
  test.setTimeout(240_000);
  const { app } = await launchApp({
    DRASHTI_TEST_GPU_SAID: 'late',
    DRASHTI_TEST_GPU_COMPOSITING: 'disabled_software',
  });
  const evidence: Record<string, unknown> = {};
  let stream: Page | null = null;
  let from = Date.now();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const dir = mkdtempSync(join(tmpdir(), 'drashti-mid-join-'));
    const files = [
      await makeTestVideo(win, join(dir, 'Placeholder first.webm'), { seconds: SECONDS, hue: 30 }),
      await makeTestVideo(win, join(dir, 'Placeholder second.webm'), {
        seconds: SECONDS,
        hue: 240,
        tone: 440,
      }),
      await makeTestVideo(win, join(dir, 'Placeholder third.webm'), { seconds: SECONDS, hue: 120 }),
    ];
    const [first = '', second = '', third = ''] = await importAndGetIds(win, files);
    evidence['media'] = { A: first.slice(0, 8), B: second.slice(0, 8), C: third.slice(0, 8) };
    // The stream's own page with Drashti's own sound, its preview kept running (nothing is sent anywhere), as on CI.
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
    const page = await streamPage(app);
    stream = page;
    const root = page.getByTestId('program-root');
    // Its warm-up drawn, held: no hall screen here.
    await expect(page.locator('[data-testid="program-root"] [data-warm-up="during"]')).toHaveCount(1, {
      timeout: 60_000,
    });
    await expect(root).toHaveAttribute('data-warm-up', 'warming');
    await captureOwnFrames(page);
    const pages = await pagesById(app);
    evidence['pages'] = pages;
    const streamId = Object.entries(pages).find(([, url]) => /^stream\.html(?:[?#]|$)/u.test(url))?.[0];
    expect(streamId, 'the stream’s page').toBeDefined();
    const picture = `picture:${String(streamId)}`;
    evidence['picture'] = picture;
    const made = await win.evaluate(
      async ({ ids, ms }) => {
        const d = (globalThis as PageGlobals).drashti;
        const created = await d.playlists.create('Placeholder mid-crossfade join', null, false);
        if (!created.ok) throw new Error(created.message);
        const id = created.ids[0] ?? '';
        const added = await d.playlists.addItems(
          id,
          null,
          ids.map((mediaId) => ({ kind: 'media', mediaId })),
        );
        if (!added.ok) throw new Error(added.message);
        for (const item of added.ids.slice(0, 2)) await d.playlists.setWhenEnds(item, 'next');
        const set = await d.playlists.setPlayOptions(id, {
          shuffle: false,
          repeatAll: false,
          crossfadeMs: ms,
        });
        if (!set.ok) throw new Error(set.message);
        return { id, items: added.ids };
      },
      { ids: [first, second, third], ms: CROSSFADE_MS },
    );
    await dispatch(win, { type: 'playItem', playlistId: made.id, itemId: made.items[0] });
    // The second video cued for the crossfade: the stream's page, warming up, says it ready at once.
    await cueReady(win);
    const cued = (await snapshot(win)).videoCue;
    evidence['cueB'] = { required: cued?.required, ready: cued?.ready };
    expect(cued?.background.mediaId, 'the second video cued').toBe(second);
    expect(cued?.required, 'the stream’s picture page takes part').toContain(picture);
    await dispatch(win, { type: 'next' });
    const fade = (await snapshot(win)).videoCrossfade;
    if (!fade) throw new Error('No engine crossfade');
    expect(fade.durationMs).toBe(CROSSFADE_MS);
    from = fade.at;
    // TOLD_MS into the crossfade the page is told: its warm-up ends there and its show is first drawn mid-way.
    await expect
      .poll(() => Date.now() >= fade.at + TOLD_MS, {
        timeout: 10_000,
        message: `${String(TOLD_MS)} ms into the crossfade`,
      })
      .toBe(true);
    await app.evaluate(() => {
      (globalThis as { drashtiTestGpuSaid?: () => void }).drashtiTestGpuSaid?.();
    });
    await expect(root).toHaveAttribute('data-warm-up', 'skipped');
    await expect(page.locator('[data-layer="background"][data-kind="media"]').first()).toBeAttached({
      timeout: 10_000,
    });
    const joined = {
      intoFadeMs: Date.now() - fade.at,
      engine: (await snapshot(win)).videoCrossfade?.id ?? null,
      slots: await slotsOf(page),
    };
    evidence['joined'] = joined;
    console.info(`MIDJOIN ${JSON.stringify({ at: 'joined', ...joined })}`);
    expect(joined.engine, 'setup: the stream’s page first drawn with the crossfade still on').toBe(fade.id);
    expect(
      joined.slots.some((s) => s.crossfade === fade.id),
      'setup: it joined the crossfade as a pair',
    ).toBe(true);
    // The video it joined, moving there as in LIVE (each against its own page's frame rate).
    const [joinedStream, joinedLive] = await played(page, win, second);
    evidence['playedB'] = { stream: joinedStream, live: joinedLive };
    console.info(`MIDJOIN ${JSON.stringify({ at: 'playedB', stream: joinedStream, live: joinedLive })}`);
    soft(joinedStream.found, 'the stream’s page has the second video').toBe(true);
    soft(joinedStream.moved ?? 0, 'the second video moves on the stream’s page').toBeGreaterThan(1.4);
    soft(
      joinedStream.presented ?? 0,
      'the stream’s page presents its frames (against its own frame rate)',
    ).toBeGreaterThanOrEqual(0.4 * Math.min(60, joinedStream.raf ?? 0));
    // The crossfade over, the playlist's third video is cued.
    await expect
      .poll(async () => (await snapshot(win)).videoCrossfade ?? null, { timeout: 15_000 })
      .toBeNull();
    await expect
      .poll(async () => (await snapshot(win)).videoCue?.background.mediaId ?? null, {
        timeout: 15_000,
        message: 'the third video cued',
      })
      .toBe(third);
    const cuedAt = Date.now();
    let last = (await snapshot(win)).videoCue;
    let went = false;
    await soft
      .poll(
        async () => {
          const state = await snapshot(win);
          last = state.videoCue ?? last;
          went = state.layers.background?.kind === 'media' && state.layers.background.mediaId === third;
          return went || (state.videoCue?.ready.includes(picture) ?? false);
        },
        { timeout: CUE_READY_MS, message: 'the stream’s picture page says the third video ready within 5 s' },
      )
      .toBe(true);
    const atCue = {
      waitedMs: Date.now() - cuedAt,
      went,
      cue: cueFacts(last),
      slots: await slotsOf(page),
    };
    evidence['cueC'] = atCue;
    console.info(`MIDJOIN ${JSON.stringify({ at: 'cueC', ...atCue })}`);
    soft(
      atCue.slots.some((r) => r.slots.some((s) => third.startsWith(s.media) && s.media !== '')),
      'a slot on the stream’s page holds the third video',
    ).toBe(true);
    // The playlist crosses to it, on its own, as the second video ends.
    await soft
      .poll(
        async () => {
          const bg = (await snapshot(win)).layers.background;
          return bg?.kind === 'media' ? bg.mediaId : null;
        },
        {
          // At least 5 s: on a slow run the moment may be past, and 0 would wait without end (sc-review-2).
          timeout: Math.max(5_000, fade.at + 2 * SECONDS * 1000 - Date.now()),
          message: 'the playlist crosses to the third video',
        },
      )
      .toBe(third);
    await expect
      .poll(async () => (await snapshot(win)).videoCrossfade ?? null, { timeout: 15_000 })
      .toBeNull();
    const over = Date.now();
    const [thirdStream, thirdLive] = await played(page, win, third);
    evidence['playedC'] = { stream: thirdStream, live: thirdLive, slots: await slotsOf(page) };
    console.info(`MIDJOIN ${JSON.stringify({ at: 'playedC', ...(evidence['playedC'] as object) })}`);
    soft(thirdStream.moved ?? 0, 'the third video moves on the stream’s page').toBeGreaterThan(1.4);
    soft(
      thirdStream.presented ?? 0,
      'the stream’s page presents its frames (against its own frame rate)',
    ).toBeGreaterThanOrEqual(0.4 * Math.min(60, thirdStream.raf ?? 0));
    // The stream's own picture since: the third video, its bar moving.
    const seen = (await framesOf(page)).filter((f) => f.t >= over);
    const whole = seen.filter((f) => shows(f) === 'C');
    soft(whole.length, 'the stream’s picture shows the third video').toBeGreaterThan(seen.length * 0.8);
    const bars = new Set(whole.map((f) => f.bar));
    soft(bars.size, 'its bar moves across the stream’s picture').toBeGreaterThan(3);
  } finally {
    if (stream) {
      const frames = await framesOf(stream).catch(() => []);
      evidence['grid'] = grid(frames, from);
      console.info(`MIDJOIN-GRID from-crossfade-1 ${String(evidence['grid'])}`);
      await test.info().attach('k24-mid-crossfade-join.json', {
        body: JSON.stringify({ ...evidence, frames }, null, 1),
        contentType: 'application/json',
      });
    }
    await app.close();
  }
});
