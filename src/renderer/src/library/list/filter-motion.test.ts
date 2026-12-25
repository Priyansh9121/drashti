import { expect, it, vi } from 'vitest';
import { cascadeRows31 } from '../../motion/cards/cascade';
import { captureRows30, filterRowFrames30, playRows30 } from './filter-motion';

vi.mock('../../motion/console/console-pointer-bindings', () => ({ consolePointerStarts30: () => true }));
vi.mock('../../motion/console/console-transition', () => ({
  trackConsoleAnimation30: (played: Animation) => played,
}));
vi.mock('../../motion/cards/cascade', () => ({
  CASCADE31: { rise: 14 },
  cascadeRows31: vi.fn((rows: unknown[]) => rows.length > 0),
}));

it('kept filter rows translate by whole pixels and rest at their native layout', () => {
  expect(filterRowFrames30(100.4, 40.1)).toEqual([{ translate: '0px 60px' }, { translate: 'none' }]);
  expect(filterRowFrames30(40.1, 100.4)).toEqual([{ translate: '0px -60px' }, { translate: 'none' }]);
  expect(filterRowFrames30(40, 40.2)).toBeNull();
});
it('new visible filter rows fade without travelling or scaling', () => {
  expect(filterRowFrames30(undefined, 40)).toEqual([{ opacity: 0 }, { opacity: 1 }]);
});

/** A list of rows 34 px high, each drawn `off` px from its place. */
function listOf() {
  const doc = {} as Document;
  let rows: { id: string; off: number; animate: ReturnType<typeof vi.fn> }[] = [];
  const box = (top: number, height: number) => ({ top, bottom: top + height });
  const nodes = new Map<string, HTMLElement>();
  const list = {
    ownerDocument: doc,
    getBoundingClientRect: () => box(100, rows.length * 34),
    querySelectorAll: () => rows.map((row) => nodes.get(row.id)),
  } as unknown as HTMLElement;
  const show = (next: Record<string, number>) => {
    rows = Object.entries(next).map(([id, off]) => ({ id, off, animate: vi.fn(() => new EventTarget()) }));
    rows.forEach((row, i) => {
      nodes.set(row.id, {
        getAttribute: () => row.id,
        setAttribute: () => undefined,
        removeAttribute: () => undefined,
        getBoundingClientRect: () => box(100 + i * 34 + row.off, 34),
        animate: row.animate,
      } as unknown as HTMLElement);
    });
  };
  const framesOf = (name: string): unknown => rows.find((row) => row.id === name)?.animate.mock.calls[0]?.[0];
  return { doc, list, show, framesOf, node: (name: string) => nodes.get(name) };
}
it('a folder opened again while the row under it still glides up: that row glides on, only the folder’s own drop', () => {
  const { doc, list, show, framesOf, node } = listOf();
  // Just shut: the row under it is drawn three rows lower, under the list's end.
  show({ folder: 0, under: 102 });
  captureRows30(doc, list);
  show({ folder: 0, one: 0, two: 0, three: 0, under: 0 });
  playRows30(list, undefined, true);
  const dropped = vi.mocked(cascadeRows31).mock.lastCall?.[0].map(({ row }) => row);
  expect(dropped).toEqual([node('one'), node('two'), node('three')]);
  // Drawn just where it is to be: nothing moves it, and nothing takes it away.
  expect(framesOf('under')).toBeUndefined();

  show({ folder: 0, under: 40 });
  captureRows30(doc, list);
  show({ folder: 0, one: 0, two: 0, three: 0, under: 0 });
  playRows30(list, undefined, true);
  expect(framesOf('under')).toEqual([{ translate: '0px -62px' }, { translate: 'none' }]);
});
it('a row a filter brings into sight fades in, as ever', () => {
  const { doc, list, show, framesOf } = listOf();
  show({ first: 0, under: 102 });
  captureRows30(doc, list);
  show({ under: 0 });
  playRows30(list);
  expect(framesOf('under')).toEqual([{ opacity: 0 }, { opacity: 1 }]);
});
