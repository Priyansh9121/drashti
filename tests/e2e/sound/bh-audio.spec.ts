import type { ElectronApplication, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cocoaRtf, pp6Presentation } from '../../../src/main/import/testing/pp6-fixtures';
import {
  DEFAULT_LOWER_THIRD_LOOK,
  lowerThirdInputSchema,
} from '../../../src/shared/lower-thirds/lower-thirds';
import { ltHasVolumes29 } from '../../../src/shared/lower-thirds/volumes/lt-max-volumes';
import { ltMotion29 } from '../../../src/shared/lower-thirds/motion/kit';
import { ciVirtualMacProcessor } from '../helpers/ci-virtual-mac';
import type { PageGlobals } from '../helpers/helpers';
import {
  importAndGetIds,
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
  outputPages,
  setUpScreen,
  windowShowing,
} from '../helpers/helpers';
import { logLines } from '../helpers/log-lines';
import { setMovement } from '../helpers/shows/placeholder-slides';
import { testFfmpeg } from '../helpers/shows/stream-helpers';
import { makeTestVideo } from '../helpers/shows/test-media';
import { snapshot } from '../helpers/seeing/time-bar-helpers';
import { cueFacts, setupVideoCue } from '../helpers/shows/video-cue-helpers';
import { openPlaylistDoor } from '../helpers/menu-more';

/*
 * The hall's sound plays on, unbroken and unskipped, through alpha.29's new work while a video plays (the alpha.29 bug
 * hunt, bh-audio; the owner, 16 Dec: "check for videos, audios, previously there was an audiodrop bug"). The hall's
 * sound is the hidden audio window's (alpha.25's audiodrop: sound-audiodrop.spec.ts listens to it the same way). A
 * long generated tone video (FFmpeg, no download) plays as a slide's background; the audio window is sampled every
 * 50 ms: its way out's level (data-level), its context's state and clock, its element (paused, seeking, where it is),
 * and every move of its output. Then, while it plays: a second hall screen opens (its GPU warm-up, painted a batch a
 * frame since F1) and closes; the stream's page opens (its own warm-up or none); a GL lower third (Max, Bold) is taken
 * and hidden; the next slide, over the same video, is taken. Each fails on a silent run of GAP_MS or more, a jump in
 * the sound (its element's time against the clock) of SKIP_S or more, or its output moved, and prints its evidence
 * (P_EVIDENCE_V1 BH_AUDIO) either way.
 */

test.beforeAll(() => {
  if (!testFfmpeg()) throw new Error('The bh-audio tests require the existing bundled FFmpeg.');
});

/** A silent run this long or longer is a gap a hall hears (sound-audiodrop.spec.ts's, unchanged). */
const GAP_MS = 250;
const SAMPLE_MS = 50;
/**
 * Fewer samples than this judged and the watch did not run long enough to judge. The sampler asks every SAMPLE_MS,
 * but on GitHub's 3-CPU Mac it ran every 70-100 ms (GA29f): a test judging a short window watches on until it holds
 * this many (the sleep and wake below), rather than for a fixed while.
 */
const WATCHED_MIN = 60;
/** The sound jumping this far against the clock (forward or back) is a skip a hall hears. */
const SKIP_S = 0.5;
/** Main is told there is a graphics chip (as CI's Mac says): every hall screen and the stream's page warm up. */
const WITH_A_CHIP = { DRASHTI_TEST_GPU_COMPOSITING: 'enabled' };
const BASE_ENV = { DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_TEST_FAKE_DEVICES: '1' };
/** A Max lower third with its own GPU volumes (WebGL), as lt-gl-first-draw.spec.ts takes it. */
const GL = 'beam-gl';
const text = (words: string) => ({ rtf: cocoaRtf([[words, 80, [255, 255, 255]]]) });

const dispatch = (win: Page, command: unknown) =>
  win.evaluate((c) => (globalThis as PageGlobals).drashti.engine.dispatch(c as never), command);

interface Sample {
  /** performance.now() in the audio window. */
  at: number;
  level: number;
  state: string;
  ctxTime: number;
  paused: boolean;
  seeking: boolean;
  elTime: number;
  /** The sampled element's media (a crossfade has two: the one playing, the next as it comes in). */
  id: string;
  /** How many of the window's sound elements there are, and how many of them play. */
  players: number;
  playing: number;
}

/** What the audio window keeps while watched (a page global, `bhWatch`). */
interface Watch {
  samples: Sample[];
  /** Every move of its output once armed: the context's or a playing element's setSinkId. */
  moves: string[];
  armed: boolean;
  ctx: AudioContext | null;
}
type WatchWindow = typeof globalThis & { bhWatch: Watch };

async function audioPage(app: ElectronApplication): Promise<Page> {
  await expect.poll(() => app.windows().some((w) => w.url().includes('audio.html'))).toBe(true);
  const page = app.windows().find((w) => w.url().includes('audio.html'));
  if (!page) throw new Error('no audio player');
  return page;
}

/**
 * A long tone video as the background of a presentation's two slides (the same file, looping), on air from its first
 * slide; the hall screen ready (its own warm-up over) and the audio window heard before anything else happens.
 */
