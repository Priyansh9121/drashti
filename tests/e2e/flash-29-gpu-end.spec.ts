import { expect, test } from '@playwright/test';
import type { TransitionKind } from '../../src/shared/model';
import { TRANSITION_REWORKS } from '../../src/shared/transition-reworks-29';
import {
  failuresOf,
  flashTransitions,
  keep,
  keepEvidence,
  type FlashEvidence,
  type Results,
} from './flash-29';
import { judgeGpuEnd, STALL_MS } from './flash-gpu-end';
import { chipOf } from './webgl-reading';

/**
 * The Max transitions drawn as real volumes on the GPU (Depth shutters, Nested frame passage) end with no white frame.
 * When one ended, its layer left the page and its GPU context was let go at once; the next frame on screen was white
 * over the whole slide, the words' places cut out, on the hall or the stream (sc-orn12's flash sweep: up to 0.94 of
 * full light, from slides of 0.05 to 0.45). Each runs three times from each pair of slides, Bold (Calm draws these
 * kinds as a focus pull), on both screens: no frame may be lighter than both slides by more than flash-pixels' 0.1.
 * Each Take waits until both screens have drawn the slide before in their own frames: a renderer stalled for seconds
 * (GA29f's Windows runner, software GPU) drew nothing, then black and the slide from two Takes back, then the slide
 * after, and the red slide before never at all (O7, 17 Dec). The lead's ruling there: only with no graphics chip, a
 * recording frozen over STALL_MS with no frame is not judged (P_EVIDENCE GPU-END-STALL), each kind on each screen must
 * still have one judged, and with a chip nothing changes (flash-gpu-end.ts).
 */
test.use({ screenshot: 'off', trace: 'off', video: 'off' });

const GPU_KINDS: TransitionKind[] = TRANSITION_REWORKS.filter((r) => 'scene' in r).map((r) => r.kind);
const REPEATS = 3;

test('a GPU transition ends with no white frame, on the hall or the stream', async () => {
  test.setTimeout(240_000);
  expect(new Set(GPU_KINDS)).toEqual(new Set(['barn-doors-v', 'zoom-through']));
  const results: Results = {};
  const evidence: FlashEvidence[] = [];
  let chip: Awaited<ReturnType<typeof chipOf>> | undefined;
  try {
    await flashTransitions(GPU_KINDS, results, {
      movements: ['bold'],
      repeats: REPEATS,
      evidence,
      drawnBefore: true,
      before: async (_surfaces, app) => {
        chip = await chipOf(app);
      },
    });
  } finally {
    keep('gpu-end', GPU_KINDS.length, results);
  }
  expect(Object.keys(results)).toHaveLength(GPU_KINDS.length * 2 * REPEATS);
  const { lighter, stalled, unjudged } = judgeGpuEnd(results, GPU_KINDS, chip);
  const isStalled = (run: string, surface: string) =>
    stalled.some((s) => s.run === run && s.surface === surface);
  // P_EVIDENCE GPU-END-STALL (O7): a recording not judged, with its frames as they arrived (ms from its start).
  for (const s of stalled) {
    const e = evidence.find((x) => x.label === s.run && x.surface === s.surface);
    const ms = (t: number) => String(Math.round((t - (e?.since ?? 0)) * 1000));
    const frames = (e?.arrivals ?? [])
      .map((a) => `${ms(a.t)}@${ms(a.arrived)}:${String(Math.round(a.mean * 1000) / 1000)}`)
      .join(' ');
    console.log(
      `P_EVIDENCE_V1 GPU-END-STALL ${s.run} on the ${s.surface}: chip ${String(chip)}, ${String(s.stallMs)} ms with no frame (over ${String(STALL_MS)}), not judged | ${frames}`,
    );
    test.info().annotations.push({
      type: 'GPU-END-STALL',
      description: `${s.run} on the ${s.surface}: ${String(s.stallMs)} ms with no frame, not judged (chip ${String(chip)})`,
    });
  }
  // P_EVIDENCE (reh1): a lighter or unjudged recording's frames as they arrived, with their capture times.
  if (lighter.length > 0 || stalled.length > 0)
    await keepEvidence(
      test.info(),
      evidence,
      (e) =>
        lighter.some((l) => l.startsWith(`${e.label} on the ${e.surface}:`)) || isStalled(e.label, e.surface),
    );
  expect(unjudged).toEqual([]);
  expect(lighter).toEqual([]);
  const judged: Results = Object.fromEntries(
    Object.entries(results).map(([run, bySurface]) => [
      run,
      Object.fromEntries(Object.entries(bySurface).filter(([surface]) => !isStalled(run, surface))),
    ]),
  );
  expect(failuresOf(judged)).toEqual([]);
});
