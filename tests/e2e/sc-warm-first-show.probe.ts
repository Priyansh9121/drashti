import { appendFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { NEW_LOWER_THIRD_TEMPLATES_29 } from '../../src/shared/lower-third-designs-29';
import { lowerThirdInputSchema } from '../../src/shared/lower-thirds';
import type { Movement } from '../../src/shared/looks';
import type { PageGlobals } from './helpers';
import { launchApp, letTimePass, operatorPage, operatorReady, outputPage, setUpScreen } from './helpers';
import { setMovement } from './placeholder-slides';
import { WARMING_STALE_MS } from '../../src/main/outputs/heartbeat';

/*
 * sc-warm's opt-in probe (not in the default run: tests/sc-warm.playwright.config.ts): the frames of the first alpha.29
 * template on air on a hall screen, after its warm-up, in two builds (SC_WARM_BEFORE, an earlier build's folder, and
 * this one), launch by launch, their order turned each round. A Max template in a Bold room (its GPU volumes) and a Pro
 * one in a Calm room (every room starts Calm), each a template the warm-up itself does not draw, in Noto Sans (the
 * screens' own font: no font load in either build). Placeholder words only. Writes one JSON line a launch to SC_WARM_OUT.
 */

const BEFORE = process.env['SC_WARM_BEFORE'] ?? '';
const OUT = process.env['SC_WARM_OUT'] ?? '';
const ROUNDS = Number(process.env['SC_WARM_ROUNDS'] ?? '3');
/** How long the frames are looked at from the push (the templates' ins are 760-900 ms in Bold). */
const SPAN_MS = 2000;

const dispatch = (win: Page, command: unknown) =>
  win.evaluate((c) => (globalThis as PageGlobals).drashti.engine.dispatch(c as never), command);

const VARIANTS: { name: string; id: string; movement: Movement }[] = [
  { name: 'max-bold', id: 'lt29-copper-wire', movement: 'bold' },
  { name: 'pro-calm', id: 'lt29-archway-panel', movement: 'calm' },
];

interface Seen {
  liveWarmUpEndMs: number | null;
  intervals: number[];
  appearMs: number | null;
  gpuMs: number | null;
  reason: string | null;
  warmUpMs: number | null;
  warmDrawMs: number | null;
}

/** Arms the frame recorder in the output (every frame's time, and when the template and its GPU canvas first draw). */
const arm = (out: Page) =>
  out.evaluate(() => {
    const w = globalThis as unknown as {
      scWarm?: { stop: boolean; times: number[]; appear: number | null; gpu: number | null };
    };
    const rec = {
      stop: false,
      times: [] as number[],
      appear: null as number | null,
      gpu: null as number | null,
    };
    w.scWarm = rec;
    const tick = (t: number) => {
      rec.times.push(t);
      if (rec.appear === null && document.querySelector('[data-lt-template] [data-lt-line]')) rec.appear = t;
      const canvas = document.querySelector<HTMLCanvasElement>('[data-lt29-max-canvas]');
      if (rec.gpu === null && Number(canvas?.dataset['lt29MaxDrawn'] ?? 0) > 0) rec.gpu = t;
      if (!rec.stop) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });

/** The frames from the push (`go`, this page's clock) for SPAN_MS, and when the template drew. */
const collect = (out: Page, go: number) =>
  out.evaluate(
    async ({ go, span }) => {
      const w = globalThis as unknown as {
        scWarm: { stop: boolean; times: number[]; appear: number | null; gpu: number | null };
      };
      while (performance.now() < go + span) await new Promise((r) => requestAnimationFrame(r));
      const rec = w.scWarm;
      rec.stop = true;
      const times = rec.times.filter((t) => t >= go - 1);
      const intervals: number[] = [];
      for (let i = 1; i < times.length; i++) intervals.push((times[i] ?? 0) - (times[i - 1] ?? 0));
      const first = times[0];
      if (first !== undefined && first > go) intervals.unshift(first - go);
      const mark = performance.getEntriesByName('drashti-warm-up:output')[0];
      const end = performance.getEntriesByName('drashti-warm-up:output-end')[0];
      return {
        intervals,
        appearMs: rec.appear === null ? null : rec.appear - go,
        gpuMs: rec.gpu === null ? null : rec.gpu - go,
        reason:
          document.querySelector<HTMLElement>('[data-lt29-max-volume]')?.dataset['lt29MaxReason'] ?? null,
        warmUpMs: end ? end.startTime : null,
        warmDrawMs: end && mark ? end.startTime - mark.startTime : null,
      };
    },
    { go, span: SPAN_MS },
  );

/** When the LIVE picture's warm-up ended, by the operator page's clock (the opening waits for it). */
const liveWarmUpEnd = (win: Page) =>
  win.evaluate(() => performance.getEntriesByName('drashti-warm-up:live-end')[0]?.startTime ?? null);

async function firstShow(build: 'before' | 'after', variant: (typeof VARIANTS)[number]): Promise<Seen> {
  if (build === 'before') process.env['DRASHTI_E2E_APP_DIR'] = BEFORE;
  else delete process.env['DRASHTI_E2E_APP_DIR'];
  const template = NEW_LOWER_THIRD_TEMPLATES_29.find((t) => t.id === variant.id);
  if (!template) throw new Error(`no template ${variant.id}`);
  const input = {
    ...lowerThirdInputSchema.parse({
      ...template.input,
      lines: ['Placeholder name', 'Placeholder role'],
      where: 'hall',
    }),
    id: `sc-warm-${variant.name}`,
  };
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpScreen(win);
    const out = await outputPage(app);
    const root = out.getByTestId('output-root');
    await expect(root).toHaveAttribute('data-warm-up', 'done', { timeout: 60_000 });
    await expect(root).toHaveAttribute('data-fonts', 'ready', { timeout: WARMING_STALE_MS });
    await setMovement(app, variant.movement);
    await expect(root).toHaveAttribute('data-movement', variant.movement);
    await letTimePass(
      out,
      1500,
      'the screen settles after its warm-up and the room’s change, as before a first push',
    );
    await arm(out);
    await letTimePass(out, 300, 'a few frames recorded before the push');
    const go = await out.evaluate(() => performance.now());
    await dispatch(win, { type: 'showLowerThird', lowerThird: input });
    const seen = { ...(await collect(out, go)), liveWarmUpEndMs: await liveWarmUpEnd(win) };
    await expect(out.locator(`[data-lt-template="${variant.id}"]`)).toHaveCount(1);
    return seen;
  } finally {
    await app.close();
  }
}

/** When the longest frame ended, counted from the push: the frames' lengths up to and with it. */
const worstAt = (intervals: readonly number[]) => {
  const worst = intervals.indexOf(Math.max(...intervals));
  return intervals.slice(0, worst + 1).reduce((sum, d) => sum + d, 0);
};

const quantile = (values: readonly number[], q: number) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(q * (sorted.length - 1)))] ?? Number.NaN;
};