async function playTone(app: ElectronApplication) {
  const win = await operatorPage(app);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-bh-audio-'));
  const clip = await makeTestVideo(win, join(dir, 'Placeholder tone.webm'), {
    seconds: 180,
    width: 160,
    height: 90,
    fps: 10,
    tone: 440,
    hue: 200,
  });
  const show = join(dir, 'Placeholder Tone.pro6');
  const background = { path: clip, kind: 'video' as const, loop: true };
  writeFileSync(
    show,
    pp6Presentation({
      uuid: 'E2E-BH-AUDIO',
      groups: [
        {
          name: 'Verse',
          slides: [
            { background, text: [text('Placeholder one')] },
            { background, text: [text('Placeholder two')] },
          ],
        },
      ],
    }),
  );
  const [presentationId = ''] = await importAndGetIds(win, [show]);
  await setUpScreen(win, 'Main Hall', 0);
  await expect.poll(() => outputPages(app).length, { timeout: 30_000 }).toBe(1);
  const hall = outputPages(app)[0];
  if (!hall) throw new Error('no hall screen');
  const audio = await audioPage(app);
  await dispatch(win, { type: 'goLive', presentationId, slideIndex: 0 });
  await expect(audio.locator('audio[data-media-id]')).toHaveCount(1, { timeout: 30_000 });
  // The hall screen's own warm-up over (or none to do) before the watch: it is not this test's trigger.
  await expect(hall.getByTestId('output-root')).toHaveAttribute('data-fonts', 'ready', { timeout: 60_000 });
  await expect
    .poll(async () => Number((await audio.locator('body').getAttribute('data-level')) ?? '-100'), {
      timeout: 30_000,
    })
    .toBeGreaterThan(-60);
  return { win, audio, hall, presentationId };
}

/** In the audio window: find its real context through its meter, note every output move, and sample every 50 ms. */
async function watch(audio: Page, before?: () => Promise<void>): Promise<void> {
  await audio.evaluate((ms) => {
    const w: Watch = { samples: [], moves: [], armed: false, ctx: null };
    (globalThis as WatchWindow).bhWatch = w;
    const analyser = AnalyserNode.prototype as unknown as {
      getFloatTimeDomainData: (this: AnalyserNode, samples: Float32Array<ArrayBuffer>) => void;
    };
    const readMeter = analyser.getFloatTimeDomainData;
    analyser.getFloatTimeDomainData = function (samples) {
      w.ctx = this.context as AudioContext;
      readMeter.call(this, samples);
    };
    const mark = () => String(Math.round(performance.now()));
    const ctxProto = AudioContext.prototype as unknown as {
      setSinkId?: (this: AudioContext, s: string) => Promise<void>;
    };
    const ctxSet = ctxProto.setSinkId;
    if (ctxSet)
      ctxProto.setSinkId = function (this: AudioContext, s: string) {
        if (w.armed) w.moves.push(`ctx:${s}@${mark()}`);
        return ctxSet.call(this, s);
      };
    const elProto = HTMLMediaElement.prototype as unknown as {
      setSinkId?: (this: HTMLMediaElement, s: string) => Promise<void>;
    };
    const elSet = elProto.setSinkId;
    if (elSet)
      elProto.setSinkId = function (this: HTMLMediaElement, s: string) {
        // A probe is an element with nothing to play (new Audio()): a look at an output, not a move.
        if (w.armed && (this.src || this.srcObject)) w.moves.push(`el:${s}@${mark()}`);
        return elSet.call(this, s);
      };
    setInterval(() => {
      if (!w.armed) return;
      const all = [...document.querySelectorAll<HTMLMediaElement>('audio[data-media-id]')];
      const el = all.find((e) => !e.paused) ?? all[0];
      w.samples.push({
        at: performance.now(),
        level: Number(document.body.dataset['level'] ?? '-100'),
        state: w.ctx?.state ?? 'unknown',
        ctxTime: w.ctx?.currentTime ?? -1,
        paused: el?.paused ?? true,
        seeking: el?.seeking ?? false,
        elTime: el?.currentTime ?? -1,
        id: el?.dataset['mediaId'] ?? '',
        players: all.length,
        playing: all.filter((e) => !e.paused).length,
      });
    }, ms);
  }, SAMPLE_MS);
  // Its real context found (the meter reads it every 50 ms) before it is armed.
  await expect
    .poll(() => audio.evaluate(() => (globalThis as WatchWindow).bhWatch.ctx?.state ?? 'none'))
    .toBe('running');
  if (before) await before();
  await audio.evaluate(() => {
    (globalThis as WatchWindow).bhWatch.armed = true;
  });
}

/** The list of outputs the audio window sees: the chosen one left out of it while `omit` (sound-audiodrop's). */
type ShakeWindow = WatchWindow & { bhShake: { omit: boolean; failProbe: boolean } };

/**
 * Choose the output the hall's sound plays on (a real one the audio window lists, or System default), as an operator
 * does on the Screens page; the audio window's list of outputs can then be shaken (shake) as a Mac's HDMI TV does
 * (sound-audiodrop.spec.ts's triggers). Returns the chosen output's id once the sound is heard there.
 */
