import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { holdOpenTool31, toolPush31 } from './tool-accordion';

/*
 * As a sound starts, LIVE gets a row of 42 px over the open tool. The tool stays where it is drawn, before and after the
 * operator's first act: at 1280 × 720 a message's Show went down under the hand (alpha.31).
 */

const heard: (() => void)[] = [];
const frames: FrameRequestCallback[] = [];
const rows: { tell: () => void; at: object; how: object }[] = [];
const twoFrames = () => {
  for (let i = 0; i < 2; i++) for (const frame of frames.splice(0)) frame(0);
};

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(tell: () => void) {
        heard.push(tell);
      }
      observe = () => undefined;
      disconnect = () => undefined;
    },
  );
  vi.stubGlobal(
    'MutationObserver',
    class {
      constructor(readonly tell: () => void) {}
      observe = (at: object, how: object) => rows.push({ tell: this.tell, at, how });
      disconnect = () => rows.splice(0);
    },
  );
  vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => frames.push(frame));
  vi.stubGlobal('cancelAnimationFrame', () => undefined);
  vi.stubGlobal('innerWidth', 1280);
  vi.stubGlobal('innerHeight', 720);
});
afterEach(() => {
  vi.unstubAllGlobals();
  heard.length = 0;
  frames.length = 0;
  rows.length = 0;
});

/** A tool's box from `top` to `foot`, which only a notice under it moves, and what it holds: `tall`, its pads round it. */
function tool(top: number, tall: number, fitted = false) {
  const style = { paddingBlock: '' };
  const pads = () => (style.paddingBlock === '' ? [0, 0] : style.paddingBlock.split(' ').map(parseFloat));
  const holds = () => (fitted ? box.clientHeight : tall);
  let at = 0;
  const scrolls = new Set<() => void>();
  const lower = { id: 'live-lower-rows' };
  const box = {
    ownerDocument: { querySelectorAll: (which: string) => (which === '[data-live-lower]' ? [lower] : []) },
    addEventListener: (_: string, tell: () => void) => scrolls.add(tell),
    removeEventListener: (_: string, tell: () => void) => scrolls.delete(tell),
    clientWidth: 372,
    top,
    foot: 550,
    get clientHeight() {
      return this.foot - this.top;
    },
    get scrollHeight() {
      return Math.max(this.clientHeight, holds() + pads().reduce((a, b) => a + b, 0));
    },
    // As the browser has it: a box that grows cuts its scroll short.
    get scrollTop() {
      at = Math.min(at, this.scrollHeight - this.clientHeight);
      return at;
    },
    set scrollTop(to: number) {
      at = Math.max(0, to);
      for (const tell of scrolls) tell();
    },
    getBoundingClientRect() {
      return { top: this.top };
    },
  };
  const drawer = {
    style,
    getBoundingClientRect: () => ({ height: holds() + pads().reduce((a, b) => a + b, 0) }),
  };
  const panel = {
    get offsetHeight() {
      return holds();
    },
  };
  const hold = holdOpenTool31(
    box as unknown as HTMLElement,
    drawer as unknown as HTMLElement,
    panel as unknown as HTMLElement,
  );
  return {
    box,
    style,
    hold,
    /** Where the top of what the tool holds is drawn. */
    drawn: () => box.top - box.scrollTop + (pads()[0] ?? 0),
    foot: () => box.top - box.scrollTop + (pads()[0] ?? 0) + holds(),
    live: (px: number) => {
      box.top += px;
      for (const tell of heard) tell();
    },
    /** A notice comes under the tool (over 0) or goes. */
    notice: (px: number) => {
      box.foot -= px;
      for (const tell of heard) tell();
    },
  };
}

it('what the tool holds stays where it is drawn as a sound starts and as it ends, with more to scroll to or none', () => {
  for (const [tall, scrolled] of [
    [300, 0],
    [300, 42],
    [300, 162],
    [100, 0],
  ] as const) {
    const it = tool(412, tall);
    twoFrames();
    it.box.scrollTop = scrolled;
    const drawn = it.drawn();
    it.live(42);
    expect(it.drawn(), `${String(tall)} px, scrolled ${String(scrolled)}: a sound plays`).toBe(drawn);
    it.live(-42);
    expect(it.drawn(), 'it ends').toBe(drawn);
    expect(it.box.scrollTop).toBe(scrolled);
    expect(it.style.paddingBlock, 'no room is kept after it').toBe('');
    it.hold.stop();
  }
});

