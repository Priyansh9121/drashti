import { expect, it } from 'vitest';
import { paintDeckColour } from './deck-target-paint';

/*
 * alpha.28, exact motion: the colour of a moving shape's words (p:animClr on style.color, the owner's Pulse: 13 in
 * deck13), drawn on each run of its words as the engine's frame says (shared/decks/deck-motion.ts, deckColourMix).
 */

it('mixes each run of a moving shape’s words toward the frame’s colour from the colour it is drawn in, and gives each its own back after', () => {
  const runs = [{ style: { color: '' } }, { style: { color: '#ff0000' } }];
  const drawnIn = new Map<object, string>([
    [runs[0] ?? {}, 'rgb(255, 255, 255)'],
    [runs[1] ?? {}, 'rgb(255, 0, 0)'],
  ]);
  const read: object[] = [];
  const drawn = (run: object) => {
    read.push(run);
    return drawnIn.get(run) ?? '';
  };
  paintDeckColour(runs, { to: 'FFE3B0', share: 0.5 }, drawn);
  expect(runs.map((run) => run.style.color)).toEqual(['rgb(255 241 215.5)', 'rgb(255 113.5 88)']);
  paintDeckColour(runs, { to: 'FFE3B0', share: 1 }, drawn);
  expect(runs.map((run) => run.style.color)).toEqual(['rgb(255 227 176)', 'rgb(255 227 176)']);
  // Each run's drawn colour is read once, before anything was written over it.
  expect(read).toEqual(runs);
  paintDeckColour(runs, null, drawn);
  expect(runs.map((run) => run.style.color)).toEqual(['', '#ff0000']);
  // With no colour and runs never coloured, nothing is read or written.
  const untouched = [{ style: { color: 'blue' } }];
  paintDeckColour(untouched, null, drawn);
  expect(untouched[0]?.style.color).toBe('blue');
  expect(read).toHaveLength(2);
});
