import { expect, test } from '@playwright/test';
import type { TransitionKind } from '../../src/shared/model';
import { PHASE2_TRANSITIONS } from '../../src/shared/phase2-transition-registry';
import { HELD_FADES31, WORD_MOVES31 } from '../../src/shared/transition-registry';
import { chosen, failuresOf, flashTransitions, keep, QUICK_PRESSES, type Results } from './flash-29';

/*
 * The changes that play in the hall since alpha.31 because a volunteer chose them (render/catalogue-motion.ts
 * playsAsChosen31), on the hall and the stream as they are drawn (flash-29.ts). Once each: at most 3 swings of light in
 * a second over the frame, each quarter and saturated red (the house limit), and at most 6 over each ninth, WCAG
 * 2.3.1's own area and three flashes. Then Next pressed four times in a second between slides that look alike, which is
 * what holds Crash zoom, Impact cut and Soft flare to the Fade: at most 6 anywhere.
 *
 * FLASH_CHOSEN_MOVEMENT=bold reads a build from before the rule: its Bold screens draw each of these as a Calm screen
 * draws a chosen one (chosen-plays31.test.ts), and the three held ones as themselves, which are then only reported.
 * FLASH_CHOSEN_CHIP=1, on a computer with a real graphics chip, holds the nine it draws to being drawn, not their Fade.
 */

test.use({ screenshot: 'off', trace: 'off', video: 'off' });
test.describe.configure({ retries: 0 });

const MOVEMENT = process.env['FLASH_CHOSEN_MOVEMENT'] === 'bold' ? 'bold' : 'calm';
/** Three flashes, as WCAG counts them: each a swing up and a swing down. */
const THREE_FLASHES = 6;
/** Drawn by the graphics chip: a run of 300 ms could end before its pictures were captured (flash-29-gl-end.spec.ts). */
const CHIP = new Set<string>(
  PHASE2_TRANSITIONS.filter((t) => 'shader' in t || 'scene' in t).map((t) => t.kind),
);
const lengthOf = (kind: TransitionKind) => (CHIP.has(kind) ? 1000 : 300);
/** What the hall must say it draws; a slide of these is no kirtan's, so no refrain is held. */
const drawn = (kind: TransitionKind): { kind: TransitionKind; ms: number } | null => {
  if (MOVEMENT === 'calm' && HELD_FADES31.includes(kind)) return { kind: 'dissolve', ms: 500 };
  if (CHIP.has(kind) && process.env['FLASH_CHOSEN_CHIP'] !== '1') return null;
  return { kind: kind === 'refrain-hold' ? 'focus-pull' : kind, ms: lengthOf(kind) };
};

const overThree = (results: Results, only: (kind: string) => boolean = () => true): string[] =>
  Object.entries(results).flatMap(([label, by]) =>
    Object.entries(by)
      .filter(([, m]) => Math.max(m.whole, m.red, ...m.quads, ...m.ninths) > THREE_FLASHES)
      .filter(() => only(label.replace(/^\w+ /u, '').replace(/,.*$/u, '')))
      .map(
        ([surface, m]) =>
          `${label} on the ${surface}: frame ${String(m.whole)}, quarters ${m.quads.join(' ')}, ninths ${m.ninths.join(' ')}, red ${String(m.red)}`,
      ),
  );

test('each change that plays because it was chosen is within the flash limits, once each', async () => {
  const kinds = chosen(WORD_MOVES31, (k) => k);
  test.setTimeout(120_000 + kinds.length * 8_000);
  const results: Results = {};
  try {
    await flashTransitions(kinds, results, { movements: [MOVEMENT], durationMs: lengthOf, drawn });
  } finally {
    keep('chosen, once each', kinds.length, results);
  }
  expect(Object.keys(results)).toHaveLength(kinds.length * 2);
  expect([...failuresOf(results), ...overThree(results)]).toEqual([]);
});

test('Next pressed four times in a second: a chosen change flashes no more than three times', async () => {
  const kinds = chosen([...WORD_MOVES31, ...HELD_FADES31], (k) => k);
  test.setTimeout(120_000 + kinds.length * 8_000);
  const results: Results = {};
  try {
    await flashTransitions(kinds, results, {
      movements: [MOVEMENT],
      pairs: [QUICK_PRESSES],
      durationMs: lengthOf,
      drawn,
    });
  } finally {
    keep('chosen, four quick presses', kinds.length, results);
  }
  expect(Object.keys(results)).toHaveLength(kinds.length);
  // On a build from before the rule, the three held ones play as themselves: what they do is said, not judged.
  const held = overThree(results, (kind) => (HELD_FADES31 as readonly string[]).includes(kind));
  if (MOVEMENT === 'bold') console.log(`FLASH-CHOSEN31 held: ${JSON.stringify(held)}`);
  const judged =
    MOVEMENT === 'calm' ? () => true : (kind: string) => !(HELD_FADES31 as readonly string[]).includes(kind);
  expect(overThree(results, judged)).toEqual([]);
});
