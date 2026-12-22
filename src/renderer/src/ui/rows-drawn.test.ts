import { describe, expect, it } from 'vitest';
import { A_TURN, AT_ONCE, rowsDrawn, type RowsDrawn } from './rows-drawn';

/*
 * alpha.31: a long list draws more than a screenful at once and the rest a few rows a turn (useRowsDrawn). Placeholder
 * list names.
 */

const opened = (which: string): RowsDrawn => ({ which, drawn: AT_ONCE });
const drawnOf = (at: RowsDrawn, count: number) => Math.min(at.drawn, count);

describe('how many of a long list’s rows are drawn', () => {
  it('draws a short list whole, and a long one a screenful, then a few more each turn until all are', () => {
    expect(drawnOf(rowsDrawn(opened('a'), 'a', 10, -1), 10)).toBe(10);
    let at = rowsDrawn(opened('a'), 'a', 300, -1);
    const seen = [drawnOf(at, 300)];
    while (at.drawn < 300) {
      at = rowsDrawn({ which: 'a', drawn: at.drawn + A_TURN }, 'a', 300, -1);
      seen.push(drawnOf(at, 300));
    }
    expect(seen.slice(0, 3)).toEqual([30, 50, 70]);
    expect(seen.at(-1)).toBe(300);
  });

  it('draws a row put into a list all drawn in the same draw, however long the list was', () => {
    for (const count of [30, 31, 200]) {
      const all = rowsDrawn({ which: 'a', drawn: count }, 'a', count, -1);
      expect(drawnOf(rowsDrawn(all, 'a', count + 1, -1), count + 1)).toBe(count + 1);
    }
  });

  it('draws up to a row that has to be there now, and never takes a drawn row away', () => {
    const live = rowsDrawn(opened('a'), 'a', 300, 149);
    expect(drawnOf(live, 300)).toBe(150);
    expect(drawnOf(rowsDrawn(live, 'a', 300, -1), 300)).toBe(150);
  });

  it('starts again for another list, and draws in turns one whose rows come after it opened', () => {
    const all = rowsDrawn({ which: 'a', drawn: 300 }, 'a', 300, -1);
    expect(drawnOf(rowsDrawn(all, 'b', 300, -1), 300)).toBe(AT_ONCE);
    const waiting = rowsDrawn(opened('a'), 'a', 0, -1);
    expect(drawnOf(rowsDrawn(waiting, 'a', 300, -1), 300)).toBe(AT_ONCE);
  });

  it('changes nothing once settled, so the list is not drawn again for it', () => {
    const at = rowsDrawn(opened('a'), 'a', 300, -1);
    expect(rowsDrawn(at, 'a', 300, -1)).toBe(at);
    const all = rowsDrawn({ which: 'a', drawn: 300 }, 'a', 300, -1);
    expect(rowsDrawn(all, 'a', 300, -1)).toBe(all);
  });
});
