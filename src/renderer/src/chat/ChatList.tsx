import type { Ref, UIEventHandler } from 'react';
import { cx } from '../ui/drawing/cx';
import { Trash2 } from '../ui/drawing/icons';
import type { ChatRow } from './chat-view';

/*
 * The operator's chat list (QA23-CHAT-1): the day's messages as a WhatsApp group shows them, newest at the bottom: the
 * operator's own on the right, others' on the left with the sender's name above the first of each run, the time under
 * each. Every word from a phone is shown as words (React's text, never HTML), and wraps rather than being cut short.
 * A log for a screen reader: each message says who sent it and when, and a new one is read out as it comes while the
 * section is open. Each has a Delete (alpha.27: for everyone, asked first by the section), always there, faint
 * (alpha.28), and fully shown as the pointer, the keyboard or a screen reader's cursor comes to its message.
 */

const WRAP = 'break-words whitespace-pre-wrap [overflow-wrap:anywhere]';

export function ChatList({
  rows,
  ref,
  className,
  tabIndex,
  onScroll,
  onDelete,
}: {
  rows: readonly ChatRow[];
  /** Delete a message for everyone (asked first). Left out: no Delete. */
  onDelete?: (row: ChatRow) => void;
  ref?: Ref<HTMLDivElement>;
  /** Its box's own (the section makes it scroll). */
  className?: string;
  tabIndex?: number;
  onScroll?: UIEventHandler<HTMLDivElement>;
}) {
  return (
    // The log's own box (an <ol> keeps its list for a screen reader inside it), positioned so its screen-reader
    // words (sr-only, absolute) stay inside what scrolls.
    <div
      ref={ref}
      role="log"
      aria-label="Chat messages"
      className={cx('relative', className)}
      tabIndex={tabIndex}
      onScroll={onScroll}
      data-testid="chat-list"
    >
      <ol className="flex flex-col gap-1.5">
        {rows.map((r) => (
          // A message with a Delete takes the focus (not a Tab stop) as a screen reader's cursor comes to it (VoiceOver's
          // and Narrator's move the focus with them), so its Delete comes up, as for the keyboard (focus anywhere in it),
          // before the reader meets it (alpha.27, a-hidden23). Its ring (the keyboard's only, never a click's) inside it,
          // clear of the log's scrolling edge.
          <li
            key={r.id}
            tabIndex={onDelete ? -1 : undefined}
            data-testid="chat-message"
            data-mine={r.mine ? 'true' : 'false'}
            className={cx(
              'group relative flex max-w-[85%] min-w-0 flex-col rounded-lg border bg-panel-2 px-2.5 py-1.5 text-sm focus-visible:-outline-offset-2',
              // Mine: the solid accent edge (ui29 audit TL10, X10: a see-through one fell under 3:1 in light looks).
              r.mine ? 'self-end border-accent' : 'self-start border-line',
            )}
          >
            <span className="sr-only">{`${r.sender}, ${r.time}: `}</span>
            {r.name !== null && (
              <span
                aria-hidden="true"
                data-testid="chat-sender"
                className={cx('own-name text-xs font-semibold text-heading', WRAP)}
              >
                {r.name}
              </span>
            )}
            <span className={cx('text-fg', WRAP)} data-testid="chat-text" dir="auto">
              {r.text}
            </span>
            <span className="flex items-center justify-end gap-1.5">
              {/* Always there, faint, never see-through (alpha.28, a28-hidden): NVDA's and JAWS's browse mode, which move
                  no focus, read out only what can be seen. Faint is the quietest words' colour, 4.5:1 on every surface
                  in every appearance (appearance/colours/rules.ts), above a control's 3:1; muted under the pointer or with the
                  focus in its message, the words' own colour under the pointer itself. A contrast theme's colours draw
                  it whole. */}
              {onDelete && (
                <button
                  type="button"
                  aria-label={`Delete ${r.mine ? 'your' : `${r.sender}’s`} message of ${r.time}`}
                  title="Delete for everyone"
                  className="flex h-6 w-6 items-center justify-center rounded-sm text-faint group-focus-within:text-muted group-hover:text-muted hover:bg-panel-3 hover:text-fg"
                  onClick={() => {
                    onDelete(r);
                  }}
                  data-testid="chat-delete"
                >
                  <Trash2 size={14} aria-hidden="true" />
                </button>
              )}
              <span aria-hidden="true" className="text-2xs text-muted">
                {r.time}
              </span>
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
