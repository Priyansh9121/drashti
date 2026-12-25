import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { rowTops, slideRows } from './motion';

const clock = vi.hoisted(() => ({ sinceShow: 5000 }));
vi.mock('../../engine/show-changed', () => ({ sinceShowChanged: () => clock.sinceShow }));

/*
 * Review N5 of s60-motion: removing one row of a long open playlist made a settle edge, a Web Animations API animation
 * and a frame loop for every row after it, seen or not. A model of the open playlist's scroller: 600 px tall at y 100
 * in a 900 px window, its cards 40 px tall and 44 px apart (space-y-1). Rows 0 to 13 can be seen at the top.
 */
const TOP = 100;
const HEIGHT = 600;
const PITCH = 44;

const box = (top: number, height: number) => ({
  top,
  bottom: top + height,
  left: 0,
  right: 300,
  width: 300,
  height,
});

let started = 0;
let frames: FrameRequestCallback[] = [];

function play(keyframes: Keyframe[], options: KeyframeAnimationOptions) {
  started += 1;
  return Object.assign(new EventTarget(), {
    keyframes,
    options,
    cancel: vi.fn(),
    finished: new Promise<void>(() => undefined),
  });
}

/** A settle edge: an inert span inside its row, which is neither a show control nor output. */
class Mark extends EventTarget {
  dataset: Record<string, string> = {};
  attributes = new Map<string, string>();
  isConnected = true;
  inert = false;
  className = '';
  setAttribute(name: string, value: string) {
    this.attributes.set(name, value);
  }
  closest(): null {
    return null;
  }
  querySelector(): null {
    return null;
  }
  remove() {
    this.isConnected = false;
  }
  animate(keyframes: Keyframe[], options: KeyframeAnimationOptions) {
    return play(keyframes, options);
  }
}

/** The box around each list made from now on (none: the window alone around it). */
let aroundList: unknown = null;

class List extends EventTarget {
  parentElement = aroundList;
  scrollTop = 0;
  hovered = false;
  rows: Row[] = [];
  getBoundingClientRect() {
    return box(TOP, HEIGHT);
  }
  matches(selector: string) {
    return selector.includes(':hover') && this.hovered;
  }
  querySelectorAll() {
    return this.rows;
  }
}

/** A playlist card holds its one-click show button (show: true); a library row holds none. */
class Row extends EventTarget {
  dataset: Record<string, string> = {};
  isConnected = true;
  marks: Mark[] = [];
  animations = 0;
  constructor(
    readonly list: List,
    readonly id: string,
    readonly show: boolean,
  ) {
    super();
  }
  getAttribute(name: string) {
    return name === 'data-item-row' ? this.id : null;
  }
  getBoundingClientRect() {
    return box(TOP + this.list.rows.indexOf(this) * PITCH - this.list.scrollTop, 40);
  }
  closest(): null {
    return null;
  }
  querySelector(selector: string): Row | null {
    return this.show && selector.includes('data-show-control') ? this : null;
  }
  append(mark: Mark) {
    this.marks.push(mark);
  }
  animate(keyframes: Keyframe[], options: KeyframeAnimationOptions) {
    this.animations += 1;
    return play(keyframes, options);
  }
}

const named = (index: number) => ['item', String(index)].join(' ');

/** A list of `count` rows at `scroll`, changed by `edit`, then slid as useListMotion does. */
function change(count: number, edit: (list: List) => void, { show = true, scroll = 0 } = {}) {
  const list = new List();
  list.rows = Array.from({ length: count }, (_, index) => new Row(list, named(index), show));
  list.scrollTop = scroll;
  const rows = [...list.rows];
  const before = rowTops(list as unknown as HTMLElement, 'data-item-row');
  edit(list);
  started = 0;
  frames = [];
  slideRows(list as unknown as HTMLElement, 'data-item-row', before);
  return {
    marked: rows.filter((row) => row.marks.length > 0).map((row) => row.id),
    glided: rows.filter((row) => row.animations > 0).map((row) => row.id),
    marks: rows.reduce((sum, row) => sum + row.marks.length, 0),
    animations: started,
    loops: frames.length,
  };
}

const removeThird = (list: List) => list.rows.splice(2, 1);
const ids = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, index) => named(from + index));

let root: { dataset: Record<string, string> };
let reduced: boolean;

beforeEach(() => {
  aroundList = null;
  clock.sinceShow = 5000;
  reduced = false;
  root = { dataset: { interfaceMotion: 'calm', chip: 'yes', opened: '' } };
  vi.stubGlobal('document', { documentElement: root, createElement: () => new Mark() });
  vi.stubGlobal('innerHeight', 900);
  vi.stubGlobal('matchMedia', () => Object.assign(new EventTarget(), { matches: reduced }));
  vi.stubGlobal('getComputedStyle', () => ({
    getPropertyValue: (name: string) => (name.startsWith('--ease-') ? 'cubic-bezier(0.2, 0, 0, 1)' : '180ms'),
  }));
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    frames.push(callback);
    return frames.length;
  });
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
});
afterEach(() => vi.unstubAllGlobals());

