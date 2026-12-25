import { beforeEach, describe, expect, it, vi } from 'vitest';
import { consoleFlipRows30 } from '../console/console-row-flip';
import { inset31 } from '../showpieces/cut';
import { closeUp31, DUST_MS31, letsGo31 } from '../showpieces/dust';
import { slideFrames31, slides31, type SlidingRow31 } from './slide-beside';

/*
 * The owner's walk of 23 Dec 2026: as a presentation went to dust, two rows under it were drawn through each other for a
 * third of a second. When the first row goes the library chooses the one after it, which then has "Add to playlist" under
 * it, 36 px more, and began at its old place, over the row below. Here rows slide as the browser would draw them, and
 * each stays beside the next.
 */
vi.mock('../console/console-pointer-bindings', () => ({
  consolePointerStarts30: () => true,
  consolePointerEnabled30: () => true,
}));

const ROW = 48;
const LINE = 36;
const WIDE = 300;
/** Where a row is drawn at `at` (0 to 1) of its slide: its head, and its foot as far as it is shown. */
function drawn(row: SlidingRow31, frames: readonly Keyframe[], at: number) {
  const [from = 0, to = 0] = frames.map((f) =>
    Number(/ (-?[\d.]+)px$/u.exec(String(f['translate']))?.[1] ?? 0),
  );
  // As it is painted: a share of the row. In px it would be painted at half on a 2x screen, so no px is taken for it.
  const [cut = 0, end = 0] = frames.map(
    (f) => (row.height * Number(/ ([\d.]+)% \S+%\)$/u.exec(String(f['clipPath'] ?? ''))?.[1] ?? 0)) / 100,
  );
  const head = row.top + from + (to - from) * at;
  return { head, foot: head + row.height - (cut + (end - cut) * at) };
}
/** The most any row covers of the next one, over the whole slide. */
function covered(rows: readonly { row: SlidingRow31; frames: readonly Keyframe[] }[]): number {
  let most = 0;
  for (let at = 0; at <= 1; at += 0.02)
    rows.forEach(({ row, frames }, i) => {
      const next = rows[i + 1];
      if (next) most = Math.max(most, drawn(row, frames, at).foot - drawn(next.row, next.frames, at).head);
    });
  return most;
}
const slid = (rows: readonly SlidingRow31[]) =>
  slides31(rows).map((row) => ({
    row,
    frames: slideFrames31({ ...row, box: { width: WIDE, height: row.height } }),
  }));

/** The first of six went, chosen and so taller; the library chooses its new first. Their old places, and their new. */
const closing: SlidingRow31[] = [
  { start: ROW + LINE, top: 0, height: ROW + LINE },
  { start: 2 * ROW + LINE, top: ROW + LINE, height: ROW },
  { start: 3 * ROW + LINE, top: 2 * ROW + LINE, height: ROW },
  { start: 4 * ROW + LINE, top: 3 * ROW + LINE, height: ROW },
  { start: 5 * ROW + LINE, top: 4 * ROW + LINE, height: ROW },
];

it('a row that has grown opens its new line as the row under it leaves it room: none covers the next', () => {
  expect(covered(slid(closing))).toBeLessThan(0.01);
  expect(slides31(closing).map((row) => row.foot)).toEqual([LINE, 0, 0, 0, 0]);
  // All of them only slide up, and at the end nothing of the grown row is hidden.
  for (const { by } of slides31(closing)) expect(by).toBeGreaterThanOrEqual(0);
  const box = { width: WIDE, height: ROW + LINE };
  expect(slideFrames31({ by: ROW + LINE, foot: LINE, box })[1]).toEqual({
    translate: 'none',
    clipPath: inset31(box, [-12, -12, 0, -12]),
  });
});

it('nor when another goes while they still slide: each goes on from where it is drawn', () => {
  const at = 0.4;
  const from = slid(closing).map(({ row, frames }) => drawn(row, frames, at).head);
  // The third of the five that were left goes too: the chosen one keeps its line, a part of it still to open.
  const again = [0, 1, 3, 4].map((was, i) => ({
    start: from[was] ?? 0,
    top: i * ROW + (i > 0 ? LINE : 0),
    height: i === 0 ? ROW + LINE : ROW,
  }));
  expect(covered(slid(again))).toBeLessThan(0.01);
});

it('cuts nothing of rows of any height that only close up, of rows that make room, or of rows that change places', () => {
  const feet = (rows: SlidingRow31[]) => slides31(rows).map((row) => row.foot);
  expect(
    feet([
      { start: 90, top: 40, height: 30 },
      { start: 120, top: 70, height: 200 },
      { start: 320, top: 270, height: 40 },
    ]),
  ).toEqual([0, 0, 0]);
  expect(
    feet([
      { start: 0, top: ROW, height: ROW },
      { start: ROW, top: 2 * ROW, height: ROW },
    ]),
  ).toEqual([0, 0]);
  // The first dragged to the end: it passes the others, as it always did.
  expect(
    feet([
      { start: ROW, top: 0, height: ROW },
      { start: 2 * ROW, top: ROW, height: ROW },
      { start: 0, top: 2 * ROW, height: ROW },
    ]),
  ).toEqual([0, 0, 0]);
});

/**
 * The third of six went, chosen and so taller, and the library's first is chosen: it stays where it is and has the line,
 * and the second makes room for it, downwards.
 */
