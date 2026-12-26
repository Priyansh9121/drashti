import { expect, test, type Page } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEFAULT_TIMER_LOOK } from '../../../src/shared/messages-and-timers/timer-look';
import designs from '../every-colour/a31-lower-thirds.json';
import { dispatch, streamWatched } from '../helpers/seeing/hall-looks';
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
} from '../helpers/helpers';
import { engineState, goLive, makeSlides } from '../helpers/shows/placeholder-slides';
import { testFfmpeg } from '../helpers/shows/stream-helpers';
import { aHair } from './never-drawn';

/*
 * A looping film behind the words from the first second to the last, as in many mandirs, on a computer that never drew
 * one of the lower thirds with a story of their own: the page never stands still. The one whose row the operator comes
 * to is there with its first picture as it is shown three seconds later, in the hall and on the stream, and the hall's
 * page makes it first; so is a countdown's show; one that nobody came to comes whole, a moment late, alike on both, or
 * stands plainly. For all the others no page has the graphics chip begin anything while the film moves; once it is taken
 * away and the show has stood still, they are made: both pages at once, and it says how long each is held for it, for a
 * press waits as long. Needs a graphics chip; it says what was made, and when.
 *   A31_CPU=4              the hall's and the stream's page slowed so many times (the film's lost frames are only said)
 *   A31_STEPS_MS=45000     how long the film alone is watched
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
/** As late as one that was not ready comes (render/lower-third/films/late.ts). */
const LATE_MS = 400;

interface Seen {
  at: number;
  film: string;
  /** How much of its place its picture covers, 0 to 1; and how clear its clearest words are, or its plain plate. */
  cover: number;
  words: number;
  plate: number;
}
/** One thing that a page had its chip make, or drew on: a first drawing, a context, a program, a picture sent to it. */
interface Made {
  at: number;
  kind: 'drawing' | 'context' | 'program' | 'picture' | 'canvas';
}
type Watching = typeof globalThis & {
  neverReady?: boolean;
  thirds?: Seen[];
  counts?: { at: number; cover: number }[];
  made?: Made[];
  /** The beginnings of the shaders that went on as they are: the computer may know them. */
  unchanged?: string[];
  /** When each frame of the page began. */
  drawnAt?: number[];
  lost?: { at: number; frames: number }[];
};

/** Each shader a hair another at every run, for the computer keeps what its chip made of one; and all that is made. */
const neverDrawn = (page: Page, hair: string) =>
  page.evaluate(({ by, writes }) => {
    const of = WebGL2RenderingContext.prototype;
    const all: Made[] = ((globalThis as Watching).made = []);
    const unchanged: string[] = ((globalThis as Watching).unchanged = []);
    const made = (kind: Made['kind']) => all.push({ at: performance.timeOrigin + performance.now(), kind });
    /* eslint-disable @typescript-eslint/unbound-method -- called on the context they were asked of, below */
    const { shaderSource, linkProgram, getProgramParameter, fenceSync, texImage2D } = of;
    /* eslint-enable @typescript-eslint/unbound-method */
    of.shaderSource = function (shader, source) {
      const other = source.replace(writes, `$&${by} * `);
      if (other === source) unchanged.push(source.slice(0, 200));
      shaderSource.call(this, shader, other);
    };
    of.linkProgram = function (program) {
      made('program');
      linkProgram.call(this, program);
    };
    of.getProgramParameter = function (program, name) {
      const asksWhetherReady = name === 0x91b1;
      if (asksWhetherReady && (globalThis as Watching).neverReady) return false;
      return getProgramParameter.call(this, program, name) as unknown;
    };
    // The stage asks for one after each thing that the chip makes for the first time.
    of.fenceSync = function (...asked) {
      made('drawing');
      return fenceSync.apply(this, asked);
    };
    of.texImage2D = function (this: WebGL2RenderingContext, ...asked: unknown[]) {
      made('picture');
      (texImage2D as (...asked: unknown[]) => void).apply(this, asked);
    };
    // The stream's page has canvases of another kind, and pictures of its video frames, for what it sends: not these.
    const its = HTMLCanvasElement.prototype as { getContext: (...asked: unknown[]) => unknown };
    const { getContext } = its;
    const known = new WeakSet<object>();
    its.getContext = function (this: object, ...asked) {
      if (!known.has(this)) made(asked[0] === '2d' ? 'canvas' : 'context');
      known.add(this);
      return getContext.apply(this, asked);
    };
    const { createImageBitmap } = globalThis;
    globalThis.createImageBitmap = ((...asked: Parameters<typeof createImageBitmap>) => {
      if (asked[0] instanceof HTMLCanvasElement) made('picture');
      return createImageBitmap(...asked);
    }) as typeof createImageBitmap;
  }, aHair(hair));

