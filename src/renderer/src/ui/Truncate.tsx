import type { DataAttributes } from './cx';
import { cx } from './cx';

/**
 * Text cut off with an ellipsis when it does not fit, shown in full on hover
 * (and always read in full by screen readers). Leaves room above and below
 * for Gujarati and Devanagari marks. On hover in its title, unless systemTip
 * is false: where the window's own Tooltip round it says the whole words, so
 * two tips never disagree (the top bar's live line, StatusLine.tsx). Its last words `tail` stay whole, and what is
 * before them is cut: a long name's slide number.
 */
export function Truncate({
  text,
  className,
  systemTip = true,
  tail = '',
  ...data
}: { text: string; className?: string; systemTip?: boolean; tail?: string } & DataAttributes) {
  return (
    <span
      title={systemTip ? text : undefined}
      className={cx('min-w-0 truncate leading-normal', tail ? 'flex' : 'block', className)}
      {...data}
    >
      {tail ? (
        <>
          <span className="min-w-0 truncate">{text.slice(0, -tail.length)}</span>
          <span className="max-w-full shrink-0 truncate whitespace-pre">{tail}</span>
        </>
      ) : (
        text
      )}
    </span>
  );
}
