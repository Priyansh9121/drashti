import { type ReactNode, useLayoutEffect, useRef } from 'react';
import { cx } from '../ui/cx';

/*
 * The parts of the slide editor's groups along its top (Session 55, Part 17a): each group a row of clusters of tools,
 * a cluster named under it (small) and for screen readers, thin lines between them.
 */

/**
 * A group's row of clusters: onto a second row where the window is narrower than they are, never scrolling sideways
 * (alpha.21's fit pass: at the window's least, 900 wide with its frame, Words, Arrange and Motion ran 100 px and more
 * past the window, out of reach but by scrolling the row). Its clusters are as tall as the tallest of their row, each
 * with its name at its foot, so the names stand on one line in every group (alpha.31: in Motion they stood on three).
 */
export const GROUP_ROW = 'flex min-w-0 flex-wrap items-stretch gap-y-1';

/** A cluster of a group's tools. */
export function Cluster({
  name,
  children,
  className,
}: {
  name: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={name}
      className={cx('flex shrink-0 flex-col items-center gap-0.5', className)}
    >
      {/* 32 px at least, as the tallest single tools are. */}
      <div className="flex min-h-8 items-center gap-1">{children}</div>
      <span aria-hidden="true" className="mt-auto text-2xs leading-none whitespace-nowrap text-faint">
        {name}
      </span>
    </div>
  );
}

/**
 * A thin line between clusters, unseen where a row breaks beside it (alpha.27 A, ui-editor12: where a group went onto
 * a second row, a line was left at the end of the first or the start of the second, between nothing). Unseen, not
 * gone: it keeps its place, so the rows break where they did.
 */
export function Divider() {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const line = ref.current;
    const row = line?.parentElement;
    if (!line || !row) return;
    const look = () => {
      const top = line.getBoundingClientRect().top;
      const sameRow = (el: Element | null) =>
        el !== null && Math.abs(el.getBoundingClientRect().top - top) < 1;
      line.style.visibility =
        sameRow(line.previousElementSibling) && sameRow(line.nextElementSibling) ? '' : 'hidden';
    };
    look();
    // The row and its tools: a tool that grows (Preview to Stop preview) can move a break while the row keeps its size
    // (review12's nit).
    const watch = new ResizeObserver(look);
    watch.observe(row);
    for (const tool of Array.from(row.children)) watch.observe(tool);
    return () => {
      watch.disconnect();
    };
  }, []);
  return <span ref={ref} aria-hidden="true" className="mx-1 min-h-9 w-px shrink-0 bg-line" />;
}
