import { writeFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { letTimePass } from './helpers';
import {
  LIGHT_CLIPS,
  LOWER_THIRD,
  cpuBetween,
  cpuSeconds,
  dispatch,
  frameTimes,
  hall,
  ltSeen,
  maxLightInput,
  maxVolumeInput,
  profileOf,
  settled,
  volumeTemplateId,
  warm,
  type FrameTimes,
} from './ui29-perf-profile';

/*
 * sc-plow's proof in the built app (an opt-in probe, never in the default run: its figures are this computer's).
 *
 * 1. A computer without a graphics chip (DRASHTI_TEST_GPU_COMPOSITING=disabled_software), the same heavy job twice in
 *    one run: before, as every Drashti drew until now (Main pins capable); after, as a packaged Drashti now draws
 *    (auto, which reads this computer: minimal). The hall screen's CPU is slowed 4x (Chromium's own throttling), and
 *    its frame times and its process's CPU are read over the same few seconds of a Max lower third coming in and
 *    holding, three rounds a leg (each figure the rounds' median): before, the light's VP9-with-alpha clips play
 *    over it, decoded and kept in step with the show's clock each frame; after, its Pro version. The words are the
 *    same.
 * 2. This computer as it is, read (auto) with its chip: whatever it reads as, said; a capable one draws every Max
 *    effect as before.
 */

const HOLD_MS = 4000;
/** The job three times a leg, each figure the rounds' median: one stall (this computer busy elsewhere) is no answer. */
const ROUNDS = 3;

interface Round {
  frames: FrameTimes;
  /** CPU seconds over the round, by kind of process. */
  cpu: { output: number; gpu: number; total: number };
  /** The hall screen's CPU milliseconds for each frame it drew. */
  cpuPerFrameMs: number;
  light: number;
  words: string;
}

interface Leg {
  label: string;
  profile: { mode: string | null; profile: string | null; why: string | null };
  operator: { mode: string | null; profile: string | null; why: string | null };
  rounds: Round[];
  /** Each figure's median over the rounds. */
  median: {
    frameMean: number;
    p95: number;
    long: number;
    cpuOutput: number;
    cpuGpu: number;
    cpuPerFrameMs: number;
  };
  light: number;
  words: string;
}

const median = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? Number.NaN;
};

