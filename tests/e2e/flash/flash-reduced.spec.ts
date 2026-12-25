import { expect, test } from '@playwright/test';
import { drawnSlideTransition } from '../../../src/renderer/src/render/transition/catalogue-motion';
import type { Movement } from '../../../src/shared/controls/looks';
import { TRANSITION_KINDS, type TransitionKind } from '../../../src/shared/slides/model';
import { chosen, failuresOf, flashLowerThirds, flashTransitions, keep, type Results } from './flash';
import { lowerThirdsOfEachKind } from './flash-picks';

/*
 * The flash check (flash.ts: at most 3 swings of light a second, over the frame and each quarter, and of
 * saturated red) with the computer set to reduce motion: every recorded page asks for it (flash.ts ScreenSetup).
 *
 * Transitions: on the hall, alpha.29's policy draws every kind as a Fade (catalogue-motion.ts, drawnSlideTransition):
 * the kinds fall into a few drawings, each a kind and a length. Each drawing is recorded (the first kind of it, from
 * both pairs of slides, Calm and Bold) on the hall and the stream, and the hall must say it drew it.
 * Lower thirds: the screens draw them as ever (only the Studio's preview holds still); one of each kind and tier.
 */

test.use({ screenshot: 'off', trace: 'off', video: 'off' });

const drawnReduced = (kind: TransitionKind, movement: Movement) =>
  drawnSlideTransition({
    fading: true,
    requested: kind,
    requestedMs: 100,
    native: false,
    kirtan: false,
    policy: {
      movement,
      prefersReducedMotion: true,
      sharedRefrain: false,
      gpuAvailable: true,
      failedKinds: [],
    },
  });

test('flash safety, alpha.29, Reduced: each transition as the hall draws it (one of each drawing), Calm and Bold, at most 3 swings a second on the hall and the stream', async () => {
  const all = TRANSITION_KINDS.filter((k) => k !== 'cut');
  // The kinds that draw alike at both movements: one of each.
  const drawing = (k: TransitionKind) =>
    (['calm', 'bold'] as const).map((m) => JSON.stringify(drawnReduced(k, m))).join(' ');
  const ofEach: TransitionKind[] = [];
  const seen = new Set<string>();
  for (const k of all)
    if (!seen.has(drawing(k))) {
      seen.add(drawing(k));
      ofEach.push(k);
    }
  const kinds = chosen(ofEach, (k) => k);
  console.log(
    `flash-29 reduced: ${String(all.length)} kinds draw in ${String(kinds.length)} ways, one of each recorded: ${kinds
      .map((k) => {
        const d = drawnReduced(k, 'bold');
        return `${k} (drawn as ${d.kind}, ${String(d.ms)} ms)`;
      })
      .join(', ')}`,
  );
  test.setTimeout(120_000 + kinds.length * 16_000);
  const results: Results = {};
  try {
    await flashTransitions(kinds, results, { setup: { reduced: true }, drawn: drawnReduced });
  } finally {
    keep('reduced transitions', kinds.length, results);
  }
  expect(Object.keys(results), 'transitions recorded').toHaveLength(kinds.length * 4);
  expect(failuresOf(results)).toEqual([]);
});

test('flash safety, alpha.29, Reduced: a lower third of each kind and tier, Bold, at most 3 swings a second on the hall and the stream', async () => {
  const items = chosen(lowerThirdsOfEachKind(), (i) => i.id);
  test.setTimeout(120_000 + items.length * 15_000);
  const results: Results = {};
  try {
    await flashLowerThirds(items, results, { setup: { reduced: true } });
  } finally {
    keep('reduced lower thirds', items.length, results);
  }
  expect(Object.keys(results), 'lower thirds recorded').toHaveLength(items.length);
  expect(failuresOf(results)).toEqual([]);
});
