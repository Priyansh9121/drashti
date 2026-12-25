import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { passingHeight } from '../../live/LiveColumn';
import { wantedWhole } from '../../notices/notice-place';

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

  it('counts a passing notice over the cards, never more than the place’s box', () => {
    expect(passingHeight(place(148, 148, 220, 140))).toBe(80);
    expect(passingHeight(place(120, 120, 400, 140))).toBe(120);
  });
});

/**
 * What the notices' place wants whole (alpha.28.1): the newest notice (or import's line) and the status cards, which
 * stand after it at the place's end, the end kept in sight. Until then the cards were not counted, and a long notice
 * (a backup's folder) scrolled the backup warning's OK out of sight at 1024 × 645 (scheduled-backups :210). A stand-in
 * for the place: its first child's padding, its newest notice's box and its status cards' box.
 */
const area = (notice: number | null, cards: number | null, padding = 4): HTMLElement => {
  const first = { padding };
  return {
    firstElementChild: first,
    querySelectorAll: () => (notice === null ? [] : [{ offsetHeight: notice }]),
    querySelector: (selector: string) =>
      selector === '[data-testid="status-cards"]' && cards !== null ? { offsetHeight: cards } : null,
  } as unknown as HTMLElement;
};

describe('wantedWhole (the notices’ place, the newest notice and the status cards)', () => {
  const style = globalThis.getComputedStyle as typeof getComputedStyle | undefined;
  beforeEach(() => {
    globalThis.getComputedStyle = ((el: { padding: number }) =>
      ({
        paddingTop: `${String(el.padding)}px`,
        paddingBottom: `${String(el.padding)}px`,
      }) as unknown as CSSStyleDeclaration) as unknown as typeof getComputedStyle;
  });
  afterEach(() => {
    if (style) globalThis.getComputedStyle = style;
    else Reflect.deleteProperty(globalThis, 'getComputedStyle');
  });

  it('wants nothing with no notice and no card', () => {
    expect(wantedWhole(area(null, null))).toBe(0);
    expect(wantedWhole(area(null, 0))).toBe(0);
  });

  it('wants the newest notice whole with the place’s own room, as before, with no card', () => {
    expect(wantedWhole(area(160, null))).toBe(168);
  });

  it('wants the status cards whole after it, and the cards alone where no notice is up', () => {
    expect(wantedWhole(area(160, 32))).toBe(200);
    expect(wantedWhole(area(null, 32))).toBe(40);
  });
});