test('without a graphics chip, light mode engages and the hall screen’s frames and CPU improve under 4x throttling', async ({
  browserName: _browserName,
}, info) => {
  test.setTimeout(420_000);
  const legs: Leg[] = [];
  for (const [label, mode] of [
    ['before (pinned capable, as until now)', 'capable'],
    ['after (auto: this computer read)', 'auto'],
  ] as const) {
    const { app, win, out } = await hall({
      DRASHTI_TEST_GPU_COMPOSITING: 'disabled_software',
      DRASHTI_TEST_PERFORMANCE: mode,
    });
    try {
      const expected = mode === 'capable' ? 'capable' : 'minimal';
      const profile = await profileOf(out, expected);
      const operator = await profileOf(win, expected);
      await warm(win, out, maxLightInput('heavy'));
      const cdp = await out.context().newCDPSession(out);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
      const rounds: Round[] = [];
      try {
        for (let round = 0; round < ROUNDS; round++) {
          await letTimePass(
            out,
            500,
            'Chromium’s throttling takes hold, and the screen is still, before each round',
          );
          const from = await cpuSeconds(app);
          const measuring = frameTimes(out, HOLD_MS);
          await dispatch(win, {
            type: 'showLowerThird',
            lowerThird: maxLightInput(`heavy-${String(round)}`),
          });
          const frames = await measuring;
          const cpu = cpuBetween(from, await cpuSeconds(app));
          const seen = await ltSeen(out);
          rounds.push({
            frames,
            cpu,
            cpuPerFrameMs: Math.round((cpu.output * 1000 * 100) / Math.max(1, frames.frames)) / 100,
            light: seen.light,
            words: seen.text,
          });
          await dispatch(win, { type: 'hideLowerThird' });
          await expect(out.locator(LOWER_THIRD)).toHaveCount(0, { timeout: 20_000 });
        }
      } finally {
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
      }
      const first = rounds[0];
      if (!first) throw new Error('Expected a round');
      legs.push({
        label,
        profile,
        operator,
        rounds,
        median: {
          frameMean: median(rounds.map((r) => r.frames.mean)),
          p95: median(rounds.map((r) => r.frames.p95)),
          long: median(rounds.map((r) => r.frames.long)),
          cpuOutput: median(rounds.map((r) => r.cpu.output)),
          cpuGpu: median(rounds.map((r) => r.cpu.gpu)),
          cpuPerFrameMs: median(rounds.map((r) => r.cpuPerFrameMs)),
        },
        light: first.light,
        words: first.words,
      });
      // Every round drew the same as the first.
      for (const r of rounds) {
        expect(r.light, label).toBe(first.light);
        expect(r.words, label).toBe(first.words);
      }
    } finally {
      await app.close();
    }
  }
  const [before, after] = legs;
  writeFileSync(info.outputPath('sc-plow-before-after.json'), JSON.stringify(legs, null, 2));
  info.annotations.push({ type: 'sc-plow', description: JSON.stringify(legs) });
  console.log(`sc-plow before/after: ${JSON.stringify(legs, null, 2)}`);
  if (!before || !after) throw new Error('Expected both legs');
  // Before: as until now, the profile pinned and the light's clips playing.
  expect(before.profile).toEqual({ mode: 'capable', profile: 'capable', why: 'pinned' });
  expect(before.light).toBe(3);
  // After: light mode engaged on the hall screen and the operator window (minimal: no graphics chip), the Pro version.
  expect(after.profile.mode).toBe('auto');
  expect(after.profile.profile).toBe('minimal');
  expect(after.profile.why).toContain('no-chip');
  expect(after.operator.profile).toBe('minimal');
  expect(after.light).toBe(0);
  // The words never change.
  expect(after.words).toBe(before.words);
  expect(after.words).toContain('Placeholder name');
  // The hall screen's own process works less over the same job (each round's median), and its frames come no slower.
  const figures = JSON.stringify(legs.map((leg) => ({ label: leg.label, median: leg.median })));
  expect(after.median.cpuOutput, figures).toBeLessThan(before.median.cpuOutput);
  expect(after.median.frameMean, figures).toBeLessThanOrEqual(before.median.frameMean * 1.05);
});

test('this computer as it is (auto, with its chip): read, said, and a capable one draws every Max effect as before', async ({
  browserName: _browserName,
}, info) => {
  test.setTimeout(240_000);
  const { app, win, out } = await hall({
    DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
    DRASHTI_TEST_PERFORMANCE: 'auto',
  });
  try {
    const profile = await profileOf(out);
    const renderer = await out.evaluate(() => {
      const gl = document.createElement('canvas').getContext('webgl');
      const ext = gl?.getExtension('WEBGL_debug_renderer_info');
      const name = ext && gl ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
      return { name, cores: navigator.hardwareConcurrency };
    });
    info.annotations.push({
      type: 'sc-plow this computer',
      description: JSON.stringify({ profile, renderer }),
    });
    console.log(`sc-plow this computer: ${JSON.stringify({ profile, renderer })}`);
    expect(profile.mode).toBe('auto');
    test.skip(profile.profile !== 'capable', `this computer reads as ${String(profile.profile)}`);
    const template = out.locator(`[data-lt-template="${volumeTemplateId()}"]`);
    await dispatch(win, { type: 'showLowerThird', lowerThird: maxVolumeInput('auto-volume') });
    await expect(template).toHaveAttribute('data-lt-template-phase', 'hold', { timeout: 20_000 });
    await expect(template.locator('[data-lt29-max-volume]')).toHaveAttribute('data-lt29-max-volume', 'max');
    await dispatch(win, { type: 'hideLowerThird' });
    await expect(out.locator('[data-lt-template]')).toHaveCount(0, { timeout: 20_000 });
    const input = maxLightInput('auto-light');
    await warm(win, out, input);
    await dispatch(win, { type: 'showLowerThird', lowerThird: input });
    await expect(out.locator(LOWER_THIRD)).toContainText('Placeholder name', { timeout: 20_000 });
    await settled(out);
    await expect(out.locator(LIGHT_CLIPS)).toHaveCount(3);
  } finally {
    await app.close();
  }
});
