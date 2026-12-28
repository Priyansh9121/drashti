import {
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  type AudienceTimerLook,
  spotOf,
  TIMER_SCALE,
  type TimerSpot,
  timerSpot,
} from '../../../../shared/messages-and-timers/timer-look';
import { Button } from '../../ui/buttons/Button';
import { cx } from '../../ui/drawing/cx';
import { stillHeld } from '../../ui/lists/still-held';
import { Field, NumberInput } from '../../ui/panels/Field';

/*
 * A timer put where it is wanted by hand (alpha.32, the owner, 28 Dec: "navigate timer via pixel/drag and other easy ways"):
 * over the Style window's picture lies a frame round the timer. It is dragged, or pulled larger at a corner; its arrow keys
 * move it by a pixel, with Shift by ten, and + and - make it larger and smaller; and its place and size stand below in
 * numbers. A timer in a corner is taken from there as soon as it is moved.
 */

/** The picture it is told in, as every measure in Drashti: full HD. */
const [WIDE, HIGH] = [1920, 1080];
/** So near to the middle, in parts of the picture's height, it goes to it. */
const NEAR = 0.012;
const HANDLES = ['-top-4 -left-4', '-top-4 -right-4', '-bottom-4 -left-4', '-bottom-4 -right-4'] as const;

interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Where the timer is drawn in `frame`, in its own points; null while none is, or while it fills the picture. */
function useTimerBox(frame: RefObject<HTMLElement | null>, off: boolean): Box | null {
  const [box, setBox] = useState<Box | null>(null);
  useEffect(() => {
    const its = frame.current;
    if (!its || off) return;
    let timer: Element | null = null;
    const measure = () => {
      const now = its.querySelector('[data-timer-box]');
      if (now !== timer) {
        if (timer) sizes.unobserve(timer);
        if (now) sizes.observe(now);
        timer = now;
      }
      const [f, t] = [its.getBoundingClientRect(), now?.getBoundingClientRect()];
      setBox((was) => {
        if (!t || f.width === 0) return null;
        const is = { left: t.left - f.left, top: t.top - f.top, width: t.width, height: t.height };
        return was && (Object.keys(is) as (keyof Box)[]).every((k) => Math.abs(was[k] - is[k]) < 0.2)
          ? was
          : is;
      });
    };
    const sizes = new ResizeObserver(measure);
    sizes.observe(its);
    // It comes a moment after the window, and moves by its style.
    const moves = new MutationObserver(measure);
    moves.observe(its, { childList: true, subtree: true, attributes: true, attributeFilter: ['style'] });
    return () => {
      sizes.disconnect();
      moves.disconnect();
    };
  }, [frame, off]);
  return off ? null : box;
}

