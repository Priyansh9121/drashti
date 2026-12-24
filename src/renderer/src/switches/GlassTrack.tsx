import type { CSSProperties } from 'react';
import { cx } from '../ui/cx';
import { useConsoleToggle30 } from '../ui/use-console-toggle30';
import { switchMayMove } from './may-move';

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
  const moves = switchMayMove();
  const knob = useConsoleToggle30(checked, disabled || !moves);
  return (
    <span
      aria-hidden="true"
      data-switch31="glass"
      data-on={checked ? '' : undefined}
      data-moves={moves ? '' : undefined}
      className={cx('shrink-0', className)}
      style={{ '--switch-h': `${String(h)}px` } as CSSProperties}
    >
      <span ref={knob} />
    </span>
  );
}
