import { describe, expect, it } from 'vitest';
import { showFocusedControl, showFocusedRow, wholeRowScroll } from './bar-room';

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

/*
 * The arranged LIVE's split (operator/live/live-tool-split.ts; the lead's B, 16 Dec): at a squeeze the bar's room and the
 * rows after Go are given less than a row (26 px for the bar at 1024 × 645 with a cue up), and scroll in it. Keyboard
 * focus moving into either brings the focused control in whole (the lead's condition 2), by the room's own scroll alone.
 */
describe('a room shorter than its row, at the split’s squeeze', () => {
  class Short {
    readonly clientTop = 0;
    constructor(
      readonly clientHeight: number,
      public scrollTop = 0,
    ) {}
    getBoundingClientRect() {
      return { top: ROOM_TOP, bottom: ROOM_TOP + this.clientHeight };
    }
  }
  /** A box `height` tall drawn `top` down the room's content, at its scroll now. */
  const box = (room: Short, top: number, height: number) => ({
    getBoundingClientRect: () => {
      const at = ROOM_TOP + top - room.scrollTop;
      return { top: at, bottom: at + height };
    },
  });
  /** A control `height` tall, `top` down the content, given focus in a 68 px row at the top (or in no row). */
  function focusedAt(room: Short, top: number, height: number, { keyboard = true, row = true } = {}) {
    const page: { activeElement: unknown } = { activeElement: null };
    const focused = {
      matches: (selector: string) => selector === ':focus-visible' && keyboard,
      closest: (selector: string) =>
        row && selector === '[data-testid="time-bar-row"]' ? box(room, 0, ROW) : null,
      ownerDocument: page,
      getBoundingClientRect: box(room, top, height).getBoundingClientRect,
    };
    page.activeElement = focused;
    return focused;
  }

  it('the bar’s room at 26 px: Tab to the slider at the foot of its row brings the slider in whole', () => {
    const room = new Short(26);
    const frame = frames();
    showFocusedRow(room, focusedAt(room, 40, 24), frame.later);
    room.scrollTop = 40; // the browser's own focus scroll
    frame.run();
    // The row's top first (it is taller than the room), then the slider whole at the room's foot.
    expect(room.scrollTop).toBe(38);
    const slider = box(room, 40, 24).getBoundingClientRect();
    expect(slider.top).toBeGreaterThanOrEqual(ROOM_TOP);
    expect(slider.bottom).toBeLessThanOrEqual(ROOM_TOP + 26);
  });

  it('the bar’s room at 26 px: Tab to the row’s Play at its top leaves the row’s top in sight', () => {
    const room = new Short(26, 30);
    const frame = frames();
    showFocusedRow(room, focusedAt(room, 2, 24), frame.later);
    frame.run();
    expect(room.scrollTop).toBe(0);
  });

  it('the rows after Go at 40 px: Tab to Forward 15 s under the fold brings it in whole', () => {
    const room = new Short(40);
    const frame = frames();
    showFocusedControl(room, focusedAt(room, 50, 28, { row: false }), frame.later);
    expect(room.scrollTop, 'not before the frame').toBe(0);
    frame.run();
    expect(room.scrollTop).toBe(38);
  });

  it('the rows after Go at 13 px (the extreme squeeze): a control taller than the room shows its top', () => {
    const room = new Short(13, 20);
    const frame = frames();
    showFocusedControl(room, focusedAt(room, 30, 28, { row: false }), frame.later);
    frame.run();
    expect(room.scrollTop).toBe(30);
  });

  it('by a click, or focus gone by the next frame: the rows after Go never move under the pointer', () => {
    const room = new Short(40, 10);
    const frame = frames();
    showFocusedControl(room, focusedAt(room, 50, 28, { row: false, keyboard: false }), frame.later);
    const gone = focusedAt(room, 50, 28, { row: false });
    gone.ownerDocument.activeElement = null;
    showFocusedControl(room, gone, frame.later);
    frame.run();
    expect(room.scrollTop).toBe(10);
  });
});
