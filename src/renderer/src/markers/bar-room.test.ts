import { describe, expect, it } from 'vitest';
import { showFocusedRow, wholeRowScroll } from './bar-room';

/*
 * Y02 (alpha.27; review S1 of s60-rows-ui2, n-review-s60-rows-ui2.md:43, backlog 27 item 41): LIVE keeps one bar's
 * room (PlayingBars' time-bar-room, 68 px) and scrolls the rest, so a second sound or video sits under its fold. Focus
 * scrolling alone brings the focused control in, centred if needed, never its whole row: Tab to the second row's Play
 * or Pause leaves its bar and time left cut in a room one row high (centred, 55 px down: 11 px under the fold; at the
 * nearest edge, 35 px down: all of it). Here Tab to any control of a row brings the whole row in, a frame on, after
 * the browser's own scroll; a click's focus never moves the room under the pointer. The rows as CI draws them: 68 px
 * each, 2 px apart (space-y-0.5).
 */

const ROW = 68;
const GAP = 2;
const ROOM_TOP = 300;

class Room {
  readonly clientTop = 0;
  readonly clientHeight = ROW;
  constructor(public scrollTop: number) {}
  getBoundingClientRect() {
    return { top: ROOM_TOP, bottom: ROOM_TOP + ROW };
  }
}

/** Row `n` (from 0) as drawn in `room` at its scroll now, `height` tall. */
const rowIn = (room: Room, n: number, height = ROW) => ({
  getBoundingClientRect: () => {
    const top = ROOM_TOP + n * (ROW + GAP) - room.scrollTop;
    return { top, bottom: top + height };
  },
});

/** A control of row `n` given focus: by the keyboard or not, and still focused a frame on or not. */
function control(room: Room, n: number | null, { keyboard = true, kept = true } = {}) {
  const page: { activeElement: unknown } = { activeElement: null };
  const focused = {
    matches: (selector: string) => selector === ':focus-visible' && keyboard,
    closest: (selector: string) =>
      selector === '[data-testid="time-bar-row"]' && n !== null ? rowIn(room, n) : null,
    ownerDocument: page,
  };
  if (kept) page.activeElement = focused;
  return focused;
}

/** The next frame, run by the test. */
function frames() {
  const waiting: (() => void)[] = [];
  return {
    later: (run: () => void) => {
      waiting.push(run);
    },
    run: () => {
      for (const run of waiting.splice(0)) run();
    },
  };
}

describe('the scroll that shows a row whole in LIVE’s time-bar room (Y02)', () => {
  it('the second row, under the fold: its whole height and the gap above it (70 px), not only its Play', () => {
    const room = new Room(0);
    expect(wholeRowScroll(room, rowIn(room, 1))).toBe(ROW + GAP);
  });

  it('the second row as focus scrolling leaves it, centred (55) or at the nearest edge (35): scrolled on to 70', () => {
    for (const from of [55, 35]) {
      const room = new Room(from);
      expect(wholeRowScroll(room, rowIn(room, 1)), `from ${String(from)} px`).toBe(ROW + GAP);
    }
  });

  it('the first row scrolled away (Shift+Tab back to the background, its amber time with it): back to the top', () => {
    for (const from of [70, 55, 1]) {
      const room = new Room(from);
      expect(wholeRowScroll(room, rowIn(room, 0)), `from ${String(from)} px`).toBe(0);
    }
  });

  it('a row already whole: left where it is', () => {
    const top = new Room(0);
    expect(wholeRowScroll(top, rowIn(top, 0))).toBeNull();
    const second = new Room(ROW + GAP);
    expect(wholeRowScroll(second, rowIn(second, 1))).toBeNull();
  });

  it('a row taller than the room (none at h-17): its top in sight, never its bottom alone', () => {
    const room = new Room(0);
    expect(wholeRowScroll(room, rowIn(room, 1, ROW + 30))).toBe(ROW + GAP);
  });
});

describe('a control of a row given focus in the room (Y02)', () => {
  it('by Tab, the second row’s Pause: its whole row in sight a frame on, after the browser’s own focus scroll', () => {
    const room = new Room(0);
    const frame = frames();
    showFocusedRow(room, control(room, 1), frame.later);
    expect(room.scrollTop, 'not before the frame').toBe(0);
    room.scrollTop = 55;
    frame.run();
    expect(room.scrollTop).toBe(ROW + GAP);
  });

  it('by Shift+Tab, back to the first row: the room back at its top', () => {
    const room = new Room(ROW + GAP);
    const frame = frames();
    showFocusedRow(room, control(room, 0), frame.later);
    frame.run();
    expect(room.scrollTop).toBe(0);
  });

  it('by a click (no focus ring): the room never moves under the pointer', () => {
    const room = new Room(35);
    const frame = frames();
    showFocusedRow(room, control(room, 1, { keyboard: false }), frame.later);
    frame.run();
    expect(room.scrollTop).toBe(35);
  });

  it('focus gone by the next frame, or a control in no row: nothing moves', () => {
    const room = new Room(0);
    const frame = frames();
    showFocusedRow(room, control(room, 1, { kept: false }), frame.later);
    showFocusedRow(room, control(room, null), frame.later);
    frame.run();
    expect(room.scrollTop).toBe(0);
  });
});
