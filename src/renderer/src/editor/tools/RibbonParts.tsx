import { type ReactNode, useLayoutEffect, useRef, useState } from 'react';
import { Button, type ButtonProps } from '../../ui/buttons/Button';
import { cx } from '../../ui/drawing/cx';
import { NumberInput } from '../../ui/panels/Field';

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

/** A tool with its words: small in a group's row, or `big` (its icon over its word) in the row always in sight. */
export function Tool({
  big = false,
  menu = false,
  testId,
  ...props
}: Omit<ButtonProps, 'size' | 'variant'> & { big?: boolean; menu?: boolean; testId: string }) {
  return (
    <Button
      size={big ? 'tool' : 'sm'}
      variant="ghost"
      data-testid={testId}
      aria-haspopup={menu ? 'menu' : undefined}
      {...props}
    />
  );
}

/** A named choice in the row always in sight: its name over it, as every tool there has its word. */
export function NamedTool({ name, children }: { name: string; children: ReactNode }) {
  return (
    <span className="flex h-13 shrink-0 flex-col justify-between px-1 pt-0.5 text-xs leading-none">
      <span aria-hidden="true" className="text-muted">
        {name}
      </span>
      {children}
    </span>
  );
}

/** A number that changes as it is typed or stepped; each change joins one step for Undo. */
export function NumberTool({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  testId,
  disabled,
  className = 'w-16',
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  testId: string;
  disabled?: boolean;
  className?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <NumberInput
      aria-label={label}
      title={label}
      value={draft ?? String(value)}
      min={min}
      max={max}
      step={step}
      disabled={disabled}
      data-testid={testId}
      className={cx(className, 'h-7')}
      onFocus={() => {
        setDraft(String(value));
      }}
      onBlur={() => {
        setDraft(null);
      }}
      onChange={(e) => {
        setDraft(e.target.value);
        const n = Number(e.target.value);
        if (e.target.value.trim() === '' || !Number.isFinite(n)) return;
        onChange(Math.min(max ?? Infinity, Math.max(min ?? -Infinity, n)));
      }}
    />
  );
}
