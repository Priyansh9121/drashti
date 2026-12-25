import { describe, expect, it } from 'vitest';
import { TIMER_SHOWS } from '../../../../shared/messages-and-timers/timer-look';
import { SHOWS } from './shows';

/*
 * No animated timer ships with another's picture (alpha.31): while the children's were being drawn, another show stood
 * for each of them, and the gallery, the hall and every other test took it for the real one. What its files are made of
 * is read in tests/rules/look/lists-and-live/timer-pictures.test.ts.
 */
describe('the pictures of the animated timers', () => {
  it.each(TIMER_SHOWS)('%s is drawn by its own, never by another show', (show) => {
    const same = TIMER_SHOWS.filter((other) => other !== show && SHOWS[other] === SHOWS[show]);
    expect(same, `${show} draws the picture of another show: it must not ship so`).toEqual([]);
  });
});
