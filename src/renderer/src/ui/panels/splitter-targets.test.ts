import type * as ReactExports from 'react';
import type { KeyboardEvent, PointerEvent, ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Splitter } from './Splitter';

// Exercise the real handlers without a browser; the e2e spec measures the actual painted/hit geometry.
vi.mock('react', async (original) => ({
  ...(await original<typeof ReactExports>()),
  useRef: () => ({ current: null }),
}));

interface PointerStub extends PointerEvent<HTMLDivElement> {
  preventDefault: () => void;
}
interface KeyStub extends KeyboardEvent<HTMLDivElement> {
  preventDefault: () => void;
  stopPropagation: () => void;
}

interface Handlers {
  role: string;
  tabIndex: number;
  'aria-orientation': string;
  'aria-label': string;
  'aria-valuenow': number;
  'aria-valuemin': number;
  'aria-valuemax': number;
  onPointerDown: (e: PointerEvent<HTMLDivElement>) => void;
  onPointerMove: (e: PointerEvent<HTMLDivElement>) => void;
  onPointerUp: (e: PointerEvent<HTMLDivElement>) => void;
  onPointerCancel: (e: PointerEvent<HTMLDivElement>) => void;
  onLostPointerCapture: (e: PointerEvent<HTMLDivElement>) => void;
  onKeyDown: (e: KeyboardEvent<HTMLDivElement>) => void;
  onDoubleClick: () => void;
}

function handle(
  orientation: 'vertical' | 'horizontal' = 'vertical',
  grow: 1 | -1 = 1,
  { value = 380, max = 620 }: { value?: number; max?: number } = {},
) {
  const changed = vi.fn();
  const element = Splitter({
    value,
    min: 300,
    max,
    defaultValue: 380,
    label: 'Resize placeholder',
    orientation,
    grow,
    onChange: changed,
  }) as ReactElement<Handlers>;
  const captures = new Set<number>();
  const target = {
    focus: vi.fn(),
    setPointerCapture: vi.fn((id: number) => captures.add(id)),
    hasPointerCapture: (id: number) => captures.has(id),
    releasePointerCapture: vi.fn((id: number) => captures.delete(id)),
  };
  // As Chromium gives it: on a move, `buttons` says what is still held (1, the left one).
  const pointer = (x: number, y: number, button = 0, buttons = 1) =>
    ({
      button,
      buttons,
      pointerId: 7,
      clientX: x,
      clientY: y,
      currentTarget: target,
      preventDefault: vi.fn(),
    }) as unknown as PointerStub;
  const key = (key: string, shiftKey = false) =>
    ({
      key,
      shiftKey,
      preventDefault: vi.fn(),
      stopPropagation: vi.fn(),
    }) as unknown as KeyStub;
  return { handlers: element.props, changed, target, pointer, key };
}

/** A double-click as Chromium gives it: two presses, then the word that it was one. */
function twice({ handlers, pointer }: Pick<ReturnType<typeof handle>, 'handlers' | 'pointer'>) {
  for (let press = 0; press < 2; press++) {
    handlers.onPointerDown(pointer(0, 0));
    handlers.onPointerUp(pointer(0, 0));
  }
  handlers.onDoubleClick();
}

