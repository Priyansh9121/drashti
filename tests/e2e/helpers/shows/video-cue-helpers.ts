import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { PageGlobals } from '../helpers';
import {
  importAndGetIds,
  launchApp,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  setUpScreen,
  windowShowing,
} from '../helpers';
import type { Waits } from '../ci-virtual-mac';
import { STRICT, vmCapTimed, waitsFor } from '../ci-virtual-mac';
import { P1_FILES, pEvidencePrint, pEvidenceWanted } from '../p-evidence';
import { audioPage, snapshot } from '../seeing/time-bar-helpers';
import { makeTestVideo } from './test-media';

/**
 * The cost spec's position sweeps (QA23-FADE-9), one for each of setupVideoCue's two videos in their order, each in
 * its own band beside its tone (440 and 880 Hz), and where the reader looks for them.
 */
export const COST_SWEEPS = [
  { from: 2000, perSecond: 500, level: 0.1 },
  { from: 7000, perSecond: 500, level: 0.1 },
] as const;
export const COST_BANDS = [
  { lo: 1900, hi: 6300 },
  { lo: 6900, hi: 11_300 },
] as const;

// chromiumArgs: a pixel spec's own switches after these (video-cue-primed pins sRGB; C066).
export async function setupVideoCue(software = false, sweeps = false, chromiumArgs: readonly string[] = []) {
  const { app } = await launchApp(
    { DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_TEST_FAKE_DEVICES: '1' },
    undefined,
    {},
    [
      ...(software
        ? ['--disable-gpu', '--disable-gpu-compositing', '--disable-accelerated-video-decode']
        : []),
      ...chromiumArgs,
    ],
  );
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const dir = mkdtempSync(join(tmpdir(), 'drashti-s5-'));
    const dimensions = software ? { width: 1920, height: 1080 } : {};
    const a = await makeTestVideo(win, join(dir, 'Placeholder red.webm'), {
      seconds: 8,
      hue: 0,
      tone: 440,
      ...(sweeps ? { sweep: COST_SWEEPS[0] } : {}),
      ...dimensions,
    });
    const b = await makeTestVideo(win, join(dir, 'Placeholder blue.webm'), {
      seconds: 8,
      hue: 240,
      tone: 880,
      ...(sweeps ? { sweep: COST_SWEEPS[1] } : {}),
      ...dimensions,
    });
    const ids = await importAndGetIds(win, [a, b]);
    await setUpScreen(win, 'Main Hall', 0);
    const hall = await outputPage(app);
    await outputReady(hall);
    await win.evaluate(() => (globalThis as PageGlobals).drashti.stream.watchPreview(true));
    const stream = await windowShowing(app, (p) => p.url().includes('stream.html'), 'stream');
    await expect(stream.getByTestId('program-root')).toBeVisible();
    await win.evaluate(() => (globalThis as PageGlobals).drashti.stream.setLayout('slides'));
    return { app, win, hall, stream, audio: await audioPage(app), ids, dir };
  } catch (error) {
    await app.close();
    throw error;
  }
}

/** A crossfade the engine began (its videoCrossfade with a length), as a page's engine messages told it. */
export interface EngineFadeSeen {
  id: string;
  at: number;
  durationMs: number;
}

type FadeGlobals = PageGlobals & { s5EngineFades?: EngineFadeSeen[] };

/**
 * From now on `page` keeps every crossfade with a length the engine begins, from its engine messages in their order,
 * so a test that reads that page seconds late still learns that a playlist crossfaded by itself (rc6, CI's Windows:
 * LIVE answered a playItem 9.8 s late, after its playlist's own crossfade had used the cue). Once per page.
 */
