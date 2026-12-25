import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import {
  DEFAULT_LOWER_THIRD_LOOK,
  lowerThirdInputSchema,
} from '../../../../src/shared/lower-thirds/lower-thirds';
import { ltMotion29, ltMotionIds29 } from '../../../../src/shared/lower-thirds/motion/kit';
import { BEAM_GL_ID_29 } from '../../../../src/shared/lower-thirds/motion/light/beam-gl';
import { GOLD_THREAD_ID_29 } from '../../../../src/shared/lower-thirds/motion/light/gold-thread';
import { sampleLtContext29 } from '../../../../src/shared/lower-thirds/motion/kit/conformance';
import type { LtMotion29 } from '../../../../src/shared/lower-thirds/motion/kit/contract';
import type { PageGlobals } from '../../helpers/helpers';
import {
  launchApp,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  setUpScreen,
} from '../../helpers/helpers';
import { holdClock, setMovement } from '../../helpers/shows/placeholder-slides';

/*
 * The alpha.29 lower-third motions (src/shared/lower-thirds/motion) on a real screen: each registered item, shown under its
 * reviewed-48 id (the saved animation), draws its overlay (svg[data-lt-motion29]) over the band on the screens' one
 * frame loop: its in moves the nodes, it settles, its on-air loop moves them, its out plays, and the layer goes.
 * Placeholder words only. Ids: LT29_MOTION_IDS (a comma list), else every registered item. Failures name id and phase.
 */
const dispatch = (win: Page, command: unknown) =>
  win.evaluate((c) => (globalThis as PageGlobals).drashti.engine.dispatch(c as never), command);

interface Seen {
  /** The view's phase (in, still, out) or 'none' once the layer is gone. */
  phase: string;
  /** The overlay's own opacity ('' = shown). */
  shown: string;
  /** Every node's paint (geometry attributes and style), in scene order. */
  nodes: string;
  /** The native faces' paint (words, accent, flare, panel). */
  native: string;
  /** The reviewed accent's paint alone (its bar, tab or underline). */
  accent: string;
  /** The design panel's and its line grounds' paint alone. */
  panel: string;
  /** The layer's words. */
  words: string;
  /** When it was painted, on the wall clock (Date.now(), the test's own clock too). */
  wall: number;
  /** Whether the layer draws on WebGL: a reviewed GL face, or a Max item's GPU volume. */
  gpu: boolean;
}

/** What the screen paints each frame for this long. */
const watch = (out: Page, ms: number): Promise<Seen[]> =>
  out.evaluate(async (span) => {
    const seen: Seen[] = [];
    const end = performance.now() + span;
    const paint = (e: Element) => e.getAttribute('style') ?? '';
    while (performance.now() < end) {
      await new Promise((go) => requestAnimationFrame(go));
      const root = document.querySelector<HTMLElement>('[data-testid="lower-third-layer"]');
      const svg = root?.querySelector<SVGSVGElement>('svg[data-lt-motion29]');
      if (!root) {
        seen.push({
          phase: 'none',
          shown: '',
          nodes: '',
          native: '',
          accent: '',
          panel: '',
          words: '',
          wall: Date.now(),
          gpu: false,
        });
        continue;
      }
      const nodes = svg
        ? [...svg.querySelectorAll('[data-lt29-node]')]
            .map((n) =>
              [...n.attributes]
                .filter((a) => a.name !== 'data-lt29-part')
                .map((a) => `${a.name}=${a.value}`)
                .join(' '),
            )
            .join(' | ')
        : 'no-overlay';
      const native = [
        ...root.querySelectorAll(
          '[data-lt-band], [data-lt-reviewed-words], [data-lt-reviewed-accent], [data-lt-reviewed-flare], [data-lt-design-panel]',
        ),
      ]
        .map(paint)
        .join(' | ');
      const styles = (selector: string) => [...root.querySelectorAll(selector)].map(paint).join(' | ');
      seen.push({
        phase: root.dataset['ltPhase'] ?? '',
        shown: svg?.style.opacity ?? 'no-overlay',
        nodes,
        native,
        accent: styles('[data-lt-reviewed-accent]'),
        panel: styles('[data-lt-design-panel], [data-lt-design-line]'),
        words: root.textContent,
        wall: Date.now(),
        gpu: root.querySelector('[data-lt-gpu-face], [data-lt29-max-volume="max"]') !== null,
      });
    }
    return seen;
  }, ms);

