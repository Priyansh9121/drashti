import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { rowTops, settleRow, slideRows } from '../movement/motion';
import { beginDragFeedback, trackStructuralPointer, useListMotion } from './structure-motion';

const clock = vi.hoisted(() => ({ sinceShow: 5000 }));
vi.mock('../../engine/show-changed', () => ({ sinceShowChanged: () => clock.sinceShow }));
// useListMotion's own hooks, run as a render runs them: its ref kept from one render to the next, its layout effect
// after the render (no DOM and no React renderer in these tests).
const hooks = vi.hoisted(() => ({
  refs: [] as { current: unknown }[],
  at: 0,
  effects: [] as (() => void)[],
}));
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useRef: (initial: unknown) => (hooks.refs[hooks.at++] ??= { current: initial }),
  useLayoutEffect: (effect: () => void) => {
    hooks.effects.push(effect);
  },
}));

class Node extends EventTarget {
  dataset: Record<string, string> = {};
  style = { setProperty: vi.fn() };
  isConnected = true;
  scrollTop = 0;
  scrollLeft = 0;
  top = 100;
  /** Its box's height: a row's 40 px, unless a test gives a list the part of the window it shows. */
  height = 40;
  hovered = false;
  focused = false;
  show = false;
  showInside = false;
  output = false;
  children: Node[] = [];
  parentElement: Node | null = null;
  animations: { frames: Keyframe[]; options: KeyframeAnimationOptions; cancel: ReturnType<typeof vi.fn> }[] =
    [];
  getBoundingClientRect() {
    return {
      top: this.top,
      left: 0,
      right: 300,
      bottom: this.top + this.height,
      width: 300,
      height: this.height,
    };
  }
  getAttribute(name: string): string | null {
    return name === 'data-item-row' ? 'one' : null;
  }
  hasAttribute(name: string) {
    return name === 'data-show-control' && this.show;
  }
  attributes = new Map<string, string>();
  setAttribute(name: string, value: string) {
    this.attributes.set(name, value);
  }
  closest(selector: string): Node | null {
    if ((selector.includes('data-show-control') && this.show) || (selector.includes('output') && this.output))
      return this;
    return this.parentElement?.closest(selector) ?? null;
  }
  matches(selector: string) {
    return (
      (selector.includes(':hover') && this.hovered) || (selector.includes(':focus-within') && this.focused)
    );
  }
  querySelector(selector: string) {
    return selector.includes('data-show-control') && this.showInside ? new Node() : null;
  }
  querySelectorAll() {
    return this.children;
  }
  contains(node: unknown): boolean {
    return this === node || this.children.some((child) => child.contains(node));
  }
  append(node: Node) {
    this.children.push(node);
    node.parentElement = this;
  }
  remove() {
    this.isConnected = false;
  }
  animate(frames: Keyframe[], options: KeyframeAnimationOptions) {
    const animation = Object.assign(new EventTarget(), {
      frames,
      options,
      cancel: vi.fn(),
      finished: new Promise<void>(() => undefined),
    });
    this.animations.push(animation);
    return animation;
  }
}

let root: { dataset: Record<string, string> };
let list: Node;
let row: Node;
let reduced: boolean;
let frames: FrameRequestCallback[];