async function chooseOutput(win: Page, audio: Page): Promise<string> {
  const id = await audio.evaluate(async () => {
    const shake = { omit: false, failProbe: false };
    (globalThis as ShakeWindow).bhShake = shake;
    const real = navigator.mediaDevices.enumerateDevices.bind(navigator.mediaDevices);
    const all = await real();
    const outs = all.filter((d) => d.kind === 'audiooutput' && d.deviceId !== '');
    const chosen =
      outs.find((d) => !['default', 'communications'].includes(d.deviceId))?.deviceId ??
      outs.find((d) => d.deviceId === 'default')?.deviceId ??
      'default';
    navigator.mediaDevices.enumerateDevices = async () => {
      const now = await real();
      return shake.omit
        ? [
            ...now.filter((d) => d.deviceId !== chosen),
            {
              deviceId: 'placeholder-other-output',
              kind: 'audiooutput',
              label: 'Placeholder other output',
              groupId: '',
            } as MediaDeviceInfo,
          ]
        : now;
    };
    const elProto = HTMLMediaElement.prototype as unknown as {
      setSinkId?: (this: HTMLMediaElement, s: string) => Promise<void>;
    };
    const elSet = elProto.setSinkId;
    if (elSet)
      elProto.setSinkId = function (this: HTMLMediaElement, s: string) {
        if (!this.src && !this.srcObject && shake.failProbe) {
          shake.failProbe = false;
          return Promise.reject(new DOMException('probe failed', 'NotFoundError'));
        }
        return elSet.call(this, s);
      };
    return chosen;
  });
  await win.evaluate(
    (id) => (globalThis as PageGlobals).drashti.audio.setOutput({ id, label: 'Placeholder hall output' }),
    id,
  );
  await expect
    .poll(() => audio.evaluate(() => [document.body.dataset['output'], document.body.dataset['sinkId']]), {
      timeout: 30_000,
    })
    .toEqual(['chosen', id]);
  return id;
}

/** What the system does when an output comes or goes: the audio window's own devicechange (sound-audiodrop's). */
const devicechange = (audio: Page, set: { omit?: boolean; failProbe?: boolean } = {}) =>
  audio.evaluate((change) => {
    const shake = (globalThis as ShakeWindow).bhShake;
    if (change.omit !== undefined) shake.omit = change.omit;
    if (change.failProbe !== undefined) shake.failProbe = change.failProbe;
    navigator.mediaDevices.dispatchEvent(new Event('devicechange'));
  }, set);

/** Silent runs (ms): the way out at -100 dB, the element stopped or seeking or standing still, the context stopped. */
function silentRuns(samples: Sample[]): { ms: number; why: string; from: number }[] {
  const runs: { ms: number; why: string; from: number }[] = [];
  let from: Sample | undefined;
  let why = '';
  let lastBad: Sample | undefined;
  let prev: Sample | undefined;
  const first = samples[0]?.at ?? 0;
  for (const s of samples) {
    const reasons: string[] = [];
    if (prev && s.state === 'running' && s.ctxTime === prev.ctxTime && s.ctxTime >= 0)
      reasons.push('context clock stood still');
    if (prev && !s.paused && !s.seeking && s.id === prev.id && s.elTime === prev.elTime && s.elTime >= 0)
      reasons.push('element time stood still');
    prev = s;
    if (s.level <= -100) reasons.push('level -100');
    if (s.paused) reasons.push('element paused');
    if (s.seeking) reasons.push('element seeking');
    if (s.state !== 'running') reasons.push(`context ${s.state}`);
    if (reasons.length > 0) {
      from ??= s;
      if (from === s) why = reasons.join(', ');
      lastBad = s;
    } else if (from && lastBad) {
      runs.push({ ms: Math.round(lastBad.at - from.at + SAMPLE_MS), why, from: Math.round(from.at - first) });
      from = undefined;
    }
  }
  if (from && lastBad)
    runs.push({ ms: Math.round(lastBad.at - from.at + SAMPLE_MS), why, from: Math.round(from.at - first) });
  return runs;
}

/** Jumps of the sound: its element's time against the window's clock, between two samples. */
function jumps(samples: Sample[]): { s: number; from: number }[] {
  const found: { s: number; from: number }[] = [];
  const first = samples[0]?.at ?? 0;
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1];
    const b = samples[i];
    // Two samples of one element only: a crossfade's next element has its own time.
    if (a === undefined || b === undefined) continue;
    if (a.id !== b.id || a.elTime < 0 || b.elTime < 0 || a.paused || b.paused) continue;
    const off = b.elTime - a.elTime - (b.at - a.at) / 1000;
    if (Math.abs(off) >= 0.1)
      found.push({ s: Math.round(off * 1000) / 1000, from: Math.round(b.at - first) });
  }
  return found;
}

/**
 * The element's time read behind and caught up at the very next sample, on CI's virtual Mac alone (O96, the lead's
 * ruling of 18 Dec 2026): the sampler's first tick after the audio window's own page stood still reads the element's
 * time as it was (back by the stall), the next, one tick later, the clock's again (forward by as much). Across the two
 * the element kept the clock (under 0.1 s off), so the sound played on: a sound that stood still stays behind the
 * clock, and one that skipped is off across them. GA29t's Mac part 9 (job 154668198519), :693: back 0.689 s at 10045 ms,
 * forward 0.672 s 22 ms later, the sound whole either side. Their watch-times (jumps' `from`); none anywhere else.
 */
