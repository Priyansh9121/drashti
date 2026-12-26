import type { DataAttributes } from '../drawing/cx';
import { cx } from '../drawing/cx';
import { fromTheRight, ownNames } from '../own-names';

/**
 * Text cut off with an ellipsis when it does not fit, shown in full on hover
 * (and always read in full by screen readers). Leaves room above and below
 * for Gujarati and Devanagari marks. On hover in its title, unless systemTip
 * is false: where the window's own Tooltip round it says the whole words, so
 * two tips never disagree (the top bar's live line, StatusLine.tsx). In two `parts` only the first is cut and the second
 * stays whole: a long name, and its slide number.
 */
export function Truncate({
  text,
  className,
  systemTip = true,
  parts: [name, whole] = [],
  ...data
}: { text: string; className?: string; systemTip?: boolean; parts?: string[] } & DataAttributes) {
  return (
    <span
      title={systemTip ? text : undefined}
      className={cx(whole ? 'flex' : 'block', 'min-w-0 truncate leading-normal', className)}
      {...data}
    >
      {whole ? (
        <>
          <span className="min-w-0 truncate">{name}</span>
          <span className="max-w-full shrink-0 truncate whitespace-pre">{whole}</span>
        </>
      ) : // Its line is one: most of the window's lists are of these, and few hold such letters.
      fromTheRight(text) ? (
        ownNames(text)
      ) : (
        text
      )}
    </span>
  );
}
