import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { toggleSquashFrames30 } from '../motion/console-choice-motion30';
import { TurningChevron } from './TurningChevron';

const drawn = (open: boolean, from: 'right' | 'down') =>
  renderToStaticMarkup(createElement(TurningChevron, { open, from }));

it('a chevron at rest is the picture it replaced, shut or open (src/main/smooth31.test.ts has its motion)', () => {
  // Right turned a quarter is Down's own path (6,9 12,15 18,9), and Down turned half is Up's.
  expect(drawn(false, 'right')).toContain('d="m9 18 6-6-6-6"');
  expect(drawn(false, 'right')).not.toContain('rotate-');
  expect(drawn(true, 'right')).toContain('rotate-90');
  expect(drawn(false, 'down')).toContain('d="m6 9 6 6 6-6"');
  expect(drawn(true, 'down')).toContain('rotate-180');
});

it('a chevron nobody pressed is not set turning', () => {
  const still = createElement(TurningChevron, { open: true, turning: false });
  expect(renderToStaticMarkup(still)).not.toContain('data-turning');
  expect(drawn(true, 'right')).toContain('data-turning');
});

it('a pressed knob travels from the width its press gave it, and lands round', () => {
  const frames = toggleSquashFrames30(1.167, 1);
  expect(frames[0]?.['transform']).toBe('scale(1.167, 1)');
  expect(frames.at(-1)?.['transform']).toBe('scale(1, 1)');
});
