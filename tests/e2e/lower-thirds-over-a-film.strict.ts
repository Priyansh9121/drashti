import { expect, test, type Page } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEFAULT_TIMER_LOOK } from '../../src/shared/timer-look';
import designs from './a31-lower-thirds.json';
import { dispatch, streamWatched } from './hall-looks';
import {
  importAndGetIds,
  launchApp,
  letTimePass,
  openSection,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  type PageGlobals,
  setUpScreen,
} from './helpers';
import { engineState } from './placeholder-slides';
import { testFfmpeg } from './stream-helpers';

/*
 * A looping film behind the words from the first second to the last, as in many mandirs, on a computer that never drew
 * one of the lower thirds with a story of their own: the page never stands still. The one whose row the operator comes
 * to is there with its first picture as it is shown three seconds later, in the hall and on the stream; so is a
 * countdown's show; one that nobody came to comes whole, a moment late, alike on both, or stands plainly; and what is
 * made ready beside the film meanwhile holds it for one frame at a time at the most. Needs a graphics chip; it says its
 * times.
 *   A31_CPU=4              the hall's and the stream's page slowed so many times (the film's lost frames are only said)
 *   A31_STEPS_MS=45000     how long what is made ready beside the film is watched
 */
const slower = Number(process.env['A31_CPU'] ?? 1);
const stepsMs = Number(process.env['A31_STEPS_MS'] ?? 45_000);
/** Nobody comes to these before they are shown. */
const UNSEEN = ['CL-04', 'CL-01', 'LG-01'];
/** And this one's chip is still not through with it when it should have come. */
const TOO_LATE = 'CL-02';
/** To these the operator comes: the one that takes the longest first. */
const CHOSEN = ['CL-05', 'LG-03'];
const FPS = 30;
/** As late as one that was not ready comes (render/films/late.ts). */
const LATE_MS = 400;

interface Seen {
  at: number;
  film: string;
  /** How much of its place its picture covers, 0 to 1; and how clear its clearest words are, or its plain plate. */
  cover: number;
  words: number;
  plate: number;
}
/** One thing that the chip made for the first time, and how many programs were asked for since the one before. */
interface Step {
  at: number;
  programs: number;
}
type Watching = typeof globalThis & {
  neverReady?: boolean;
  thirds?: Seen[];
  counts?: { at: number; cover: number }[];
  steps?: Step[];
  drawnAt?: number[];
  lost?: { at: number; frames: number }[];
};

/** Each shader a hair another at every run, for the computer keeps what its chip made of one; and each step's time. */
const neverDrawn = (page: Page, hair: string) =>
  page.evaluate((by) => {
    const of = WebGL2RenderingContext.prototype;
    const steps: Step[] = ((globalThis as Watching).steps = []);
    let programs = 0;
    /* eslint-disable @typescript-eslint/unbound-method -- called on the context they were asked of, below */
    const { shaderSource, linkProgram, getProgramParameter, fenceSync } = of;
    /* eslint-enable @typescript-eslint/unbound-method */
    of.shaderSource = function (shader, source) {
      shaderSource.call(this, shader, source.replace(/\b(?:shown|colour|gl_Position) = /gu, `$&${by} * `));
    };
    of.linkProgram = function (program) {
      programs++;
      linkProgram.call(this, program);
    };
    of.getProgramParameter = function (program, name) {
      const asksWhetherReady = name === 0x91b1;
      if (asksWhetherReady && (globalThis as Watching).neverReady) return false;
      return getProgramParameter.call(this, program, name) as unknown;
    };
    // The stage asks for one after each thing that the chip makes for the first time.
    of.fenceSync = function (...asked) {
      steps.push({ at: performance.timeOrigin + performance.now(), programs });
      programs = 0;
      return fenceSync.apply(this, asked);
    };
  }, hair);