const further: SlidingRow31[] = [
  { start: 0, top: 0, height: ROW + LINE },
  { start: ROW, top: ROW + LINE, height: ROW },
  { start: 3 * ROW + LINE, top: 2 * ROW + LINE, height: ROW },
  { start: 4 * ROW + LINE, top: 3 * ROW + LINE, height: ROW },
];

it('the strip between two rows stays bare while they wait: nothing of the new line looks out at the cut', () => {
  const GAP = 4;
  const rows = slides31(closing.map((row) => ({ ...row, gap: GAP })));
  expect(rows.map((row) => row.foot)).toEqual([LINE + GAP, 0, 0, 0, 0]);
  const [first, next] = rows.map((row) => ({
    row,
    frames: slideFrames31({ ...row, box: { width: WIDE, height: row.height } }),
  }));
  if (!first || !next) throw new Error('no rows');
  // Its own plate ends where its line begins, a strip above the row under it.
  expect(drawn(next.row, next.frames, 0).head - drawn(first.row, first.frames, 0).foot).toBeCloseTo(GAP, 2);
  expect(drawn(first.row, first.frames, 1).foot).toBe(ROW + LINE);
});

const started = new Map<string, Keyframe[]>();
beforeEach(() => started.clear());
const still: Keyframe[] = [{ translate: 'none' }, { translate: 'none' }];
/** What the rows that were moved cover of each other; one that was not stands whole in its place. */
const coveredAsStarted = (rows: readonly SlidingRow31[]) =>
  covered(rows.map((row, i) => ({ row, frames: started.get(String(i)) ?? still })));

describe('under the dust', () => {
  const lines: { frames: Keyframe[]; delay: number }[] = [];
  /** The rows as they stand once one has gone, the first of them with its line, and the tops of what is dust. */
  const close = (rows: readonly SlidingRow31[], dust: number[], since = 0) => {
    lines.length = 0;
    vi.stubGlobal('getComputedStyle', () => ({}));
    const moving = () => ({ addEventListener: () => undefined, cancel: () => undefined });
    return closeUp31(
      rows.map((row, i) => {
        const line = {
          animate: (frames: Keyframe[], { delay = 0 }: KeyframeAnimationOptions) => {
            lines.push({ frames, delay });
            return moving();
          },
        };
        const el = {
          animate: (frames: Keyframe[]) => {
            started.set(String(i), frames);
            return moving();
          },
          querySelector: () => (row.height > ROW ? line : null),
        };
        const box = { width: WIDE, height: row.height };
        return { ...row, id: String(i), el: el as unknown as Element, box: box as DOMRect };
      }),
      dust.map((top) => ({ top })),
      since,
    );
  };

  it('a first row that stays, with a line more, waits for the row under it to make room', () => {
    close(further, [2 * ROW]);
    expect(coveredAsStarted(further)).toBeLessThan(0.01);
    expect(lines).toEqual([]);
  });

  it('and with the dust itself where its line comes, shows that when the last grain there has let go', () => {
    // The second went, chosen: its dust begins where the first row ended.
    const second: SlidingRow31[] = [
      { start: 0, top: 0, height: ROW + LINE },
      { start: 2 * ROW + LINE, top: ROW + LINE, height: ROW },
      { start: 3 * ROW + LINE, top: 2 * ROW + LINE, height: ROW },
    ];
    expect(close(second, [ROW], 20)).toBeDefined();
    expect([...started.keys()]).toEqual(['1', '2']);
    expect(lines).toHaveLength(1);
    expect(lines[0]?.frames).toEqual([{ opacity: 0 }, { opacity: 1 }]);
    const last = Math.max(...Array.from({ length: 400 }, (_, grain) => letsGo31(1, grain)));
    expect(20 + (lines[0]?.delay ?? 0)).toBeGreaterThanOrEqual(last * DUST_MS31);
    // Another further down goes soon after: that is not this line's matter.
    started.clear();
    expect(close(second.slice(0, 2), [3 * ROW + LINE])).toBeUndefined();
    expect(lines).toEqual([]);
  });
});

it.each([
  ['the first', closing, ['0', '1', '2', '3', '4']],
  ['the third, chosen', further, ['0', '1', '2', '3']],
])('the library’s own rows are moved so as %s goes', (_, were, moved) => {
  vi.stubGlobal('getComputedStyle', () => ({ translate: 'none', getPropertyValue: () => 'linear' }));
  const ownerDocument = {
    documentElement: {},
    defaultView: {
      innerHeight: 900,
      getComputedStyle: () => ({ translate: 'none', getPropertyValue: () => 'linear' }),
      MutationObserver: class {
        observe = () => undefined;
        disconnect = () => undefined;
      },
    },
  };
  const rows = were.map(({ top, height }, i) => ({
    ownerDocument,
    style: { translate: '' },
    getAttribute: () => String(i),
    hasAttribute: () => false,
    setAttribute: () => undefined,
    getBoundingClientRect: () => ({ top, bottom: top + height, height }),
    animate: (frames: Keyframe[]) => {
      started.set(String(i), frames);
      return { cancel: () => undefined };
    },
  }));
  const list = { ownerDocument, scrollTop: 0, querySelectorAll: () => rows } as unknown as HTMLElement;
  const before = new Map(were.map(({ start }, i) => [String(i), start]));
  expect(consoleFlipRows30(list, 'data-structure-row', before)).toBe(true);
  expect([...started.keys()]).toEqual(moved);
  expect(coveredAsStarted(were)).toBeLessThan(0.01);
});
