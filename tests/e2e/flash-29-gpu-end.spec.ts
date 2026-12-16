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

/**
 * The Max transitions drawn as real volumes on the GPU (Depth shutters, Nested frame passage) end with no white frame.
 * When one ended, its layer left the page and its GPU context was let go at once; the next frame on screen was white
 * over the whole slide, the words' places cut out, on the hall or the stream (sc-orn12's flash sweep: up to 0.94 of
 * full light, from slides of 0.05 to 0.45). Each runs three times from each pair of slides, Bold (Calm draws these
 * kinds as a focus pull), on both screens: no frame may be lighter than both slides by more than flash-pixels' 0.1.
 */
test.use({ screenshot: 'off', trace: 'off', video: 'off' });

const GPU_KINDS: TransitionKind[] = TRANSITION_REWORKS.filter((r) => 'scene' in r).map((r) => r.kind);
const REPEATS = 3;

test('a GPU transition ends with no white frame, on the hall or the stream', async () => {
  test.setTimeout(240_000);
  expect(new Set(GPU_KINDS)).toEqual(new Set(['barn-doors-v', 'zoom-through']));
  const results: Results = {};
  const evidence: FlashEvidence[] = [];
  try {
    await flashTransitions(GPU_KINDS, results, { movements: ['bold'], repeats: REPEATS, evidence });
  } finally {
    keep('gpu-end', GPU_KINDS.length, results);
  }
  expect(Object.keys(results)).toHaveLength(GPU_KINDS.length * 2 * REPEATS);
  const lighter: string[] = [];
  for (const [run, bySurface] of Object.entries(results))
    for (const [surface, m] of Object.entries(bySurface))
      if (m.high > Math.max(m.start, m.end) + 0.1)
        lighter.push(
          `${run} on the ${surface}: a frame of ${String(m.high)}, from ${String(m.start)} to ${String(m.end)}`,
        );
  // P_EVIDENCE (reh1): a lighter recording's frames as they arrived, with their capture times; nothing when none is.
  if (lighter.length > 0)
    await keepEvidence(test.info(), evidence, (e) =>
      lighter.some((l) => l.startsWith(`${e.label} on the ${e.surface}:`)),
    );
  expect(lighter).toEqual([]);
  expect(failuresOf(results)).toEqual([]);
});
