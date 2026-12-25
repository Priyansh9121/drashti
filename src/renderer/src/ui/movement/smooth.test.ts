import { expect, it } from 'vitest';
import { toggleSquashFrames30 } from '../../motion/console/console-choice-motion';

it('a pressed knob travels from the width its press gave it, and lands round', () => {
  const frames = toggleSquashFrames30(1.167, 1);
  expect(frames[0]?.['transform']).toBe('scale(1.167, 1)');
  expect(frames.at(-1)?.['transform']).toBe('scale(1, 1)');
});
