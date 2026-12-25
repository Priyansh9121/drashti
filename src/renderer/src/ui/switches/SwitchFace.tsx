import { useLayoutEffect, useRef } from 'react';
import type { SwitchStyle } from '../../../../shared/appearance/switches/switches';
import { followShow31 } from '../../motion/showpieces/show-asked';
import { flourish31 } from '../../motion/showpieces/showpiece';
import { cx } from '../drawing/cx';
import { canvasSize, drawFace, drawStill, onward, type Size } from './face';
import type { Drawing } from './kit';

export interface FaceProps {
  name: SwitchStyle;
  drawing: Drawing;
  on: boolean;
  dark: boolean;
  dpr: number;
  /** The large one of the Appearance window. */
  large?: boolean;
  /** The small one's height. */
  h?: number;
  /** It only ever stands: another was pressed. */
  still?: boolean;
  className?: string;
}

/**
 * The picture of a drawn switch: it follows what the switch says and never holds it up. One movement a press, from
 * wherever it stands, so it can be turned round half-way; then nothing runs at all.
 */
export function SwitchFace({
  name,
  drawing,
  on,
  dark,
  dpr,
  large = false,
  h = 24,
  still = false,
  className,
}: FaceProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const at = useRef({ p: on ? 1 : 0, way: on ? 1 : -1, on });
  useLayoutEffect(() => {
    const node = canvas.current;
    if (!node) return;
    const now = at.current;
    const size: Size = { large, h, dpr, dark };
    const to = on ? 1 : 0;
    const rest = () => {
      now.p = to;
      now.way = on ? 1 : -1;
      drawStill(node, name, drawing, size, on);
    };
    const turned = now.on !== on;
    now.on = on;
    if (now.p === to || (turned && (still || !flourish31()))) {
      rest();
      return;
    }
    let next = 0;
    let last = performance.now();
    const step = (time: number) => {
      Object.assign(now, onward(now, on, Math.max(0, time - last), drawing.ms[large ? 'large' : 'small']));
      last = time;
      if (now.p === to || !flourish31()) {
        rest();
        return;
      }
      drawFace(node, drawing, size, now.p, now.way);
      next = requestAnimationFrame(step);
    };
    // From rest it leaves the way it goes; turned round, it swings into it.
    if (now.p === 1 - to) now.way = on ? 1 : -1;
    next = requestAnimationFrame(step);
    const unfollow = followShow31(() => {
      if (now.p === to || flourish31()) return;
      cancelAnimationFrame(next);
      rest();
    });
    return () => {
      cancelAnimationFrame(next);
      unfollow();
    };
  }, [name, drawing, on, dark, dpr, large, h, still]);
  const box = canvasSize({ large, h });
  return (
    <canvas
      ref={canvas}
      aria-hidden="true"
      data-switch-face={name}
      className={cx('block shrink-0', !large && 'rounded-full', className)}
      style={{ width: box.w, height: box.h }}
    />
  );
}
