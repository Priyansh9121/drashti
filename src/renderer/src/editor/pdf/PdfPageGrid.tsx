import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent, MouseEvent } from 'react';
import type { EditDoc, EditSlide } from '../../../../shared/decks/slide-edit';
import { cx } from '../../ui/drawing/cx';
import { Check } from '../../ui/drawing/icons';
import { nearing31 } from '../../ui/lists/in-sight';
import { pictureOf, SmallSlide } from '../SmallSlide';

/**
 * A PDF's pages side by side, to tick some of them (alpha.31): those shown in the editor, or another PDF's to put in.
 * With `onOpen` a press goes to the page instead, and the box by its number ticks it, until one is ticked. Shift ticks
 * all between.
 */
export function PdfPageGrid({
  doc,
  pages,
  chosen,
  onChoose,
  one = false,
  here,
  onOpen,
  onDelete,
}: {
  /** What the pages are drawn in: its size, and what is behind every page. */
  doc: EditDoc;
  pages: readonly EditSlide[];
  chosen: readonly string[];
  onChoose: (ids: string[]) => void;
  /** Only ever one of them. */
  one?: boolean;
  /** The page shown in the editor. */
  here?: string | null;
  onOpen?: (id: string) => void;
  /** Delete pressed on a page. */
  onDelete?: (id: string) => void;
}) {
  const grid = useRef<HTMLOListElement>(null);
  const last = useRef(0);
  const [at, setAt] = useState(() =>
    Math.max(
      0,
      pages.findIndex((page) => page.id === (here ?? chosen[0])),
    ),
  );
  useEffect(() => {
    tile(grid.current, here ?? null)?.scrollIntoView({ block: 'center' });
  }, [here]);
  const tick = (index: number, through: boolean) => {
    const id = pages[index]?.id;
    if (!id) return;
    if (one) onChoose([id]);
    else if (through) {
      const [from, to] = [Math.min(last.current, index), Math.max(last.current, index)];
      const between = pages.slice(from, to + 1).map((page) => page.id);
      onChoose([...new Set([...chosen, ...between])]);
    } else onChoose(chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id]);
    last.current = index;
  };
  const press = (e: MouseEvent, index: number, corner: boolean) => {
    setAt(index);
    const id = pages[index]?.id;
    if (id && onOpen && !corner && chosen.length === 0 && !e.shiftKey && !e.metaKey && !e.ctrlKey) onOpen(id);
    else tick(index, e.shiftKey);
  };
  // The tiles are drawn again only when they look different, so what they call is always this drawing's.
  const now = useRef(press);
  useLayoutEffect(() => {
    now.current = press;
  });
  const [pressed] = useState(
    () =>
      (...how: Parameters<typeof press>) =>
        now.current(...how),
  );
  const keys = (e: KeyboardEvent<HTMLElement>) => {
    const across = grid.current ? getComputedStyle(grid.current).gridTemplateColumns.split(' ').length : 1;
    const steps: Partial<Record<string, number>> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -across,
      ArrowDown: across,
      Home: -at,
      End: pages.length - 1 - at,
    };
    const step = steps[e.key];
    const id = pages[at]?.id;
    if (e.key === ' ') tick(at, e.shiftKey);
    else if ((e.key === 'Delete' || e.key === 'Backspace') && onDelete && id) onDelete(id);
    else if (step === undefined) return;
    else {
      const next = Math.max(0, Math.min(pages.length - 1, at + step));
      setAt(next);
      tile(grid.current, pages[next]?.id ?? null)?.focus();
    }
    e.preventDefault();
    e.stopPropagation();
  };
  const first = pages[0] && pictureOf(doc, pages[0], 0);
  const shape = first ? Math.max(0.7, Math.min(1.78, first.width / first.height)) : 1;
  return (
    <div
      className="min-h-0 flex-1 overflow-y-auto rounded-md border border-line bg-ink p-3"
      data-pdf-pages=""
    >
      <ol
        ref={grid}
        className="grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-3"
        aria-label="Pages"
        onKeyDown={keys}
        onFocus={(e) => {
          const on = e.target.closest<HTMLElement>('[data-page]')?.dataset['page'];
          const index = pages.findIndex((page) => page.id === on);
          if (index >= 0) setAt(index);
        }}
      >
        {pages.map((page, index) => (
          <PageTile
            key={page.id}
            doc={doc}
            page={page}
            index={index}
            shape={shape}
            on={chosen.includes(page.id)}
            here={page.id === here}
            stop={index === at}
            opens={onOpen !== undefined && chosen.length === 0}
            press={pressed}
          />
        ))}
      </ol>
    </div>
  );
}

const tile = (grid: HTMLElement | null, id: string | null) =>
  id ? grid?.querySelector<HTMLElement>(`[data-page="${CSS.escape(id)}"]`) : null;
/** The keyboard on a page of the pages side by side. */
export const keyboardTo = (id: string) => tile(document.querySelector('[data-pdf-pages]'), id)?.focus();
const nearing = nearing31('[data-pdf-pages]', 600);

const PageTile = memo(
  function PageTile({
    doc,
    page,
    index,
    shape,
    on,
    here,
    stop,
    opens,
    press,
  }: {
    doc: EditDoc;
    page: EditSlide;
    index: number;
    shape: number;
    on: boolean;
    here: boolean;
    stop: boolean;
    opens: boolean;
    press: (e: MouseEvent, index: number, corner: boolean) => void;
  }) {
    const name = `Page ${String(index + 1)}`;
    return (
      <li className="relative">
        <button
          type="button"
          data-page={page.id}
          data-testid="pdf-page"
          tabIndex={stop ? 0 : -1}
          aria-label={`${name}${here ? ', the page shown' : ''}`}
          aria-current={here ? 'true' : undefined}
          aria-pressed={opens ? undefined : on}
          className={cx(
            'w-full overflow-hidden rounded-md border-2 bg-black text-left',
            on || here
              ? 'border-[var(--console-chosen-edge,var(--color-second))]'
              : 'border-line hover:border-field',
          )}
          onClick={(e) => press(e, index, false)}
        >
          <SmallSlide picture={pictureOf(doc, page, index)} nearing={nearing} atOnce={false} shape={shape} />
          <span className="flex h-10 items-center bg-panel-2 px-2 text-sm font-bold tabular-nums">
            {index + 1}
          </span>
        </button>
        <button
          type="button"
          tabIndex={-1}
          data-testid="pdf-page-tick"
          aria-label={`Tick ${name.toLowerCase()}`}
          aria-pressed={on}
          className={cx(
            // In the strip beside its number: nothing lies over the page's words.
            'absolute right-1.5 bottom-1.5 flex h-8 w-8 items-center justify-center rounded-md border-2 bg-panel text-fg',
            on ? 'border-[var(--console-chosen-edge,var(--color-second))]' : 'border-field',
          )}
          onClick={(e) => press(e, index, true)}
        >
          {on && <Check size={20} strokeWidth={3} aria-hidden="true" />}
        </button>
      </li>
    );
  },
  (was, now) =>
    was.page === now.page &&
    was.doc.master === now.doc.master &&
    was.index === now.index &&
    was.shape === now.shape &&
    was.on === now.on &&
    was.here === now.here &&
    was.stop === now.stop &&
    was.opens === now.opens,
);