function staleReadings(samples: Sample[]): Set<number> {
  const stale = new Set<number>();
  if (!ciVirtualMacProcessor()) return stale;
  const first = samples[0]?.at ?? 0;
  const off = (x: Sample, y: Sample) => y.elTime - x.elTime - (y.at - x.at) / 1000;
  for (let i = 2; i < samples.length; i++) {
    const a = samples[i - 2];
    const b = samples[i - 1];
    const c = samples[i];
    if (a === undefined || b === undefined || c === undefined) continue;
    if (a.id !== b.id || b.id !== c.id || [a, b, c].some((x) => x.elTime < 0 || x.paused || x.seeking))
      continue;
    // Read behind, never back: the element's time at b no earlier than at a.
    if (b.elTime < a.elTime || off(a, b) > -0.1 || off(b, c) < 0.1 || Math.abs(off(a, c)) >= 0.1) continue;
    stale.add(Math.round(b.at - first));
    stale.add(Math.round(c.at - first));
  }
  return stale;
}

/** The sound played on through `what`: no gap, no skip, its output never moved. Its evidence printed either way. */
async function expectPlayedOn(
  audio: Page,
  what: string,
  marks: Record<string, number>,
  /** Judged from this moment of the watch (ms) on: what came before it is evidence only (a sleep). */
  fromMs = 0,
): Promise<void> {
  // On until the judged window holds more than WATCHED_MIN samples (O96, as O86 for :501 and the wake test since GA29f): GA29t's
  // Mac sampled :582's and :645's windows every 80-90 ms (52, 57 and 58 samples, the sound itself unbroken). The judged
  // window only grows, and only on a slow computer: every machine judges at least what it did.
  await expect
    .poll(
      () =>
        audio.evaluate((from) => {
          const { samples } = (globalThis as WatchWindow).bhWatch;
          const start = samples[0]?.at ?? 0;
          return samples.filter((s) => s.at - start >= from).length;
        }, fromMs),
      { timeout: 15_000, message: `${what}: samples taken by the watch` },
    )
    .toBeGreaterThan(WATCHED_MIN);
  const { samples: all, moves } = await audio.evaluate(() => {
    const w = (globalThis as WatchWindow).bhWatch;
    w.armed = false;
    return { samples: w.samples, moves: w.moves };
  });
  const start = all[0]?.at ?? 0;
  const samples = all.filter((s) => s.at - start >= fromMs);
  const runs = silentRuns(samples);
  const skips = jumps(samples);
  const first = samples[0]?.at ?? 0;
  const last = samples.at(-1);
  const evidence = {
    trigger: what,
    fromMs,
    watched: all.length,
    samples: samples.length,
    spanMs: Math.round((last?.at ?? first) - first),
    longestGapMs: Math.max(0, ...runs.map((r) => r.ms)),
    gaps: runs.filter((r) => r.ms >= SAMPLE_MS * 2),
    jumps: skips,
    states: [...new Set(samples.map((s) => s.state))],
    levels: [Math.min(...samples.map((s) => s.level)), Math.max(...samples.map((s) => s.level))],
    players: [...new Set(samples.map((s) => s.players))],
    playing: [...new Set(samples.map((s) => s.playing))],
    media: [...new Set(samples.map((s) => s.id))],
    elTime: [samples[0]?.elTime ?? -1, last?.elTime ?? -1],
    ctxTime: [samples[0]?.ctxTime ?? -1, last?.ctxTime ?? -1],
    moves,
    marks,
  };
  console.log(`P_EVIDENCE_V1 BH_AUDIO ${JSON.stringify(evidence)}`);
  await test.info().attach('audio-window-samples', {
    body: JSON.stringify({ ...evidence, samples: all }),
    contentType: 'application/json',
  });
  const said = `${what}: ${JSON.stringify({ gaps: evidence.gaps, jumps: skips, moves, marks })}`;
  expect(samples.length, `${what}: the watch ran`).toBeGreaterThan(WATCHED_MIN);
  expect(samples.filter((s) => s.ctxTime >= 0).length, `${what}: its real context was watched`).toBe(
    samples.length,
  );
  expect(evidence.longestGapMs, `${what}: a silent run (${said})`).toBeLessThan(GAP_MS);
  const stale = staleReadings(samples);
  const read = skips.filter((j) => Math.abs(j.s) >= SKIP_S && stale.has(j.from));
  if (read.length > 0)
    console.info(`BH-AUDIO-VM-STALE ${JSON.stringify({ what, read, gaps: evidence.gaps })}`);
  expect(
    skips.filter((j) => Math.abs(j.s) >= SKIP_S && !stale.has(j.from)),
    `${what}: the sound skipped (${said})`,
  ).toEqual([]);
  expect(moves, `${what}: the sound's output moved (${said})`).toEqual([]);
}

/** Milliseconds since the watch began, in the audio window's clock, for the evidence's marks. */
const now = (audio: Page) =>
  audio.evaluate(() =>
    Math.round(performance.now() - ((globalThis as WatchWindow).bhWatch.samples[0]?.at ?? 0)),
  );

