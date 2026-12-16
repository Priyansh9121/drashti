import type { DataAttributes } from './cx';
import { cx } from './cx';

/**
 * Text cut off with an ellipsis when it does not fit, shown in full on hover
 * (and always read in full by screen readers). Leaves room above and below
 * for Gujarati and Devanagari marks. On hover in its title, unless systemTip
 * is false: where the window's own Tooltip round it says the whole words, so
 * two tips never disagree (the top bar's live line, StatusLine.tsx).
 */
export function Truncate({
  text,
  className,
  systemTip = true,
  ...data
}: { text: string; className?: string; systemTip?: boolean } & DataAttributes) {
  return (
    <span
      title={systemTip ? text : undefined}
      className={cx('block min-w-0 truncate leading-normal', className)}
      {...data}
    >
      {text}
    </span>
  );
}