/** One frame at 60 Hz, near enough: a gap of more than two between drawn frames is a stall. */
const ONE_FRAME_MS = 17;

/**
 * How long the outgoing words take to go in `motion`'s own handover (Bold): from the last ms its takeover frame holds
 * them whole (fromWords) to the handover's end (an LCA item: 300 of its 600 ms, LCA_WORDS_FROM). Where its frame does
 * not say (the general faces carry them), the whole handover.
 */
const wordsGoingMs = (motion: LtMotion29): number => {
  const ctx = sampleLtContext29();
  let held = 0;
  for (let ms = 0; ms <= motion.takeoverMs; ms += 5) {
    const words = motion.frame('takeover', ms, ctx).fromWords;
    if (words === undefined) return motion.takeoverMs;
    if (words < 1) break;
    held = ms;
  }
  return motion.takeoverMs - held;
};

/** The most the outgoing words move in a step drawn on time (as a hide's words do: lt-takeover-steps.ts). */
const WORDS_STEP = 0.3;

/**
 * The most the outgoing words may move in a step `stepMs` long: 0.3 on time; across a stall, their going's own share of
 * it and 0.3 more. sc-specs3's rule for a hide's step over a stall (lt-takeover-steps.ts, the lead's ruling of
 * 16 Dec 2026), with the words' own going (wordsGoingMs) in place of the hide's 180 ms fade.
 */
const wordsGoStepLimit = (stepMs: number, goingMs: number): number =>
  stepMs > 2 * ONE_FRAME_MS ? WORDS_STEP + stepMs / goingMs : WORDS_STEP;

/** The outgoing words at a frame: the most of their faces' opacities (unset is whole), 0 once none is drawn. */
const wordsAt = (f: { roles: string; outgoingWords: string }): number =>
  f.roles.split(',').includes('from') && f.outgoingWords !== ''
    ? Math.max(...f.outgoingWords.split(',').map((o) => (o === '' ? 1 : Number(o))))
    : 0;

const hundredths = (x: number) => Math.round(x * 100) / 100;

/**
 * A takeover frame by frame: when (performance.now()), the pictures drawn, the incoming overlay's paint and the
 * outgoing words' opacity.
 */
const watchTakeover = (out: Page, ms: number) =>
  out.evaluate(async (span) => {
    const seen: { t: number; layers: number; roles: string; incoming: string; outgoingWords: string }[] = [];
    const end = performance.now() + span;
    while (performance.now() < end) {
      await new Promise((go) => requestAnimationFrame(go));
      const roots = [...document.querySelectorAll<HTMLElement>('[data-testid="lower-third-layer"]')];
      const to = roots.find((r) => r.dataset['ltReplacementRole'] === 'to');
      const from = roots.find((r) => r.dataset['ltReplacementRole'] === 'from');
      seen.push({
        t: performance.now(),
        layers: roots.length,
        roles: roots
          .map((r) => r.dataset['ltReplacementRole'] ?? '')
          .filter(Boolean)
          .join(','),
        incoming: [...(to?.querySelectorAll('svg[data-lt-motion29] [data-lt29-node]') ?? [])]
          .map((n) => [...n.attributes].map((a) => `${a.name}=${a.value}`).join(' '))
          .join(' | '),
        outgoingWords: [...(from?.querySelectorAll<HTMLElement>('[data-lt-word-face]') ?? [])]
          .map((w) => w.style.opacity)
          .join(','),
      });
    }
    return seen;
  }, ms);

