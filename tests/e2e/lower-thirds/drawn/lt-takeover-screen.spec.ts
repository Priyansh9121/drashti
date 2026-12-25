import type { ElectronApplication, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { CHOREOGRAPHIES } from '../../../../src/shared/lower-thirds/designs/lower-third-choreographies';
import { LOWER_THIRD_ANIMATIONS } from '../../../../src/shared/lower-thirds/designs/lower-third-animations';
import { lowerThirdTakeoverLength } from '../../../../src/shared/lower-thirds/lifecycle/lower-third-live';
import { TEMPLATE_DESIGNS_29 } from '../../../../src/shared/lower-thirds/templates/lower-third-template-data';
import { isTemplateAnimation29 } from '../../../../src/shared/lower-thirds/templates/lower-third-template-registration';
import { resolveLowerThirdTier } from '../../../../src/shared/lower-thirds/lifecycle/lower-third-tier';
import {
  DEFAULT_LOWER_THIRD_LOOK,
  lowerThirdInputSchema,
} from '../../../../src/shared/lower-thirds/lower-thirds';
import { ltMotion29, ltMotionIds29 } from '../../../../src/shared/lower-thirds/motion/kit';
import type { PageGlobals } from '../../helpers/helpers';
import {
  launchApp,
  operatorPage,
  operatorReady,
  outputPage,
  outputPages,
  outputReady,
  setUpScreen,
  testDisplays,
} from '../../helpers/helpers';
import { setMovement } from '../../helpers/shows/placeholder-slides';
import {
  drawnPastEnd,
  HIDE_FADE_MS,
  isStall,
  LATE_MS,
  meetsWholeAtStart,
  stallNote,
  stallsOver,
  stepsOver,
  wholeAtStart,
  wordsGoing,
  wordsStepLimit,
  wordsSteps,
} from './lt-takeover-steps';
import { webglChip } from '../../warm-up/perf-profile';
import { join } from 'node:path';
import { skipOnCiEpyc7763 } from '../../helpers/software-gl-crash-runner';
import { skipOnCiVirtualMac } from '../../helpers/ci-virtual-mac';

/**
 * LT_TAKEOVER_TRACE=<folder>, for diagnosis only: a Chromium trace (the GPU process, the compositor and the screen's
 * page) of each hall Take with a Max one in it, saved in that folder. LT_TAKEOVER_TRACE_MATCH=<text> traces instead
 * the Takes whose step names it (as the problems list names them; empty, every Take). No check reads it.
 */
const TRACE_TO = process.env['LT_TAKEOVER_TRACE'] ?? '';
const TRACE_MATCH = process.env['LT_TAKEOVER_TRACE_MATCH'] ?? '(Max)';
const TRACE_CATEGORIES = [
  'toplevel',
  'gpu',
  'gpu.service',
  'gpu.decoder',
  'viz',
  'cc',
  'benchmark',
  'blink',
  'media',
  'v8.execute',
  'disabled-by-default-gpu.service',
  'disabled-by-default-gpu.decoder',
  'disabled-by-default-devtools.timeline',
  'disabled-by-default-devtools.timeline.frame',
];

/*
 * The Take's one predecessor (state.lowerThirdTakeover) on a real hall screen, once Scene passes it to LowerThirdView:
 * - a Pro or Max lower third taken over a landed one (not one of the 48 alpha.29 motions): both drawn on one clock,
 *   A's words going as B's come (never both whole, never neither), then B alone, landed; 600 ms in Bold, 250 in Calm;
 * - a Standard one taken: no handover; A goes at once and B fades in (250 ms);
 * - a template, either way round: no handover (HANDOVER §10b). Template over template (Bold): A stays whole and still
 *   under B's own in, then goes at once (the lead's ruling of 16 Dec 2026, flash-29-bright). A template and a tiered one,
 *   either way round: A goes at once and B plays its in;
 * - the screens read no Reduce motion (lower-third-environment.ts): a Pro takeover is the same under it;
 * - a Take part-way through a handover (a rapid Take): the handover carries on from the one going, into the new one, on
 *   its clock; the one half come in goes at once (its words not yet drawn); never three drawn;
 * - hidden part-way through a handover: both, as drawn, go out together (a 180 ms fade), then nothing; no jump;
 * - each of the 48 alpha.29 motions taken over the one before it, Bold and Calm: both drawn, then B alone, landed;
 * - a key and fill pair (the stream's): both draw the same handover.
 * Placeholder words only. Each picture's words are measured as drawn: the opacity of its words' faces, all the way up.
 */
const dispatch = (win: Page, command: unknown) =>
  win.evaluate((c) => (globalThis as PageGlobals).drashti.engine.dispatch(c as never), command);

interface Picture {
  id: string;
  /** data-lt-replacement-role: 'from' or 'to' while a takeover draws both, else ''. */
  role: string;
  /** The view's phase (in, still, out). */
  phase: string;
  /** A template's own phase (in, hold, out, takeover), else ''. */
  template: string;
  /** Its words as drawn: the most opaque word face's opacity, its own times every element's above it. */
  words: number;
  /** Whether it is the very element marked as the one up before the Take (the same picture, never drawn anew). */
  marked: boolean;
  /**
   * Its WebGL face's z-index ([data-lt-gpu-face], computed) while it shares one stacking with the band it hands over to
   * (its root keeps none of its own: an item drawing its own takeover, A178); else ''.
   */
  gpuZ: string;
}
interface Frame {
  /** performance.now() at the frame. */
  t: number;
  /** The computer's clock at the frame: the engine's, for a screen on the computer the engine runs on. */
  now: number;
  pictures: Picture[];
  /** A Max light's clips on the page (video[data-lt-light-clip]). */
  clips: number;
}

/**
 * Every frame the screen draws for this long: each lower third drawn, with its words as drawn. `scope`: only those
 * inside it (a thumbnail in the operator window). `ms` null: until watchFor says how long (watchedFrom), the page's
 * ltWatching true from its first frame.
 */
const watch = (out: Page, ms: number | null, scope = ''): Promise<Frame[]> =>
  out.evaluate(
    async ([span, within]) => {
      const frames: Frame[] = [];
      const alpha = (e: Element): number => {
        let a = 1;
        for (let n: Element | null = e; n; n = n.parentElement) a *= Number(getComputedStyle(n).opacity);
        return a;
      };
      const page = globalThis as { ltWatchEnd?: number; ltWatching?: boolean };
      page.ltWatching = false;
      page.ltWatchEnd = span === null ? Infinity : performance.now() + span;
      while (performance.now() < (page.ltWatchEnd ?? 0)) {
        await new Promise((go) => requestAnimationFrame(go));
        page.ltWatching = true;
        const host = within === '' ? document : document.querySelector(within);
        const roots = [...(host?.querySelectorAll<HTMLElement>('[data-testid="lower-third-layer"]') ?? [])];
        frames.push({
          t: performance.now(),
          now: Date.now(),
          clips: host?.querySelectorAll('video[data-lt-light-clip]').length ?? 0,
          pictures: roots.map((root) => {
            const lines = [...root.querySelectorAll('[data-lt-line]')];
            const leaves = lines
              .flatMap((line) => [...line.querySelectorAll('*')])
              .filter((e) => e.childElementCount === 0 && e.textContent.trim() !== '');
            const faces = leaves.length > 0 ? leaves : lines;
            const gpu = root.querySelector('[data-lt-gpu-face]');
            return {
              id: root.dataset['ltId'] ?? '',
              role: root.dataset['ltReplacementRole'] ?? '',
              phase: root.dataset['ltPhase'] ?? '',
              template: root.dataset['ltTemplatePhase'] ?? '',
              words: faces.length === 0 ? 0 : Math.max(...faces.map(alpha)),
              marked: root === (globalThis as { ltMarked?: Element | null }).ltMarked,
              gpuZ: gpu && getComputedStyle(root).isolation !== 'isolate' ? getComputedStyle(gpu).zIndex : '',
            };
          }),
        });
      }
      return frames;
    },
    [ms, scope] as const,
  );

/** A watch begun with no length (watch(out, null)) goes on `ms` from now. */
const watchFor = (out: Page, ms: number) =>
  out.evaluate((span) => {
    (globalThis as { ltWatchEnd?: number }).ltWatchEnd = performance.now() + span;
  }, ms);

/** No frame (a fallback where a list is empty). */
const NONE: Frame = { t: 0, now: 0, pictures: [], clips: 0 };
const of = (frame: Frame, id: string) => frame.pictures.find((p) => p.id === id);
const roles = (frame: Frame) => frame.pictures.map((p) => p.role).join(',');
const alone = (frame: Frame, id: string) =>
  frame.pictures.length === 1 && frame.pictures[0]?.id === id && frame.pictures[0].role === '';
const round = (n: number) => Math.round(n * 1000) / 1000;

const inputOf = (id: string, animation: string, words: string) => ({
  ...lowerThirdInputSchema.parse({
    lines: [words, 'Placeholder role'],
    look: DEFAULT_LOWER_THIRD_LOOK,
    where: 'hall',
    animation,
  }),
  id,
});
const templateInput = (design: (typeof TEMPLATE_DESIGNS_29)[number], id: string, words: string) => ({
  ...lowerThirdInputSchema.parse({
    ...design.template.input,
    lines: [words, 'Placeholder role'],
    where: 'hall',
  }),
  id,
});
type Input = ReturnType<typeof inputOf>;

/**
 * The untimed first use of looks a test then measures (the lead's ruling of 16 Dec 2026, G1, as for motion-screen:188
 * and max-volume:336): each sequence's Takes in its own order and Movement, from nothing, each landed and drawn on for a
 * few frames, then cleared; nothing judged. The first time a computer draws a paint mix, Chromium's Skia Graphite builds
 * its Metal render pipeline inside a raster flush, and the GPU process (every window's) draws nothing until it is built:
 * 0.6 s for Bold double-hairline here, 1.3-1.7 s on GitHub's Mac, a fresh machine every job (sc-maxgpu-2's traces; no
 * script on the page, its long frame blocking for none of it). macOS keeps a built pipeline per user across launches, so
 * a show pays each once per computer: alpha.29's known issue in the release notes, a first-run warm-up per app version
 * alpha.30's. Every Take after it is judged exactly as before.
 */
async function firstUse(
  app: ElectronApplication,
  win: Page,
  out: Page,
  sequences: readonly { movement: 'bold' | 'calm'; inputs: readonly Input[] }[],
  /** The page whose drawing is waited on (the hall screen's, or the operator's for its Screens card), and where in it. */
  page: Page,
  scope: string,
): Promise<void> {
  const from = Date.now();
  let takes = 0;
  for (const { movement, inputs } of sequences) {
    await setMovement(app, movement);
    await expect(out.getByTestId('output-root')).toHaveAttribute('data-movement', movement);
    await dispatch(win, { type: 'hideLowerThird' });
    await expect(page.locator(`${scope} [data-testid="lower-third-layer"]`.trim())).toHaveCount(0, {
      timeout: 15_000,
    });
    for (const input of inputs) {
      await dispatch(win, { type: 'showLowerThird', lowerThird: input });
      await expect(
        page.locator(`${scope} [data-lt-id="${input.id}"]`.trim()),
        `first use: ${input.id} lands`,
      ).toHaveAttribute('data-lt-phase', 'still', { timeout: 15_000 });
      // Its handover over (the one before it gone), as each measured Take waits for: a Take part-way would be a rapid one.
      await expect(page.locator(`${scope} [data-lt-id]`.trim()), `first use: ${input.id} alone`).toHaveCount(
        1,
        {
          timeout: 15_000,
        },
      );
      // A few of its frames at rest, as each measured Take watches it.
      await drawnFrames(page, 12);
      takes += 1;
    }
  }
  await dispatch(win, { type: 'hideLowerThird' });
  await expect(page.locator(`${scope} [data-testid="lower-third-layer"]`.trim())).toHaveCount(0, {
    timeout: 15_000,
  });
  console.info(
    `TAKEOVER-FIRST-USE ${JSON.stringify({ scope: scope || 'screen', takes, ms: Date.now() - from })}`,
  );
}

/** Until `page` has drawn `count` frames (12: about 200 ms at 60 Hz). */
async function drawnFrames(page: Page, count: number): Promise<void> {
  await page.evaluate(
    (n) =>
      new Promise<void>((done) => {
        let k = 0;
        const tick = () => {
          k += 1;
          if (k >= n) done();
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
    count,
  );
}

/**
 * The untimed first use of a handover cut part-way (L11b, as firstUse; sc-takeover-2's review of L11): `a` landed alone,
 * `b` taken over it, then 12 frames (about 200 ms) into that handover either `then` taken (a rapid Take) or the lower
 * third hidden (both going out together), each mix only those blocks draw; then cleared. Nothing judged.
 */
async function firstUsePartWay(
  app: ElectronApplication,
  win: Page,
  out: Page,
  movement: 'bold' | 'calm',
  [a, b, then]: readonly [Input, Input, Input | 'hide'],
  page: Page,
  scope: string,
): Promise<void> {
  const from = Date.now();
  const layer = page.locator(`${scope} [data-testid="lower-third-layer"]`.trim());
  const shown = page.locator(`${scope} [data-lt-id]`.trim());
  await setMovement(app, movement);
  await expect(out.getByTestId('output-root')).toHaveAttribute('data-movement', movement);
  await dispatch(win, { type: 'hideLowerThird' });
  await expect(layer).toHaveCount(0, { timeout: 15_000 });
  await dispatch(win, { type: 'showLowerThird', lowerThird: a });
  await expect(
    page.locator(`${scope} [data-lt-id="${a.id}"]`.trim()),
    `first use: ${a.id} lands`,
  ).toHaveAttribute('data-lt-phase', 'still', { timeout: 15_000 });
  await expect(shown, `first use: ${a.id} alone`).toHaveCount(1, { timeout: 15_000 });
  await dispatch(win, { type: 'showLowerThird', lowerThird: b });
  await drawnFrames(page, 12);
  if (then === 'hide') await dispatch(win, { type: 'hideLowerThird' });
  else {
    await dispatch(win, { type: 'showLowerThird', lowerThird: then });
    await expect(
      page.locator(`${scope} [data-lt-id="${then.id}"]`.trim()),
      `first use: ${then.id} lands`,
    ).toHaveAttribute('data-lt-phase', 'still', { timeout: 15_000 });
    await expect(shown, `first use: ${then.id} alone`).toHaveCount(1, { timeout: 15_000 });
    await drawnFrames(page, 12);
    await dispatch(win, { type: 'hideLowerThird' });
  }
  await expect(layer).toHaveCount(0, { timeout: 15_000 });
  console.info(
    `TAKEOVER-FIRST-USE ${JSON.stringify({ scope: scope || 'screen', partWay: then === 'hide' ? 'hide' : 'rapid', ms: Date.now() - from })}`,
  );
}

/** What a takeover drew, for the report (console: TAKEOVER-SEEN). */
const summary = (frames: Frame[], a: string, b: string, lightSeeks: number, shownAt = 0) => {
  const both = frames.filter((f) => roles(f) === 'from,to');
  const sums = both.map((f) => (of(f, a)?.words ?? 0) + (of(f, b)?.words ?? 0));
  const first = frames.findIndex((f) => of(f, b) !== undefined);
  const settled = frames.findIndex((f, i) => i >= first && alone(f, b));
  return {
    frames: frames.length,
    both: both.length,
    bothMs: both.length > 0 ? round((both.at(-1)?.t ?? 0) - (both[0]?.t ?? 0)) : 0,
    // A's words on the first frame drawing both (expectWholeAtStart's), for a failure's report.
    startWords: both.length > 0 ? round(of(both[0] ?? NONE, a)?.words ?? 0) : null,
    minWordsSum: sums.length > 0 ? round(Math.min(...sums)) : null,
    bothWhole: both.filter((f) => (of(f, a)?.words ?? 0) > 0.95 && (of(f, b)?.words ?? 0) > 0.95).length,
    empty: frames.filter((f) => f.pictures.length === 0).length,
    phasesOfB: [...new Set(frames.map((f) => of(f, b)?.phase).filter(Boolean))].join(','),
    settledAfterMs:
      first >= 0 && settled >= 0 ? round((frames[settled]?.t ?? 0) - (frames[first]?.t ?? 0)) : null,
    endWords: round(of(frames.at(-1) ?? NONE, b)?.words ?? 0),
    maxGapMs: round(Math.max(0, ...frames.slice(1).map((f, i) => f.t - (frames[i]?.t ?? f.t)))),
    lightClips: Math.max(0, ...frames.map((f) => f.clips)),
    lightSeeks,
    // How long after the engine showed B (its shownAt, the takeover's clock) the screen first drew it.
    deliveredMs: first >= 0 && shownAt > 0 ? round((frames[first]?.now ?? 0) - shownAt) : null,
  };
};

/**
 * No frame without a lower third; once A is last drawn, B alone on every frame (A never again: nothing stuck), landed
 * for good once landed, and its words whole at the end.
 */
const expectSettled = (frames: Frame[], a: string, b: string, what: string) => {
  expect(frames.filter((f) => f.pictures.length === 0).length, `${what}: a frame with no lower third`).toBe(
    0,
  );
  const last = frames.findLastIndex((f) => of(f, a) !== undefined);
  const rest = frames.slice(last + 1);
  expect(rest.length, `${what}: B alone at the end`).toBeGreaterThan(4);
  for (const f of rest)
    expect(alone(f, b), `${what}: B alone after A (${JSON.stringify(f.pictures)})`).toBe(true);
  const landed = rest.findIndex((f) => f.pictures[0]?.phase === 'still');
  expect(landed, `${what}: B lands`).toBeGreaterThanOrEqual(0);
  for (const f of rest.slice(landed)) expect(f.pictures[0]?.phase, `${what}: B stays landed`).toBe('still');
  expect(of(frames.at(-1) ?? NONE, b)?.words, `${what}: B's words whole`).toBeGreaterThan(0.99);
};

/** On every frame both are drawn: never neither's words (a flash), never both whole (double words). */
const expectWords = (both: Frame[], a: string, b: string, what: string) => {
  const words = (f: Frame, id: string) => of(f, id)?.words ?? 0;
  for (const f of both) {
    expect(words(f, a) + words(f, b), `${what}: never neither (a flash)`).toBeGreaterThan(0.9);
    expect(words(f, a) > 0.95 && words(f, b) > 0.95, `${what}: never both whole (double words)`).toBe(false);
  }
};

/**
 * How early a frame may show a handover (or a hide's fade) over: one frame. A frame is stamped as the watcher reads it,
 * after the view drew it, so a frame drawn at the end is stamped at it or after; one stamped a frame early or more was
 * drawn over early: cut short.
 */
const ONE_FRAME_MS = 17;

/** What a frame drew, for a stall's note: each lower third (A, B or its id), its role and its words. */
const drew = (f: Frame, a: string, b: string) =>
  f.pictures.length === 0
    ? 'no lower third'
    : f.pictures
        .map(
          (p) =>
            `${p.id === a ? 'A' : p.id === b ? 'B' : p.id}${p.role ? ` (${p.role})` : ''} ${String(Math.round(p.words * 100) / 100)}`,
        )
        .join(' + ');

/**
 * A stall on the screen over what was watched, for a failure's message only (stallNote): every bar as it was, the lead's
 * ruling of 16 Dec 2026 (:414). `from`: the Take's or the hide's time on the engine's clock; `window`: what it judged.
 */
const stallOf = (
  frames: Frame[],
  long: readonly unknown[],
  a: string,
  b: string,
  from: { at: number; label: string },
  window: { ms: number; label: string },
) =>
  stallNote(
    frames.map((f) => ({ t: f.t, now: f.now, drew: drew(f, a, b) })),
    long,
    from,
    window,
    ONE_FRAME_MS,
  );
/** A handover `ms` long, as a stall's note names it. */
const handover = (ms: number) => ({ ms, label: `its ${String(ms)} ms handover` });

/**
 * The handover on the engine's clock (B's shownAt is its start), whenever this screen got the Take: over by shownAt + ms
 * (within two frames) and never cut short: the first frame without it (B alone) not before its end (within a frame). That
 * is when A goes, measured as it goes, not by the last frame painted with it: a screen that painted no frame in the
 * handover's last moments (a stall: CI's Mac painted none for 52–154 ms there, no script running) has not cut it short.
 * A screen that got it late draws only the rest of it, as it draws only the rest of an in; one that got it with under
 * 50 ms left draws what is left (3 or 4 frames at 60 Hz: CI's Mac drew 4 over 49 ms, 200 ms late into a Calm one, j3m),
 * never past its end (drawnPastEnd). Returns whether there was a handover left to draw.
 */
const expectOnClock = (frames: Frame[], b: string, what: string, ms: number, shownAt: number): boolean => {
  expect(shownAt, `${what}: B's shownAt`).toBeGreaterThan(0);
  const firstB = frames.find((f) => of(f, b) !== undefined);
  expect(firstB, `${what}: B drawn`).toBeDefined();
  const end = shownAt + ms;
  const late = round((firstB?.now ?? 0) - shownAt);
  const both = frames.filter((f) => roles(f) === 'from,to');
  if ((firstB?.now ?? 0) >= end - 50) {
    expect(
      drawnPastEnd(both, end).map(round),
      `${what}: got ${String(late)} ms late, so only what was left of it, over by its end`,
    ).toEqual([]);
    return false;
  }
  const last = both.at(-1)?.now ?? 0;
  expect(
    last,
    `${what}: over by its end, ${String(ms)} ms on the engine's clock (got ${String(late)} ms late)`,
  ).toBeLessThanOrEqual(end + 34);
  const over = frames.slice(frames.indexOf(firstB ?? NONE)).find((f) => roles(f) !== 'from,to');
  expect(over, `${what}: the handover over`).toBeDefined();
  expect(
    over?.now ?? 0,
    `${what}: not cut short, ${String(ms)} ms on the engine's clock (got ${String(late)} ms late)`,
  ).toBeGreaterThanOrEqual(end - ONE_FRAME_MS);
  return true;
};

/**
 * A whole at the start, on the engine's clock (the lead's ruling of 16 Dec 2026; wholeAtStart in
 * lt-takeover-steps.ts): within 48 ms of the Take over 0.9; to 120 ms late, at least what the clock leaves of A's
 * words less 0.05 (the Screens card's first frame 50 ms late on CI's Mac read 0.896, exactly the clock's); later, the
 * Take itself came too late.
 */
const expectWholeAtStart = (first: Frame, a: string, what: string, ms: number, shownAt: number) => {
  // wholeAtStart and wordsGoing read the movement from the handover's length: Calm's 250 ms, Bold's 600.
  const movement = ms === 250 ? 'calm' : 'bold';
  expect(lowerThirdTakeoverLength({ tier: 'max', movement }), `${what}: a ${movement} handover`).toBe(ms);
  const late = round(Math.max(0, first.now - shownAt));
  const bar = wholeAtStart(late, ms);
  expect(
    bar,
    `${what}: the Take reached the screen ${String(late)} ms late (over ${String(LATE_MS)})`,
  ).not.toBeNull();
  const words = of(first, a)?.words ?? 0;
  expect(
    bar !== null && meetsWholeAtStart(words, bar),
    `${what}: A whole at the start, ${String(late)} ms late: ${String(round(words))}, wants ${bar?.over ? 'over' : 'at least'} ${String(round(bar?.min ?? 0))}`,
  ).toBe(true);
};

/**
 * A's words go as B's come, never at once: three values or more of each (`id`) on the frames that draw both. Where the
 * screen drew no frame over the words' move (a stall of more than two frames across it: CI's Mac drew none for 397 and
 * 553 ms there, no script running, reh1 mac-R12), each step of them is judged by its time instead (the lead's ruling of
 * 16 Dec 2026, :327), as the hide's are: by at most 0.3 on time, and across a stall the move's own share of it and 0.3
 * more. The steps run from the handover's first frame into the first without A (`a`).
 */
const expectWordsMove = (
  frames: Frame[],
  both: Frame[],
  a: string,
  id: string,
  label: string,
  ms: number,
  shownAt: number,
) => {
  const words = (f: Frame) => of(f, id)?.words ?? 0;
  const going = wordsGoing(ms);
  const last = frames.findLastIndex((f) => of(f, a) !== undefined);
  const steps = wordsSteps(
    frames
      .slice(frames.indexOf(both[0] ?? NONE), last + 2)
      .map((f) => ({ t: f.t, now: f.now, words: words(f) })),
  );
  const from = shownAt + going.from;
  const stalls = stallsOver(steps, from, from + going.ms, ONE_FRAME_MS);
  if (stalls.length === 0) {
    expect(new Set(both.map((f) => round(words(f)))).size, label).toBeGreaterThan(2);
    return;
  }
  test.info().annotations.push({
    type: 'stall',
    description: `${label} (${String(round(going.from))}-${String(round(going.from + going.ms))} ms) across ${JSON.stringify(stalls.map((st) => ({ afterMs: round(st.at - shownAt), ms: round(st.ms) })))}, judged by its time`,
  });
  expect(
    stepsOver(steps, ONE_FRAME_MS, going.ms).map((st) => ({
      afterMs: round(st.at - shownAt),
      ms: round(st.ms),
      move: round(st.move),
    })),
    `${label}, each step by its time (a stall over the move)`,
  ).toEqual([]);
};

/** A Pro or Max handover: both on one clock, A's words going as B's come, then B alone. */
const expectHandover = (frames: Frame[], a: string, b: string, what: string, ms: number, shownAt: number) => {
  if (!expectOnClock(frames, b, what, ms, shownAt)) {
    expectSettled(frames, a, b, what);
    return;
  }
  const both = frames.filter((f) => roles(f) === 'from,to');
  expect(both.length, `${what}: both drawn on one clock`).toBeGreaterThan(2);
  const first = frames.findIndex((f) => of(f, b) !== undefined);
  expect(roles(frames[first] ?? NONE), `${what}: B's first frame is the handover's`).toBe('from,to');
  expectWholeAtStart(both[0] ?? NONE, a, what, ms, shownAt);
  expect(
    frames.slice(first).filter((f) => f.pictures.some((p) => p.phase === 'in' || p.phase === 'out')).length,
    `${what}: neither plays an in or an out`,
  ).toBe(0);
  expectWords(both, a, b, what);
  expectWordsMove(frames, both, a, a, `${what}: A's words go`, ms, shownAt);
  expectWordsMove(frames, both, a, b, `${what}: B's words come`, ms, shownAt);
  expectSettled(frames, a, b, what);
};

/** No handover: A goes at once and B plays its in (`fade` for a Standard one), never both drawn. */
const expectCut = (frames: Frame[], a: string, b: string, what: string, fade: boolean) => {
  expect(frames.filter((f) => roles(f) !== '').length, `${what}: no handover`).toBe(0);
  expect(frames.filter((f) => f.pictures.length > 1).length, `${what}: never both drawn`).toBe(0);
  const first = frames.findIndex((f) => of(f, b) !== undefined);
  expect(first, `${what}: B drawn`).toBeGreaterThanOrEqual(0);
  const ins = frames.slice(first).filter((f) => of(f, b)?.phase === 'in');
  expect(ins.length, `${what}: B plays its in`).toBeGreaterThan(2);
  if (fade) {
    expect(new Set(ins.map((f) => round(of(f, b)?.words ?? 0))).size, `${what}: B fades in`).toBeGreaterThan(
      2,
    );
    const span = (ins.at(-1)?.t ?? 0) - (frames[first]?.t ?? 0);
    expect(span, `${what}: B's in is about 250 ms`).toBeLessThan(450);
    expect(span, `${what}: B's in is about 250 ms`).toBeGreaterThan(120);
  }
  expectSettled(frames, a, b, what);
};

/**
 * A template over a template (Bold), as any template takes over or is taken over on Calm: no handover; A stays whole
 * and still under B while B plays its own in (`inMs`, from `shownAt` on the engine's clock), then goes at once. Never a
 * frame of B's in without A under it: going at once at the Take let the picture behind show through, a flash over a
 * bright one (flash-29-bright: lt29-open-interval 3 swings a second, the limit; the lead's ruling of 16 Dec 2026).
 */
const expectHeld = (frames: Frame[], a: string, b: string, what: string, inMs: number, shownAt: number) => {
  // Each picture's own role (roles() of two with none is ',').
  expect(frames.filter((f) => f.pictures.some((p) => p.role !== '')).length, `${what}: no handover`).toBe(0);
  const first = frames.findIndex((f) => of(f, b) !== undefined);
  expect(first, `${what}: B drawn`).toBeGreaterThanOrEqual(0);
  const ins = frames.slice(first).filter((f) => of(f, b)?.phase === 'in');
  expect(ins.length, `${what}: B plays its in`).toBeGreaterThan(2);
  for (const f of ins)
    expect(of(f, a), `${what}: A under B's in (${JSON.stringify(f.pictures)})`).toBeDefined();
  for (const f of frames.filter((f) => of(f, a) !== undefined)) {
    expect(of(f, a)?.phase, `${what}: A held, never its out`).toBe('still');
    expect(of(f, a)?.words, `${what}: A whole while held`).toBeGreaterThan(0.99);
    // The same picture as when it was up: drawn anew, its ornament's canvas and logo would start blank, a blink at the
    // Take (sc-trproof's review of 2967c73d3f, finding 2).
    expect(of(f, a)?.marked, `${what}: A the same picture as when up, never drawn anew`).toBe(true);
    if (of(f, b))
      expect(
        f.pictures.findIndex((p) => p.id === a),
        `${what}: A under B`,
      ).toBeLessThan(f.pictures.findIndex((p) => p.id === b));
  }
  expect(
    frames.filter((f) => f.now > shownAt + inMs + 100 && of(f, a) !== undefined).length,
    `${what}: A gone once B's in (${String(inMs)} ms) is over`,
  ).toBe(0);
  expectSettled(frames, a, b, what);
};

test('a lower third taken over another on a hall screen: Pro and Max hand over (Bold 600 ms, Calm 250 ms), Standard and templates do not, Reduce motion changes nothing there, a rapid Take carries the handover on, a hide mid-handover takes both out together, and each of the 48 alpha.29 motions takes over in Bold and Calm', async () => {
  // O87 (the lead's ruling of 18 Dec 2026, as O75d for CI's EPYC 7763 Windows runners): not taken on CI's virtual Mac
  // either. GA29s's Mac part 9 (job 154494530039) drew this hall screen with 40-485 ms between frames, as few as 6
  // frames in a handover's second: the first try failed at a Max handover (a 426 ms frame, no script), the retry at 10
  // of the 96 motion Takes. Its judge is frame by frame against a 250 or 600 ms handover, which that screen cannot
  // draw; every real Mac runs it.
  skipOnCiVirtualMac(
    'ui29-lt-takeover-screen :586, Pro, Max and the 48 motions',
    'O87: CI’s virtual Mac draws a hall screen with 40-485 ms between frames; this test judges each handover frame by frame',
  );
  skipOnCiEpyc7763('ui29-lt-takeover-screen, Pro, Max and the 48 motions');
  const motions = ltMotionIds29();
  // And the first use of each look it measures (firstUse): about 4 s a Take on GitHub's Mac.
  test.setTimeout(240_000 + motions.length * 10_000 + (2 * motions.length + 25) * 4_000);
  const isMotion29 = (id: string) => ltMotion29(id) !== undefined;
  const tierOf = (animation: string) =>
    resolveLowerThirdTier({ look: DEFAULT_LOWER_THIRD_LOOK, animation }).tier;
  // Two native Pro animations of the whole box, a Pro alpha.28 choreography and a Max one (its light): tiered, never one
  // of the 48.
  const general = LOWER_THIRD_ANIMATIONS.filter(
    (a) => a.unit === 'box' && !isMotion29(a.id) && !isTemplateAnimation29(a.id) && tierOf(a.id) === 'pro',
  ).map((a) => a.id);
  const pro1 = general.includes('slide-left-steady') ? 'slide-left-steady' : general[0];
  const pro2 = general.find((id) => id !== pro1);
  const choreography = Object.keys(CHOREOGRAPHIES).find(
    (id) => !isMotion29(id) && !isTemplateAnimation29(id) && tierOf(id) !== 'standard',
  );
  const max = Object.keys(CHOREOGRAPHIES).find(
    (id) => !isMotion29(id) && !isTemplateAnimation29(id) && tierOf(id) === 'max',
  );
  const standard = 'fade-steady';
  const templates = TEMPLATE_DESIGNS_29.filter(
    (d) => resolveLowerThirdTier(d.template.input).tier !== 'standard',
  );
  const [t1, t2] = templates;
  if (!pro1 || !pro2 || !choreography || !max || !t1 || !t2)
    throw new Error('Expected the lower thirds to test with');
  expect(tierOf(standard)).toBe('standard');
  expect(motions.length, 'the 48 alpha.29 motions').toBe(48);
  console.info(
    `TAKEOVER-CASES ${JSON.stringify({ pro1, pro2, choreography, max, standard, t1: t1.id, t2: t2.id })}`,
  );

  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpScreen(win);
    const out = await outputPage(app);
    await outputReady(out);
    // Every seek of a Max light's clip, counted per Take (a clip seeked back each frame stalls a cold decoder).
    await out.evaluate(() => {
      const page = globalThis as { ltLightSeeks?: number };
      page.ltLightSeeks = 0;
      document.addEventListener(
        'seeking',
        (event) => {
          if (event.target instanceof HTMLVideoElement && event.target.dataset['ltLightClip'] !== undefined)
            page.ltLightSeeks = (page.ltLightSeeks ?? 0) + 1;
        },
        true,
      );
    });
    // Every long animation frame (over 50 ms) on the screen's page, per Take, for the report: where a frame's time
    // went (its script, style and layout, render), or none of it on this page (the GPU process or the compositor).
    await out.evaluate(() => {
      interface Entry {
        startTime: number;
        duration: number;
        blockingDuration?: number;
        renderStart?: number;
        styleAndLayoutStart?: number;
        scripts?: { invoker?: string; sourceFunctionName?: string; duration: number }[];
      }
      const page = globalThis as { ltLongFrames?: unknown[]; ltLongTaken?: () => void };
      page.ltLongFrames = [];
      const keep = (entries: PerformanceEntryList) => {
        for (const e of entries as unknown as Entry[]) {
          if (e.duration <= 50) continue;
          const end = e.startTime + e.duration;
          page.ltLongFrames?.push({
            start: Math.round(e.startTime),
            duration: Math.round(e.duration),
            blocking: Math.round(e.blockingDuration ?? 0),
            styleMs: Math.round(e.styleAndLayoutStart ? end - e.styleAndLayoutStart : 0),
            renderMs: Math.round(e.renderStart ? end - e.renderStart : 0),
            scripts: (e.scripts ?? [])
              .map(
                (x) => `${x.invoker ?? ''} ${x.sourceFunctionName ?? ''}:${String(Math.round(x.duration))}`,
              )
              .join(' | '),
          });
        }
      };
      try {
        const observer = new PerformanceObserver((list) => {
          keep(list.getEntries());
        });
        observer.observe({ type: 'long-animation-frame', buffered: false });
        // Those the observer holds and has not yet handed over (the frame just drawn): read with the rest.
        page.ltLongTaken = () => {
          keep(observer.takeRecords());
        };
      } catch {
        page.ltLongFrames.push('none: no long-animation-frame here');
      }
    });
    const longFrames = () =>
      out.evaluate(() => {
        const page = globalThis as { ltLongFrames?: unknown[]; ltLongTaken?: () => void };
        page.ltLongTaken?.();
        const seen = page.ltLongFrames ?? [];
        page.ltLongFrames = [];
        return seen;
      });
    const seeks = (reset: boolean) =>
      out.evaluate((zero) => {
        const page = globalThis as { ltLightSeeks?: number };
        const seen = page.ltLightSeeks ?? 0;
        if (zero) page.ltLightSeeks = 0;
        return seen;
      }, reset);
    let n = 0;
    // What is on air (each step's B), set as it is shown.
    let up = null as Input | null;
    const room = async (movement: 'bold' | 'calm') => {
      await setMovement(app, movement);
      await expect(out.getByTestId('output-root')).toHaveAttribute('data-movement', movement);
    };
    /** Shown with nothing up, and landed. */
    const first = async (input: Input) => {
      await dispatch(win, { type: 'hideLowerThird' });
      await expect(out.getByTestId('lower-third-layer')).toHaveCount(0, { timeout: 5_000 });
      await dispatch(win, { type: 'showLowerThird', lowerThird: input });
      await expect(out.locator(`[data-lt-id="${input.id}"]`)).toHaveAttribute('data-lt-phase', 'still', {
        timeout: 10_000,
      });
      up = input;
    };
    /**
     * Taken while `up` is on air (the existing Take), and every frame from the Take on watched, to `ms` after it reached
     * the engine. `said`: `what`, and a stall over it named against `judged` (stallOf), for the checks' messages.
     */
    const take = async (input: Input, ms: number, what: string, judged = { ms: 0, label: '' }) => {
      const a = up?.id ?? '';
      await expect(out.locator(`[data-lt-id="${a}"]`), `${what}: A landed`).toHaveAttribute(
        'data-lt-phase',
        'still',
      );
      await seeks(true);
      await longFrames();
      const tracing = TRACE_TO !== '' && what.includes(TRACE_MATCH);
      if (tracing)
        await app.evaluate(
          ({ contentTracing }, categories) =>
            contentTracing.startRecording({ included_categories: categories, excluded_categories: ['*'] }),
          TRACE_CATEGORIES,
        );
      // The one up, marked: a picture drawn anew at the Take (remounted) is another element.
      await out.evaluate((id) => {
        (globalThis as { ltMarked?: Element | null }).ltMarked = document.querySelector(
          `[data-lt-id="${id}"]`,
        );
      }, a);
      // Watched from before the Take, so B's first frame is the screen's own, not the first after this test's next call
      // reached the page: on GA29i's Mac (5/5, #183) the screen drew one 80 ms frame with no script as the Take came, and
      // a watch begun after the dispatch first saw B 170 ms after the Take, over LATE_MS. Only the frames from the Take on
      // are kept (below), as a watch begun at the Take would see them.
      const watching = watch(out, null);
      // Awaited below; a Take that fails before then leaves it to end with the page, never as a stray rejection.
      watching.catch(() => undefined);
      await out.waitForFunction(() => (globalThis as { ltWatching?: boolean }).ltWatching === true);
      await dispatch(win, { type: 'showLowerThird', lowerThird: input });
      await watchFor(out, ms);
      const seen = await watching;
      if (tracing) {
        const file = join(TRACE_TO, `takeover-${String(Date.now())}.json`);
        await app.evaluate(({ contentTracing }, path) => contentTracing.stopRecording(path), file);
        console.info(`TAKEOVER-TRACE ${JSON.stringify({ what, file })}`);
      }
      const lightSeeks = await seeks(true);
      const long = await longFrames();
      const shownAt = await win.evaluate(
        async () =>
          (await (globalThis as PageGlobals).drashti.engine.snapshot()).state.layers.lowerThird?.shownAt ?? 0,
      );
      // From the Take on: each frame's `now` is the computer's clock, the engine's shownAt's.
      const frames = seen.filter((f) => f.now >= shownAt);
      up = input;
      console.info(
        `TAKEOVER-SEEN ${JSON.stringify({ what, ...summary(frames, a, input.id, lightSeeks, shownAt), long, firstFrameAt: round(frames[0]?.t ?? 0) })}`,
      );
      const note = stallOf(frames, long, a, input.id, { at: shownAt, label: 'the Take' }, judged);
      return { frames, a, b: input.id, lightSeeks, shownAt, note, said: `${what}${note}` };
    };
    const id = () => `takeover-${String(n++)}`;

    // The untimed first use of every look this test measures, in its sequences and Movements (see firstUse).
    let used = 0;
    const once = (animation: string) =>
      inputOf(`first-use-${String(used++)}`, animation, 'Placeholder first use');
    const onceTemplate = (design: (typeof TEMPLATE_DESIGNS_29)[number]) =>
      templateInput(design, `first-use-${String(used++)}`, 'Placeholder first use');
    const motionChain = () => [...motions, motions[0] ?? ''].map(once);
    await firstUse(
      app,
      win,
      out,
      [
        { movement: 'bold', inputs: [pro1, pro2, choreography, pro1, max, pro2, pro1].map(once) },
        { movement: 'calm', inputs: [pro1, pro2].map(once) },
        { movement: 'bold', inputs: [pro1, standard, pro1].map(once) },
        { movement: 'calm', inputs: [pro1, standard].map(once) },
        { movement: 'bold', inputs: [onceTemplate(t1), onceTemplate(t2), once(pro1), onceTemplate(t1)] },
        { movement: 'bold', inputs: motionChain() },
        { movement: 'calm', inputs: motionChain() },
      ],
      out,
      '',
    );
    // And its handovers cut part-way (firstUsePartWay): the rapid Take and the hide 200 ms in, in Bold.
    await firstUsePartWay(app, win, out, 'bold', [once(pro1), once(pro2), once(pro1)], out, '');
    await firstUsePartWay(app, win, out, 'bold', [once(pro1), once(pro2), 'hide'], out, '');

    // Bold: a Pro over a Pro, a choreography over a Pro, a Pro over it, a Max over a Pro, and a Pro over the Max.
    await room('bold');
    await first(inputOf(id(), pro1, 'Placeholder first'));
    // A Max one's light plays where the hall screen's WebGL names a graphics chip and the screen draws capable (an
    // unset data-perf is a mode Main has not said: capable), as render/lower-third/max/max-light-allowed.ts asks; elsewhere it plays its
    // Pro version (the owner, 10 Dec 2026: "Show its Pro version"), as on CI's Windows runners (WebGL in software).
    const { renderer, chip } = await webglChip(out);
    const perf = await out.locator('html').getAttribute('data-perf');
    const lit = chip && (perf ?? 'capable') === 'capable';
    if (!lit)
      test.info().annotations.push({
        type: 'no Max light',
        description: `WebGL names ${renderer || 'no GPU'} (data-perf ${perf ?? 'unset'}): the Max one plays its Pro version, the owner's 10 Dec 2026 "Show its Pro version"`,
      });
    for (const [animation, what] of [
      [pro2, `Bold, ${pro2} over ${pro1}`],
      [choreography, `Bold, ${choreography} over ${pro2}`],
      [pro1, `Bold, ${pro1} over ${choreography}`],
      [max, `Bold, ${max} (Max) over ${pro1}`],
      [pro2, `Bold, ${pro2} over ${max} (Max)`],
    ] as const) {
      const { frames, a, b, lightSeeks, shownAt, said } = await take(
        inputOf(id(), animation, `Placeholder ${String(n)}`),
        1500,
        what,
        handover(600),
      );
      expectHandover(frames, a, b, said, 600, shownAt);
      // The Max one's light: drawn as it takes over, its clip held at its first frame until its loop begins. Without a
      // chip (or not capable), its Pro version: no clip at all.
      if (animation === max) {
        const clips = Math.max(...frames.map((f) => f.clips));
        if (lit) expect(clips, `${said}: its light's clips`).toBeGreaterThan(0);
        else expect(clips, `${said}: its Pro version, no light (WebGL: ${renderer || 'no GPU'})`).toBe(0);
      }
      expect(lightSeeks, `${said}: a light clip seeked over and over`).toBeLessThanOrEqual(3);
    }
    // A Take 200 ms into a handover (a rapid Take): the handover carries on from the one going (the first), into the new
    // one, on the first Take's clock (over by its 600 ms); the one half come in goes at once, its words not yet drawn.
    // No jump in the words drawn, never three drawn, nothing stuck. Its words either side of that Take are logged.
    {
      const what = `Bold, a Take 200 ms into a handover (${pro1} over ${pro2} over ${pro1})`;
      const one = await take(
        inputOf(id(), pro2, 'Placeholder rapid one'),
        200,
        `${what}, the first`,
        handover(600),
      );
      expect(
        one.frames.some((f) => roles(f) === 'from,to'),
        `${what}${one.note}: the first handover is running`,
      ).toBe(true);
      // The second's stall named against no window of its own: it carries on the first's handover.
      const two = await take(inputOf(id(), pro1, 'Placeholder rapid two'), 1500, what);
      const said = two.said;
      expect(two.frames.filter((f) => f.pictures.length > 2).length, `${said}: never three drawn`).toBe(0);
      expect(
        two.frames.filter((f) => of(f, one.b) !== undefined && of(f, two.b) !== undefined).length,
        `${said}: the one half come in goes at once`,
      ).toBe(0);
      const carried = two.frames.filter((f) => roles(f) === 'from,to' && of(f, two.b) !== undefined);
      expect(carried.length, `${said}: the handover carries on`).toBeGreaterThan(2);
      for (const f of carried)
        expect(
          of(f, one.a)?.role,
          `${said}: the one going is the first (${JSON.stringify(f.pictures)})`,
        ).toBe('from');
      expectWords(carried, one.a, two.b, what);
      const before = one.frames.at(-1);
      const after = two.frames.find((f) => of(f, two.b) !== undefined);
      // No jump: the first's words as drawn just before that Take go on just after it.
      expect(
        Math.abs((of(after ?? NONE, one.a)?.words ?? 0) - (of(before ?? NONE, one.a)?.words ?? 0)),
        `${said}: the first's words carry on`,
      ).toBeLessThan(0.3);
      const end = one.shownAt + 600;
      expect(carried.at(-1)?.now ?? 0, `${said}: over by the first Take's 600 ms`).toBeLessThanOrEqual(
        end + 34,
      );
      // Not cut short: the first one goes at the end (the first frame without it), however late the last one painted.
      const goes = two.frames.find((f) => of(f, two.b) !== undefined && of(f, one.a) === undefined);
      expect(goes, `${said}: the first goes`).toBeDefined();
      expect(goes?.now ?? 0, `${said}: not cut short`).toBeGreaterThanOrEqual(end - ONE_FRAME_MS);
      expectSettled(two.frames, one.a, two.b, said);
      console.info(
        `TAKEOVER-RAPID ${JSON.stringify({
          before: before?.pictures.map((p) => ({ id: p.id, role: p.role, words: round(p.words) })),
          after: after?.pictures.map((p) => ({ id: p.id, role: p.role, words: round(p.words) })),
        })}`,
      );
    }
    // Calm: a 250 ms crossfade.
    await room('calm');
    {
      const what = `Calm, ${pro2} over ${pro1}`;
      const { frames, a, b, shownAt, said } = await take(
        inputOf(id(), pro2, 'Placeholder calm'),
        1000,
        what,
        handover(250),
      );
      expectHandover(frames, a, b, said, 250, shownAt);
    }
    // Standard taken over a Pro (Bold and Calm alike): no handover, A at once, B's 250 ms fade.
    for (const movement of ['bold', 'calm'] as const) {
      await room(movement);
      await first(inputOf(id(), pro1, `Placeholder ${movement} pro`));
      const what = `${movement}, ${standard} (Standard) over ${pro1}`;
      const { frames, a, b, said } = await take(
        inputOf(id(), standard, `Placeholder ${movement} standard`),
        1200,
        what,
        { ms: 250, label: "B's 250 ms fade in" },
      );
      expectCut(frames, a, b, said, true);
    }
    // A Pro over a Standard one: B is Pro, so it hands over (Bold).
    await room('bold');
    {
      const what = `Bold, ${pro1} over ${standard} (Standard)`;
      const { frames, a, b, shownAt, said } = await take(
        inputOf(id(), pro1, 'Placeholder over standard'),
        1500,
        what,
        handover(600),
      );
      expectHandover(frames, a, b, said, 600, shownAt);
    }
    // Templates (Bold). Template over template: A held under B's own in, then gone (expectHeld; the lead's ruling of
    // 16 Dec 2026, flash-29-bright: was A at once). A template and a tiered one, either way round: A goes at once, B
    // plays its in.
    await first(templateInput(t1, id(), 'Placeholder template one'));
    for (const [input, what, held] of [
      [
        templateInput(t2, `takeover-${String(n++)}`, 'Placeholder template two'),
        `template ${t2.id} over ${t1.id}`,
        t2.motion.plan.in.ms,
      ],
      [
        inputOf(`takeover-${String(n++)}`, pro1, 'Placeholder after template'),
        `${pro1} over template ${t2.id}`,
        null,
      ],
      [
        templateInput(t1, `takeover-${String(n++)}`, 'Placeholder template three'),
        `template ${t1.id} over ${pro1}`,
        null,
      ],
    ] as const) {
      const { frames, a, b, shownAt, note, said } = await take(
        input,
        2200,
        `Bold, ${what}`,
        held === null ? undefined : { ms: held, label: `B's ${String(held)} ms in, A held under it` },
      );
      if (held === null) expectCut(frames, a, b, said, false);
      else expectHeld(frames, a, b, said, held, shownAt);
      expect(
        frames.filter((f) => f.pictures.some((p) => p.template === 'takeover')).length,
        `${what}${note}: never a template's takeover`,
      ).toBe(0);
    }
    // Reduce motion on the screen's page: the screens read none (lower-third-environment.ts), so a Pro hands over.
    await out.emulateMedia({ reducedMotion: 'reduce' });
    expect(await out.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(true);
    await first(inputOf(id(), pro1, 'Placeholder reduced one'));
    {
      const what = `Bold under Reduce motion, ${pro2} over ${pro1}`;
      const { frames, a, b, shownAt, said } = await take(
        inputOf(id(), pro2, 'Placeholder reduced two'),
        1500,
        what,
        handover(600),
      );
      expectHandover(frames, a, b, said, 600, shownAt);
    }
    await out.emulateMedia({ reducedMotion: null });

    // Hidden 200 ms into a handover (Bold): both, as they are drawn, go out together (a 180 ms fade on the engine's
    // clock, the handover running on under it), then no lower third at all. Neither plays its own out after it, neither
    // goes at once, and the words drawn never jump (the one half come in is never drawn whole). Nothing stuck. One watch
    // runs across the hide, sent 200 ms in, so each step judged is one the screen drew: a step over a stall of more than
    // two frames is noted as a stall and judged by its time (the fade's own share of it and 0.3 more, so a snap across a
    // stall is still a jump), and too few steps drawn on time either side of the hide (under five) fails, so a page that
    // stalls cannot pass unjudged. The words either side of the hide are logged for the report (console: TAKEOVER-HIDE).
    {
      const what = `Bold, hidden 200 ms into a handover (${pro2} over ${pro1})`;
      await first(inputOf(id(), pro1, 'Placeholder hide one'));
      const a = up?.id ?? '';
      const input = inputOf(id(), pro2, 'Placeholder hide two');
      const b = input.id;
      await expect(out.locator(`[data-lt-id="${a}"]`), `${what}: A landed`).toHaveAttribute(
        'data-lt-phase',
        'still',
      );
      await longFrames();
      await dispatch(win, { type: 'showLowerThird', lowerThird: input });
      const [frames] = await Promise.all([
        watch(out, 1400),
        (async () => {
          // eslint-disable-next-line no-restricted-syntax -- part-way into the handover on purpose
          await new Promise((go) => setTimeout(go, 200));
          await dispatch(win, { type: 'hideLowerThird' });
        })(),
      ]);
      up = null as Input | null;
      const offAt = await win.evaluate(
        async () =>
          (await (globalThis as PageGlobals).drashti.engine.snapshot()).state.lowerThirdOff?.at ?? 0,
      );
      expect(offAt, `${what}: hidden`).toBeGreaterThan(0);
      // A stall over it, named in the checks' messages (stallOf; every bar as it was).
      const long = await longFrames();
      const fade = { ms: HIDE_FADE_MS, label: `its ${String(HIDE_FADE_MS)} ms fade` };
      const said = `${what}${stallOf(frames, long, a, b, { at: offAt, label: 'the hide' }, fade)}`;
      const firstB = frames.findIndex((f) => of(f, b) !== undefined);
      expect(firstB, `${said}: B drawn`).toBeGreaterThanOrEqual(0);
      const hid = frames.findIndex((f) => f.now >= offAt);
      expect(hid, `${said}: B drawn before the hide, and the hide watched`).toBeGreaterThan(firstB);
      expect(
        frames.slice(firstB, hid).some((f) => roles(f) === 'from,to'),
        `${said}: the handover is running`,
      ).toBe(true);
      const going = frames.slice(hid);
      const gone = going.findIndex((f) => f.pictures.length === 0);
      expect(gone, `${said}: then gone`).toBeGreaterThan(0);
      const fading = going.slice(0, gone);
      for (const f of fading)
        expect(roles(f), `${said}: both, as the handover, until gone (${JSON.stringify(f.pictures)})`).toBe(
          'from,to',
        );
      expect(
        fading.filter((f) => f.pictures.some((p) => p.phase === 'out' || p.phase === 'in')).length,
        `${said}: neither plays its own out`,
      ).toBe(0);
      expect(going.slice(gone).filter((f) => f.pictures.length > 0).length, `${said}: nothing stuck`).toBe(0);
      // Gone with the fade, on the engine's clock: by 180 ms after the hide (within two frames).
      expect(going[gone]?.now ?? 0, `${said}: gone with its 180 ms fade`).toBeLessThanOrEqual(
        offAt + 180 + 34,
      );
      // Not cut short: gone at the fade's end (the first frame without them), however late the last one painted.
      expect(going[gone]?.now ?? 0, `${said}: not cut short`).toBeGreaterThanOrEqual(
        offAt + 180 - ONE_FRAME_MS,
      );
      // No jump: from B's first frame to the last before gone, each one's words move by at most 0.3 a step the screen
      // drew on time. A step over a stall (more than two frames) is noted, and judged by its time: by at most the fade's
      // own share of it and 0.3 more (lt-takeover-steps.ts).
      const seen = frames.slice(firstB, hid + gone);
      const stalls: { afterMs: number; ms: number; limit: number }[] = [];
      let judgedBefore = 0;
      let judgedAfter = 0;
      for (const [i, f] of seen.slice(1).entries()) {
        const was = seen[i] ?? NONE;
        const step = f.t - was.t;
        const limit = wordsStepLimit(step, ONE_FRAME_MS);
        if (isStall(step, ONE_FRAME_MS)) {
          stalls.push({ afterMs: round(was.now - offAt), ms: round(step), limit: round(limit) });
        } else if (f.now < offAt) {
          judgedBefore++;
        } else {
          judgedAfter++;
        }
        for (const one of [a, b])
          expect(
            Math.abs((of(f, one)?.words ?? 0) - (of(was, one)?.words ?? 0)),
            `${said}: ${one}'s words never jump (a step of ${String(round(step))} ms: ${JSON.stringify(f.pictures)})`,
          ).toBeLessThan(limit);
      }
      for (const stall of stalls)
        test.info().annotations.push({
          type: 'stall',
          description: `${what}: no frame for ${String(stall.ms)} ms from ${String(stall.afterMs)} ms after the hide, its words judged by its time (a move under ${String(stall.limit)})`,
        });
      expect(
        judgedBefore,
        `${said}: steps drawn before the hide, to judge the words by`,
      ).toBeGreaterThanOrEqual(5);
      expect(
        judgedAfter,
        `${said}: steps drawn after the hide, to judge the words by`,
      ).toBeGreaterThanOrEqual(5);
      console.info(
        `TAKEOVER-HIDE ${JSON.stringify({
          what,
          fadingFrames: fading.length,
          judgedBefore,
          judgedAfter,
          stalls,
          wordsAtHide: frames[hid - 1]?.pictures.map((p) => ({ id: p.id, words: round(p.words) })),
          wordsAfter: fading[0]?.pictures.map((p) => ({ id: p.id, words: round(p.words) })),
          goneAfterHideMs: round((going[gone]?.now ?? 0) - offAt),
        })}`,
      );
      await expect(out.getByTestId('lower-third-layer'), `${said}: gone`).toHaveCount(0);
    }

    // The 48 alpha.29 motions, in Bold and in Calm, each taken over the one before it, the first over the last.
    // Every id is run; what any one of them got wrong is listed at the end.
    const problems: string[] = [];
    for (const movement of ['bold', 'calm'] as const) {
      await room(movement);
      const chain = [...motions, motions[0] ?? ''];
      const name = movement === 'bold' ? 'Bold' : 'Calm';
      await first(inputOf(id(), chain[0] ?? '', `Placeholder ${movement} motion 0`));
      for (const [k, motionId] of chain.slice(1).entries()) {
        const motion = ltMotion29(motionId);
        const own = motion?.owns.includes('takeover') ? motion : null;
        // The item's own takeover length in Bold; Calm's is the 250 ms handover.
        const ms = movement === 'calm' ? 250 : own ? own.takeoverMs : 600;
        const what = `${name}, ${motionId} (${own ? 'its own takeover' : 'the general handover'}) over ${chain[k] ?? ''}`;
        try {
          const words = `Placeholder ${movement} motion ${String(k + 1)}`;
          const { frames, a, b, shownAt, said } = await take(
            inputOf(id(), motionId, words),
            ms + 900,
            what,
            handover(ms),
          );
          const both = frames.filter((f) => roles(f) === 'from,to');
          if (expectOnClock(frames, b, said, ms, shownAt))
            expect(both.length, `${said}: both drawn on one clock`).toBeGreaterThan(1);
          const firstB = frames.findIndex((f) => of(f, b) !== undefined);
          expect(
            frames.slice(firstB).filter((f) => f.pictures.some((p) => p.phase === 'in' || p.phase === 'out'))
              .length,
            `${said}: neither plays an in or an out`,
          ).toBe(0);
          expectWords(both, a, b, said);
          // The outgoing band's WebGL face (beam-gl, particles-gl, ribbon-gl) under B with its other ornaments, while B
          // draws its own takeover over it in the stacking they share: at 1 it drew over B's plate until it faded
          // (sc-rvmaxk-2's review of the LT merge, F1).
          expect(
            [
              ...new Set(
                both.flatMap((f) =>
                  f.pictures
                    .filter((p) => p.role === 'from' && !['', '0'].includes(p.gpuZ))
                    .map((p) => p.gpuZ),
                ),
              ),
            ],
            `${said}: A's WebGL face under B`,
          ).toEqual([]);
          expectSettled(frames, a, b, said);
        } catch (error) {
          problems.push(error instanceof Error ? (error.message.split('\n')[0] ?? what) : what);
          // The next one is taken over this one, landed.
          await expect(out.locator(`[data-lt-id="${up?.id ?? ''}"]`)).toHaveAttribute(
            'data-lt-phase',
            'still',
            {
              timeout: 10_000,
            },
          );
        }
      }
    }
    expect(problems, 'the 48 alpha.29 motions taken over, Bold and Calm').toEqual([]);
    await dispatch(win, { type: 'hideLowerThird' });
    await expect(out.getByTestId('lower-third-layer')).toHaveCount(0, { timeout: 5_000 });
  } finally {
    await app.close();
  }
});

/** The output drawing this screen. */
async function outputFor(app: ElectronApplication, screenId: string): Promise<Page> {
  let found: Page | undefined;
  await expect
    .poll(async () => {
      for (const p of outputPages(app))
        if ((await p.getByTestId('output-root').getAttribute('data-screen')) === screenId) found = p;
      return found !== undefined;
    })
    .toBe(true);
  if (!found) throw new Error(`no output for ${screenId}`);
  return found;
}

test('a key and fill pair (the stream’s) draw the same handover on one clock', async () => {
  test.setTimeout(120_000);
  const a = 'slide-left-steady';
  const b = 'slide-left-quick';
  for (const animation of [a, b])
    expect(resolveLowerThirdTier({ look: DEFAULT_LOWER_THIRD_LOOK, animation }).tier).toBe('pro');
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_EXTRA_DISPLAYS: '1' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    // A key and fill group on the main display and the test's pretend one (as keyfill.spec.ts makes it).
    const on = (await testDisplays(win)).map((x) => x.id);
    const screens = await win.evaluate(async (on) => {
      const d = (globalThis as PageGlobals).drashti;
      const made = await d.screens.createGroup('Placeholder switcher');
      if (!made.ok) throw new Error(made.message);
      const group = made.snapshot.groups.find((g) => g.name === 'Placeholder switcher');
      const role = await d.screens.setGroupRole(group?.id ?? '', 'keyfill');
      if (!role.ok) throw new Error(role.message);
      for (const id of on) {
        const used = await d.screens.assignDisplay(group?.id ?? '', id, { coverOperator: true });
        if (!used.ok) throw new Error(used.message);
      }
      return (await d.screens.get()).groups.find((g) => g.id === group?.id)?.screens ?? [];
    }, on);
    expect(screens.map((s) => s.feed)).toEqual(['fill', 'key']);
    const fill = await outputFor(app, screens[0]?.id ?? '');
    const key = await outputFor(app, screens[1]?.id ?? '');
    const pair = [
      ['fill', fill],
      ['key', key],
    ] as const;
    for (const [feed, page] of pair) {
      await expect(page.getByTestId('output-root')).toHaveAttribute('data-feed', feed);
      await outputReady(page);
    }
    await setMovement(app, 'bold');
    for (const [, page] of pair)
      await expect(page.getByTestId('output-root')).toHaveAttribute('data-movement', 'bold');
    // On the stream: a key and fill pair draws the stream's lower thirds.
    const stream = (id: string, animation: string, words: string) => ({
      ...inputOf(id, animation, words),
      where: 'both' as const,
    });
    await dispatch(win, { type: 'showLowerThird', lowerThird: stream('keyfill-a', a, 'Placeholder first') });
    for (const [, page] of pair)
      await expect(page.locator('[data-lt-id="keyfill-a"]')).toHaveAttribute('data-lt-phase', 'still', {
        timeout: 10_000,
      });
    await dispatch(win, { type: 'showLowerThird', lowerThird: stream('keyfill-b', b, 'Placeholder second') });
    const [onFill, onKey] = await Promise.all([watch(fill, 1500), watch(key, 1500)]);
    const shownAt = await win.evaluate(
      async () =>
        (await (globalThis as PageGlobals).drashti.engine.snapshot()).state.layers.lowerThird?.shownAt ?? 0,
    );
    for (const [feed, frames] of [
      ['fill', onFill],
      ['key', onKey],
    ] as const) {
      const what = `Bold, ${b} over ${a} on the ${feed}`;
      console.info(
        `TAKEOVER-SEEN ${JSON.stringify({ what, ...summary(frames, 'keyfill-a', 'keyfill-b', 0, shownAt) })}`,
      );
      expectHandover(frames, 'keyfill-a', 'keyfill-b', what, 600, shownAt);
    }
    // One clock: the handover's length is the same on both, to within two frames.
    const span = (frames: Frame[]) => {
      const both = frames.filter((f) => roles(f) === 'from,to');
      return (both.at(-1)?.t ?? 0) - (both[0]?.t ?? 0);
    };
    expect(Math.abs(span(onFill) - span(onKey)), 'the key and the fill hand over alike').toBeLessThan(40);
    await dispatch(win, { type: 'hideLowerThird' });
    for (const [, page] of pair)
      await expect(page.getByTestId('lower-third-layer')).toHaveCount(0, { timeout: 5_000 });
  } finally {
    await app.close();
  }
});

test('the operator’s audience thumbnail (ScreenCards) draws the same handover: Bold and Calm, and a hide part-way', async () => {
  // B019 of the alpha.29 sweep: the Screens card's picture of the first audience group (ProjectorPreview, a Scene of
  // the engine's state), never run on its own before. And the first use of its looks (firstUse).
  test.setTimeout(150_000);
  const a = 'slide-left-steady';
  const b = 'slide-left-quick';
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpScreen(win);
    const out = await outputPage(app);
    await win.getByRole('button', { name: 'Screens', exact: true }).click();
    const card = win.getByTestId('projector-preview');
    await expect(card).toBeVisible();
    const shownAt = () =>
      win.evaluate(
        async () =>
          (await (globalThis as PageGlobals).drashti.engine.snapshot()).state.layers.lowerThird?.shownAt ?? 0,
      );
    const landed = async (id: string) =>
      expect(card.locator(`[data-lt-id="${id}"]`), `${id} lands in the card`).toHaveAttribute(
        'data-lt-phase',
        'still',
        { timeout: 10_000 },
      );
    // The LIVE picture's GPU warm-up in this same window (LivePreview, LazyWarmUp: its chunk, the drawing and the
    // designs, once the window has drawn and is idle, then a lower third of every kind): warming while it is there.
    const liveWarming = () => win.locator('[data-testid="live-preview"] [data-warm-up]').count();
    // Over before any handover is watched in the card, as a hall screen's own warm-up is before its handovers. Not
    // waited for, it ran into the first one: a Take stops it and the window then waits for its last step, and its
    // drawing held this window's frames on CI's Mac (focus-review), so the card's first handover came 1.9 s late with
    // one frame drawn in 1.5 s (GitHub j2m, 16 Dec 2026) while the hall's came on time. As motionpanels-warm-pipelines
    // waits: its end (or cut) mark where there is a graphics chip, then nothing of it left.
    await expect(win.locator('html')).toHaveAttribute('data-chip', /^(yes|no)$/u);
    if ((await win.locator('html').getAttribute('data-chip')) === 'yes')
      await expect
        .poll(
          () =>
            win.evaluate(() =>
              performance
                .getEntriesByType('mark')
                .some(
                  (entry) =>
                    entry.name === 'drashti-warm-up:live-end' || entry.name === 'drashti-warm-up:live-cut',
                ),
            ),
          { message: 'the LIVE picture warmed up', timeout: 60_000 },
        )
        .toBe(true);
    await expect.poll(() => win.getByTestId('panel-warm-up').count(), { timeout: 60_000 }).toBe(0);
    await expect.poll(liveWarming, { timeout: 60_000 }).toBe(0);
    // The untimed first use of the looks it measures, in their order and Movements, drawn in the card (see firstUse).
    await firstUse(
      app,
      win,
      out,
      (['bold', 'calm'] as const).map((movement) => ({
        movement,
        inputs: [
          inputOf(`card-first-use-${movement}-a`, a, 'Placeholder first use'),
          inputOf(`card-first-use-${movement}-b`, b, 'Placeholder first use'),
        ],
      })),
      win,
      '[data-testid="projector-preview"]',
    );
    // And its hide part-way through a Bold handover (firstUsePartWay), as drawn in the card.
    await firstUsePartWay(
      app,
      win,
      out,
      'bold',
      [
        inputOf('card-first-use-hide-a', b, 'Placeholder first use'),
        inputOf('card-first-use-hide-b', a, 'Placeholder first use'),
        'hide',
      ],
      win,
      '[data-testid="projector-preview"]',
    );
    for (const movement of ['bold', 'calm'] as const) {
      await setMovement(app, movement);
      await expect(out.getByTestId('output-root')).toHaveAttribute('data-movement', movement);
      const what = `the Screens card, ${movement === 'bold' ? 'Bold' : 'Calm'}, ${b} over ${a}`;
      const ms = movement === 'bold' ? 600 : 250;
      await dispatch(win, { type: 'hideLowerThird' });
      await expect(card.getByTestId('lower-third-layer')).toHaveCount(0, { timeout: 5_000 });
      const warmingAtA = await liveWarming();
      await dispatch(win, {
        type: 'showLowerThird',
        lowerThird: inputOf(`card-${movement}-a`, a, 'Placeholder one'),
      });
      await landed(`card-${movement}-a`);
      const warmingAtB = await liveWarming();
      await dispatch(win, {
        type: 'showLowerThird',
        lowerThird: inputOf(`card-${movement}-b`, b, 'Placeholder two'),
      });
      const frames = await watch(win, ms + 900, '[data-testid="projector-preview"]');
      const at = await shownAt();
      const liveWarmUp = { atA: warmingAtA, atB: warmingAtB, after: await liveWarming() };
      console.info(
        `TAKEOVER-CARD ${JSON.stringify({ what, ...summary(frames, `card-${movement}-a`, `card-${movement}-b`, 0, at), liveWarmUp })}`,
      );
      expectHandover(frames, `card-${movement}-a`, `card-${movement}-b`, what, ms, at);
    }
    // A hide part-way through a Bold handover: both go out together in the card, nothing left.
    await setMovement(app, 'bold');
    await expect(out.getByTestId('output-root')).toHaveAttribute('data-movement', 'bold');
    await dispatch(win, {
      type: 'showLowerThird',
      lowerThird: inputOf('card-hide-b', a, 'Placeholder three'),
    });
    await expect(card.locator('[data-lt-id="card-hide-b"]')).toHaveCount(1, { timeout: 5_000 });
    // eslint-disable-next-line no-restricted-syntax -- part-way into the handover on purpose
    await new Promise((go) => setTimeout(go, 200));
    await dispatch(win, { type: 'hideLowerThird' });
    const going = await watch(win, 600, '[data-testid="projector-preview"]');
    const gone = going.findIndex((f) => f.pictures.length === 0);
    console.info(
      `TAKEOVER-CARD-HIDE ${JSON.stringify({ frames: going.length, gone, roles: going.slice(0, 3).map(roles) })}`,
    );
    expect(gone, 'the Screens card: both gone after a hide part-way').toBeGreaterThan(0);
    for (const f of going.slice(0, gone))
      expect(
        f.pictures.filter((p) => p.phase === 'in' || p.phase === 'out').length,
        `the Screens card: no in or out of their own while both go (${JSON.stringify(f.pictures)})`,
      ).toBe(0);
    for (const f of going.slice(gone))
      expect(f.pictures.length, 'the Screens card: nothing left after the hide').toBe(0);
  } finally {
    await app.close();
  }
});