/** Two tone videos (440 and 880 Hz), `seconds` long (8 unless said; the second `nextSeconds`), imported: their ids. */
async function twoTones(win: Page, seconds = 8, nextSeconds = seconds): Promise<string[]> {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-bh-audio-'));
  const a = await makeTestVideo(win, join(dir, 'Placeholder low.webm'), { seconds, hue: 0, tone: 440 });
  const b = await makeTestVideo(win, join(dir, 'Placeholder high.webm'), {
    seconds: nextSeconds,
    hue: 240,
    tone: 880,
  });
  return importAndGetIds(win, [a, b]);
}

/**
 * A playlist's crossfade to its next video, as Main prepares it (show-engine's automatic video cue), read every 250 ms
 * from its first video's start until it begins: whether it began at its own moment. The engine begins it only once
 * every page it waits for has said the next video ready, then at that moment, or as soon as it can when they said so
 * late (goVideoCue), so a crossfade begun at its moment had them all in time, however often it is read. When late, the
 * pages not ready at the last read before its moment, by name. A page late past the outgoing video's end holds the hall
 * silent until it is ready (GA29f's :604 on CI's 3-CPU Mac: about 4 s late, 1.7 s silent).
 */
async function crossfadeInTime(win: Page): Promise<{ inTime: boolean; facts: Record<string, unknown> }> {
  const read: { moment: number | null; notReady: Record<string, unknown> | null; began: number | null } = {
    moment: null,
    notReady: null,
    began: null,
  };
  try {
    await expect
      .poll(
        async () => {
          const state = await snapshot(win);
          const cue = state.videoCue;
          const now = Date.now();
          if (cue?.automatic) {
            read.moment = cue.automatic.at;
            const ready = !cue.error && cue.required.every((id) => cue.ready.includes(id));
            if (!ready && now <= cue.automatic.at)
              read.notReady = { msBeforeItsMoment: cue.automatic.at - now, ...cueFacts(cue) };
          }
          if (read.moment !== null && state.videoCrossfade) read.began = state.videoCrossfade.at;
          return read.began !== null;
        },
        { intervals: [250], timeout: 90_000, message: 'the crossfade to the next video began' },
      )
      .toBe(true);
  } catch (error) {
    return { inTime: false, facts: { ...read, error: String(error).slice(0, 200) } };
  }
  const late = (read.began ?? 0) - (read.moment ?? 0);
  return { inTime: late <= 0, facts: { lateMs: late, notReadyLastRead: late > 0 ? read.notReady : null } };
}

/** A playlist of `ids`, its first going on to its next with a 2 s crossfade, as the operator sets it up. */
async function crossfadePlaylist(win: Page, ids: string[]): Promise<{ id: string; items: string[] }> {
  const made = await win.evaluate(async (ids) => {
    const d = (globalThis as PageGlobals).drashti;
    const created = await d.playlists.create('Placeholder crossfade', null, false);
    if (!created.ok) throw new Error(created.message);
    const id = created.ids[0] ?? '';
    const added = await d.playlists.addItems(
      id,
      null,
      ids.map((mediaId) => ({ kind: 'media', mediaId })),
    );
    if (!added.ok) throw new Error(added.message);
    await d.playlists.setWhenEnds(added.ids[0] ?? '', 'next');
    return { id, items: added.ids };
  }, ids);
  await win.getByTestId('playlist-node').filter({ hasText: 'Placeholder crossfade' }).click();
  await win.getByRole('button', { name: 'Playlist actions' }).click();
  await openPlaylistDoor(win, 'How it plays');
  await win.getByRole('menuitem', { name: 'Crossfade…', exact: true }).click();
  await win.getByLabel('Crossfade seconds', { exact: true }).fill('2');
  await win.getByRole('button', { name: 'Save crossfade', exact: true }).click();
  return made;
}

/** The audio window heard: its way out loud. */
async function heard(audio: Page): Promise<void> {
  await expect
    .poll(async () => Number((await audio.locator('body').getAttribute('data-level')) ?? '-100'), {
      timeout: 30_000,
    })
    .toBeGreaterThan(-60);
}

/** The media the audio window's elements play now. */
const playingNow = (audio: Page) =>
  audio.evaluate(() =>
    [...document.querySelectorAll<HTMLMediaElement>('audio[data-media-id]')]
      .filter((e) => !e.paused)
      .map((e) => e.dataset['mediaId'] ?? ''),
  );

/** Until the playlist's next video comes in (both heard), then plays alone: the crossfade over. Marks both. */
async function crossfadeOver(audio: Page, firstId: string, marks: Record<string, number>): Promise<void> {
  await expect
    .poll(async () => (await playingNow(audio)).some((id) => id !== firstId), { timeout: 30_000 })
    .toBe(true);
  marks['next'] = await now(audio);
  await expect
    .poll(
      async () => {
        const heard = await playingNow(audio);
        return heard.length === 1 && heard[0] !== firstId;
      },
      { timeout: 30_000 },
    )
    .toBe(true);
  marks['alone'] = await now(audio);
}

