import { trackConsoleAnimation30 } from '../../motion/console/console-transition';
import { CONSOLE_LINEAR30 } from '../../motion/console/console-motion';
import { useLayoutEffect, useRef } from 'react';
import { choicePlan30, toggleSquashFrames30 } from '../../motion/console/console-choice-motion';
import { consolePointerMotion30, useConsoleMotion30 } from './use-console-motion';
import './console-choice-motion.css';

/** smooth.css --a31-knob-pressed. */
const KNOB_PRESSED31 = 1.167;

/** The knob's paint follows the already committed aria state; it never owns or delays a toggle command. */
export function useConsoleToggle30(checked: boolean, disabled: boolean | undefined) {
  const knob = useRef<HTMLSpanElement>(null),
    last = useRef(checked),
    finalLeft = useRef<number | null>(null),
    animation = useRef<Animation[]>([]);
  const enabled = useConsoleMotion30();
  useLayoutEffect(() => {
    const node = knob.current;
    if (!node) return;
    const changed = last.current !== checked;
    last.current = checked;
    const matrix = new DOMMatrixReadOnly(getComputedStyle(node).transform);
    const visual =
      finalLeft.current === null
        ? node.getBoundingClientRect().left
        : finalLeft.current + matrix.m41 + ((1 - matrix.m11) * node.offsetWidth) / 2;
    animation.current.forEach((a) => a.cancel());
    const target = node.getBoundingClientRect().left;
    finalLeft.current = target;
    const plan = choicePlan30('toggle', enabled && !disabled && consolePointerMotion30());
    if (changed && plan)
      animation.current = [
        node.animate(
          [{ transform: `translateX(${visual - target}px)` }, { transform: 'translateX(0px)' }],
          plan,
        ),
        // From the width the press gave it (smooth.css), so letting go never narrows it for a frame first.
        node.animate(toggleSquashFrames30(matrix.m11 * KNOB_PRESSED31, matrix.m22), {
          duration: plan.duration,
          easing: CONSOLE_LINEAR30,
          composite: 'add',
        }),
      ].map(trackConsoleAnimation30);
  }, [checked, enabled, disabled]);
  useLayoutEffect(() => () => animation.current.forEach((a) => a.cancel()), []);
  return knob;
}