const inputOf = (id: string, n: number) => ({
  ...lowerThirdInputSchema.parse({
    lines: ['Placeholder name', 'Placeholder role'],
    look: DEFAULT_LOWER_THIRD_LOOK,
    where: 'hall',
    animation: id,
  }),
  id: `lt-motion-${String(n)}`,
});

const ids = (): string[] => {
  const asked = (process.env['LT29_MOTION_IDS'] ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const registered = ltMotionIds29();
  for (const id of asked) if (!registered.includes(id)) throw new Error(`${id}: no LtMotion29 is registered`);
  return asked.length > 0 ? asked : [...registered];
};

const distinct = (frames: Seen[], key: 'nodes' | 'native' | 'accent' | 'panel') =>
  new Set(frames.map((f) => f[key])).size;

/**
 * The native faces an item's own phase moves where it moves no overlay node (B146), each checked on its own:
 * plate-breath's loop swells its accent bar; tab-pop-slide's out contracts its panel and squeezes its tab;
 * underline-sweep's out sweeps its underline back.
 */
const NATIVE_PARTS: Readonly<
  Record<string, { phase: 'still' | 'out'; parts: readonly ('accent' | 'panel')[] }>
> = {
  'plate-breath': { phase: 'still', parts: ['accent'] },
  'tab-pop-slide': { phase: 'out', parts: ['panel', 'accent'] },
  'underline-sweep': { phase: 'out', parts: ['accent'] },
};

test('every alpha.29 lower-third motion comes in, settles, loops on air and goes out on a screen (Bold), one in Calm, and (LT29_MOTION_TAKEOVER=1) a takeover', async () => {
  const list = ids();
  // And the first use of each (about 5 s a motion on GitHub's Mac).
  test.setTimeout(60_000 + list.length * 25_000);
  const motions = list.map((id) => {
    const motion = ltMotion29(id);
    if (!motion) throw new Error(`${id}: no LtMotion29 is registered`);
    return motion;
  });
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpScreen(win);
    const out = await outputPage(app);
    await outputReady(out);
    let n = 0;
    // One untimed Take of each kind of GL item first, each then cleared (the lead's rulings of 16 Dec 2026,
    // motion-screen:188 on j3m's Mac): beam-gl, the first reviewed GL face, and gold-thread, the first Max volume (its own
    // programs). Each Take that puts a GL item on air makes its own WebGL context and links its programs in the Take's
    // own task; the first of a page, on a cold GPU program cache, held CI's Mac for 0.74-1.1 s, past beam-gl's 700 ms in,
    // so it drew no frame of it. Known on alpha.29, gated by lt-gl-first-draw.spec.ts:321 (test.fail); its fix,
    // renderers kept warm per page, is alpha.30's. Nothing here is judged: every motion is still judged as before.
    for (const id of [BEAM_GL_ID_29, GOLD_THREAD_ID_29]) {
      if (!ltMotion29(id)) continue;
      await setMovement(app, 'bold');
      await expect(out.getByTestId('output-root')).toHaveAttribute('data-movement', 'bold');
      const warmAt = Date.now();
      await dispatch(win, { type: 'showLowerThird', lowerThird: inputOf(id, n++) });
      await expect(out.getByTestId('lower-third-layer')).toHaveAttribute('data-lt-phase', 'still', {
        timeout: 15_000,
      });
      console.info(`LT-MOTION-WARM ${JSON.stringify({ id, stillAfterMs: Date.now() - warmAt })}`);
      await dispatch(win, { type: 'hideLowerThird' });
      await expect(out.getByTestId('lower-third-layer')).toHaveCount(0, { timeout: 15_000 });
    }
    // Then the untimed first use of every motion it measures, in Bold: each in, landed, drawn at rest for a few frames,
    // then taken off (the lead's ruling of 16 Dec 2026, G1). The first time a computer draws a paint mix, Chromium's Skia
    // Graphite builds its Metal render pipeline and every window waits for it (sc-maxgpu-2's traces: 0.6 s here, 1.3-1.7
    // s on GitHub's Mac, a fresh machine every job); macOS keeps it per user across launches, so a show pays it once per
    // computer: alpha.29's known issue (lt-takeover-screen.spec.ts, firstUse). Nothing here is judged either.
    await setMovement(app, 'bold');
    await expect(out.getByTestId('output-root')).toHaveAttribute('data-movement', 'bold');
    const firstUseAt = Date.now();
    for (const [k, motion] of motions.entries()) {
      await dispatch(win, {
        type: 'showLowerThird',
        lowerThird: { ...inputOf(motion.id, 0), id: `lt-motion-first-use-${String(k)}` },
      });
      await expect(out.getByTestId('lower-third-layer')).toHaveAttribute('data-lt-phase', 'still', {
        timeout: 15_000,
      });
      await out.evaluate(
        () =>
          new Promise<void>((done) => {
            let frames = 0;
            const tick = () => {
              frames += 1;
              if (frames >= 12) done();
              else requestAnimationFrame(tick);
            };
            requestAnimationFrame(tick);
          }),
      );
      await dispatch(win, { type: 'hideLowerThird' });
      await expect(out.getByTestId('lower-third-layer')).toHaveCount(0, { timeout: 15_000 });
    }
    // And the one it measures in Calm (L11b, sc-takeover-2's review of L11): Calm's own in and out are other mixes.
    const calmOnce = motions[0];
    if (calmOnce) {
      await setMovement(app, 'calm');
      await expect(out.getByTestId('output-root')).toHaveAttribute('data-movement', 'calm');
      await dispatch(win, {
        type: 'showLowerThird',
        lowerThird: { ...inputOf(calmOnce.id, 0), id: 'lt-motion-first-use-calm' },
      });
      await expect(out.getByTestId('lower-third-layer')).toHaveAttribute('data-lt-phase', 'still', {
        timeout: 15_000,
      });
      await dispatch(win, { type: 'hideLowerThird' });
      await expect(out.getByTestId('lower-third-layer')).toHaveCount(0, { timeout: 15_000 });
    }
    console.info(
      `LT-MOTION-FIRST-USE ${JSON.stringify({ motions: motions.length, ms: Date.now() - firstUseAt })}`,
    );
    const run = async (motion: LtMotion29, movement: 'bold' | 'calm') => {
      const what = (phase: string) => `${motion.id} (${movement}), ${phase}`;
      await setMovement(app, movement);
      await expect(out.getByTestId('output-root')).toHaveAttribute('data-movement', movement);
      const inMs = movement === 'calm' ? 250 : motion.owns.includes('in') ? motion.inMs : 1200;
      const outMs = movement === 'calm' ? 180 : motion.owns.includes('out') ? motion.outMs : 1200;
      const takenAt = Date.now();
      await dispatch(win, { type: 'showLowerThird', lowerThird: inputOf(motion.id, n++) });
      const coming = await watch(out, inMs + 900);
      const ins = coming.filter((f) => f.phase === 'in');
      const overlay = coming.filter((f) => f.nodes !== 'no-overlay' && f.nodes !== '');
      expect(overlay.length, what('the overlay svg[data-lt-motion29] is drawn')).toBeGreaterThan(0);
      // When the screen drew its first frame after the Take, on the wall clock (a page held by the Take's own work
      // cannot even start to watch). Held 100 ms or more (gl-first-draw's bar), each check of the in says so, and why
      // where the item draws on WebGL: the Take's own GL work, known on alpha.29.
      const firstMs = Math.round((coming[0]?.wall ?? takenAt) - takenAt);
      const gpu = coming.some((f) => f.gpu);
      console.info(
        `LT-MOTION-IN ${JSON.stringify({ id: motion.id, movement, firstMs, inMs, ins: ins.length, gpu })}`,
      );
      const held =
        firstMs < 100
          ? ''
          : `; first frame ${String(firstMs)} ms after the Take, ${firstMs >= inMs ? 'after' : 'into'} its ${String(inMs)} ms in${gpu ? ": the Take's own GL work (its context made, its programs linked), known on alpha.29 (lt-gl-first-draw.spec.ts:321, alpha.30's fix)" : ''}`;
      expect(
        ins.length,
        what(
          `in frames (${coming
            .slice(0, 3)
            .map((f) => f.phase)
            .join(' / ')}${held})`,
        ),
      ).toBeGreaterThan(2);
      if (movement === 'bold') {
        if (motion.owns.includes('in'))
          expect(distinct(ins, 'nodes'), what(`in: the nodes move as it comes in${held}`)).toBeGreaterThan(2);
        else
          expect(
            distinct(ins, 'native'),
            what(`in (native): the reviewed faces move as it comes in${held}`),
          ).toBeGreaterThan(2);
      } else expect(distinct(ins, 'native'), what(`in: it fades in${held}`)).toBeGreaterThan(1);
      const last = coming.at(-1);
      expect(last?.phase, what(`settles to hold (last ${last?.phase ?? ''})`)).toBe('still');
      expect(last?.words ?? '', what('the words are on screen')).toContain('Placeholder name');
      await expect(out.getByTestId('lower-third-layer'), what('Placeholder name visible')).toContainText(
        'Placeholder name',
      );
      if (motion.owns.includes('still')) {
        expect(last?.shown, what('still: the overlay is shown on air')).toBe('');
        if (movement === 'bold' && motion.loopMs > 0) {
          // A loop may move overlay nodes or only the native faces it owns (plate-breath swells only the native accent).
          const stills = (await watch(out, 1500)).filter((f) => f.phase === 'still');
          expect(
            Math.max(distinct(stills, 'nodes'), distinct(stills, 'native')),
            what('still: its on-air loop moves the picture over 1.5 s'),
          ).toBeGreaterThan(1);
          const own = NATIVE_PARTS[motion.id];
          if (own?.phase === 'still')
            for (const part of own.parts)
              expect(
                distinct(stills, part),
                what(`still (native ${part}): its loop moves it`),
              ).toBeGreaterThan(1);
        }
      }

      const hiddenAt = Date.now();
      await dispatch(win, { type: 'hideLowerThird' });
      const going = await watch(out, outMs + 900);
      // As the in's: when the screen drew its first frame after the hide, if held 100 ms or more.
      const outFirstMs = Math.round((going[0]?.wall ?? hiddenAt) - hiddenAt);
      const outHeld =
        outFirstMs < 100
          ? ''
          : `; first frame ${String(outFirstMs)} ms after the hide, ${outFirstMs >= outMs ? 'after' : 'into'} its ${String(outMs)} ms out`;
      const outs = going.filter((f) => f.phase === 'out');
      expect(
        outs.length,
        what(
          `out frames (${going
            .slice(0, 3)
            .map((f) => f.phase)
            .join(' / ')}${outHeld})`,
        ),
      ).toBeGreaterThan(1);
      // An owned out may move overlay nodes or only the native faces (tab-pop-slide contracts panel + accent).
      if (movement === 'bold' && motion.owns.includes('out'))
        expect(
          Math.max(distinct(outs, 'nodes'), distinct(outs, 'native')),
          what('out: the picture moves as it goes'),
        ).toBeGreaterThan(1);
      const native = NATIVE_PARTS[motion.id];
      if (movement === 'bold' && native?.phase === 'out')
        for (const part of native.parts)
          expect(distinct(outs, part), what(`out (native ${part}): it moves as it goes`)).toBeGreaterThan(1);
      expect(going.at(-1)?.phase, what('out: the layer is gone')).toBe('none');
      await expect(out.locator('svg[data-lt-motion29]'), what('the overlay is gone')).toHaveCount(0);
    };
    for (const motion of motions) await run(motion, 'bold');
    // A takeover (the existing Take: a second one shown while one is up), for the first item that draws its own.
    // Only with LT29_MOTION_TAKEOVER=1: today no screen passes state.lowerThirdTakeover to LowerThirdView (Scene.tsx),
    // so on a screen A goes at once and B plays its in (HANDOVER §10b). Turn it on once that is wired.
    const taking =
      process.env['LT29_MOTION_TAKEOVER'] === '1'
        ? motions.find((m) => m.owns.includes('takeover'))
        : undefined;
    if (taking) {
      const what = (phase: string) => `${taking.id} (bold), ${phase}`;
      await setMovement(app, 'bold');
      await expect(out.getByTestId('output-root')).toHaveAttribute('data-movement', 'bold');
      await dispatch(win, { type: 'showLowerThird', lowerThird: inputOf(taking.id, n++) });
      await expect(out.getByTestId('lower-third-layer')).toHaveAttribute('data-lt-phase', 'still', {
        timeout: 5_000,
      });
      await dispatch(win, { type: 'showLowerThird', lowerThird: inputOf(taking.id, n++) });
      const frames = await watchTakeover(out, taking.takeoverMs + 900);
      const both = frames.filter((f) => f.roles === 'from,to');
      expect(
        both.length,
        what(
          `takeover: both drawn (${frames
            .slice(0, 3)
            .map((f) => f.roles)
            .join(' / ')})`,
        ),
      ).toBeGreaterThan(2);
      expect(
        new Set(both.map((f) => f.incoming)).size,
        what('takeover: the incoming nodes move'),
      ).toBeGreaterThan(2);
      // The outgoing words can hold, then go late in the handover (an LCA item's hold 300 ms of its 600: LCA_WORDS_FROM).
      const going = new Set(both.map((f) => f.outgoingWords)).size;
      const goingMs = wordsGoingMs(taking);
      // The frames from the first with both drawn to the first after the last one (their picture gone: the going's end).
      const first = frames.findIndex((f) => f.roles === 'from,to');
      const last = frames.findLastIndex((f) => f.roles === 'from,to');
      const span = first >= 0 ? frames.slice(first, last + 2) : [];
      const stall = span.reduce(
        (worst, f, i) => {
          const gap = i > 0 ? f.t - (span[i - 1]?.t ?? f.t) : 0;
          return gap > worst.ms ? { ms: Math.round(gap), at: first + i } : worst;
        },
        { ms: 0, at: 0 },
      );
      // Each step judged by its time, a stall's too: the words move at most 0.3 in a step drawn on time, and across a
      // stall their going's own share of it and 0.3 more (wordsGoStepLimit), so they never snap or cut, stall or not.
      // A step's time is the longer of its own gap and the one before: a read can show the paint of the frame before.
      const over = span.flatMap((f, i) => {
        const before = span[i - 1];
        if (!before) return [];
        const stepMs = Math.max(f.t - before.t, before.t - (span[i - 2]?.t ?? before.t));
        const move = Math.abs(wordsAt(f) - wordsAt(before));
        const limit = wordsGoStepLimit(stepMs, goingMs);
        return move > limit
          ? [{ at: first + i, stepMs: Math.round(stepMs), move: hundredths(move), limit: hundredths(limit) }]
          : [];
      });
      // Read one value, or a step too far: what each frame read, from the first with both drawn, for whoever looks next
      // (no check reads it). sc-maxint's red on the stack (1 of 2, "Received: 1") left no frame to tell a stall from
      // words never painted.
      const read = JSON.stringify(both[0]?.outgoingWords ?? '');
      if ((going === 1 || over.length > 0) && first >= 0)
        await test.info().attach(`${taking.id} takeover: the outgoing words, frame by frame`, {
          body: JSON.stringify(
            frames.slice(first, last + 2).map((f) => ({
              ms: Math.round(f.t - (frames[first]?.t ?? f.t)),
              roles: f.roles,
              outgoingWords: f.outgoingWords,
            })),
          ),
          contentType: 'application/json',
        });
      expect(
        over,
        what(
          `takeover: the outgoing words go, no step further than its time allows (${String(WORDS_STEP)} on time; across a stall, its share of their ${String(goingMs)} ms going and ${String(WORDS_STEP)})`,
        ),
      ).toEqual([]);
      // And they move while both are drawn. Only a stall as long as their whole going, less two frames, can skip every
      // frame of it: then the step across it is judged by its time (above), and the stall is noted. Any shorter gap
      // leaves a frame inside their going, so there they must read more than one value, as before.
      if (going === 1 && first >= 0 && stall.ms >= goingMs - 2 * ONE_FRAME_MS)
        test.info().annotations.push({
          type: 'stall',
          description: `${what('takeover: the outgoing words go')}: judged by its time, a ${String(stall.ms)} ms stall at frame ${String(stall.at)} (their going is ${String(goingMs)} ms; ${String(both.length)} frames with both drawn, outgoing words ${both[0]?.outgoingWords ?? ''})`,
        });
      else
        expect(
          going,
          what(
            `takeover: the outgoing words go (each frame read ${read}; worst gap ${String(stall.ms)} ms of their ${String(goingMs)} ms going)`,
          ),
        ).toBeGreaterThan(1);
      const settled = frames.at(-1);
      expect(settled?.roles, what('takeover: one is left')).toBe('');
      expect(settled?.layers, what('takeover: one is left')).toBe(1);
      await expect(out.getByTestId('lower-third-layer'), what('takeover: Placeholder name')).toContainText(
        'Placeholder name',
      );
      await dispatch(win, { type: 'hideLowerThird' });
      await expect(out.getByTestId('lower-third-layer'), what('takeover: then out')).toHaveCount(0, {
        timeout: 5_000,
      });
    }
    const calm = motions[0];
    if (calm) await run(calm, 'calm');
  } finally {
    await app.close();
  }
});

