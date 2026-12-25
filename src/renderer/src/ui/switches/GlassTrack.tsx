import type { CSSProperties } from 'react';
import { cx } from '../drawing/cx';
import { consolePointerMotion30 } from '../buttons/use-console-motion';
import { useConsoleToggle30 } from '../buttons/use-console-toggle';

/**
 * The glass switch: styles alone (glass.css, which comes when it is chosen), at any height. It is what the colours of glass
 * have by themselves, so it answers a press as the plain one does, in the same moments and the same 240 ms.
 */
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
  const knob = useConsoleToggle30(checked, disabled);
  return (
    <span
      aria-hidden="true"
      data-switch-face="glass"
      data-on={checked ? '' : undefined}
      data-moves={consolePointerMotion30() ? '' : undefined}
      className={cx('shrink-0', className)}
      style={{ '--switch-h': `${String(h)}px` } as CSSProperties}
    >
      <span ref={knob} />
    </span>
  );
}