test('the hall sound plays on while a second hall screen opens, warms up and closes', async () => {
  test.setTimeout(240_000);
  const { app, userData } = await launchApp({ ...BASE_ENV, ...WITH_A_CHIP, DRASHTI_EXTRA_DISPLAYS: '1' });
  try {
    const { win, audio, hall } = await playTone(app);
    await watch(audio);
    await letTimePass(audio, 1500, 'the sound playing before the second screen opens');
    const marks: Record<string, number> = { open: await now(audio) };
    const screenId = await setUpScreen(win, 'Side Hall', 1);
    await expect.poll(() => outputPages(app).length, { timeout: 30_000 }).toBe(2);
    const side = outputPages(app).find((p) => p !== hall);
    if (!side) throw new Error('no second hall screen');
    const root = side.getByTestId('output-root');
    // Its own warm-up ran (Main told there is a chip) and ended: the trigger happened, whole. Or none of its own: once
    // a hall screen here drew its warm-up whole, one opened after draws the show at once (K14, outputs-warm.ts), as on
    // a Mac with a graphics chip (the first hall's warm-up stopped at its cap, as on CI's Windows, it warms up still).
    await expect(root).toHaveAttribute('data-fonts', 'ready', { timeout: 60_000 });
    // Since alpha.33 it comes beside the show, which is there from the first frame, and waits while a film plays: here
    // it waits, and its film is what is looked at.
    await expect(root).toHaveAttribute('data-warm-up', /^(?:warming|done|not-needed)$/u);
    await expect
      .poll(
        () =>
          side.evaluate(
            () =>
              [...document.querySelectorAll('video')].find((v) => !v.paused && v.currentTime > 0)
                ?.currentTime ?? -1,
          ),
        { message: 'the second hall draws the show, its video playing' },
      )
      .toBeGreaterThan(0);
    const warmUp = await root.getAttribute('data-warm-up');
    console.log(`BH_AUDIO second hall screen's warm-up: ${String(warmUp)}`);
    if (warmUp === 'not-needed') {
      // K14's path, never nothing: Main says the first hall screen drew its warm-up whole and this one has none of its
      // own, and this one draws the show (its video plays).
      await expect
        .poll(
          () =>
            logLines(userData).some(
              (line) =>
                /Warm-up of output ".+": drew everything in /u.test(line) ||
                line.includes(' drew the rest of its warm-up at once, then its frames, before the show'),
            ),
          { message: 'not-needed: a hall screen here drew its warm-up whole first' },
        )
        .toBe(true);
      await expect
        .poll(
          () =>
            logLines(userData).some((line) =>
              line.includes(': none of its own, a hall screen here drew its warm-up whole at this start'),
            ),
          { message: 'not-needed: Main said this screen has no warm-up of its own' },
        )
        .toBe(true);
    } else expect(warmUp, 'its own warm-up, waiting for the film or over').toMatch(/^(?:warming|done)$/u);
    marks['warmed'] = await now(audio);
    await letTimePass(audio, 1000, 'the second screen drawing the show');
    marks['close'] = await now(audio);
    await win.evaluate(async (id) => {
      const d = (globalThis as PageGlobals).drashti;
      await d.screens.removeScreen(id);
      if ((await d.screens.pending()) !== null) await d.screens.keep();
    }, screenId);
    await expect.poll(() => outputPages(app).length, { timeout: 30_000 }).toBe(1);
    marks['closed'] = await now(audio);
    await letTimePass(audio, 2000, 'the sound playing after the second screen closed');
    // At least 2 s, and on until the watch holds more than WATCHED_MIN samples (O86, as :686 does since GA29f): a second
    // hall screen that draws the show at once (K14's not-needed) makes the whole watch about 5 s, and GA29s's Mac sampled
    // every 87 ms (57 and 58 samples, the sound itself unbroken). The judged window only grows on a slow computer.
    await expect
      .poll(() => audio.evaluate(() => (globalThis as WatchWindow).bhWatch.samples.length), {
        timeout: 15_000,
        message: 'samples taken by the watch',
      })
      .toBeGreaterThan(WATCHED_MIN);
    await expectPlayedOn(audio, 'a second hall screen opened, warmed up and closed', marks);
  } finally {
    await app.close();
  }
});

test('the hall sound plays on while the stream’s page opens', async () => {
  test.setTimeout(240_000);
  const { app } = await launchApp({ ...BASE_ENV, ...WITH_A_CHIP });
  try {
    const { win, audio } = await playTone(app);
    await watch(audio);
    await letTimePass(audio, 1500, 'the sound playing before the stream’s page opens');
    const marks: Record<string, number> = { open: await now(audio) };
    await win.getByTestId('open-stream').click();
    const program = await windowShowing(app, (p) => p.url().includes('stream.html'), 'stream');
    const root = program.getByTestId('program-root');
    await expect(root).toHaveAttribute('data-fonts', 'ready', { timeout: 60_000 });
    marks['ready'] = await now(audio);
    // Its own warm-up (done) or none, the hall screen's drawn whole (not-needed): either is this trigger.
    console.log(`BH_AUDIO stream page warm-up: ${(await root.getAttribute('data-warm-up')) ?? 'none'}`);
    await letTimePass(audio, 2500, 'the sound playing with the stream’s page open');
    await expectPlayedOn(audio, 'the stream’s page opened', marks);
  } finally {
    await app.close();
  }
});