test('sc-warm: the first template on air, before and after the template warm-up', async () => {
  test.setTimeout(900_000);
  if (!BEFORE) throw new Error('SC_WARM_BEFORE names the earlier build');
  for (let round = 0; round < ROUNDS; round++)
    for (const variant of VARIANTS) {
      const order: ('before' | 'after')[] = round % 2 === 0 ? ['before', 'after'] : ['after', 'before'];
      for (const build of order) {
        const seen = await firstShow(build, variant);
        const over = seen.intervals.filter((d) => d > 1000 / 60 + 0.5);
        const line = {
          round,
          build,
          variant: variant.name,
          template: variant.id,
          frames: seen.intervals.length,
          worstMs: Math.round(Math.max(...seen.intervals) * 10) / 10,
          // When the worst frame ended, from the push (ms): with the template's first frame, or later in its in.
          worstAtMs: Math.round(worstAt(seen.intervals)),
          p95Ms: Math.round(quantile(seen.intervals, 0.95) * 10) / 10,
          medianMs: Math.round(quantile(seen.intervals, 0.5) * 10) / 10,
          over33: seen.intervals.filter((d) => d > 33.4).length,
          jankMs: Math.round(over.reduce((sum, d) => sum + d - 1000 / 60, 0)),
          appearMs: seen.appearMs === null ? null : Math.round(seen.appearMs),
          gpuMs: seen.gpuMs === null ? null : Math.round(seen.gpuMs),
          reason: seen.reason,
          warmUpEndMs: seen.warmUpMs === null ? null : Math.round(seen.warmUpMs),
          warmDrawMs: seen.warmDrawMs === null ? null : Math.round(seen.warmDrawMs),
          liveWarmUpEndMs: seen.liveWarmUpEndMs === null ? null : Math.round(seen.liveWarmUpEndMs),
        };
        console.log(JSON.stringify(line));
        if (OUT) appendFileSync(OUT, `${JSON.stringify(line)}\n`);
      }
    }
});