export async function recordEngineCrossfades(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const g = globalThis as FadeGlobals;
    if (g.s5EngineFades) return;
    const fades: EngineFadeSeen[] = [];
    g.s5EngineFades = fades;
    let current: unknown = null;
    // Set by the listener: the snapshot below is older than any message it has heard.
    const messages = { heard: false };
    const keep = () => {
      if (typeof current !== 'object' || current === null) return;
      const { id, at, durationMs } = current as Record<string, unknown>;
      if (
        typeof id !== 'string' ||
        typeof at !== 'number' ||
        typeof durationMs !== 'number' ||
        durationMs <= 0
      )
        return;
      if (!fades.some((f) => f.id === id && f.at === at)) fades.push({ id, at, durationMs });
    };
    g.drashti.engine.onMessage((message) => {
      messages.heard = true;
      if (message.kind === 'snapshot') current = message.state.videoCrossfade ?? null;
      else
        for (const op of message.ops) {
          if (op.path[0] !== 'videoCrossfade') continue;
          if (op.path.length === 1) {
            current = op.value ?? null;
            continue;
          }
          if (typeof current !== 'object' || current === null) continue;
          // A change inside the pair (paths address plain objects only): on a copy, so a kept one never changes.
          const copy: Record<string, unknown> = { ...(current as Record<string, unknown>) };
          let node = copy;
          for (const key of op.path.slice(1, -1)) {
            const inner: Record<string, unknown> = { ...((node[key] ?? {}) as Record<string, unknown>) };
            node[key] = inner;
            node = inner;
          }
          node[op.path[op.path.length - 1] ?? ''] = op.value;
          current = copy;
        }
      keep();
    });
    const state = (await g.drashti.engine.snapshot()).state;
    if (!messages.heard) current = state.videoCrossfade ?? null;
    keep();
  });
}

/** The engine's state and every crossfade `win` has kept (recordEngineCrossfades; null before), in one read. */
export async function snapshotWithFades(
  win: Page,
): Promise<{ state: Awaited<ReturnType<typeof snapshot>>; fades: EngineFadeSeen[] | null }> {
  return win.evaluate(async () => ({
    state: (await (globalThis as FadeGlobals).drashti.engine.snapshot()).state,
    fades: (globalThis as FadeGlobals).s5EngineFades ?? null,
  }));
}

/**
 * Until every page the prepared cue needs has acknowledged its exact first frame; null then. With `overtakenSince`
 * (recordEngineCrossfades on `win` first), also until the engine began a crossfade with a length at or after that
 * moment, which it then returns: a playlist's own crossfade, which the engine begins only once every page acknowledged
 * the cue (show-engine's videoCueReady), so the cue was ready, but used before the test could read it.
 */
/**
 * cueReady's wait on CI's virtual Mac alone (O58, the lead's ruling of 17 Dec 2026, in the shape of O40/O41): there a
 * cue's pages answered its first frame past expect's 20 s (GA29i 49923648295, a25-ui3-followups :537 at :554, green on
 * retry; WORKER_LAG worst 1315 ms, ELU 0.87, 3 CPUs), so up to 60 s there, the running test's own timeout widened by the
 * same extra, each said in a CUE-READY-VM-CAP line. Strict everywhere else (expect's own 20 s), as before.
 */
export const CUE_READY_VM_MS = 60_000;
const CUE_READY_STRICT_MS = 20_000;
const cueReadyVmCap = vmCapTimed('CUE-READY-VM-CAP');
/** This machine's waits, asked once (its graphics chip and processor do not change); strict off a Mac, never asked. */
let cueReadyMachine: Waits | null = null;
async function cueReadyWaits(win: Page): Promise<Waits> {
  if (process.platform !== 'darwin') return STRICT;
  cueReadyMachine ??= await waitsFor(win);
  return cueReadyMachine;
}