test('the hall sound plays on while a GL lower third (Max, Bold) is taken and hidden, twice', async () => {
  test.setTimeout(240_000);
  expect(ltHasVolumes29(ltMotion29(GL)), `${GL}: a GL item`).toBe(true);
  const { app } = await launchApp(BASE_ENV);
  try {
    const { win, audio, hall } = await playTone(app);
    await setMovement(app, 'bold');
    await expect(hall.getByTestId('output-root')).toHaveAttribute('data-movement', 'bold');
    await watch(audio);
    await letTimePass(audio, 1500, 'the sound playing before the lower third');
    const marks: Record<string, number> = {};
    for (const round of [1, 2]) {
      const id = `bh-audio-${String(round)}`;
      const lowerThird = {
        ...lowerThirdInputSchema.parse({
          lines: ['Placeholder name', 'Placeholder role'],
          look: DEFAULT_LOWER_THIRD_LOOK,
          where: 'hall',
          animation: GL,
        }),
        id,
      };
      marks[`take${String(round)}`] = await now(audio);
      expect(await dispatch(win, { type: 'showLowerThird', lowerThird })).toMatchObject({ ok: true });
      await expect(hall.locator(`[data-lt-id="${id}"]`)).toHaveAttribute('data-lt-phase', 'still', {
        timeout: 30_000,
      });
      marks[`landed${String(round)}`] = await now(audio);
      await letTimePass(audio, 500, 'the lower third on air');
      marks[`hide${String(round)}`] = await now(audio);
      await dispatch(win, { type: 'hideLowerThird' });
      await expect(hall.locator(`[data-lt-id="${id}"]`)).toHaveCount(0, { timeout: 30_000 });
      marks[`gone${String(round)}`] = await now(audio);
    }
    await letTimePass(audio, 1500, 'the sound playing after the lower thirds');
    await expectPlayedOn(audio, 'a GL lower third taken and hidden twice', marks);
  } finally {
    await app.close();
  }
});

test('the hall sound plays on, unskipped, as the next slide over the same video is taken, and back', async () => {
  test.setTimeout(240_000);
  const { app } = await launchApp(BASE_ENV);
  try {
    const { win, audio, presentationId } = await playTone(app);
    await watch(audio);
    await letTimePass(audio, 1500, 'the sound playing before the next slide');
    const marks: Record<string, number> = {};
    for (const [i, slideIndex] of [1, 0, 1].entries()) {
      marks[`take${String(i + 1)}`] = await now(audio);
      await dispatch(win, { type: 'goLive', presentationId, slideIndex });
      await letTimePass(audio, 1500, 'the slide on air over the playing video');
    }
    await expectPlayedOn(audio, 'the next slide over the same video taken, and back', marks);
  } finally {
    await app.close();
  }
});

test('the hall sound plays on through a playlist crossfade to the next video', async () => {
  test.setTimeout(240_000);
  // A hall screen ready and the stream's preview open, as setupVideoCue makes them (video-cue-crossfade.spec.ts's).
  const { app, win, audio } = await setupVideoCue();
  try {
    // 20 s tones, not setupVideoCue's 8 s: the pages get the next video ready while the first plays, as a real
    // playlist's minutes give them; 8 s gave CI's 3-CPU Mac too little (GA29f), and the crossfade waited for it.
    const made = await crossfadePlaylist(win, await twoTones(win, 20));
    await dispatch(win, { type: 'playItem', playlistId: made.id, itemId: made.items[0] });
    const began = crossfadeInTime(win);
    await heard(audio);
    await watch(audio);
    const [firstId = ''] = await playingNow(audio);
    expect(firstId, 'the first video heard').not.toBe('');
    const marks: Record<string, number> = { armed: await now(audio) };
    await crossfadeOver(audio, firstId, marks);
    await letTimePass(audio, 1500, 'the next video playing alone');
    const inTime = await began;
    console.log(`BH_AUDIO crossfade to the next video: ${JSON.stringify(inTime)}`);
    await expectPlayedOn(audio, 'a playlist crossfade to the next video', marks);
    expect(
      inTime.inTime,
      `the next video ready on every page before the crossfade's moment: ${JSON.stringify(inTime.facts)}`,
    ).toBe(true);
  } finally {
    await app.close();
  }
});