it('it is put right as the row comes, before any frame, and once: its size heard after that moves nothing more', () => {
  const it = tool(412, 300);
  twoFrames();
  const drawn = it.drawn();
  expect(rows.map(({ at, how }) => [at, how])).toEqual([[{ id: 'live-lower-rows' }, { childList: true }]]);
  it.box.top += 42;
  rows[0]?.tell();
  expect(it.drawn()).toBe(drawn);
  for (const tell of heard) tell();
  expect(it.drawn()).toBe(drawn);
  it.hold.stop();
  expect(rows).toEqual([]);
});

it('a tool opened while a sound plays stays as the sound ends, and is brought back no higher than it opened', () => {
  const it = tool(454, 300);
  twoFrames();
  it.live(-42);
  expect(it.drawn()).toBe(454);
  it.box.scrollTop = 30;
  it.hold.toTop();
  expect(it.drawn(), 'its opening’s own reveal').toBe(454);
  it.hold.stop();
  expect(it.style.paddingBlock, 'nothing is left on the drawer for the next tool').toBe('');
});

it('a notice that goes while a sound plays leaves the tool where it is drawn, and so does the sound as it ends', () => {
  const it = tool(412, 100);
  twoFrames();
  it.notice(40);
  const drawn = it.drawn();
  it.live(42);
  expect(it.drawn()).toBe(drawn);
  it.notice(-40);
  expect(it.drawn(), 'the box grew at its foot and cut the scroll short').toBe(drawn);
  it.live(-42);
  expect(it.drawn()).toBe(drawn);
  expect(it.style.paddingBlock).toBe('');
});

it('a tool opened scrolled over a notice stays as it goes, and as its opening brings it into view again', () => {
  const it = tool(412, 200);
  it.notice(56);
  twoFrames();
  it.box.scrollTop = 98;
  const drawn = it.drawn();
  it.notice(-56);
  expect(it.drawn()).toBe(drawn);
  it.hold.toTop();
  expect(it.drawn()).toBe(drawn);
});

it('a tool that only LIVE pushed since it was brought into view stands, until its box ends elsewhere or it holds more', () => {
  const it = tool(412, 300);
  twoFrames();
  it.hold.toTop();
  expect(it.hold.stands(), 'nothing pushed it: brought into view again, it is where it is').toBe(false);
  it.live(52);
  expect(it.hold.stands(), 'a sound starts').toBe(true);
  it.live(-52);
  expect(it.hold.stands(), 'and ends').toBe(true);
  it.notice(56);
  expect(it.hold.stands(), 'a notice came over its foot').toBe(false);
  it.notice(-56);
  expect(it.hold.stands()).toBe(true);
  it.hold.toTop();
  expect(it.hold.stands()).toBe(false);
  it.live(52);
  vi.stubGlobal('innerHeight', 760);
  expect(it.hold.stands(), 'the window is sized by hand').toBe(false);
  vi.stubGlobal('innerHeight', 720);
  it.hold.stop();
  const chat = tool(412, 0, true);
  twoFrames();
  chat.hold.toTop();
  chat.live(52);
  expect(chat.hold.stands(), 'what sizes itself by the box is measured again').toBe(false);
});

it('what sizes itself by the box keeps its foot, and its keys there with it', () => {
  const chat = tool(412, 0, true);
  twoFrames();
  const foot = chat.foot();
  chat.live(42);
  expect(chat.foot()).toBe(foot);
  expect(chat.box.scrollTop).toBe(0);
});

it('it is not held as it opens, nor as the window or the column is sized by hand, nor as only what it holds grows', () => {
  const it = tool(412, 300);
  it.live(42);
  expect(it.box.scrollTop, 'LIVE gives way as it opens').toBe(0);
  twoFrames();
  vi.stubGlobal('innerHeight', 760);
  it.live(40);
  expect(it.box.scrollTop, 'the window grows').toBe(0);
  it.box.clientWidth = 400;
  it.live(40);
  expect(it.box.scrollTop, 'the column widens').toBe(0);
  const was = { top: 412, high: 138, tall: 300, sized: '' };
  expect(toolPush31(was, { ...was, tall: 340 })).toBe(0);
  // More than the push arrives in what it holds in the same frame: held by its top, never up by what came.
  expect(toolPush31(was, { ...was, top: 454, tall: 360 })).toBe(42);
  expect(toolPush31(was, { ...was, top: 454, tall: 200 })).toBe(0);
});