beforeEach(() => {
  clock.sinceShow = 5000;
  reduced = false;
  root = { dataset: { interfaceMotion: 'lively', chip: 'yes', opened: '' } };
  list = new Node();
  row = new Node();
  list.append(row);
  frames = [];
  vi.stubGlobal('document', {
    documentElement: root,
    body: new Node(),
    activeElement: null,
    createElement: () => new Node(),
  });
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

const move = (before = 140) =>
  slideRows(list as unknown as HTMLElement, 'data-item-row', new Map([['one', before]]));

describe('structural row motion preserves operator targets', () => {
  it('glides a quiet, idle, non-show row with the existing move token', () => {
    move();
    expect(row.animations).toHaveLength(1);
    expect(row.animations[0]?.frames).toEqual([{ transform: 'translateY(40px)' }, { transform: 'none' }]);
    expect(row.animations[0]?.options.duration).toBe(180);
  });

  it('never animates a show control, its descendants, or an ancestor containing it', () => {
    row.show = true;
    move();
    row.show = false;
    row.showInside = true;
    move();
    row.showInside = false;
    list.show = true;
    move();
    expect(row.animations).toEqual([]);
  });

  it('never animates output or a list the pointer or keyboard is using', () => {
    row.output = true;
    move();
    row.output = false;
    list.hovered = true;
    move();
    list.hovered = false;
    list.focused = true;
    move();
    expect(row.animations).toEqual([]);
  });

  it('keeps Calm calm, and waits for opening, a known chip and a quiet show', () => {
    const settings: Record<string, string>[] = [
      { interfaceMotion: 'calm', chip: 'yes', opened: '' },
      { interfaceMotion: 'lively', chip: 'no', opened: '' },
      { interfaceMotion: 'lively', chip: 'yes' },
    ];
    for (const change of settings) {
      root.dataset = change;
      move();
    }
    root.dataset = { interfaceMotion: 'lively', chip: 'yes', opened: '' };
    clock.sinceShow = 800;
    move();
    expect(row.animations).toEqual([]);
  });

  it('does nothing in Off or reduced motion', () => {
    root.dataset['interfaceMotion'] = 'off';
    move();
    root.dataset['interfaceMotion'] = 'lively';
    reduced = true;
    move();
    expect(row.animations).toEqual([]);
  });

  it('does not sweep a row more than a third of the window', () => {
    move(500);
    expect(row.animations).toEqual([]);
  });

  it('measures rows in their scroller, so scrolling is not a reorder', () => {
    list.scrollTop = 50;
    expect(rowTops(list as unknown as HTMLElement, 'data-item-row').get('one')).toBe(150);
    row.top = 80;
    list.scrollTop = 70;
    slideRows(list as unknown as HTMLElement, 'data-item-row', new Map([['one', 150]]));
    expect(row.animations).toEqual([]);
  });

  it('cancels a running move before the next paint when motion turns Off', () => {
    move();
    root.dataset['interfaceMotion'] = 'off';
    frames.shift()?.(0);
    expect(row.animations[0]?.cancel).toHaveBeenCalledOnce();
  });

  it('replaces a previous move on the same row instead of stacking transforms', () => {
    move();
    move(160);
    expect(row.animations[0]?.cancel).toHaveBeenCalledOnce();
    expect(row.animations[1]?.frames).toEqual([{ transform: 'translateY(60px)' }, { transform: 'none' }]);
  });

  it.each(['reduced', 'show', 'chip', 'opening'])('settles a running move when %s changes', (change) => {
    move();
    if (change === 'reduced') reduced = true;
    else if (change === 'show') clock.sinceShow = 0;
    else if (change === 'chip') root.dataset['chip'] = 'no';
    else delete root.dataset['opened'];
    frames.shift()?.(0);
    expect(row.animations[0]?.cancel).toHaveBeenCalledOnce();
  });

  it.each(['focusin', 'scroll', 'dragstart'])('settles before %s can use the moving list', (event) => {
    move();
    list.dispatchEvent(new Event(event));
    expect(row.animations[0]?.cancel).toHaveBeenCalledOnce();
  });

  it('settles a running move immediately when the operator enters its list', () => {
    move();
    list.dispatchEvent(new Event('pointerenter'));
    expect(row.animations[0]?.cancel).toHaveBeenCalledOnce();
  });
});

describe('membership feedback obeys the new-motion gates, including its child spans', () => {
  const feedback = () => row.children.flatMap((child) => child.animations);

  it.each([
    ['calm', 'no', true, 5000],
    ['calm', undefined, true, 5000],
    ['lively', 'no', true, 5000],
    ['lively', undefined, true, 5000],
    ['calm', 'yes', false, 5000],
    ['lively', 'yes', false, 5000],
    ['calm', 'yes', true, 800],
    ['lively', 'yes', true, 800],
  ] as const)('starts no effect for %s, chip=%s, opened=%s, quiet=%s', (motion, chip, opened, quiet) => {
    root.dataset = { interfaceMotion: motion };
    if (chip !== undefined) root.dataset['chip'] = chip;
    if (opened) root.dataset['opened'] = '';
    clock.sinceShow = quiet;
    move();
    expect(row.animations).toEqual([]);
    expect(feedback()).toEqual([]);
    expect(row.children).toEqual([]);
  });

  it.each(['show', 'chip', 'unknown chip'])(
    'cancels membership feedback when %s closes its gate',
    (change) => {
      root.dataset['interfaceMotion'] = 'calm';
      move();
      expect(feedback()).toHaveLength(1);
      if (change === 'show') clock.sinceShow = 0;
      else if (change === 'chip') root.dataset['chip'] = 'no';
      else delete root.dataset['chip'];
      frames.shift()?.(0);
      expect(feedback()[0]?.cancel).toHaveBeenCalledOnce();
      expect(row.children[0]?.isConnected).toBe(false);
    },
  );

  it('keeps the explicit old Up/Down acknowledgement stationary without a chip', () => {
    root.dataset['chip'] = 'no';
    clock.sinceShow = 0;
    settleRow(row as unknown as HTMLElement, true);
    expect(row.animations).toEqual([]);
    expect(feedback()).toHaveLength(1);
    expect(feedback()[0]?.options.duration).toBe(180);
    expect(feedback()[0]?.frames.every((frame) => frame['transform'] === undefined)).toBe(true);
  });
});

describe('a stationary pointer is checked against the sheet’s final layout before paint', () => {
  const point = (target: EventTarget, type: string, values: Record<string, unknown>) =>
    target.dispatchEvent(Object.assign(new Event(type), values));

  it('settles a reopened header even while the old hover chain still names the removed Library button', () => {
    const target = new EventTarget();
    const pointer = trackStructuralPointer(target);
    point(target, 'pointermove', { pointerType: 'mouse', clientX: 186, clientY: 70.5 });
    // Closing inserted the Library button above this container; reopening removes it again.
    expect(pointer.over({ left: 4, right: 224, top: 95, bottom: 611 })).toBe(false);
    expect(pointer.over({ left: 4, right: 224, top: 48, bottom: 611 })).toBe(true);
    pointer.stop();
  });

  // Review N1 of s60-motion: a window hears a page's pointer events in its capture phase, from the element under the
  // pointer; it is never their target, and pointerleave does not bubble to it. Only blur is sent to the window itself.
  const windowLike = () => {
    let heard: { type: string; listener: (event: unknown) => void; capture: boolean }[] = [];
    const win = {
      addEventListener: (
        type: string,
        listener: (event: unknown) => void,
        options?: boolean | AddEventListenerOptions,
      ) => {
        heard.push({
          type,
          listener,
          capture: options === true || (typeof options === 'object' && options.capture === true),
        });
      },
      removeEventListener: (type: string, listener: unknown) => {
        heard = heard.filter((h) => h.type !== type || h.listener !== listener);
      },
    };
    const send = (type: string, at: unknown, values: Record<string, unknown> = {}, bubbles = true) => {
      const event = { type, target: at, ...values };
      for (const h of heard.filter((x) => x.type === type && x.capture)) h.listener(event);
      if (at === win || bubbles)
        for (const h of heard.filter((x) => x.type === type && !x.capture)) h.listener(event);
    };
    return { win: win as unknown as EventTarget, send, heard: () => heard };
  };

  it('does not invent a hover before a pointer arrives, or retain one after it leaves the window', () => {
    const { win, send, heard } = windowLike();
    const pointer = trackStructuralPointer(win);
    const box = { left: 4, right: 224, top: 48, bottom: 611 };
    const card = new EventTarget();
    expect(pointer.over(box)).toBe(false);
    send('pointermove', card, { pointerType: 'mouse', clientX: 186, clientY: 70.5 });
    expect(pointer.over(box)).toBe(true);
    // Out over the window's edge: pointerout at the card with nothing related, then pointerleave at the card and at each
    // element above it, up to the page's root.
    send('pointerout', card, { relatedTarget: null });
    send('pointerleave', card, { relatedTarget: null }, false);
    send('pointerleave', document.documentElement, { relatedTarget: null }, false);
    expect(pointer.over(box)).toBe(false);
    send('pointermove', card, { pointerType: 'mouse', clientX: 186, clientY: 70.5 });
    send('blur', win, {}, false);
    expect(pointer.over(box)).toBe(false);
    pointer.stop();
    expect(heard()).toEqual([]);
  });

  it('keeps the physical point when the hovered child is removed during a keyboard close', () => {
    const target = new EventTarget();
    const pointer = trackStructuralPointer(target);
    const box = { left: 4, right: 224, top: 48, bottom: 611 };
    point(target, 'pointermove', { pointerType: 'mouse', clientX: 186, clientY: 70.5 });
    const removed = Object.assign(new Event('pointerout'), { relatedTarget: null });
    Object.defineProperty(removed, 'target', { value: new EventTarget() });
    target.dispatchEvent(removed);
    expect(pointer.over(box)).toBe(true);
    pointer.stop();
  });

  it('ignores touch as hover and removes its listeners when stopped', () => {
    const target = new EventTarget();
    const pointer = trackStructuralPointer(target);
    const box = { left: 4, right: 224, top: 48, bottom: 611 };
    point(target, 'pointermove', { pointerType: 'touch', clientX: 186, clientY: 70.5 });
    expect(pointer.over(box)).toBe(false);
    pointer.stop();
    point(target, 'pointermove', { pointerType: 'mouse', clientX: 186, clientY: 70.5 });
    expect(pointer.over(box)).toBe(false);
  });
});

describe('drop feedback is drawn only where the drop will be taken (review S2 of s60-motion)', () => {
  interface Heard {
    type: string;
    listener: (event: unknown) => void;
    capture: boolean;
  }
  let heard: Heard[];
  /** A row or a list that a drag can be over: the drop target's own selector finds it. */
  class Over extends Node {
    constructor(readonly kind: string) {
      super();
    }
    override closest(selector: string): Node | null {
      return selector.includes(this.kind) ? this : super.closest(selector);
    }
    override hasAttribute(name: string) {
      return name === this.kind || super.hasAttribute(name);
    }
  }
  beforeEach(() => {
    heard = [];
    vi.stubGlobal('Element', Node);
    vi.stubGlobal('window', {
      addEventListener: (
        type: string,
        listener: (event: unknown) => void,
        options?: boolean | AddEventListenerOptions,
      ) => {
        heard.push({
          type,
          listener,
          capture: options === true || (typeof options === 'object' && options.capture === true),
        });
      },
      removeEventListener: (type: string, listener: unknown) => {
        heard = heard.filter((h) => h.type !== type || h.listener !== listener);
      },
    });
  });
  // As a browser does: the window's capture listeners first, before any target's handler has said whether it takes the
  // drop (cancelling dragover), then the window's bubble listeners after all of them. `stopped`: a handler on the way
  // stopped it (PlaylistPanel's drop on a folder or with files), so no bubble listener hears it.
  const fire = (type: string, target: Node, taken: boolean, stopped = false) => {
    const event = { type, target, defaultPrevented: false };
    for (const h of heard.filter((x) => x.type === type && x.capture)) h.listener(event);
    event.defaultPrevented = taken;
    if (!stopped) for (const h of heard.filter((x) => x.type === type && !x.capture)) h.listener(event);
  };
  const marks = (kind: string) =>
    (document.body as unknown as Node).children.filter(
      (mark) => mark.dataset['structureFeedback'] === kind && mark.isConnected,
    );

  it('draws no drop mark over a playlist that refuses the drag', () => {
    const stop = beginDragFeedback(new Node() as unknown as HTMLElement);
    // Playlist items dragged over a playlist in the left list: its dragover takes only library rows and files.
    fire('dragover', new Over('playlist-node'), false);
    expect(marks('drop')).toEqual([]);
    stop();
  });

  it('draws one over a target that takes the drop, and takes it away over one that refuses', () => {
    const stop = beginDragFeedback(new Node() as unknown as HTMLElement);
    const items = new Over('playlist-items');
    fire('dragover', items, true);
    fire('dragover', items, true);
    expect(marks('drop')).toHaveLength(1);
    fire('dragover', new Over('playlist-node'), false);
    expect(marks('drop')).toEqual([]);
    stop();
  });

  it('settles where a taken drop lands, even when the target stops the drop on its way', () => {
    const stop = beginDragFeedback(new Node() as unknown as HTMLElement);
    const node = new Over('playlist-node');
    fire('dragover', node, true);
    fire('drop', node, true, true);
    expect(marks('drop')).toEqual([]);
    expect(marks('settle')).toHaveLength(1);
    stop();
  });

  it('takes the mark away over a place that takes the drag and stops it there, never leaving it behind (Y04)', () => {
    const stop = beginDragFeedback(new Node() as unknown as HTMLElement);
    // A sound from the library over a playlist in the left list, which takes library rows: marked, and kept as the drag
    // moves on over it (the same mark, never drawn again).
    const node = new Over('playlist-node');
    fire('dragover', node, true);
    const [mark] = marks('drop');
    fire('dragover', node, true);
    expect(marks('drop')).toEqual([mark]);
    // On to Music's drop place (or a wallpaper's): it takes the sound and stops its dragover there, so the window's
    // bubble listener never hears it. Two drop marks would show, one on a playlist the drop never reaches.
    fire('dragover', new Node(), true, true);
    expect(marks('drop')).toEqual([]);
    // Back over the playlist: marked again.
    fire('dragover', node, true);
    expect(marks('drop')).toHaveLength(1);
    stop();
  });

  it('hears nothing once the drag is over', () => {
    beginDragFeedback(new Node() as unknown as HTMLElement)();
    expect(heard).toEqual([]);
  });

  // alpha.28 UI pass, audit middle J4: the outline said "into" the row (a deck: its name and all its slides) while the
  // drop line said "between" two rows. The line alone says where; the list itself, empty, keeps its mark.
  it('draws no drop mark round an open playlist’s row: the drop line between rows says where', () => {
    const stop = beginDragFeedback(new Node() as unknown as HTMLElement);
    fire('dragover', new Over('data-item-row'), true);
    expect(marks('drop')).toEqual([]);
    fire('dragover', new Over('playlist-items'), true);
    expect(marks('drop')).toHaveLength(1);
    fire('dragover', new Over('data-item-row'), true);
    expect(marks('drop')).toEqual([]);
    stop();
  });

  // a28-review-ui #6: an open playlist's list with rows in it was still the target in the 4 px gaps between them and in
  // its padding round them, so its whole-list mark blinked on at each gap as a drag went down the list.
  it('draws no drop mark in the gaps between an open playlist’s rows, nor in its padding round them', () => {
    /** The pointer on the list itself, between two of its rows. */
    class Gap extends Over {
      constructor() {
        super('playlist-items');
      }
      override getAttribute(name: string) {
        return name === 'data-testid' ? 'playlist-items' : super.getAttribute(name);
      }
      override querySelector(selector: string) {
        return selector.includes('data-item-row') ? new Node() : super.querySelector(selector);
      }
    }
    const stop = beginDragFeedback(new Node() as unknown as HTMLElement);
    fire('dragover', new Over('data-item-row'), true);
    fire('dragover', new Gap(), true);
    expect(marks('drop')).toEqual([]);
    fire('dragover', new Over('data-item-row'), true);
    fire('dragover', new Gap(), true);
    expect(marks('drop')).toEqual([]);
    stop();
  });

  // Review N6 of s60-motion: a mark kept the box its target had as it was drawn. (A playlist in the left list since
  // alpha.28's J4: an open playlist's row has no mark to keep.)
  it('keeps the drop mark on its target as the drag scrolls the list under it', () => {
    const stop = beginDragFeedback(new Node() as unknown as HTMLElement);
    const card = new Over('playlist-node');
    fire('dragover', card, true);
    const [mark] = marks('drop');
    expect(mark?.style).toMatchObject({ top: '100px', height: '40px' });
    // Near the list's edge Chromium scrolls it: the card moves up under a stationary pointer.
    card.top = 60;
    fire('scroll', new Node(), false);
    expect(mark?.style).toMatchObject({ top: '60px' });
    // And as the drag goes on over it, after its list's rows moved without a scroll.
    card.top = 20;
    fire('dragover', card, true);
    expect(marks('drop')).toEqual([mark]);
    expect(mark?.style).toMatchObject({ top: '20px' });
    stop();
  });

  it('leaves a drop by a row to the edge its list draws on the item where that lands', () => {
    const stop = beginDragFeedback(new Node() as unknown as HTMLElement);
    const card = new Over('data-item-row');
    fire('dragover', card, true);
    fire('drop', card, true);
    // The hovered card's box is not where the dropped item goes (beside it): useListMotion edges that one as it arrives.
    expect(marks('drop')).toEqual([]);
    expect(marks('settle')).toEqual([]);
    stop();
  });
});

describe('a long list measures its rows only when they can have moved, never on a scroll (review S3 of s60-motion)', () => {
  const ROW = 40;
  // The list's own box: the part of the column it shows, 15 rows. It is the element that scrolls (the <ul> that
  // PresentationList, MediaList and OpenPlaylist give useListMotion), so its box is what the operator sees of it; the
  // rows a virtual list draws past it are out of view (review N5: those never move).
  const SHOWN = 15 * ROW;
  class Row extends Node {
    constructor(readonly id: string) {
      super();
    }
    override getAttribute(name: string): string | null {
      return name === 'data-structure-row' ? this.id : null;
    }
  }
  let made: Map<string, Row>;
  const rowOf = (id: string): Row => {
    const row = made.get(id) ?? new Row(id);
    made.set(id, row);
    return row;
  };
  // What a virtual list draws: the rows in view, each at its place in `order`, the list itself `listTop` down the window.
  const draw = (list: Node, order: readonly string[], scrollTop: number, listTop = 100) => {
    list.top = listTop;
    list.height = SHOWN;
    list.scrollTop = scrollTop;
    const first = Math.floor(scrollTop / ROW);
    list.children = order.slice(first, first + 30).map((id, i) => {
      const row = rowOf(id);
      row.top = listTop + (first + i) * ROW - scrollTop;
      row.parentElement = list;
      return row;
    });
  };
  // One render of a list component that uses it, its layout effect included.
  const ListRender = (list: Node, ids: readonly string[], view: string, layout: object) => {
    hooks.at = 0;
    hooks.effects = [];
    useListMotion({ current: list as unknown as HTMLElement }, ids, view, 'data-structure-row', layout);
    for (const effect of hooks.effects) effect();
  };
  const names = (count: number) => Array.from({ length: count }, (_, i) => `p${String(i)}`);
  beforeEach(() => {
    hooks.refs = [];
    made = new Map();
  });
  afterEach(() => vi.restoreAllMocks());

  it('reads no row and walks no id while a 5,000-row list only scrolls', () => {
    const order = names(5000);
    // Every read of one of the list's ids, by place.
    let walked = 0;
    const ids = new Proxy(order, {
      get(target, key, receiver) {
        if (typeof key === 'string' && /^\d+$/u.test(key)) walked += 1;
        return Reflect.get(target, key, receiver) as unknown;
      },
    });
    const layout = {};
    const list = new Node();
    draw(list, order, 0);
    ListRender(list, ids, 'presentations', layout);
    const reads = vi.spyOn(Node.prototype, 'getBoundingClientRect');
    walked = 0;
    // A scroll to row 100, a row at a time: each scroll is a render of the list (its view state), nothing else changed.
    for (let scrollTop = ROW; scrollTop <= 100 * ROW; scrollTop += ROW) {
      draw(list, order, scrollTop);
      ListRender(list, ids, 'presentations', layout);
    }
    expect(reads).not.toHaveBeenCalled();
    expect(walked).toBe(0);
  });

  it('measures again once its members, its view or its rows’ layout change', () => {
    const order = names(100);
    const list = new Node();
    draw(list, order, 0);
    ListRender(list, order, 'presentations', {});
    const reads = vi.spyOn(Node.prototype, 'getBoundingClientRect');
    const fewer = order.slice(1);
    draw(list, fewer, 0);
    const layout = {};
    ListRender(list, fewer, 'presentations', layout);
    expect(reads.mock.calls.length, 'a member gone').toBeGreaterThan(0);
    reads.mockClear();
    ListRender(list, fewer, 'books', layout);
    expect(reads.mock.calls.length, 'another view').toBeGreaterThan(0);
    reads.mockClear();
    // The chosen row taller (Add to playlist under it), nothing else changed.
    ListRender(list, fewer, 'books', {});
    expect(reads.mock.calls.length, 'its rows’ layout').toBeGreaterThan(0);
  });

  it('glides a row by its own move only, after the list scrolled and itself moved down the window', () => {
    const order = names(100);
    const layout = {};
    const list = new Node();
    draw(list, order, 0);
    ListRender(list, order, 'presentations', layout);
    draw(list, order, 10 * ROW);
    ListRender(list, order, 'presentations', layout);
    // Something above the list grew: the list lies 40 px lower, its rows where they were in it.
    draw(list, order, 10 * ROW, 140);
    ListRender(list, order, 'presentations', layout);
    // The first presentation is removed elsewhere (the list not in use): every row after it moves up one row.
    const fewer = order.slice(1);
    draw(list, fewer, 10 * ROW, 140);
    ListRender(list, fewer, 'presentations', {});
    expect(rowOf('p15').animations.at(-1)?.frames).toEqual([
      { transform: `translateY(${String(ROW)}px)` },
      { transform: 'none' },
    ]);
    // Drawn past the list's box (now 780 px down the window, the box ending at 740) where it was and where it is: it
    // moved up one row too, but out of view it never moves.
    expect(rowOf('p27').top).toBe(140 + 16 * ROW);
    expect(rowOf('p27').animations).toEqual([]);
  });
});
