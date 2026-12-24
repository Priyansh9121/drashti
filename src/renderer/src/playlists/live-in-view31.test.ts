import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useDragging } from './drag';
import { liveInView, watchHand } from './live-in-view31';

/*
 * LIVE comes into view as it changes, but never under a hand (alpha.31, the hard testing's field "crowd"): the list
 * wound itself under a mouse on its way to a slide, and another slide went up than the one meant, or none.
 */
const page = new EventTarget();
const inList = {};
const nextButton = {};
let x = 0;
const mouse = (type: string, over: object, buttons = 0, more: object = {}) => {
  x += 1;
  const event = Object.assign(new Event(type), { buttons, screenX: x, screenY: 0, ...more });
  Object.defineProperty(event, 'target', { value: over });
  page.dispatchEvent(event);
};
const scrollIntoView = vi.fn();
const inRow = {};
/** What is drawn where the middle of the row is: its own words, or, the row out of sight, what lies over that place. */
let drawnThere: object | null = null;
const row = {
  closest: () => ({ contains: (one: object) => one === inList || one === inRow }),
  contains: (one: object | null) => one === inRow,
  getBoundingClientRect: () => ({ left: 10, top: 20, width: 100, height: 40 }),
  ownerDocument: {
    elementFromPoint: (across: number, down: number) => (across === 60 && down === 40 ? drawnThere : null),
  },
  scrollIntoView,
} as unknown as Element;

beforeEach(() => {
  vi.useFakeTimers();
  scrollIntoView.mockClear();
  drawnThere = null;
  watchHand(page);
  mouse('pointermove', nextButton);
});
afterEach(() => {
  useDragging.setState({ on: false });
  vi.useRealTimers();
});

it('at once, in the same frame: no hand on the list, or one resting there', () => {
  liveInView(row);
  expect(scrollIntoView).toHaveBeenCalledExactlyOnceWith({ block: 'nearest', behavior: 'instant' });
  // Next pressed with the mouse: it moves, but not in the list.
  mouse('pointerdown', nextButton, 1);
  liveInView(row);
  expect(scrollIntoView).toHaveBeenCalledTimes(2);
  mouse('pointermove', inList);
  vi.advanceTimersByTime(1000);
  liveInView(row);
  expect(scrollIntoView).toHaveBeenCalledTimes(3);
});

it('never as the mouse goes for a slide or holds one: once it has rested', () => {
  mouse('pointermove', inList);
  liveInView(row);
  vi.advanceTimersByTime(300);
  mouse('pointerdown', inList, 1);
  vi.advanceTimersByTime(5000);
  expect(scrollIntoView, 'held').not.toHaveBeenCalled();
  mouse('pointerup', inList);
  vi.advanceTimersByTime(500);
  expect(scrollIntoView, 'just let go').not.toHaveBeenCalled();
  vi.advanceTimersByTime(500);
  expect(scrollIntoView).toHaveBeenCalledOnce();
  vi.advanceTimersByTime(5000);
  expect(scrollIntoView, 'once').toHaveBeenCalledOnce();
});

it('nor while the list is rolled, or something is dragged', () => {
  mouse('wheel', inList);
  liveInView(row);
  expect(scrollIntoView).not.toHaveBeenCalled();
  useDragging.setState({ on: true });
  vi.advanceTimersByTime(5000);
  expect(scrollIntoView).not.toHaveBeenCalled();
  useDragging.setState({ on: false });
  vi.advanceTimersByTime(200);
  expect(scrollIntoView).toHaveBeenCalledOnce();
});

it('nor just after a drag that began elsewhere, or whose row another computer took out: its end is told there', () => {
  vi.stubGlobal('document', { elementFromPoint: () => inList });
  mouse('dragend', nextButton);
  liveInView(row);
  vi.advanceTimersByTime(600);
  vi.unstubAllGlobals();
  expect(scrollIntoView).not.toHaveBeenCalled();
  vi.advanceTimersByTime(300);
  expect(scrollIntoView).toHaveBeenCalledOnce();
});

it('nor under a finger winding the list, of which the touches alone are told', () => {
  mouse('pointerdown', inList, 1);
  mouse('pointercancel', inList);
  mouse('touchmove', inList, 0, { touches: [{}] });
  liveInView(row);
  vi.advanceTimersByTime(5000);
  expect(scrollIntoView).not.toHaveBeenCalled();
  mouse('touchend', inList, 0, { touches: [] });
  vi.advanceTimersByTime(900);
  expect(scrollIntoView).toHaveBeenCalledOnce();
});

it('at once again and again under a mouse that rests, though the list moves under it', () => {
  const rests = { screenX: -5 };
  mouse('pointermove', inList, 0, rests);
  vi.advanceTimersByTime(1000);
  for (const time of [1, 2, 3]) {
    liveInView(row);
    expect(scrollIntoView).toHaveBeenCalledTimes(time);
    mouse('pointermove', inList, 0, rests);
  }
});

it('never back to a slide that was in sight as it went live: the hand that pressed it has rolled on to look ahead', () => {
  drawnThere = inRow;
  mouse('pointerdown', inRow, 1);
  mouse('pointerup', inRow);
  liveInView(row);
  // Rolled on to the next song, LIVE out of sight by now, and at rest there to read it.
  vi.advanceTimersByTime(300);
  mouse('wheel', inList);
  drawnThere = nextButton;
  vi.advanceTimersByTime(5000);
  expect(scrollIntoView).not.toHaveBeenCalled();
});

it('nor back to one pressed by its last strip at the edge of the list, its middle out of sight', () => {
  drawnThere = nextButton;
  mouse('pointerdown', inRow, 1);
  mouse('pointerup', inRow);
  liveInView(row);
  vi.advanceTimersByTime(300);
  mouse('wheel', inList);
  vi.advanceTimersByTime(5000);
  expect(scrollIntoView).not.toHaveBeenCalled();
});

it('not at all once it is live no more', () => {
  mouse('pointermove', inList);
  liveInView(row)?.();
  vi.advanceTimersByTime(5000);
  expect(scrollIntoView).not.toHaveBeenCalled();
});
