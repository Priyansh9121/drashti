import { beforeEach, expect, it, vi } from 'vitest';
import { consoleFlipRows30 } from './console-row-flip30';
import { inset31 } from './cut31';
import { slideFrames31, slides31, type SlidingRow31 } from './slide-beside31';

/*
 * The owner's walk of 23 Dec 2026: as a presentation went to dust, two rows under it were drawn through each other for a
 * third of a second. When the first row goes the library chooses the one after it, which then has "Add to playlist" under
 * it, 36 px more, and began at its old place, over the row below. Here rows slide as the browser would draw them, and
 * each stays beside the next.
 */
vi.mock('./console-pointer-bindings30', () => ({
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

const started = new Map<string, Keyframe[]>();
beforeEach(() => started.clear());

it('the library’s own rows are moved so', () => {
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
  const rows = closing.map(({ top, height }, i) => ({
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
  const before = new Map(closing.map(({ start }, i) => [String(i), start]));
  expect(consoleFlipRows30(list, 'data-structure-row', before)).toBe(true);
  expect([...started.keys()]).toEqual(['0', '1', '2', '3', '4']);
  const still: Keyframe[] = [{ translate: 'none' }, { translate: 'none' }];
  expect(covered(closing.map((row, i) => ({ row, frames: started.get(String(i)) ?? still })))).toBeLessThan(
    0.01,
  );
});
