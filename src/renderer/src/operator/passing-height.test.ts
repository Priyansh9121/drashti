import { describe, expect, it } from 'vitest';
import { passingHeight } from './LiveColumn';

/**
 * The notices' place as the LIVE block is judged with it (alpha.28.1): the passing notices' room, never the status
 * cards' (the status bar's until then), so nothing in the block moves as the cards come and go (status-bar-review
 * MUST-1). A stand-in for the place: its box, what it holds in all, and its status cards' box.
 */
const place = (box: number, exactBox: number, holds: number, cards: number | null): HTMLElement =>
  ({
    offsetHeight: box,
    scrollHeight: holds,
    getBoundingClientRect: () => ({ height: exactBox }),
    querySelector: (selector: string) =>
      selector === '[data-testid="status-cards"]' && cards !== null ? { offsetHeight: cards } : null,
  }) as unknown as HTMLElement;

describe('passingHeight (the notices’ place, judged without the status cards)', () => {
  it('is the place’s own height with no card in sight, in whole pixels or exactly', () => {
    expect(passingHeight(place(8, 8.25, 8, 0))).toBe(8);
    expect(passingHeight(place(8, 8.25, 8, 0), true)).toBe(8.25);
    expect(passingHeight(place(8, 8.25, 8, null))).toBe(8);
  });

  it('leaves the status cards out: five cards and no notice weigh only the place’s own spacing', () => {
    expect(passingHeight(place(148, 148, 148, 140))).toBe(8);
  });

  it('counts a passing notice under the cards, never more than the place’s box', () => {
    expect(passingHeight(place(148, 148, 220, 140))).toBe(80);
    expect(passingHeight(place(120, 120, 400, 140))).toBe(120);
  });
});