/** Every frame of the page from now on: what is up in it, and which frames of its film were never on it. */
const watch = (page: Page) =>
  page.evaluate((fps) => {
    const all = globalThis as Watching;
    const [thirds, counts, lost] = [(all.thirds = []), (all.counts = []), (all.lost = [])] as [
      Seen[],
      { at: number; cover: number }[],
      { at: number; frames: number }[],
    ];
    const small = document.createElement('canvas');
    [small.width, small.height] = [32, 18];
    const pen = small.getContext('2d', { willReadFrequently: true });
    const cover = (canvas: HTMLCanvasElement | null) => {
      if (!pen || !canvas || canvas.width === 0 || canvas.style.visibility === 'hidden') return 0;
      pen.clearRect(0, 0, 32, 18);
      pen.drawImage(canvas, 0, 0, 32, 18);
      const { data } = pen.getImageData(0, 0, 32, 18);
      let sum = 0;
      for (let i = 3; i < data.length; i += 4) sum += data[i] ?? 0;
      return sum / (255 * 32 * 18);
    };
    const clear = (el: HTMLElement | null) => {
      if (!el || el.style.visibility === 'hidden') return 0;
      // Words that are uncovered as they come: as far as they are.
      const uncovered = /rgb\(0, 0, 0\) (-?[\d.]+)%, transparent/u.exec(el.style.maskImage)?.[1] ?? '100';
      return (Number(el.style.opacity || 1) * Math.max(0, Number(uncovered))) / 100;
    };
    const frames: number[] = (all.drawnAt = []);
    const look = () => {
      const at = performance.timeOrigin + performance.now();
      frames.push(at);
      const third = document.querySelector<HTMLElement>('[data-lt30][data-film]');
      if (third) {
        const canvas = third.querySelector('canvas');
        thirds.push({
          at,
          film: third.dataset['film'] ?? '',
          cover: cover(canvas),
          words: Math.max(0, ...Array.from(third.querySelectorAll<HTMLElement>('[data-film-line]'), clear)),
          plate: clear(canvas?.nextElementSibling as HTMLElement | null),
        });
      }
      const count = document.querySelector<HTMLCanvasElement>('canvas[data-timer-show]');
      if (count) counts.push({ at, cover: cover(count) });
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
    const film = document.querySelector<HTMLVideoElement>('[data-layer="background"] video');
    if (!film) throw new Error('no film');
    let before: VideoFrameCallbackMetadata | null = null;
    const frame = (_: number, now: VideoFrameCallbackMetadata) => {
      if (before && now.mediaTime > before.mediaTime) {
        const frames =
          Math.round((now.mediaTime - before.mediaTime) * fps) -
          (now.presentedFrames - before.presentedFrames);
        if (frames > 0) lost.push({ at: performance.timeOrigin + performance.now(), frames });
      }
      before = now;
      film.requestVideoFrameCallback(frame);
    };
    film.requestVideoFrameCallback(frame);
  }, FPS);

/** What was seen since it was last asked. */
const taken = (page: Page) =>
  page.evaluate(() => {
    const { thirds = [], counts = [], steps = [], lost = [], drawnAt: frames = [] } = globalThis as Watching;
    return {
      thirds: thirds.splice(0),
      counts: counts.splice(0),
      steps: steps.splice(0),
      lost: lost.splice(0),
      frames: frames.splice(0),
    };
  });

/** One coming, so long after its press (ms): when anything of it was seen first, and how much of it came at once. */
function comingOf(seen: readonly Seen[], shownAt: number) {
  const rest = Math.max(...seen.map((s) => s.cover), 0.001);
  const first = seen.find((s) => s.film === 'graphics' || s.plate > 0.02);
  return {
    how: seen.some((s) => s.film === 'card') ? 'plainly' : 'drawn',
    waited: seen.filter((s) => s.film === 'waiting').length,
    readyMs: Math.round((first?.at ?? Infinity) - shownAt),
    seenMs: Math.round((seen.find((s) => s.cover > 0.05 * rest || s.plate > 0.1)?.at ?? Infinity) - shownAt),
    atOnce: Number(Math.max((first?.cover ?? 1) / rest, first?.plate ?? 1).toFixed(2)),
    wordsAtOnce: Number((first?.words ?? 1).toFixed(2)),
  };
}

test('over a film that never stops, each lower third and countdown comes whole, and the film goes on', async () => {
  test.setTimeout(240_000 + stepsMs);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-lt-film-'));
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_TEST_GPU_COMPOSITING: 'enabled' });
  try {
    const file = join(dir, 'Placeholder film.mp4');
    const source = [
      '-f',
      'lavfi',
      '-i',
      `testsrc2=s=1920x1080:r=${String(FPS)}:d=60`,
      '-preset',
      'ultrafast',
    ];
    const made = spawnSync(testFfmpeg() ?? '', ['-loglevel', 'error', '-nostdin', ...source, file]);
    expect(made.status, made.stderr.toString()).toBe(0);
    const win = await operatorPage(app);
    await operatorReady(win);
    const [mediaId = ''] = await importAndGetIds(win, [file]);
    const timerId = await win.evaluate(
      async ({ thirds, look }) => {
        const { lowerThirds, timers } = (globalThis as PageGlobals).drashti;
        for (const id of thirds)
          await lowerThirds.save(null, {
            lines: [`Placeholder ${id}`, 'Placeholder role', ''],
            look: {
              text: '#ffffff',
              band: '#101828',
              bandOpacity: 1,
              font: 'Noto Sans',
              weight: 700,
              size: 5,
              align: 'left',
              bottom: 8,
              style: `lt30-${id}`,
            },
            where: 'both',
            animation: 'slide-left-steady',
          } as never);
        const timer = await timers.create({
          name: 'Placeholder timer',
          kind: 'countdown',
          durationMs: 300_000,
          targetTime: null,
          allowsOverrun: false,
          look,
        });
        return timer.ok ? timer.id : '';
      },
      {
        thirds: [TOO_LATE, ...UNSEEN, ...CHOSEN],
        look: { ...DEFAULT_TIMER_LOOK, digits: 'mandir' as const },
      },
    );
    const film = { kind: 'media', mediaId, media: 'video', fit: 'fill', loop: true };
    expect(await dispatch(win, { type: 'setBackground', background: film })).toMatchObject({ ok: true });
    await setUpScreen(win, 'Main Hall', 0);
    const hall = await outputPage(app);
    await outputReady(hall);
    const hair = (1 + Math.random() * 1e-4).toFixed(9);
    await neverDrawn(hall, hair);
    const stream = await streamWatched(app, win);
    await neverDrawn(stream, hair);
    const pages = { hall, stream };
    for (const page of Object.values(pages)) {
      if (slower > 1) {
        const cdp = await page.context().newCDPSession(page);
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: slower });
      }
      await page.waitForFunction(
        () =>
          (document.querySelector<HTMLVideoElement>('[data-layer="background"] video')?.currentTime ?? 0) > 0,
      );
      await watch(page);
    }
    const both = async () => ({ hall: await taken(hall), stream: await taken(stream) });
    const inMsOf = (id: string) => designs.find((d) => d.id === id)?.inMs ?? 0;
    await openSection(win, 'lower-thirds');

    /** Shown now (by its own key, or as a phone would), watched, and hidden again. */
    const comes = async (id: string, show: () => Promise<unknown>) => {
      await both();
      await show();
      await expect.poll(async () => (await engineState(win)).layers.lowerThird?.lines[0]).toContain(id);
      const shownAt = (await engineState(win)).layers.lowerThird?.shownAt ?? 0;
      await letTimePass(win, inMsOf(id) + 300, 'it comes');
      const seen = await both();
      await dispatch(win, { type: 'hideLowerThird' });
      await expect(hall.locator('[data-lt30]')).toHaveCount(0);
      const [inHall, onStream] = [comingOf(seen.hall.thirds, shownAt), comingOf(seen.stream.thirds, shownAt)];
      console.log(
        `${id}, slowed ${String(slower)} times: hall ${JSON.stringify(inHall)}, stream ${JSON.stringify(onStream)}`,
      );
      return { inHall, onStream };
    };
    /** What making the chosen one ready cost the film. */
    const saysLost = (name: string, seen: Awaited<ReturnType<typeof both>>) => {
      const of = ({ lost, steps }: (typeof seen)['hall']) =>
        `${String(steps.length)} steps, the film lost ${lost.map((l) => l.frames).join('+') || 'none'}`;
      console.log(
        `${name} made ready, slowed ${String(slower)} times: hall ${of(seen.hall)}; stream ${of(seen.stream)}`,
      );
    };
    /** Whole: nothing of its plate or its words jumps in part-way. */
    const whole = (name: string, one: ReturnType<typeof comingOf>) => {
      expect.soft(one.atOnce, `${name}: its plate begins at its beginning`).toBeLessThan(0.35);
      expect.soft(one.wordsAtOnce, `${name}: its words too`).toBeLessThan(0.35);
    };

    /** Shown as a phone or a controller would, with nobody at its row. */
    const unseen = (id: string) =>
      comes(id, () =>
        win.evaluate(async (id) => {
          const { lowerThirds } = (globalThis as PageGlobals).drashti;
          const one = (await lowerThirds.list()).find((lt) => lt.lines[0]?.endsWith(id));
          await lowerThirds.show(one?.id ?? '');
        }, id),
      );
    const neverReady = async (on: boolean) => {
      for (const page of Object.values(pages))
        await page.evaluate((on) => {
          (globalThis as Watching).neverReady = on;
        }, on);
    };
    await neverReady(true);
    for (const [name, one] of Object.entries(await unseen(TOO_LATE))) {
      whole(`${TOO_LATE}, not ready in time, ${name}`, one);
      expect.soft(one.how, `${TOO_LATE}, not ready in time, ${name}: it stands plainly`).toBe('plainly');
      if (slower === 1) expect.soft(one.readyMs, `${TOO_LATE}: ${name}`).toBeLessThan(LATE_MS + 100);
    }
    await neverReady(false);
    for (const id of UNSEEN) {
      const { inHall, onStream } = await unseen(id);
      whole(`${id}, nobody came to it, hall`, inHall);
      whole(`${id}, nobody came to it, stream`, onStream);
      if (slower > 1) continue;
      // Its coming has begun by then, or it stands plainly (render/films/late.ts).
      for (const one of [inHall, onStream])
        expect.soft(one.readyMs, `${id}: a moment late, no more`).toBeLessThan(LATE_MS + 100);
      if (inHall.how === onStream.how)
        expect
          .soft(Math.abs(inHall.seenMs - onStream.seenMs), `${id}: alike in the hall and on the stream`)
          .toBeLessThan(100);
    }

    const panel = win.getByTestId('lower-thirds-panel');
    for (const id of CHOSEN) {
      const row = panel.getByTestId('lower-third-row').filter({ hasText: id });
      await row.hover();
      await letTimePass(win, 3000, 'the operator’s hand is on its row');
      saysLost(id, await both());
      const { inHall, onStream } = await comes(id, () => row.getByTestId('lower-third-show').click());
      for (const [name, one] of Object.entries({ hall: inHall, stream: onStream })) {
        whole(`${id}, chosen, ${name}`, one);
        expect.soft(one.waited, `${id}, chosen: ${name} has its first picture in its first frame`).toBe(0);
        expect.soft(one.how, `${id}, chosen: ${name}`).toBe('drawn');
      }
    }

    // A countdown's show: whole in its first frame.
    await openSection(win, 'timers');
    const timer = win.getByTestId('timers').getByTestId('timer-row');
    await timer.hover();
    await letTimePass(win, 3000 * Math.max(1, slower / 2), 'the operator’s hand is on its row');
    saysLost('the countdown', await both());
    await timer.getByTestId('timer-show').click();
    await expect(hall.locator('canvas[data-timer-show]')).toHaveCount(1);
    await letTimePass(win, 2500, 'it is up');
    const counted = (await both()).hall.counts.map((c) => c.cover);
    const [least = 0, most] = [counted[0], Math.max(...counted)];
    console.log(
      `the countdown, slowed ${String(slower)} times: first frame ${least.toFixed(2)} of ${most.toFixed(2)}`,
    );
    expect.soft(least, 'the countdown has its picture from its first frame').toBeGreaterThan(0.7 * most);
    expect(await dispatch(win, { type: 'hideAudienceTimer' })).toMatchObject({ ok: true });
    expect(timerId).not.toBe('');

    // The film alone, for as long as it takes: what is left is made ready beside it.
    await letTimePass(win, 2000, 'the film alone');
    await both();
    await letTimePass(win, stepsMs, 'the film alone, and one thing after another made ready beside it');
    const beside = await both();
    const between = Math.min(
      ...beside.hall.steps.flatMap(({ at }) => beside.stream.steps.map((other) => Math.abs(other.at - at))),
    );
    console.log(`between a step of the hall's and one of the stream's: ${String(Math.round(between))} ms`);
    // The chip is one: a page's step beside another's has it wait for both.
    expect.soft(between, 'the pages take turns').toBeGreaterThan(150);
    for (const [name, { steps, lost, frames }] of Object.entries(beside)) {
      const apart = steps.slice(1).map(({ at }, i) => Math.round(at - (steps[i]?.at ?? at)));
      /** How long the page stood, at the most, as this one was made. */
      const stood = ({ at }: Step) =>
        Math.round(
          Math.max(0, ...frames.map((f, i) => (f > at && f < at + 300 ? f - (frames[i - 1] ?? f) : 0))),
        );
      console.log(
        `${name}, what was made (+: another drawing begins) and how long the page stood (ms): ${steps.map((s) => `${s.programs > 0 ? '+' : ''}${String(stood(s))}`).join(' ')}`,
      );
      // Of either page: they share the chip.
      const either = [...beside.hall.steps, ...beside.stream.steps];
      const near = lost.filter((l) => either.some(({ at }) => l.at >= at - 50 && l.at < at + 250));
      // Those far from any step are the Mac's own: it may have other things to do.
      const said = (of: typeof lost) =>
        of
          .map((l) => `${String(l.frames)} at ${((l.at - (either[0]?.at ?? l.at)) / 1000).toFixed(1)} s`)
          .join(', ') || 'none';
      console.log(
        `${name}, slowed ${String(slower)} times: ${String(steps.length)} steps, ${String(Math.min(...apart))} ms apart at the least; in ${String(stepsMs / 1000)} s the film lost ${said(near)} beside a step, ${said(lost.filter((l) => !near.includes(l)))} elsewhere`,
      );
      expect.soft(steps.length, `${name}: what is left is made ready`).toBeGreaterThan(5);
      expect.soft(Math.min(...apart), `${name}: never two together`).toBeGreaterThan(1500);
      if (slower === 1)
        expect
          .soft(Math.max(0, ...near.map((l) => l.frames)), `${name}: no step holds the film for two frames`)
          .toBeLessThan(2);
    }
  } finally {
    await app.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