test('with no hall screen, the sound plays on through a crossfade while the stream’s page opens and warms up, its outputs shaken', async () => {
  test.setTimeout(240_000);
  // No hall screen: the stream's page warms its GPU up itself (Main told there is a chip), black meanwhile, and a cue
  // that comes then is said ready at once (332cf1fc74, audm): the crossfade never waits for that warm-up. Opened
  // mid-show, as the operator opens the stream's preview, its warm-up runs on into the crossfade (an 8 s video, 2 s).
  // The hall's chosen output meanwhile listed again and gone from the list for 1.2 s (sound-audiodrop's HDMI TV).
  // The next video is 20 s: the watch runs on after the crossfade, and an 8 s one ended inside it under CI's load
  // (GA29i Mac 5/5: played to 8.0 s and stopped, a 1.9 s "silence" that was its end). The first stays 8 s, so the
  // crossfade still comes while the stream's page warms up.
  const { app } = await launchApp({ ...BASE_ENV, ...WITH_A_CHIP });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const made = await crossfadePlaylist(win, await twoTones(win, 8, 20));
    const audio = await audioPage(app);
    await dispatch(win, { type: 'playItem', playlistId: made.id, itemId: made.items[0] });
    await heard(audio);
    const chosen = await (async () => {
      let id = '';
      await watch(audio, async () => {
        id = await chooseOutput(win, audio);
      });
      return id;
    })();
    const [firstId = ''] = await playingNow(audio);
    expect(firstId, 'the first video heard').not.toBe('');
    const marks: Record<string, number> = { armed: await now(audio) };
    await win.evaluate(() => (globalThis as PageGlobals).drashti.stream.watchPreview(true));
    const program = await windowShowing(app, (p) => p.url().includes('stream.html'), 'stream');
    marks['streamOpen'] = await now(audio);
    await devicechange(audio);
    await letTimePass(audio, 800, 'the outputs listed again, as a TV does');
    marks['omit'] = await now(audio);
    // Timed in the audio window itself: Playwright's round trips under load must not stretch it past the 2 s the
    // window holds a chosen output through (OUTPUT_HOLD_MS), which would be a real absence (run bh-audio-new1: 3.8 s).
    marks['omitMs'] = await audio.evaluate(async (ms) => {
      const shake = (globalThis as ShakeWindow).bhShake;
      const from = performance.now();
      shake.omit = true;
      navigator.mediaDevices.dispatchEvent(new Event('devicechange'));
      // eslint-disable-next-line no-restricted-syntax -- in the page: the chosen output out of the list for exactly `ms`
      await new Promise((resolve) => setTimeout(resolve, ms));
      shake.omit = false;
      navigator.mediaDevices.dispatchEvent(new Event('devicechange'));
      return Math.round(performance.now() - from);
    }, 1200);
    marks['back'] = await now(audio);
    // What the stream's page was doing as the next video came in: warming (the path) or warm already (said).
    await crossfadeOver(audio, firstId, marks);
    const streamWarmUp = (await program.getByTestId('program-root').getAttribute('data-warm-up')) ?? 'none';
    console.log(`BH_AUDIO stream page warm-up as the crossfade ended: ${streamWarmUp}`);
    await letTimePass(audio, 1500, 'the next video playing alone');
    await expectPlayedOn(
      audio,
      'no hall screen: a crossfade as the stream’s page warms up, outputs shaken',
      marks,
    );
    expect(await audio.evaluate(() => document.body.dataset['sinkId']), 'the chosen output kept').toBe(
      chosen,
    );
  } finally {
    await app.close();
  }
});

test('the hall sound comes back by itself when the computer wakes, and plays on unbroken', async () => {
  test.setTimeout(240_000);
  // A sleep as the harness can make one: Main hears the computer go to sleep and wake (Electron's powerMonitor), and
  // the audio window's context is suspended from outside meanwhile, as the system stops the sound device. The sound
  // window must bring its own sound back (its statechange and stopped-clock recovery, alpha.25's audiodrop fix)
  // within WAKE_MS of the wake, then play on: no gap, no skip, its output never moved.
  const WAKE_MS = 1500;
  const { app } = await launchApp(BASE_ENV);
  try {
    const { audio } = await playTone(app);
    await watch(audio);
    await letTimePass(audio, 1500, 'the sound playing before the sleep');
    const marks: Record<string, number> = { sleep: await now(audio) };
    await app.evaluate(({ powerMonitor }) => {
      powerMonitor.emit('suspend');
    });
    await audio.evaluate(async () => {
      await (globalThis as WatchWindow).bhWatch.ctx?.suspend();
    });
    await letTimePass(audio, 1000, 'asleep');
    const wake = await now(audio);
    marks['wake'] = wake;
    await app.evaluate(({ powerMonitor }) => {
      powerMonitor.emit('resume');
    });
    await expect
      .poll(
        () =>
          audio.evaluate(() => ({
            state: (globalThis as WatchWindow).bhWatch.ctx?.state ?? 'none',
            heard: Number(document.body.dataset['level'] ?? '-100') > -60,
          })),
        { timeout: 10_000 },
      )
      .toEqual({ state: 'running', heard: true });
    const back = await now(audio);
    marks['back'] = back;
    expect(back - wake, 'the sound back after the wake (ms)').toBeLessThan(WAKE_MS);
    await letTimePass(audio, 4000, 'the sound playing after the wake');
    // At least 4 s, and on until more than WATCHED_MIN samples were taken since it came back: on a slow computer the
    // sampler runs slower, and 4 s held only 39-45 of them (GA29f, 89-101 ms each), the sound itself unbroken.
    await expect
      .poll(
        () =>
          audio.evaluate((from) => {
            const all = (globalThis as WatchWindow).bhWatch.samples;
            const start = all[0]?.at ?? 0;
            return all.filter((s) => s.at - start >= from).length;
          }, back),
        { timeout: 15_000, message: 'samples taken since the sound came back' },
      )
      .toBeGreaterThan(WATCHED_MIN);
    // Judged from the moment it was heard again (its return within WAKE_MS asserted above).
    await expectPlayedOn(audio, 'after a sleep and wake', marks, back);
  } finally {
    await app.close();
  }
});
