import { useLayoutEffect, useRef } from 'react';
import { CONSOLE_MOTION30, CONSOLE_OUT30 } from '../../motion/console/console-motion';
import { play31 } from '../../motion/answers/answers';
import { flourish31 } from '../../motion/showpieces/showpiece';
import type { DataAttributes } from '../drawing/cx';
import { cx } from '../drawing/cx';
import './progress-forced-colors.css';
import './progress.css';

/**
 * How far a long task has got (0 to 1), with what it is. `decorative` when words
 * next to it already say how far (inside a button, say): then it is only seen.
 * As it grows, and while nothing is live, a light runs once along the part that is done; at rest it is still.
 */
export function Progress({
  value,
  label,
  decorative = false,
  className,
  ...data
}: { value: number; label: string; decorative?: boolean; className?: string } & DataAttributes) {
  const percent = Math.round(Math.min(1, Math.max(0, value)) * 100);
  const light = useRef<HTMLElement>(null);
  const was = useRef(percent);
  useLayoutEffect(() => {
    const grew = percent > was.current;
    was.current = percent;
    const node = light.current;
    if (!grew || !node || node.getAnimations().length > 0 || !flourish31()) return;
    play31(node, [{ transform: `translateX(${String(-percent)}%)` }, { transform: 'translateX(100%)' }], {
      duration: CONSOLE_MOTION30.shine,
      easing: CONSOLE_OUT30,
    });
  }, [percent]);
  const aria = decorative
    ? { 'aria-hidden': true }
    : {
        role: 'progressbar',
        'aria-label': label,
        'aria-valuemin': 0,
        'aria-valuemax': 100,
        'aria-valuenow': percent,
      };
  return (
    <div
      data-progress=""
      className={cx('h-1 overflow-hidden rounded-full bg-panel-3', className)}
      {...aria}
      {...data}
    >
      {/* Slid along by transform, not widened: a copy or an export redraws it many times a second beside the show. */}
      <div
        className="relative h-full overflow-hidden rounded-full bg-accent transition-transform"
        style={{ transform: `translateX(${percent - 100}%)` }}
      >
        <i ref={light} data-progress-light="" />
      </div>
    </div>
  );
}
