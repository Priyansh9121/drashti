import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { rowTops, settleRow, slideRows } from './motion';
import { beginDragFeedback, trackStructuralPointer } from './structure-motion';

const clock = vi.hoisted(() => ({ sinceShow: 5000 }));
vi.mock('../engine/show-changed', () => ({ sinceShowChanged: () => clock.sinceShow }));

class Node extends EventTarget {
  dataset: Record<string, string> = {};
  style = { setProperty: vi.fn() };
  isConnected = true;
  scrollTop = 0;
  scrollLeft = 0;
  top = 100;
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
    return { top: this.top, left: 0, right: 300, bottom: this.top + 40, width: 300, height: 40 };
  }
  getAttribute(name: string) {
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

  it('does not invent a hover before a pointer arrives, or retain one after it leaves the window', () => {
    const target = new EventTarget();
    const pointer = trackStructuralPointer(target);
    const box = { left: 4, right: 224, top: 48, bottom: 611 };
    expect(pointer.over(box)).toBe(false);
    point(target, 'pointermove', { pointerType: 'mouse', clientX: 186, clientY: 70.5 });
    expect(pointer.over(box)).toBe(true);
    point(target, 'pointerout', { relatedTarget: null });
    expect(pointer.over(box)).toBe(false);
    point(target, 'pointermove', { pointerType: 'mouse', clientX: 186, clientY: 70.5 });
    target.dispatchEvent(new Event('blur'));
    expect(pointer.over(box)).toBe(false);
    pointer.stop();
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

  it('hears nothing once the drag is over', () => {
    beginDragFeedback(new Node() as unknown as HTMLElement)();
    expect(heard).toEqual([]);
  });
});