describe('a row removed from a long open playlist acknowledges only what the operator can see (review N5)', () => {
  it.each([50, 240, 1000])(
    'edges the 12 rows that move in view, and starts nothing for the rest of %i',
    (count) => {
      for (const motion of ['calm', 'lively']) {
        root.dataset['interfaceMotion'] = motion;
        // Rows 3 to 13 move up in view; row 14 moves up into view, to where row 13 was.
        expect(change(count, removeThird)).toEqual({
          marked: ids(3, 14),
          glided: [],
          marks: 12,
          animations: 12,
          loops: 12,
        });
      }
    },
  );

  it('edges the rows in view wherever the list is scrolled to', () => {
    // Scrolled to row 100: rows 100 to 113 are seen. Row 100 moves out of view at the top, row 114 into it.
    expect(change(1000, removeThird, { scroll: 100 * PITCH }).marked).toEqual(ids(100, 114));
  });

  it('still glides a quiet, idle library list’s rows in view, the one leaving it and the one entering it', () => {
    root.dataset['interfaceMotion'] = 'lively';
    const added = change(1000, (list) => list.rows.unshift(new Row(list, ['new', 'item'].join(' '), false)), {
      show: false,
    });
    // Row 13 slides down out of view; rows below it move from out of view to out of view.
    expect(added.glided).toEqual(ids(0, 13));
    expect(added.marked).toEqual([]);
    expect(change(1000, removeThird, { show: false }).glided).toEqual(ids(3, 14));
  });

  it('starts nothing at all in Off or reduced motion, however long the list', () => {
    root.dataset['interfaceMotion'] = 'off';
    expect(change(1000, removeThird)).toMatchObject({ marks: 0, animations: 0, loops: 0 });
    root.dataset['interfaceMotion'] = 'calm';
    reduced = true;
    expect(change(1000, removeThird)).toMatchObject({ marks: 0, animations: 0, loops: 0 });
  });
});

/*
 * U13 (the motionseam review's note): PresentationList's <ul> sits in a TabPanel that can scroll too (:380). The cull
 * clamped the list's own box to the window alone, so a row the panel cut off, inside the list's box, could still glide
 * or take an edge nobody sees. What can be seen is the list's box cut by every box around it that clips what overflows
 * it (overflow other than visible), at its inside edge, and by the window.
 */
describe('a list inside boxes that clip acknowledges only the rows those boxes show (U13)', () => {
  /** A box around the list: `overflowY` as getComputedStyle reads it, drawn at `top`, `height` tall inside. */
  const around = (
    top: number,
    height: number,
    overflowY: string,
    parentElement: unknown = null,
    { border = 0, below = 0 } = {},
  ) => ({
    overflowY,
    parentElement,
    clientTop: border,
    clientHeight: height,
    getBoundingClientRect: () => box(top - border, border + height + below),
  });
  const reading = () => {
    vi.stubGlobal('getComputedStyle', (element: { overflowY?: string }) => ({
      overflowY: element.overflowY ?? 'visible',
      getPropertyValue: (name: string) =>
        name.startsWith('--ease-') ? 'cubic-bezier(0.2, 0, 0, 1)' : '180ms',
    }));
  };

  it('edges only the rows the clipping panel shows, past a box around it that clips nothing', () => {
    // The panel shows 100 to 400 of the list's 100 to 700; the box between them is short but lets its overflow show.
    const panel = around(TOP, 300, 'auto');
    const between = around(TOP, 100, 'visible', panel);
    aroundList = between;
    reading();
    // Rows 3 to 7 move up in what the panel shows (row 7 from 408 to 364); row 8 and after move under its edge.
    expect(change(1000, removeThird)).toMatchObject({ marked: ids(3, 7), marks: 5, animations: 5, loops: 5 });
    root.dataset['interfaceMotion'] = 'lively';
    expect(change(1000, removeThird, { show: false }).glided).toEqual(ids(3, 7));
  });

  it('cuts at the panel’s inside edge, within its border and under its scrollbar', () => {
    // A 4 px border above and a 20 px scrollbar below: the panel's own box is 96 to 424, what it shows 100 to 400.
    aroundList = around(TOP, 300, 'scroll', null, { border: 4, below: 20 });
    reading();
    // Row 8 moves from 452 to 408: under the scrollbar, past what the panel shows.
    expect(change(1000, removeThird).marked).toEqual(ids(3, 7));
  });

  it('cuts at the panel’s inside edge at its top too, below its border', () => {
    // The list is scrolled within the panel: the panel shows 274 to 574 of the list's 100 to 700, under a 4 px border
    // (its own box from 270). Row 3 ends at 272 before and 228 after, under the border, never where the panel shows.
    aroundList = around(274, 300, 'auto', null, { border: 4 });
    reading();
    expect(change(1000, removeThird).marked).toEqual(ids(4, 11));
  });

  it('cuts at the window too, with no box around the list that clips', () => {
    // A window 400 px tall shows 100 to 400 of the list's 100 to 700: row 8 moves from 452 to 408, below the window.
    vi.stubGlobal('innerHeight', 400);
    expect(change(1000, removeThird).marked).toEqual(ids(3, 7));
  });
});