export async function cueReady(
  win: Page,
  options: { overtakenSince?: number } = {},
): Promise<EngineFadeSeen | null> {
  const since = options.overtakenSince;
  let overtaken: EngineFadeSeen | null = null;
  type Cue = Awaited<ReturnType<typeof snapshot>>['videoCue'];
  let last: Cue = null;
  // P_EVIDENCE_V1 (P1, rc6 48194268409): the last read had no cue by then (a playlist's video ends 8 s on, and its
  // prepared cue with it), so also the last cue seen and when, and the engine's background and playlist at the end.
  const read: {
    polls: number;
    seen: { atMs: number; cue: NonNullable<Cue> } | null;
    state: Awaited<ReturnType<typeof snapshot>> | null;
  } = { polls: 0, seen: null, state: null };
  const began = Date.now();
  const waits = await cueReadyWaits(win);
  try {
    const poll = (timeout?: number) =>
      expect
        .poll(
          async () => {
            const { state, fades } =
              since === undefined
                ? { state: await snapshot(win), fades: null }
                : await snapshotWithFades(win);
            const cue = state.videoCue;
            last = cue;
            read.polls++;
            read.state = state;
            if (cue) read.seen = { atMs: Date.now() - began, cue };
            if (since !== undefined && fades === null) throw new Error('recordEngineCrossfades(win) first');
            overtaken = fades?.find((fade) => fade.at >= (since ?? Infinity)) ?? null;
            return (
              overtaken !== null ||
              (!!cue && !cue.error && cue.required.every((id) => cue.ready.includes(id)))
            );
          },
          { message: 'Every required playing page must acknowledge this exact first frame', timeout },
        )
        .toBe(true);
    await cueReadyVmCap(waits, 'cue ready', CUE_READY_STRICT_MS, async () => {
      if (!waits.vm) {
        await poll();
        return;
      }
      try {
        await poll(CUE_READY_STRICT_MS);
      } catch {
        // Past the strict bound on CI's virtual Mac alone: the rest of the cap, the test's own time widened by as much.
        const extraMs = CUE_READY_VM_MS - CUE_READY_STRICT_MS;
        const strictMs = test.info().timeout;
        test.setTimeout(strictMs + extraMs);
        console.info(
          `CUE-READY-VM-CAP ${JSON.stringify({ what: 'test timeout', ms: strictMs + extraMs, strictMs, ...waits.vm })}`,
        );
        await poll(extraMs);
      }
    });
  } catch (error) {
    // P_EVIDENCE_V1 (P1, video-cue-cost:222): the cue as last read, as values (its readiness attachment is not read).
    if (pEvidenceWanted(P1_FILES)) {
      const bg = read.state?.layers.background;
      const now = Date.now();
      pEvidencePrint('P1', {
        kind: 'cue-ready',
        ...cueFacts(last),
        polls: read.polls,
        waitedMs: now - began,
        lastSeen: read.seen ? { atMs: read.seen.atMs, ...cueFacts(read.seen.cue) } : null,
        background:
          bg?.kind === 'media'
            ? {
                media: bg.media,
                loop: bg.loop,
                item: typeof bg.sourceItemId === 'string',
                startedAgoMs: now - bg.startedAt,
                seekAgoMs: bg.seek ? now - bg.seek.at : null,
                paused: bg.seek?.paused === true,
              }
            : (bg?.kind ?? null),
        playlist: read.state ? read.state.live.playlist !== null : null,
        start: read.state ? read.state.videoStart !== null : null,
        crossfade: read.state ? read.state.videoCrossfade !== null : null,
      });
      await printCuePages(win);
    }
    await test.info().attach('s5-cue-readiness.json', {
      body: Buffer.from(JSON.stringify(last)),
      contentType: 'application/json',
    });
    throw error;
  }
  return overtaken;
}

/** How long each page's own look at its frames waits for one (ms), and the longest its whole answer may take. */
const CUE_PAGE_FRAME_MS = 2000;
const CUE_PAGE_MS = 4000;

/**
 * P_EVIDENCE_V1 (P1, sc-run2 16 Dec: on CI's Mac a cue's `picture:7`, the stream's offscreen page, never said its
 * first frame was in, and the other four pages had): each of the app's pages as the wait was given up, a line each.
 * Whether it still makes frames at all (a requestAnimationFrame within CUE_PAGE_FRAME_MS), each video's state and the
 * frame its decoder holds (`d`, a VideoFrame's timestamp: what cue-presentation.ts compares), and whether a frame is
 * presented when asked: a held (paused) video is seeked by cue-presentation's RESEEK_STEP_S, into the same trimmed
 * frame, and the frame then presented (`frame`: `m` its mediaTime, `n` presentedFrames; or 'none') and decoded (`d2`)
 * are read, so a page that presents nothing tells from one that presented another frame and only needed asking again.
 * The test has failed by then: the ask changes nothing it reads. A page whose own timers do not run answers 'late'.
 */
