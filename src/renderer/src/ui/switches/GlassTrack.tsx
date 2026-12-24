import type { CSSProperties } from 'react';
import { flourish31 } from '../../motion/showpiece31';
import { cx } from '../cx';
import { useConsoleToggle30 } from '../use-console-toggle30';

/** The glass switch: styles alone (glass.css, which comes when it is chosen), at any height. */
export function GlassTrack({
  checked,
  disabled = false,
  h,
  className,
}: {
  checked: boolean;
  disabled?: boolean | undefined;
  h: number;
  className?: string;
}) {
  const moves = flourish31();
  const knob = useConsoleToggle30(checked, disabled || !moves);
  return (
    <span
      aria-hidden="true"
      data-switch-face="glass"
      data-on={checked ? '' : undefined}
      data-moves={moves ? '' : undefined}
      className={cx('shrink-0', className)}
      style={{ '--switch-h': `${String(h)}px` } as CSSProperties}
    >
      <span ref={knob} />
    </span>
  );
}
