import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { A_TURN, AT_ONCE, placesFor, rowsAtOnce, rowsDrawn, type RowsDrawn } from './rows-drawn';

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

  it('counts the rows a row holds: a playlist of open presentations draws a screenful of slides, not thirty decks', () => {
    const fiveEach = () => 5;
    const atOnce = placesFor(AT_ONCE, 0, 36, fiveEach);
    expect(atOnce).toBe(6);
    expect(drawnOf(rowsDrawn({ which: 'a', drawn: 0 }, 'a', 36, -1, atOnce), 36)).toBe(6);
    expect(placesFor(A_TURN, 6, 36, fiveEach)).toBe(10);
    // One long deck, then songs: the songs still come so many a turn.
    expect(placesFor(A_TURN, 1, 100, (at) => (at === 0 ? AT_ONCE + 1 : 1))).toBe(1 + A_TURN);
    // What is live further down is there at once all the same.
    expect(drawnOf(rowsDrawn({ which: 'a', drawn: 0 }, 'a', 36, 20, atOnce), 36)).toBe(21);
  });

  it('changes nothing once settled, so the list is not drawn again for it', () => {
    const at = rowsDrawn(opened('a'), 'a', 300, -1);
    expect(rowsDrawn(at, 'a', 300, -1)).toBe(at);
    const all = rowsDrawn({ which: 'a', drawn: 300 }, 'a', 300, -1);
    expect(rowsDrawn(all, 'a', 300, -1)).toBe(all);
  });

  it('draws at once no more of a list’s rows than its window could hold, and all thirty of its tiles', () => {
    // An older laptop's window, a full HD one, and one taller than thirty rows.
    expect([700, 860, 1080, 2160].map((height) => rowsAtOnce(false, height))).toEqual([15, 18, 23, AT_ONCE]);
    expect(rowsAtOnce(true, 700)).toBe(AT_ONCE);
    // Never a hole at the foot: a row is 48 px or more (SlideRow.tsx), and that many fill the whole window.
    const row = readFileSync(join(__dirname, '../playlists/SlideRow.tsx'), 'utf8');
    expect(row).toContain('group flex min-h-12 w-full items-center');
    for (let height = 480; height <= 1440; height += 1)
      expect(rowsAtOnce(false, height) * 48).toBeGreaterThanOrEqual(height);
  });
});