export async function printCuePages(win: Page): Promise<void> {
  try {
    await Promise.all(
      win
        .context()
        .pages()
        .map(async (page) => {
          let timer: ReturnType<typeof setTimeout> | undefined;
          const said: unknown = await Promise.race([
            page
              .evaluate(async (waitMs) => {
                const within = <T>(start: (done: (value: T) => void) => void, none: T): Promise<T> =>
                  new Promise<T>((resolve) => {
                    const t = setTimeout(() => {
                      resolve(none);
                    }, waitMs);
                    start((value) => {
                      clearTimeout(t);
                      resolve(value);
                    });
                  });
                const decoded = (v: HTMLVideoElement): number | string => {
                  try {
                    const frame = new VideoFrame(v);
                    try {
                      return frame.timestamp;
                    } finally {
                      frame.close();
                    }
                  } catch (error) {
                    return error instanceof DOMException ? error.name : 'error';
                  }
                };
                const videos = [...document.querySelectorAll('video')].slice(0, 6);
                // Each video as it was, before anything is asked of it.
                const before = videos.map((v) => ({
                  key: (v.dataset['key'] ?? v.dataset['bgSlot'] ?? '').slice(0, 24),
                  media: (v.dataset['mediaId'] ?? '').slice(0, 12),
                  p: v.paused,
                  r: v.readyState,
                  s: v.seeking,
                  t: Math.round(v.currentTime * 1e6),
                  o: getComputedStyle(v).opacity,
                  d: decoded(v),
                }));
                const [raf, frames] = await Promise.all([
                  within<string>((done) => requestAnimationFrame(() => done('came')), 'none'),
                  Promise.all(
                    videos.map((v) =>
                      within<unknown>((done) => {
                        v.requestVideoFrameCallback((_now, m) => {
                          done({ m: Math.round(m.mediaTime * 1e6), n: m.presentedFrames });
                        });
                        // Asked as cue-presentation asks (RESEEK_STEP_S on, the same trimmed frame): a paused video
                        // presents nothing new unasked.
                        if (v.paused && !v.seeking) v.currentTime += 0.000_002;
                      }, 'none'),
                    ),
                  ),
                ]);
                return {
                  visibility: document.visibilityState,
                  raf,
                  videos: before.map((v, i) => {
                    const video = videos[i];
                    return { ...v, frame: frames[i], d2: video ? decoded(video) : null };
                  }),
                };
              }, CUE_PAGE_FRAME_MS)
              .catch((error: unknown) => ({ failed: String(error).slice(0, 80) })),
            new Promise<{ late: true }>((resolve) => {
              timer = setTimeout(() => {
                resolve({ late: true });
              }, CUE_PAGE_MS);
            }),
          ]);
          clearTimeout(timer);
          const url = page.url();
          pEvidencePrint('P1', {
            kind: 'cue-page',
            page: url.slice(url.lastIndexOf('/') + 1, url.lastIndexOf('/') + 41),
            ...(typeof said === 'object' && said !== null ? said : { said }),
          });
        }),
    );
  } catch {
    // Evidence only: nothing reaches the test.
  }
}

/**
 * A cue as values for P_EVIDENCE_V1 (P1): whether there is one, its error's first words, how many pages it needs and
 * how many acknowledged, the ones that had not (as `picture:<n>` or `sound:<n>`, at most 8), and whether it is a
 * playlist's own crossfade.
 */
export function cueFacts(cue: Awaited<ReturnType<typeof snapshot>>['videoCue']): Record<string, unknown> {
  if (!cue) return { present: false };
  return {
    present: true,
    error: cue.error ? cue.error.slice(0, 120) : null,
    required: cue.required.length,
    ready: cue.ready.length,
    missing: cue.required.filter((id) => !cue.ready.includes(id)).slice(0, 8),
    automatic: cue.automatic ? { durationMs: cue.automatic.durationMs } : null,
  };
}