/** When each frame of a page begins, from now on. */
const watchFrames = (page: Page) =>
  page.evaluate(() => {
    const frames: number[] = ((globalThis as Watching).drawnAt = []);
    const next = () => {
      frames.push(performance.timeOrigin + performance.now());
      requestAnimationFrame(next);
    };
    requestAnimationFrame(next);
  });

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
    const look = () => {
      const at = performance.timeOrigin + performance.now();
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
    const { thirds = [], counts = [], made = [], lost = [], drawnAt = [] } = globalThis as Watching;
    return {
      thirds: thirds.splice(0),
      counts: counts.splice(0),
      made: made.splice(0),
      lost: lost.splice(0),
      frames: drawnAt.splice(0),
    };
  });
type Taken = Awaited<ReturnType<typeof taken>>;

/** What was made, a turn a word, and when, so long after `from` (ms): "12 context, 64 program drawing". */
function said({ made }: Taken, from: number): string {
  const turns: { at: number; last: number; kinds: string[] }[] = [];
  for (const { at, kind } of made) {
    const turn = turns.at(-1);
    if (turn && at - turn.last < 8) {
      turn.last = at;
      if (!turn.kinds.includes(kind)) turn.kinds.push(kind);
    } else turns.push({ at, last: at, kinds: [kind] });
  }
  return turns.map((t) => `${String(Math.round(t.at - from))} ${t.kinds.join(' ')}`).join(', ') || 'nothing';
}

/** How long a page's frames take, and its longest ones, so long after `from`, with what was made in them (ms). */
function held({ frames, made }: Taken, from: number): string {
  const gaps = frames.slice(1).map((at, i) => ({ at, ms: at - (frames[i] ?? at) }));
  const long = gaps.toSorted((a, b) => b.ms - a.ms);
  const usual = long[Math.floor(long.length / 2)]?.ms ?? 0;
  const said = long.slice(0, 5).map(({ at, ms }) => {
    const its = new Set(made.filter((m) => m.at >= at - ms && m.at < at).map(({ kind }) => kind));
    return `${ms.toFixed(0)} at ${String(Math.round(at - from))} (${[...its].join(' ') || 'nothing made'})`;
  });
  return `a frame takes ${usual.toFixed(0)}, the longest ${said.join(', ')}`;
}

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

