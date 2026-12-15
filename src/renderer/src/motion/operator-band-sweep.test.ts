import { describe, expect, it } from 'vitest';
import { bandSweepLook, sweepOncePerChange } from './operator-band-sweep';

/*
 * D-02 starts once for one Layout change (sc-opmo's finding 6: it started at 0, 3 and 122 ms in Bold, twice in Calm).
 * The writes one change makes, as the binding hears them: the preload's draw on <html> (data-arrangement, and in Lively
 * data-band-sweep's next turn, in one batch), the grid's own data-arrangement a commit later, and later draws that
 * change nothing on <html>. Each write is `drawn` with <html>'s look then, and a sweep follows it when the pointer
 * caused it (`sweeps`), over the blocks shown then.
 */
const html = (arrangement: string, appearance: string, bandSweep?: string) => ({
  arrangement,
  appearance,
  base: 'dark',
  windowLook: 'depth',
  ...(bandSweep ? { bandSweep } : {}),
});
type Look = ReturnType<typeof html>;
interface Write {
  look: Look;
  sweeps?: boolean;
  shown?: object[];
}

/** Each block's starts over a run of writes, from `first` (the look when the binding began). */
function starts(first: Look, writes: Write[], blocks: object[]): number[] {
  const gate = sweepOncePerChange<object>(bandSweepLook(first));
  const counts = new Map(blocks.map((block) => [block, 0]));
  for (const { look, sweeps = true, shown = blocks } of writes) {
    gate.drawn(bandSweepLook(look));
    if (!sweeps) {
      gate.passed();
      continue;
    }
    for (const block of shown)
      if (gate.due(block)) {
        gate.swept(block);
        counts.set(block, (counts.get(block) ?? 0) + 1);
      }
  }
  return blocks.map((block) => counts.get(block) ?? 0);
}

describe('D-02’s sweep, once for each change of look', () => {
  const night = html('night', 'black', 'b');
  const banded = html('console', 'own-band', 'a');

  it('starts once in Bold for the preload’s two writes, the grid’s and a draw that changes nothing', () => {
    expect(
      starts(night, [{ look: banded }, { look: banded }, { look: banded }, { look: banded }], [{}]),
    ).toEqual([1]);
  });

  it('starts each of Calm’s three blocks once, where the preload turns no sweep', () => {
    const calm = html('console', 'own-band');
    expect(starts(html('night', 'black'), [{ look: calm }, { look: calm }], [{}, {}, {}])).toEqual([1, 1, 1]);
  });

  it('starts again as the operator comes back to the band’s Layout by one that shows no band (the probe’s trials)', () => {
    const back = { look: html('console', 'own-band', 'a') };
    const away = { look: html('night', 'black', 'b'), shown: [] };
    expect(starts(night, [back, back, away, away, back, back, away, back, back], [{}])).toEqual([3]);
  });

  it('starts again after a change the keyboard made, which swept nothing', () => {
    expect(
      starts(banded, [{ look: night, sweeps: false }, { look: banded }, { look: banded }], [{}]),
    ).toEqual([1]);
  });

  it('starts nothing later for a change made where no sweep may start (the keyboard, Off or Reduced)', () => {
    expect(
      starts(night, [{ look: banded, sweeps: false }, { look: banded }, { look: banded }], [{}]),
    ).toEqual([0]);
    expect(
      starts(
        night,
        [{ look: banded, sweeps: false }, { look: banded }, { look: night }, { look: banded }],
        [{}],
      ),
    ).toEqual([2]);
  });

  it('starts for every kind of change: another Layout, appearance, base, window look or sweep turn', () => {
    const a = html('wide', 'own-band', 'a');
    const looks = [
      html('narrow', 'own-band', 'a'),
      a,
      html('wide', 'set-1', 'a'),
      { ...a, base: 'light' },
      { ...a, windowLook: 'flat' },
      html('wide', 'own-band', 'b'),
    ];
    expect(
      starts(
        a,
        looks.map((look) => ({ look })),
        [{}],
      ),
    ).toEqual([looks.length]);
  });

  it('starts nothing for draws that change nothing, and a block the change had not reached as it comes', () => {
    expect(starts(banded, [{ look: banded }, { look: banded }], [{}])).toEqual([0]);
    const [first, later] = [{}, {}];
    expect(
      starts(
        night,
        [
          { look: banded, shown: [first] },
          { look: banded, shown: [first, later] },
        ],
        [first, later],
      ),
    ).toEqual([1, 1]);
  });

  it('keeps every part of the look apart, and a missing one as empty', () => {
    expect(
      bandSweepLook({ arrangement: 'a', appearance: 'b', base: 'c', windowLook: 'd', bandSweep: 'e' }),
    ).toBe('a|b|c|d|e');
    expect(bandSweepLook({ arrangement: 'a|b' })).not.toBe(
      bandSweepLook({ arrangement: 'a', appearance: 'b' }),
    );
    expect(bandSweepLook({})).toBe('||||');
  });
});
