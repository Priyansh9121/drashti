import { describe, expect, it } from 'vitest';
import { rowClass } from '../ui/lists/ListRow';
import { trackRowClass } from './track-row';

/*
 * An audio playlist's track rows in Windows' contrast themes (forced colours, F2 of the forced-colours audit). Every
 * other list's rows name their state through ListRow.tsx's rowClass (list-row-selected, list-row-marked,
 * list-row-drop), and list-row-forced-colors.css frames a row in one of those states. The track rows drew theirs in
 * the appearance's colours alone, so in a contrast theme a marked track looked like every other track. That rowClass
 * names a marked row list-row-marked, and that the sheet frames it in forced colours alone, is pinned by
 * tests/rules/look/colours-and-movement/forced-colors.test.ts (F2); here, that a marked track is named the same.
 */
// alpha.28 UI pass (ui29 audit TL5): every track is a d-row (P0's pointed-at fill and rail) easing its colours, and one
// at rest lights its edge under the pointer (REST's hover).
const BASE = 'd-row flex items-center gap-1 rounded-md border px-1.5 py-1 transition-colors';
const REST = 'border-line bg-panel-2 hover:border-field';
const states = (className: string) => className.split(' ').filter((name) => name.startsWith('list-row-'));
const look = (className: string) =>
  className
    .split(' ')
    .filter((name) => !name.startsWith('list-row-'))
    .join(' ');

describe('an audio playlist’s track rows name their state as every list’s rows do (forced colours, F2)', () => {
  it('names a marked track as rowClass names a marked row', () => {
    expect(states(rowClass({ marked: true }))).toEqual(['list-row-marked']);
    expect(states(trackRowClass({ found: false, marked: true }))).toEqual(states(rowClass({ marked: true })));
  });

  it('keeps a marked track’s state while the find box is on it, as the open playlist keeps its rows’', () => {
    expect(states(trackRowClass({ found: true, marked: true }))).toEqual(['list-row-marked']);
  });

  it('names no state for a track that is not marked, whether the find box is on it or not', () => {
    expect(states(trackRowClass({ found: false, marked: false }))).toEqual([]);
    expect(states(trackRowClass({ found: true, marked: false }))).toEqual([]);
  });

  it('looks as it did outside forced colours: the same edges and grounds', () => {
    expect(look(trackRowClass({ found: false, marked: false }))).toBe(`${BASE} ${REST}`);
    expect(look(trackRowClass({ found: false, marked: true }))).toBe(`${BASE} border-second/70 bg-panel-3`);
    // The find box's edge, important (below): nothing else here colours a found track's edge, so it looks the same.
    expect(look(trackRowClass({ found: true, marked: false }))).toBe(`${BASE} border-accent! bg-panel-2`);
    expect(look(trackRowClass({ found: true, marked: true }))).toBe(`${BASE} border-accent! bg-panel-2`);
  });

  it('keeps the find box’s edge round a marked track’s frame in forced colours, as the open playlist does', () => {
    // OpenPlaylist.tsx gives the row the find box is on `border-accent!`: important, so it wins over the sheet's edge
    // colour for a marked row (unlayered, not important). The track's was plain, so a marked track the find box was on
    // showed the frame alone (gate2-triage's N2).
    const edges = (className: string) => className.split(' ').filter((name) => name.startsWith('border-'));
    expect(edges(trackRowClass({ found: true, marked: true }))).toEqual(['border-accent!']);
    expect(edges(trackRowClass({ found: true, marked: false }))).toEqual(['border-accent!']);
  });
});
