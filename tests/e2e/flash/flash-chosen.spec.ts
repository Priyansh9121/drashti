import { expect, test } from '@playwright/test';
import { leastTime } from '../../../src/shared/wallpapers/big-moments';
import type { TransitionKind } from '../../../src/shared/slides/model';
import { WORD_MOVES31 } from '../../../src/shared/slides/transition-registry';
import { chosen, failuresOf, flashTransitions, keep, QUICK_PRESSES, type Results } from './flash';

/*
 * The changes that play in the hall since alpha.31 because a volunteer chose them (render/transition/catalogue-motion.ts
 * playsAsChosen31), on the hall and the stream as they are drawn (flash.ts). Once each: at most 3 swings of light in
 * a second over the frame, each quarter and saturated red (the house limit), and at most 6 over each ninth, WCAG
 * 2.3.1's own area and three flashes. Then Next pressed four times in a second between slides that look alike: at most 6
 * anywhere. Crash zoom, Impact cut and Soft flare were held to the Fade by that until 25 Dec, when their light was made
 * soft enough to play. Through the universes is here too: dark space between two bright slides, which
 * only its first press goes through.
 */

test.use({ screenshot: 'off', trace: 'off', video: 'off' });
test.describe.configure({ retries: 0 });

/** Three flashes, as WCAG counts them: each a swing up and a swing down. */
const THREE_FLASHES = 6;
/** The shortest any of them runs: its light moves fastest. */
const SHORTEST = 300;
/** What the hall must say it draws; a slide of these is no kirtan's, so no refrain is held. */
const drawn = (kind: TransitionKind): { kind: TransitionKind; ms: number } => ({
  kind: kind === 'refrain-hold' ? 'focus-pull' : kind,
  ms: leastTime(kind, SHORTEST),
});

/** Every recording over three flashes in a second. */
const overThree = (results: Results): string[] =>
  Object.entries(results).flatMap(([label, by]) =>
    Object.entries(by)
      .filter(([, m]) => Math.max(m.whole, m.red, ...m.quads, ...m.ninths) > THREE_FLASHES)
      .map(
        ([surface, m]) =>
          `${label} on the ${surface}: frame ${String(m.whole)}, quarters ${m.quads.join(' ')}, ninths ${m.ninths.join(' ')}, red ${String(m.red)}`,
      ),
  );

test('each change that plays because it was chosen is within the flash limits, once each', async () => {
  const kinds = chosen<TransitionKind>([...WORD_MOVES31, 'universes'], (k) => k);
  test.setTimeout(120_000 + kinds.length * 8_000);
  const results: Results = {};
  try {
    await flashTransitions(kinds, results, { movements: ['calm'], durationMs: SHORTEST, drawn });
  } finally {
    keep('chosen, once each', kinds.length, results);
  }
  expect(Object.keys(results)).toHaveLength(kinds.length * 2);
  expect([...failuresOf(results), ...overThree(results)]).toEqual([]);
});

test('Next pressed four times in a second: a chosen change flashes no more than three times', async () => {
  const kinds = chosen<TransitionKind>([...WORD_MOVES31, 'universes'], (k) => k);
  test.setTimeout(120_000 + kinds.length * 8_000);
  const results: Results = {};
  try {
    await flashTransitions(kinds, results, {
      movements: ['calm'],
      pairs: [QUICK_PRESSES],
      durationMs: SHORTEST,
      drawn,
    });
  } finally {
    keep('chosen, four quick presses', kinds.length, results);
  }
  expect(Object.keys(results)).toHaveLength(kinds.length);
  expect(overThree(results)).toEqual([]);
});
