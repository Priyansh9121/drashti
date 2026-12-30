import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { dustAway31, gatherBack31 } from './dust';

/*
 * A row going as dust, and Undo while the dust still flies, on parts that stand in for the page: only what is read and
 * written here is there. The app itself is driven in tests/e2e/buttons-and-movement/showpieces.spec.ts and delete-long-list.spec.ts.
 */
vi.mock('./showpiece', () => ({ showpiece31: () => true }));

const ROW = 40;
const WINDOW = 800;
class Row {
  isConnected = true;
  childNodes = [];
  moves: { frames: Keyframe[]; over: boolean }[] = [];
  parentElement = list;
  constructor(readonly id: string) {}
  getAttribute = (name: string) => (name === 'data-select-id' ? this.id : null);
  querySelector = () => null;
  getBoundingClientRect = () => {
    asked += 1;
    const top = (page.indexOf(this) - scrolled) * ROW;
    return { top, bottom: top + ROW, left: 0, right: 300, width: 300, height: ROW };
  };
  animate = (frames: Keyframe[]) => {
    const move = { frames, over: false };
    this.moves.push(move);
    return {
      addEventListener: () => undefined,
      cancel: () => {
        move.over = true;
      },
    };
  };
}
/** The rows on the page, how far its list is scrolled, and how often a row was asked for its place or its style. */
let page: Row[] = [];
let scrolled = 0;
let asked = 0;
let styled = 0;
let shown: string[] = [];
let watching: (() => void)[] = [];
const body = {
  append: (canvas: { dataset: Record<string, string> }) => shown.push(canvas.dataset['showpiece'] ?? ''),
};
const list = { isConnected: true, parentElement: body, querySelectorAll: () => page };
const drawn = (width: number, height: number) => ({
  width,
  height,
  data: new Uint8ClampedArray(width * height * 4),
});
const canvasOf = () => {
  const dataset: Record<string, string> = {};
  const canvas = {
    width: 1,
    height: 1,
    dataset,
    style: {},
    setAttribute: () => undefined,
    remove: () => {
      shown.splice(shown.indexOf(dataset['showpiece'] ?? ''), 1);
    },
    getContext: () => ({
      canvas,
      setTransform: () => undefined,
      putImageData: () => undefined,
      createImageData: drawn,
      getImageData: (_x: number, _y: number, width: number, height: number) => drawn(width, height),
    }),
  };
  return canvas;
};

/** The page is drawn anew: what watches it is told, as the browser tells it, before any frame. */
const change = (rows: Row[]) => {
  for (const row of page) row.isConnected = rows.includes(row);
  page = rows;
  for (const told of [...watching]) told();
};
const gliding = () =>
  page.filter((row) => row.moves.some(({ frames, over }) => !over && 'translate' in (frames[0] ?? {})));
const without = (...ids: string[]) => page.filter(({ id }) => !ids.includes(id));
const rowOf = (id: string) => {
  const row = page.find((r) => r.id === id);
  if (!row) throw new Error(`no row ${id}`);
  return row;
};
const rowsOf = (count: number) => Array.from({ length: count }, (_, i) => new Row(String(i)));

beforeEach(() => {
  page = [];
  shown = [];
  watching = [];
  scrolled = asked = styled = 0;
  vi.useFakeTimers();
  vi.stubGlobal('document', {
    body,
    documentElement: {},
    createElement: canvasOf,
    querySelectorAll: () => page,
    querySelector: (what: string) => page.find(({ id }) => what.includes(`data-select-id="${id}"`)) ?? null,
  });
  vi.stubGlobal('getComputedStyle', (of: unknown) => {
    if (of instanceof Row) styled += 1;
    return { overflowY: 'visible', opacity: '1', backgroundColor: 'rgba(0, 0, 0, 0)', paddingBottom: '0px' };
  });
  vi.stubGlobal(
    'MutationObserver',
    class {
      constructor(private readonly told: () => void) {}
      observe = () => watching.push(this.told);
      disconnect = () => {
        watching = watching.filter((told) => told !== this.told);
      };
    },
  );
  for (const kind of ['SVGSVGElement', 'HTMLImageElement', 'Element']) vi.stubGlobal(kind, vi.fn());
  vi.stubGlobal(
    'DOMRect',
    class {
      constructor(
        readonly left: number,
        readonly top: number,
        readonly width: number,
        readonly height: number,
      ) {}
      get right() {
        return this.left + this.width;
      }
      get bottom() {
        return this.top + this.height;
      }
    },
  );
  vi.stubGlobal('CSS', { escape: (id: string) => id });
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => undefined);
  vi.stubGlobal('innerHeight', WINDOW);
  vi.stubGlobal('innerWidth', 1200);
  vi.stubGlobal('devicePixelRatio', 1);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('Undo while the dust still flies ends it and the closing of the gap, and gathers the row at once', () => {
  page = rowsOf(12);
  const gone = rowOf('2');
  dustAway31(['2']);
  change(without('2'));
  expect(shown).toEqual(['dust']);
  expect(gliding().map(({ id }) => id)).toEqual(['3', '4', '5', '6', '7', '8', '9', '10', '11']);

  gatherBack31(['2']);
  // Nothing is ended before the row is there again: the dust flies until the frame that has the row.
  expect(shown).toEqual(['dust']);
  gone.moves = [];
  change([...page.slice(0, 2), gone, ...page.slice(2)]);
  expect(shown).toEqual(['gather']);
  expect(gliding()).toEqual([]);
});

it('Undo of one row leaves the dust of another alone', () => {
  page = rowsOf(12);
  const gone = rowOf('5');
  dustAway31(['2']);
  change(without('2'));
  dustAway31(['5']);
  change(without('5'));
  expect(shown).toEqual(['dust', 'dust']);
  gatherBack31(['5']);
  change([...page.slice(0, 4), gone, ...page.slice(4)]);
  expect([...shown].sort()).toEqual(['dust', 'gather']);
});

it('a row its list hides a little of goes and comes back too, and one hidden by half does neither', () => {
  const played = (hidden: number) => {
    page = rowsOf(12);
    scrolled = hidden / ROW;
    const gone = rowOf('0');
    shown = [];
    dustAway31(['0']);
    change(without('0'));
    const went = [...shown];
    gatherBack31(['0']);
    change([gone, ...page]);
    return [...went, ...shown];
  };
  expect(played(2)).toEqual(['dust', 'gather']);
  expect(played(ROW / 2)).toEqual([]);
});

it('one of 2,000 moves and asks as many rows as one of 200: those in the window', () => {
  const took = (count: number) => {
    page = rowsOf(count);
    scrolled = 100;
    asked = styled = 0;
    dustAway31(['103']);
    change(without('103'));
    return { asked, styled, moved: gliding().map(({ id }) => id) };
  };
  const few = took(200);
  // Under the one that went, as far as the window shows, and the one that comes into it from below.
  expect(few.moved).toEqual(Array.from({ length: WINDOW / ROW - 2 }, (_, i) => String(104 + i)));
  expect(few.asked).toBeLessThan(250);
  expect(few.styled).toBeLessThan(60);
  expect(took(2000)).toEqual(few);
});
