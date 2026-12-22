import type * as ReactExports from 'react';
import type { PointerEvent, ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Splitter } from './Splitter';

/*
 * alpha.31: a divider with onDrag tells its owner each size on the way, and onChange (which keeps it) the last one,
 * once, however the drag ends. Without onDrag, onChange has every move, as before (splitter-targets.test.ts).
 */

vi.mock('react', async (original) => ({
  ...(await original<typeof ReactExports>()),
  useRef: (first: unknown) => ({ current: first }),
}));

type Hear = (e: PointerEvent<HTMLDivElement>) => void;
interface Handlers {
  onPointerDown: Hear;
  onPointerMove: Hear;
  onPointerUp: Hear;
  onPointerCancel: Hear;
  onLostPointerCapture: Hear;
}

function divider() {
  const kept = vi.fn();
  const dragged = vi.fn();
  const { props } = Splitter({
    value: 380,
    min: 300,
    max: 620,
    defaultValue: 380,
    label: 'Resize placeholder',
    onChange: kept,
    onDrag: dragged,
  }) as ReactElement<Handlers>;
  const target = {
    focus: vi.fn(),
    setPointerCapture: vi.fn(),
    hasPointerCapture: () => true,
    releasePointerCapture: vi.fn(),
  };
  const at = (x: number) =>
    ({
      button: 0,
      pointerId: 7,
      clientX: x,
      clientY: 0,
      currentTarget: target,
      preventDefault: vi.fn(),
    }) as unknown as PointerEvent<HTMLDivElement>;
  return { props, kept, dragged, at };
}

describe('a divider dragged, its size kept once', () => {
  for (const end of ['onPointerUp', 'onPointerCancel', 'onLostPointerCapture'] as const)
    it(`keeps the last size once as it ends by ${end}`, () => {
      const { props, kept, dragged, at } = divider();
      props.onPointerDown(at(100));
      for (const x of [110, 110, 130, 900]) props.onPointerMove(at(x));
      expect(dragged.mock.calls).toEqual([[390], [410], [620]]);
      expect(kept).not.toHaveBeenCalled();
      props[end](at(900));
      // Its pointer given back after it was let go says so once more: nothing is kept twice.
      props.onLostPointerCapture(at(900));
      expect(kept.mock.calls).toEqual([[620]]);
      props.onPointerMove(at(100));
      expect(dragged).toHaveBeenCalledTimes(3);
    });

  it('keeps nothing where it was only pressed', () => {
    const { props, kept, dragged, at } = divider();
    props.onPointerDown(at(100));
    props.onPointerMove(at(100));
    props.onPointerUp(at(100));
    expect(dragged).not.toHaveBeenCalled();
    expect(kept).not.toHaveBeenCalled();
  });
});
