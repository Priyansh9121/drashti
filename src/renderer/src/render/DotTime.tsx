import type { ReactNode, RefObject } from 'react';
import { memo, useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { clockHeld, engineNow, onClockJump } from './clock';
import {
  type Board,
  boardChange,
  boardOf,
  LAMP_FADE_MS,
  LAMP_SIZE,
  lampFrame,
  lampPath,
  LAMPS_DOWN,
  SETTLE_MS,
  settleFrame,
} from './timer-dots';

/*
 * A time as a board of round lamps (alpha.31, render/timer-dots.ts), in one picture of a few paths: every lamp faintly
 * there, the lit ones in the timer's own colour with a soft light round them, and, for 120 ms as a second turns, the
 * lamps coming on and those going out, each with its board's light. Only those two change frame by frame, from the engine's clock, and only their
 * opacity: nothing is measured, and between two seconds nothing is drawn.
 */

/** An unlit lamp: small and faint, so the lit ones are read from far. */
const UNLIT = { size: 0.4, strength: 0.24 };
/** The soft light round lit lamps, from its edge in: each a little stronger (no blur: a blur costs an old computer). */
const GLOW = [
  { size: 1.8, strength: 0.04 },
  { size: 1.5, strength: 0.05 },
  { size: 1.25, strength: 0.07 },
  { size: 1.04, strength: 0.1 },
] as const;

/** Frame by frame from `at` (the engine's clock) for `length` ms, and after every drawing; null: at rest. */
function useFrames(at: number | null, length: number, draw: (t: number) => void): void {
  const paint = useCallback((): boolean => {
    const t = at === null ? Infinity : engineNow() - at;
    draw(t);
    return t < length && !clockHeld();
  }, [at, length, draw]);
  useEffect(() => {
    let frame = 0;
    const tick = () => {
      cancelAnimationFrame(frame);
      if (paint()) frame = requestAnimationFrame(tick);
    };
    tick();
    const off = onClockJump(tick);
    return () => {
      off();
      cancelAnimationFrame(frame);
    };
  }, [paint]);
  useLayoutEffect(() => {
    paint();
  });
}

/** The light round a board's lit lamps, all of them at once: where two meet it is no brighter. */
const Glow = memo(function Glow({ d }: { d: string }) {
  return GLOW.map((g) => <path key={g.size} d={d} strokeWidth={g.size} opacity={g.strength} />);
});

/** The board `text` makes, `pitch` px from lamp to lamp; its lamps change from `was` to it, from `at` on. */
export function DotTime({
  text,
  was,
  at,
  pitch,
  color,
  testId,
}: {
  text: string;
  was: string | null;
  at: number | null;
  pitch: number;
  color: string;
  testId: string | undefined;
}) {
  const on = useRef<SVGGElement>(null);
  const off = useRef<SVGGElement>(null);
  const draw = useCallback((t: number) => {
    const f = lampFrame(t);
    if (on.current) on.current.style.opacity = f.on < 1 ? String(f.on) : '';
    if (off.current) {
      off.current.style.opacity = String(f.off);
      off.current.style.display = f.off > 0 ? '' : 'none';
    }
  }, []);
  useFrames(at, LAMP_FADE_MS, draw);
  const board = boardOf(text);
  if (!board) return null;
  const before = was === null ? null : boardOf(was);
  const change = boardChange(board, before);
  return (
    <svg
      data-testid={testId}
      data-time={text}
      data-digits="dots"
      role="img"
      aria-label={text}
      {...boardBox(board, pitch)}
      stroke={color}
    >
      <path data-lamps="unlit" d={lampPath(board.lamps)} strokeWidth={UNLIT.size} opacity={UNLIT.strength} />
      <g ref={off}>
        {before && change.off.length > 0 && (
          <>
            <Glow d={lampPath(before.lit)} />
            <path data-lamps="off" d={lampPath(change.off)} strokeWidth={LAMP_SIZE} />
          </>
        )}
      </g>
      <g ref={on}>
        <Glow d={lampPath(board.lit)} />
        {change.on.length > 0 && <path data-lamps="on" d={lampPath(change.on)} strokeWidth={LAMP_SIZE} />}
      </g>
      <path data-lamps="lit" d={lampPath(change.steady)} strokeWidth={LAMP_SIZE} />
    </svg>
  );
}

const boardBox = (board: Board, pitch: number) => ({
  viewBox: `0 0 ${String(board.across)} ${String(LAMPS_DOWN)}`,
  width: board.across * pitch,
  height: LAMPS_DOWN * pitch,
  fill: 'none',
  strokeLinecap: 'round' as const,
  style: { display: 'block', overflow: 'visible', flexShrink: 0 } as const,
});

/** In the middle of the screen, over whatever else is there. */
const MIDDLE = { gridArea: '1 / 1', display: 'grid', placeItems: 'center' } as const;

/**
 * What stands in the middle now, settling into its place from `at` (a fade, and with `grows` from a little bigger),
 * while what stood there before (`leaving`) goes. At rest when `at` is null, and nothing of what left is kept.
 */
export function Settling({
  at,
  grows,
  leaving,
  children,
}: {
  at: number | null;
  grows: boolean;
  leaving: ReactNode;
  children: ReactNode;
}) {
  const now = useRef<HTMLDivElement>(null);
  const was = useRef<HTMLDivElement>(null);
  const draw = useCallback(
    (t: number) => {
      const f = settleFrame(t);
      const moving = t < SETTLE_MS;
      settle(now, moving ? f.opacity : 1, moving && grows ? f.scale : 1, moving);
      if (was.current) {
        was.current.style.opacity = String(f.leaving);
        was.current.style.display = f.leaving > 0 ? 'grid' : 'none';
      }
    },
    [grows],
  );
  useFrames(at, SETTLE_MS, draw);
  return (
    <>
      {leaving !== null && (
        <div ref={was} data-leaving="" aria-hidden="true" style={MIDDLE}>
          {leaving}
        </div>
      )}
      <div ref={now} style={MIDDLE}>
        {children}
      </div>
    </>
  );
}

function settle(ref: RefObject<HTMLElement | null>, opacity: number, scale: number, moving: boolean): void {
  const el = ref.current;
  if (!el) return;
  el.style.opacity = opacity < 1 ? String(opacity) : '';
  el.style.transform = scale === 1 ? '' : `scale(${String(Math.round(scale * 10_000) / 10_000)})`;
  el.style.willChange = moving ? 'transform, opacity' : '';
}
