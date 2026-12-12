import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react';
import { cx } from './cx';
import { Truncate } from './Truncate';
import './list-row-forced-colors.css';

/*
 * A row's states draw in the window's state tokens (alpha.28 UI pass, audit middle M1/M2): hover and marked in
 * --state-hover, chosen and a drop in --state-fill, pressed in --state-press (styles/look-depth.css; the slide editor's,
 * editor/editor-looks.css). White and its eight colour combos have one colour for panel, panel-2 and panel-3, so a row
 * drawn in those alone showed no hover, no chosen fill and no marked fill there; the state tokens are mixes of the
 * look's own colours, distinct in every look. Outside a window that sets them, the panel colours as before.
 *
 * A row in a list (presentations, playlist items, media, themes, props):
 * a button that can be the one shown (selected), one of several marked,
 * and dragged. It never says "live" by colour alone: put a LiveBadge in it (the open playlist's rows, since alpha.24:
 * an edge and a LiveDot, which only the row that is up has). The one shown has an edge in the
 * appearance's second colour (Session 42), kept apart from LIVE's red by the rules.
 */

export interface ListRowProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'title'> {
  /** The row whose content is shown elsewhere (the slides in the middle, the editor). */
  selected?: boolean;
  /** Marked as one of several (Cmd/Ctrl-click, Shift-click). */
  marked?: boolean;
  /** Something being dragged would land on it. */
  dropTarget?: boolean;
  /** The main line: text is cut off neatly and shown in full on hover. */
  title: ReactNode;
  subtitle?: ReactNode;
  /** Before the text: an icon, a colour, a drag handle. */
  leading?: ReactNode;
  /** After the text: badges, counts. */
  trailing?: ReactNode;
  density?: 'compact' | 'comfortable';
  ref?: Ref<HTMLButtonElement>;
}

export function rowClass({
  selected = false,
  marked = false,
  dropTarget = false,
}: {
  selected?: boolean;
  marked?: boolean;
  dropTarget?: boolean;
}): string {
  return cx(
    // d-row (alpha.28 UI pass): the row's rail and its warm field pointed at (ui/motion.css).
    'd-row w-full rounded-md border text-left transition-colors',
    dropTarget
      ? 'list-row-drop border-accent bg-(--state-fill,var(--color-panel-3))'
      : selected
        ? 'list-row-selected border-second/70 bg-(--state-fill,var(--color-panel-3))'
        : marked
          ? 'list-row-marked border-line-strong bg-(--state-hover,var(--color-panel-2))'
          : 'border-transparent hover:bg-(--state-hover,var(--color-panel-2))',
    // Pressed: a step deeper at once, colour only, so it is safe on a show control (Sutra's press, audit middle 2-C).
    'active:bg-(--state-press,var(--color-panel-3))',
  );
}

export function ListRow({
  selected,
  marked,
  dropTarget,
  title,
  subtitle,
  leading,
  trailing,
  density = 'comfortable',
  className,
  type = 'button',
  ...props
}: ListRowProps) {
  return (
    <button
      type={type}
      className={cx(
        rowClass({ selected, marked, dropTarget }),
        'flex items-center gap-2',
        density === 'compact' ? 'min-h-8 px-2 py-1' : 'min-h-11 px-2.5 py-1.5',
        className,
      )}
      {...props}
    >
      {leading && <span className="flex shrink-0 items-center">{leading}</span>}
      <span className="min-w-0 flex-1">
        {typeof title === 'string' ? <Truncate text={title} className="text-sm font-medium" /> : title}
        {subtitle !== undefined && subtitle !== null && (
          <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted">{subtitle}</span>
        )}
      </span>
      {trailing && <span className="flex shrink-0 items-center gap-1">{trailing}</span>}
    </button>
  );
}