/** The frame round the timer. `at` is told while it moves. */
export function TimerHand({
  frame,
  look,
  onMove,
}: {
  frame: RefObject<HTMLElement | null>;
  look: AudienceTimerLook;
  onMove: (spot: TimerSpot) => void;
}) {
  const box = useTimerBox(frame, look.place === 'full');
  const held = useRef<{ dx: number; dy: number; size: { from: number; scale: number } | null } | null>(null);
  const [middle, setMiddle] = useState({ across: false, down: false });
  if (!box) return null;
  const { width: wide, height: high } = frame.current?.getBoundingClientRect() ?? { width: 1, height: 1 };
  /** Where it is now: in a corner too, as it stands there. */
  const now: TimerSpot =
    look.place === 'free'
      ? spotOf(look)
      : timerSpot((box.left + box.width / 2) / wide, (box.top + box.height / 2) / high, 1.2 ** look.size);
  /** Moved there, the whole of it on the picture where it has room. */
  const move = (x: number, y: number) => {
    const inside = (v: number, half: number) => (half >= 0.5 ? 0.5 : Math.min(1 - half, Math.max(half, v)));
    onMove(timerSpot(inside(x, box.width / 2 / wide), inside(y, box.height / 2 / high), now.scale));
  };
  const letGo = (e: ReactPointerEvent<HTMLElement>) => {
    held.current = null;
    setMiddle({ across: false, down: false });
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
  };
  const take = (e: ReactPointerEvent<HTMLElement>, pulls: boolean) => {
    const f = frame.current?.getBoundingClientRect();
    if (e.button !== 0 || !f) return;
    const [x, y] = [f.left + now.x * f.width, f.top + now.y * f.height];
    // Held by where it was taken, so it never jumps under the pointer.
    held.current = {
      dx: x - e.clientX,
      dy: y - e.clientY,
      size: pulls ? { from: Math.max(8, Math.hypot(e.clientX - x, e.clientY - y)), scale: now.scale } : null,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
    e.stopPropagation();
  };
  const drag = (e: ReactPointerEvent<HTMLElement>) => {
    const [f, h] = [frame.current?.getBoundingClientRect(), held.current];
    if (!f || !h || !stillHeld(e, letGo)) return;
    if (h.size) {
      const far = Math.hypot(e.clientX - f.left - now.x * f.width, e.clientY - f.top - now.y * f.height);
      onMove(timerSpot(now.x, now.y, (h.size.scale * far) / h.size.from));
      return;
    }
    const [x, y] = [(e.clientX + h.dx - f.left) / f.width, (e.clientY + h.dy - f.top) / f.height];
    const [across, down] = [Math.abs(x - 0.5) < (NEAR * f.height) / f.width, Math.abs(y - 0.5) < NEAR];
    setMiddle({ across, down });
    move(across ? 0.5 : x, down ? 0.5 : y);
  };
  const byKey = (e: ReactKeyboardEvent) => {
    const by = e.shiftKey ? 10 : 1;
    const ways: Partial<Record<string, readonly [number, number]>> = {
      ArrowLeft: [-by, 0],
      ArrowRight: [by, 0],
      ArrowUp: [0, -by],
      ArrowDown: [0, by],
    };
    const way = ways[e.key];
    const grows = e.key === '+' || e.key === '=' ? 1.02 : e.key === '-' || e.key === '_' ? 1 / 1.02 : null;
    if (!way && grows === null) return;
    e.preventDefault();
    e.stopPropagation();
    if (way) move(now.x + way[0] / WIDE, now.y + way[1] / HIGH);
    else onMove(timerSpot(now.x, now.y, now.scale * (grows ?? 1)));
  };
  const hands = {
    onPointerMove: drag,
    onPointerUp: letGo,
    onPointerCancel: letGo,
    onLostPointerCapture: letGo,
  };
  return (
    <>
      {middle.across && (
        <span aria-hidden="true" className="absolute inset-y-0 left-1/2 border-l border-accent" />
      )}
      {middle.down && (
        <span aria-hidden="true" className="absolute inset-x-0 top-1/2 border-t border-accent" />
      )}
      <div className="absolute" style={box}>
        <button
          type="button"
          data-testid="timer-hand"
          aria-label="The timer’s place: drag it, or move it with the arrow keys"
          aria-describedby="timer-hand-hint"
          className="absolute -inset-1 cursor-grab touch-none rounded-sm border border-dashed border-white/70 outline-black/60 hover:border-solid hover:border-white active:cursor-grabbing"
          onPointerDown={(e) => {
            take(e, false);
          }}
          {...hands}
          onKeyDown={byKey}
        />
        {HANDLES.map((where, i) => (
          <span
            key={where}
            aria-hidden="true"
            data-testid="timer-hand-corner"
            className={cx(
              'absolute grid size-8 touch-none place-items-center',
              i === 0 || i === 3 ? 'cursor-nwse-resize' : 'cursor-nesw-resize',
              where,
            )}
            onPointerDown={(e) => {
              take(e, true);
            }}
            {...hands}
          >
            <span className="size-2.5 rounded-full border border-black/60 bg-white" />
          </span>
        ))}
      </div>
    </>
  );
}

/** Its place and size in numbers, for one that was put there by hand. */
export function TimerSpotFields({ spot, onMove }: { spot: TimerSpot; onMove: (spot: TimerSpot) => void }) {
  const field = (label: string, value: number, most: number, unit: string, to: (v: number) => TimerSpot) => (
    <Field label={label}>
      <NumberInput
        aria-label={label}
        unit={unit}
        min={0}
        max={most}
        value={value}
        onChange={(e) => {
          const v = e.target.valueAsNumber;
          if (Number.isFinite(v)) onMove(to(v));
        }}
      />
    </Field>
  );
  return (
    <div data-testid="timer-spot" className="flex flex-wrap items-end gap-3">
      {field('From the left', Math.round(spot.x * WIDE), WIDE, 'px', (v) =>
        timerSpot(v / WIDE, spot.y, spot.scale),
      )}
      {field('From the top', Math.round(spot.y * HIGH), HIGH, 'px', (v) =>
        timerSpot(spot.x, v / HIGH, spot.scale),
      )}
      {field('Size', Math.round(spot.scale * 100), TIMER_SCALE.max * 100, '%', (v) =>
        timerSpot(spot.x, spot.y, v / 100),
      )}
      <Button
        size="sm"
        variant="secondary"
        disabled={spot.x === 0.5 && spot.y === 0.5}
        onClick={() => {
          onMove({ ...spot, x: 0.5, y: 0.5 });
        }}
      >
        Put it in the middle
      </Button>
    </div>
  );
}