/** The layer at the moment the screen's clock is held at: its phase and each overlay node's opacity. */
const heldAt = async (app: Parameters<typeof holdClock>[0], out: Page, at: number) => {
  expect(await holdClock(app, at), 'a screen holds the clock').toBeGreaterThan(0);
  return out.evaluate(async () => {
    for (let i = 0; i < 3; i++) await new Promise((go) => requestAnimationFrame(go));
    const root = document.querySelector<HTMLElement>('[data-testid="lower-third-layer"]');
    const nodes = [...(root?.querySelectorAll<SVGElement>('svg[data-lt-motion29] [data-lt29-node]') ?? [])];
    return {
      phase: root?.dataset['ltPhase'] ?? 'none',
      paint: nodes.map((n) => [...n.attributes].map((a) => `${a.name}=${a.value}`).join(' ')).join(' | '),
      opacity: Object.fromEntries(
        nodes.map((n) => [
          n.getAttribute('data-lt29-node') ?? '',
          n.style.opacity === '' ? 1 : Number(n.style.opacity),
        ]),
      ),
    };
  });
};

test('Calm on a screen: the items get Calm and raw ms since landing (their own 24 s loop, no wrap at 12 s), ornaments at most 0.1, in 250 and out 180 on the engine clock', async () => {
  // A139, A180 and A253 of the alpha.29 sweep. plate-shutter (its own Calm), swap-cross (LT-RW4's kit) and
  // hairline-type (rw1a): each wraps its Calm still on 24 000 ms itself and caps its ornaments at 0.1.
  const CALM_IDS = ['plate-shutter', 'swap-cross', 'hairline-type'];
  test.setTimeout(150_000);
  const calm = sampleLtContext29({ movement: 'calm' });
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_TEST_CLOCK_HOLD: '1' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpScreen(win);
    const out = await outputPage(app);
    await outputReady(out);
    await setMovement(app, 'calm');
    await expect(out.getByTestId('output-root')).toHaveAttribute('data-movement', 'calm');
    let n = 100;
    for (const id of CALM_IDS) {
      const motion = ltMotion29(id);
      if (!motion) throw new Error(`${id}: no LtMotion29 is registered`);
      expect(motion.owns, `${id}: owns its still`).toContain('still');
      await dispatch(win, { type: 'showLowerThird', lowerThird: inputOf(id, n++) });
      await expect(out.getByTestId('lower-third-layer')).toHaveAttribute('data-lt-phase', 'still', {
        timeout: 5_000,
      });
      const shownAt = await win.evaluate(
        async () =>
          (await (globalThis as PageGlobals).drashti.engine.snapshot()).state.layers.lowerThird?.shownAt ?? 0,
      );
      expect(shownAt, `${id}: shownAt`).toBeGreaterThan(0);
      // Calm's in is 250 ms whatever the item's own (A180).
      expect((await heldAt(app, out, shownAt + 240)).phase, `${id}: still coming in at 240 ms`).toBe('in');
      expect((await heldAt(app, out, shownAt + 260)).phase, `${id}: landed at 260 ms`).toBe('still');
      // The still loop on raw ms since landing (A139): 12 s on is not where it began, 24 s on is (its own period).
      const base = shownAt + 2_000;
      const at0 = await heldAt(app, out, base);
      const at12 = await heldAt(app, out, base + 12_000);
      const at24 = await heldAt(app, out, base + 24_000);
      for (const held of [at0, at12, at24]) expect(held.phase, `${id}: on air`).toBe('still');
      expect(at12.paint, `${id}: 12 s on, the loop has not wrapped`).not.toBe(at0.paint);
      expect(at24.paint, `${id}: 24 s on, the loop is where it began`).toBe(at0.paint);
      // Calm reaches the item (A253): every node's opacity is the item's Calm frame's, its ornaments at most 0.1.
      for (const [held, since] of [
        [at0, base - shownAt - 250],
        [at12, base + 12_000 - shownAt - 250],
      ] as const) {
        const own = motion.frame('still', since, calm);
        for (const node of own.nodes ?? []) {
          const drawn = held.opacity[node.id];
          if (drawn === undefined || node.opacity === undefined) continue;
          expect(drawn, `${id}: ${node.id}'s Calm opacity at ${String(since)} ms`).toBeCloseTo(
            node.opacity,
            2,
          );
        }
      }
      console.info(`LT-CALM-LOOP ${JSON.stringify({ id, at0: at0.opacity, at12: at12.opacity })}`);
      // Calm's out is 180 ms (A180): out at 170 ms, gone at 190 ms, on the engine's clock.
      expect(await holdClock(app, null)).toBeGreaterThan(0);
      await dispatch(win, { type: 'hideLowerThird' });
      const offAt = await win.evaluate(
        async () =>
          (await (globalThis as PageGlobals).drashti.engine.snapshot()).state.lowerThirdOff?.at ?? 0,
      );
      expect(offAt, `${id}: hidden`).toBeGreaterThan(0);
      expect((await heldAt(app, out, offAt + 170)).phase, `${id}: going at 170 ms`).toBe('out');
      expect((await heldAt(app, out, offAt + 190)).phase, `${id}: gone at 190 ms`).toBe('none');
      expect(await holdClock(app, null)).toBeGreaterThan(0);
      await expect(out.getByTestId('lower-third-layer')).toHaveCount(0, { timeout: 5_000 });
    }
  } finally {
    await app.close();
  }
});