interface Over {
  win: Page;
  hall: Page;
  stream: Page;
  /** What was seen in each page since it was last asked. */
  both: () => Promise<{ hall: Taken; stream: Taken }>;
  timerIds: string[];
}
/** `work` with a looping film behind the words, in the hall and on the stream, or in the hall alone. */
async function overAFilm(work: (its: Over) => Promise<void>, streamed = true): Promise<void> {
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
    const timerIds = await win.evaluate(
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
        const made = [];
        for (const [name, digits] of [
          ['Placeholder timer', 'mandir'],
          ['Placeholder unseen', 'lotus'],
          ['Placeholder later', 'drums'],
        ] as const)
          made.push(
            await timers.create({
              name,
              kind: 'countdown',
              durationMs: 300_000,
              targetTime: null,
              allowsOverrun: false,
              look: { ...look, digits },
            }),
          );
        return made.map((timer) => (timer.ok ? timer.id : ''));
      },
      {
        thirds: [TOO_LATE, ...UNSEEN, ...CHOSEN],
        look: DEFAULT_TIMER_LOOK,
      },
    );
    const film = { kind: 'media', mediaId, media: 'video', fit: 'fill', loop: true };
    expect(await dispatch(win, { type: 'setBackground', background: film })).toMatchObject({ ok: true });
    await setUpScreen(win, 'Main Hall', 0);
    const hall = await outputPage(app);
    await outputReady(hall);
    const hair = (1 + Math.random() * 1e-4).toFixed(9);
    await neverDrawn(hall, hair);
    const stream = streamed ? await streamWatched(app, win) : hall;
    if (streamed) await neverDrawn(stream, hair);
    for (const page of new Set([hall, stream])) {
      if (slower > 1) {
        const cdp = await page.context().newCDPSession(page);
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: slower });
      }
      await page.waitForFunction(
        () =>
          (document.querySelector<HTMLVideoElement>('[data-layer="background"] video')?.currentTime ?? 0) > 0,
      );
      await watch(page);
      await watchFrames(page);
    }
    await work({
      win,
      hall,
      stream,
      both: async () => ({ hall: await taken(hall), stream: await taken(stream) }),
      timerIds,
    });
    for (const page of new Set([hall, stream, win]))
      expect
        .soft(
          await page.evaluate(() => (globalThis as Watching).unchanged ?? []),
          'every shader is one the computer never saw',
        )
        .toEqual([]);
  } finally {
    await app.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

test('over a film that never stops, each lower third and countdown comes whole, and the film goes on', async () => {
  test.setTimeout(240_000 + stepsMs);
  await overAFilm(async ({ win, hall, stream, both, timerIds }) => {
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
    /** Says what was made in each page since `from`, and which frames the film lost. */
    const says = (what: string, seen: Awaited<ReturnType<typeof both>>, from: number) => {
      for (const [name, its] of Object.entries(seen))
        console.log(
          `${what}, slowed ${String(slower)} times, ${name}: ${said(its, from)}; the film lost ${its.lost.map((l) => `${String(l.frames)} at ${String(Math.round(l.at - from))}`).join(', ') || 'none'}`,
        );
    };
    /** Making the chosen one ready: the hall's page first, and of the film no two frames in a row are lost for it. */
    const madeReady = (what: string, seen: Awaited<ReturnType<typeof both>>, from: number) => {
      says(`${what} made ready`, seen, from);
      if (slower > 1) return;
      const [inHall, onStream] = [seen.hall, seen.stream].map(({ made }) => made.find(({ at }) => at > from));
      if (inHall && onStream)
        expect.soft(onStream.at - inHall.at, `${what}: the hall’s page begins first`).toBeGreaterThan(150);
      const all = [...seen.hall.made, ...seen.stream.made];
      for (const [name, { lost }] of Object.entries(seen)) {
        const beside = lost.filter((l) => all.some(({ at }) => l.at >= at - 50 && l.at < at + 250));
        expect
          .soft(
            Math.max(0, ...beside.map((l) => l.frames)),
            `${what}, ${name}: holds no two frames of the film`,
          )
          .toBeLessThan(2);
      }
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
      for (const page of [hall, stream])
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
      // Its coming has begun by then, or it stands plainly (render/lower-third/films/late.ts).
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
      const from = Date.now();
      await row.hover();
      await letTimePass(win, 3000, 'the operator’s hand is on its row');
      madeReady(id, await both(), from);
      const { inHall, onStream } = await comes(id, () => row.getByTestId('lower-third-show').click());
      for (const [name, one] of Object.entries({ hall: inHall, stream: onStream })) {
        whole(`${id}, chosen, ${name}`, one);
        expect.soft(one.waited, `${id}, chosen: ${name} has its first picture in its first frame`).toBe(0);
        expect.soft(one.how, `${id}, chosen: ${name}`).toBe('drawn');
      }
    }

    // A countdown's show: whole in its first frame.
    await openSection(win, 'timers');
    const timer = win.getByTestId('timers').getByTestId('timer-row').filter({ hasText: 'Placeholder timer' });
    const from = Date.now();
    await timer.hover();
    await letTimePass(win, 3000 * Math.max(1, slower / 2), 'the operator’s hand is on its row');
    madeReady('the countdown', await both(), from);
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
    expect(timerIds).not.toContain('');

    // One that nobody came to: its time stands there at once, and its show comes over it once it is made.
    await letTimePass(win, 2000, 'the film alone');
    await both();
    const pressedAt = Date.now();
    expect(await dispatch(win, { type: 'showAudienceTimer', timerId: timerIds[1] })).toMatchObject({
      ok: true,
    });
    await letTimePass(win, 4000, 'it is up');
    const unseenOne = await both();
    says('a countdown that nobody came to', unseenOne, pressedAt);
    const itsMost = Math.max(...unseenOne.hall.counts.map((c) => c.cover));
    const wholeAt = unseenOne.hall.counts.find((c) => c.cover > 0.7 * itsMost)?.at ?? Infinity;
    const itsFirst = unseenOne.hall.counts[0];
    console.log(
      `a countdown that nobody came to: there after ${String(Math.round((itsFirst?.at ?? Infinity) - pressedAt))} ms with ${(itsFirst?.cover ?? 0).toFixed(2)}, whole (${itsMost.toFixed(2)}) after ${String(Math.round(wholeAt - pressedAt))} ms`,
    );
    expect(await dispatch(win, { type: 'hideAudienceTimer' })).toMatchObject({ ok: true });

    // The film alone: not one thing is begun for those that nobody came to, in either page.
    await letTimePass(win, 2000, 'the film alone');
    await both();
    const alone = Date.now();
    await letTimePass(win, stepsMs, 'the film alone, and what is not made yet waits');
    const beside = await both();
    says('the film alone', beside, alone);
    for (const [name, { made }] of Object.entries(beside))
      expect.soft(made, `${name}: nothing is begun beside the film`).toEqual([]);

    // Taken away, the rest is made, once the show has stood still.
    const takenAway = Date.now();
    expect(await dispatch(win, { type: 'clearLayer', layer: 'background' })).toMatchObject({ ok: true });
    await letTimePass(win, 12_000 * slower, 'no film: what waited is made');
    const after = await both();
    says('the film taken away', after, takenAway);
    for (const [name, { made }] of Object.entries(after)) {
      // The pictures of the countdown that the operator came to are looked through at any time.
      const begun = made.find(({ kind }) => kind !== 'canvas' && kind !== 'picture');
      expect.soft((begun?.at ?? 0) - takenAway, `${name}: once it has stood still`).toBeGreaterThan(2950);
      const drawings = made.filter(({ kind }) => kind === 'drawing').length;
      expect.soft(drawings, `${name}: what waited is made`).toBeGreaterThan(5);
    }
  });
});

for (const [what, slideUp, streamed] of [
  ['nothing up', false, true],
  ['a still slide up', true, true],
  ['a still slide up, and no stream', true, false],
] as const)
  test(`with no film and ${what}, how long the first drawings hold a page`, async () => {
    test.setTimeout(180_000);
    await overAFilm(async ({ win, hall, both }) => {
      await neverDrawn(win, '1.00001');
      await watchFrames(win);
      if (slideUp) {
        const cut = { kind: 'cut', durationMs: 0 } as const;
        await goLive(win, await makeSlides(win, 'Placeholder slides', [{ words: 'Placeholder' }], cut), 0);
        await expect(hall.locator('[data-layer="slide"]').first()).toBeAttached();
      }
      const from = Date.now();
      expect(await dispatch(win, { type: 'clearLayer', layer: 'background' })).toMatchObject({ ok: true });
      await both();
      await letTimePass(win, 15_000 * slower, 'all of them are made');
      const seen = { ...(await both()), 'the operator’s window': await taken(win) };
      for (const [name, its] of Object.entries(seen)) {
        if (name === 'stream' && !streamed) continue;
        const drawings = its.made.filter(({ kind }) => kind === 'drawing').length;
        console.log(
          `${what}, slowed ${String(slower)} times, ${name}: ${String(drawings)} first drawings, the last thing made at ${String(Math.round((its.made.at(-1)?.at ?? from) - from))}; ${held(its, from)}`,
        );
      }
      expect(seen.hall.made.length + seen.stream.made.length, 'they are made').toBeGreaterThan(20);
    }, streamed);
  });