describe('splitters: target geometry keeps the original resize behavior', () => {
  it.each([
    ['vertical', 1],
    ['vertical', -1],
    ['horizontal', 1],
    ['horizontal', -1],
  ] as const)(
    '%s, grow %s: captures a press at its actual pointer coordinate and clamps the drag',
    (orientation, grow) => {
      const { handlers, changed, target, pointer } = handle(orientation, grow);
      const down = pointer(23.5, 0.5);
      handlers.onPointerDown(down);
      expect(down.preventDefault).toHaveBeenCalledOnce();
      expect(target.focus).toHaveBeenCalledOnce();
      expect(target.setPointerCapture).toHaveBeenCalledWith(7);
      handlers.onPointerMove(
        pointer(orientation === 'vertical' ? 43.5 : 23.5, orientation === 'horizontal' ? 20.5 : 0.5),
      );
      expect(changed).toHaveBeenLastCalledWith(380 + 20 * grow);
      handlers.onPointerMove(pointer(10_000, 10_000));
      expect(changed).toHaveBeenLastCalledWith(grow === 1 ? 620 : 300);
      handlers.onPointerUp(pointer(10_000, 10_000));
      expect(target.releasePointerCapture).toHaveBeenCalledWith(7);
      changed.mockClear();
      handlers.onPointerMove(pointer(50, 50));
      expect(changed).not.toHaveBeenCalled();
    },
  );

  it('ignores secondary presses and cancels capture without another resize', () => {
    const { handlers, changed, target, pointer } = handle();
    handlers.onPointerDown(pointer(0, 0, 2));
    handlers.onPointerMove(pointer(30, 30));
    expect(target.focus).not.toHaveBeenCalled();
    expect(changed).not.toHaveBeenCalled();
    handlers.onPointerDown(pointer(0, 0));
    handlers.onPointerCancel(pointer(0, 0));
    handlers.onPointerMove(pointer(30, 30));
    expect(target.releasePointerCapture).toHaveBeenCalledWith(7);
    expect(changed).not.toHaveBeenCalled();
  });

  it('a button let go where it never heard it, and a lost hold: the mouse going over it resizes nothing (alpha.31)', () => {
    for (const [what, buttons] of [
      ['onPointerMove', 0],
      ['onLostPointerCapture', 0],
    ] as const) {
      const { handlers, changed, pointer } = handle();
      handlers.onPointerDown(pointer(0, 0));
      handlers.onPointerMove(pointer(20, 0));
      expect(changed).toHaveBeenLastCalledWith(400);
      changed.mockClear();
      handlers[what](pointer(40, 0, -1, buttons));
      handlers.onPointerMove(pointer(60, 0));
      expect(changed, what).not.toHaveBeenCalled();
    }
  });

  it.each([
    ['vertical', 1],
    ['vertical', -1],
    ['horizontal', 1],
    ['horizontal', -1],
  ] as const)(
    '%s, grow %s: retains axis arrows, Shift, Home/End, reset and normal Tab',
    (orientation, grow) => {
      const { handlers, changed, key, pointer } = handle(orientation, grow);
      const more = orientation === 'vertical' ? 'ArrowRight' : 'ArrowDown';
      const less = orientation === 'vertical' ? 'ArrowLeft' : 'ArrowUp';
      for (const [name, shift, value] of [
        [more, false, 380 + 16 * grow],
        [less, false, 380 - 16 * grow],
        [more, true, 380 + 64 * grow],
        [less, true, 380 - 64 * grow],
        ['Home', false, 300],
        ['End', false, 620],
        ['Enter', false, 380],
      ] as const) {
        const event = key(name, shift);
        handlers.onKeyDown(event);
        expect(changed).toHaveBeenLastCalledWith(value);
        expect(event.preventDefault).toHaveBeenCalledOnce();
        expect(event.stopPropagation).toHaveBeenCalledOnce();
      }
      twice({ handlers, pointer });
      expect(changed).toHaveBeenLastCalledWith(380);
      changed.mockClear();
      const tab = key('Tab');
      handlers.onKeyDown(tab);
      expect(tab.preventDefault).not.toHaveBeenCalled();
      expect(tab.stopPropagation).not.toHaveBeenCalled();
      expect(changed).not.toHaveBeenCalled();
      expect(handlers).toMatchObject({
        role: 'separator',
        tabIndex: 0,
        'aria-orientation': orientation,
        'aria-label': 'Resize placeholder',
        'aria-valuenow': 380,
        'aria-valuemin': 300,
        'aria-valuemax': 620,
      });
    },
  );

  /*
   * U02 (lead-decisions.md, 2 Dec ~17:10; the lead's ruling A, 2 Dec): in a window too narrow for the default (the live
   * column at 1024 has room for 364 of its 380), putting the size back, by Enter or a double-click, asks for the default
   * itself. Layout.tsx clamps what it shows to the room there is and keeps what was asked for, so a wider window shows
   * the default again. A drag, the arrows, Home and End still stop at the room there is.
   */
  it.each([
    ['vertical', 'Enter'],
    ['vertical', 'a double-click'],
    ['horizontal', 'Enter'],
    ['horizontal', 'a double-click'],
  ] as const)(
    '%s: put back by %s in a narrow window, it asks for the default, not the room there is',
    (orientation, reset) => {
      const { handlers, changed, key, pointer } = handle(orientation, 1, { value: 300, max: 364 });
      if (reset === 'Enter') {
        const enter = key('Enter');
        handlers.onKeyDown(enter);
        expect(enter.preventDefault).toHaveBeenCalledOnce();
        expect(enter.stopPropagation).toHaveBeenCalledOnce();
      } else twice({ handlers, pointer });
      expect(changed).toHaveBeenLastCalledWith(380);
      handlers.onKeyDown(key('End'));
      expect(changed).toHaveBeenLastCalledWith(364);
      handlers.onKeyDown(key('ArrowRight', true));
      expect(changed).toHaveBeenLastCalledWith(364);
      handlers.onPointerDown(pointer(0, 0));
      handlers.onPointerMove(pointer(10_000, 10_000));
      expect(changed).toHaveBeenLastCalledWith(364);
    },
  );
});

/*
 * alpha.33 (the 2,500 random acts, seed 1): Cancel pressed twice in a dialog that lay over LIVE's divider. The first press
 * shut the dialog, the second landed on the divider, and Chromium says "double-click" to what the second is on: LIVE's
 * width was put back, and Back and Next moved with it.
 */
