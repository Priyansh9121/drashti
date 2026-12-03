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
  const pointer = (x: number, y: number, button = 0) =>
    ({
      button,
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

  it.each([
    ['vertical', 1],
    ['vertical', -1],
    ['horizontal', 1],
    ['horizontal', -1],
  ] as const)(
    '%s, grow %s: retains axis arrows, Shift, Home/End, reset and normal Tab',
    (orientation, grow) => {
      const { handlers, changed, key } = handle(orientation, grow);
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
      handlers.onDoubleClick();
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
      } else handlers.onDoubleClick();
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
