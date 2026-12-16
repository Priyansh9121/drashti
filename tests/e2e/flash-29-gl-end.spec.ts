import { expect, test } from '@playwright/test';
import type { TransitionKind } from '../../src/shared/model';
import { PHASE2_TRANSITIONS } from '../../src/shared/phase2-transition-registry';
import { failuresOf, flashTransitions, keep, type Results } from './flash-29';

/**
 * The WebGL transitions (Ripple, Noise dissolve, Curtain, Page turn, Particles to words, Swirl, Pixels settle) end with
 * no white frame, on the hall or the stream (bh-review, alpha.29's static review). Their layer
 * (render/transition-shader-binding.ts, TransitionShaderEffects.tsx) lets its WebGL context go at its end and as React
 * takes it away, at once; the GPU transitions drawn as volumes (Depth shutters, Nested frame passage) did so too, and
 * the next frame on screen was white over the whole slide (sc-orn12's flash sweep), so theirs now goes 250 ms after the
 * layer leaves (render/gpu-release.ts; flash-29-gpu-end.spec.ts holds them to it). flash-29-gpu-end covers those two
 * only; this holds the seven shader kinds to the same bar: Bold (Calm draws them as the Fade), each run's GPU layer
 * shown (its canvas painted, so the WebGL path itself is judged, never only its Fade), and no frame lighter than both
 * slides by more than flash-pixels' 0.1. Asked 1 s (each kind's own length is 0.9-1.3 s): its two pictures are
 * captured before it draws, so a shortest 300 ms run could end before it painted.
 */
test.use({ screenshot: 'off', trace: 'off', video: 'off' });

const GL_KINDS: TransitionKind[] = PHASE2_TRANSITIONS.filter((t) => 'shader' in t).map((t) => t.kind);
const REPEATS = 2;
const ASKED_MS = 1000;

test('a WebGL transition ends with no white frame, on the hall or the stream', async () => {
  test.setTimeout(120_000 + GL_KINDS.length * 2 * REPEATS * 12_000);
  expect(new Set(GL_KINDS)).toEqual(
    new Set(['gl-ripple', 'gl-noise', 'gl-curtain', 'gl-page', 'gl-particles', 'gl-swirl', 'gl-pixel']),
  );
  const results: Results = {};
  try {
    await flashTransitions(GL_KINDS, results, {
      movements: ['bold'],
      repeats: REPEATS,
      durationMs: ASKED_MS,
      // Bold draws each as itself, for the length asked (catalogue-motion.ts drawnSlideTransition): never the Fade.
      drawn: (kind) => ({ kind, ms: ASKED_MS }),
      shown: 'canvas[data-transition-shader]',
    });
  } finally {
    keep('gl-end', GL_KINDS.length, results);
  }
  expect(Object.keys(results)).toHaveLength(GL_KINDS.length * 2 * REPEATS);
  const lighter: string[] = [];
  for (const [run, bySurface] of Object.entries(results))
    for (const [surface, m] of Object.entries(bySurface)) {
      // P_EVIDENCE_V1: each recording's light, first, last and highest (a white end frame is a high over both).
      console.log(
        `P_EVIDENCE_V1 gl-end ${run} on the ${surface}: start ${String(m.start)} end ${String(m.end)} high ${String(m.high)} low ${String(m.low)}, ${String(m.frames)} frames, ${String(m.perSecond)}/s, longest gap ${String(m.gapMs)} ms`,
      );
      if (m.high > Math.max(m.start, m.end) + 0.1)
        lighter.push(
          `${run} on the ${surface}: a frame of ${String(m.high)}, from ${String(m.start)} to ${String(m.end)}`,
        );
    }
  expect(lighter).toEqual([]);
  expect(failuresOf(results)).toEqual([]);
});