describe('splitters: a double-click is its own only when both presses were on it', () => {
  it('begun on what lay over it, or with a press of before the focus went elsewhere, it puts nothing back', () => {
    const { handlers, changed, pointer } = handle('vertical', -1, { value: 500 });
    const press = () => {
      handlers.onPointerDown(pointer(0, 0));
      handlers.onPointerUp(pointer(0, 0));
    };
    press();
    handlers.onDoubleClick();
    expect(changed).not.toHaveBeenCalled();
    // A drag of before, then a dialog, and its Cancel twice.
    (handlers as unknown as { onBlur: () => void }).onBlur();
    press();
    handlers.onDoubleClick();
    expect(changed).not.toHaveBeenCalled();
    // Both on it.
    (handlers as unknown as { onBlur: () => void }).onBlur();
    twice({ handlers, pointer });
    expect(changed).toHaveBeenCalledExactlyOnceWith(380);
  });
});

/*
 * K25 (bh-opui, 17 Dec; the K22 class): a drag leaves the splitter focused (ui29 R4), and its arrows there were the
 * splitter's, so → after widening a column mid-sabha moved the column, not the slide. Now a splitter a drag focused
 * leaves its arrows (Shift with them too: Next and Previous item) to the window's keys until the focus leaves it; one
 * the keyboard reached resizes with them, as above. With Cmd, Ctrl or Alt no key is a splitter's (⌘↩, Go cued video,
 * put the width back).
 */
describe('splitters: a drag leaves the show its keys (K25)', () => {
  it.each([
    ['vertical', 'ArrowRight', 'ArrowLeft'],
    ['horizontal', 'ArrowDown', 'ArrowUp'],
  ] as const)(
    '%s: after a drag, %s and %s are the window’s until the focus leaves it',
    (orientation, more, less) => {
      const { handlers, changed, key, pointer } = handle(orientation);
      handlers.onPointerDown(pointer(0, 0));
      handlers.onPointerUp(pointer(0, 0));
      changed.mockClear();
      for (const [name, shift] of [
        [more, false],
        [less, false],
        [more, true],
        [less, true],
      ] as const) {
        const event = key(name, shift);
        handlers.onKeyDown(event);
        expect(event.preventDefault, `${name}${shift ? ' with Shift' : ''}`).not.toHaveBeenCalled();
        expect(event.stopPropagation, `${name}${shift ? ' with Shift' : ''}`).not.toHaveBeenCalled();
      }
      expect(changed).not.toHaveBeenCalled();
      // Home, End and Enter are no show keys: still the splitter's.
      handlers.onKeyDown(key('End'));
      expect(changed).toHaveBeenLastCalledWith(620);
      // The keyboard's again once the focus has left it (Tab away, and back).
      (handlers as unknown as { onBlur: () => void }).onBlur();
      const back = key(more);
      handlers.onKeyDown(back);
      expect(back.preventDefault).toHaveBeenCalledOnce();
      expect(changed).toHaveBeenLastCalledWith(396);
      handlers.onKeyDown(key(less));
      expect(changed).toHaveBeenLastCalledWith(364);
    },
  );

  it('with Cmd, Ctrl or Alt, no key is a splitter’s, however it was focused (⌘↩ is Go cued video)', () => {
    const { handlers, changed, key } = handle();
    for (const mod of ['metaKey', 'ctrlKey', 'altKey'] as const)
      for (const name of ['Enter', 'ArrowRight', 'Home']) {
        const event = Object.assign(key(name), { [mod]: true });
        handlers.onKeyDown(event);
        expect(event.preventDefault, `${mod} ${name}`).not.toHaveBeenCalled();
        expect(event.stopPropagation, `${mod} ${name}`).not.toHaveBeenCalled();
      }
    expect(changed).not.toHaveBeenCalled();
  });
});

/*
 * K26 (bh-opui, 17 Dec; review-2's residual of K22 and K25): a window blur (Cmd+Tab to the stream or the chat, or
 * another Drashti window) blurs the focused splitter too, and on the way back the same splitter has the keyboard
 * again. Its drag's mark stays: → is still Next slide there. A blur inside the window (Tab away) gives the arrows back.
 */
describe('splitters: a window blur keeps a drag’s mark (K26)', () => {
  it('a blur while the window has no focus leaves the arrows the window’s; a blur inside it gives them back', () => {
    const { handlers, changed, key, pointer } = handle();
    const onBlur = (handlers as unknown as { onBlur: () => void }).onBlur;
    const windowFocused = { now: true };
    vi.stubGlobal('document', { hasFocus: () => windowFocused.now });
    try {
      handlers.onPointerDown(pointer(0, 0));
      handlers.onPointerUp(pointer(0, 0));
      changed.mockClear();
      // Cmd+Tab away: the window, and so the splitter, loses the focus; back again, the same splitter has it.
      windowFocused.now = false;
      onBlur();
      windowFocused.now = true;
      const right = key('ArrowRight');
      handlers.onKeyDown(right);
      expect(right.preventDefault).not.toHaveBeenCalled();
      expect(changed).not.toHaveBeenCalled();
      // Tab away inside the window, and back: reached by the keyboard, → resizes.
      onBlur();
      handlers.onKeyDown(key('ArrowRight'));
      expect(changed).toHaveBeenLastCalledWith(396);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
