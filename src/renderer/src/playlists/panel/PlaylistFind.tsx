import { CountWords31 } from '../../ui/numbers/CountWords';
import { retargetConsole30 } from '../../motion/console/console-transition';
import { choicePlan30 } from '../../motion/console/console-choice-motion';
import { CONSOLE_MOTION30, CONSOLE_OUT30 } from '../../motion/console/console-motion';
import { consolePointerMotion30, useConsoleMotion30 } from '../../ui/buttons/use-console-motion';
import '../../ui/buttons/console-choice-motion.css';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { IconButton } from '../../ui/buttons/Button';
import { TextInput } from '../../ui/panels/Field';
import { Search, X } from '../../ui/drawing/icons';

export interface FindRow {
  key: string;
  words: string;
}

/**
 * Find owns only its highlight and scroll position, never the library’s choice or the show. `read`, the same function while
 * the rows are the same: it is asked only while Find is open. Every word of every slide was put together and held at each
 * change of a long playlist (alpha.33).
 */
export function useRowFind<T extends FindRow>(read: () => readonly T[]) {
  const [open, setOpen] = useState(false);
  const rows = useMemo(() => (open ? read() : []), [open, read]);
  const [query, setQuery] = useState('');
  const [position, setPosition] = useState(0);
  const matches = useMemo(() => {
    const q = query.trim().normalize('NFC').toLocaleLowerCase();
    return q ? rows.filter((r) => r.words.normalize('NFC').toLocaleLowerCase().includes(q)) : [];
  }, [query, rows]);
  const index = matches.length ? position % matches.length : 0;
  return {
    open,
    query,
    count: matches.length,
    index,
    found: open ? (matches[index] ?? null) : null,
    show: () => {
      setOpen(true);
    },
    close: () => {
      setOpen(false);
      setQuery('');
      setPosition(0);
    },
    change: (value: string) => {
      setQuery(value);
      setPosition(0);
    },
    move: (delta: 1 | -1) => {
      setPosition(matches.length ? (index + delta + matches.length) % matches.length : 0);
    },
  };
}

export function PlaylistFind({
  label,
  countTestId,
  find,
}: {
  label: string;
  countTestId: string;
  find: ReturnType<typeof useRowFind>;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const paint = useRef<HTMLSpanElement>(null),
    field = useRef<HTMLDivElement>(null),
    wasOpen = useRef(find.open),
    lastWidth = useRef(0),
    animations = useRef<Animation[]>([]);
  const motion = useConsoleMotion30();
  useLayoutEffect(() => {
    const node = paint.current,
      host = node?.parentElement;
    if (!node || !host) return;
    const changed = wasOpen.current !== find.open;
    wasOpen.current = find.open;
    const width = find.open ? host.clientWidth : lastWidth.current || host.clientWidth;
    node.style.width = `${width}px`;
    const plan = choicePlan30('search', motion && consolePointerMotion30());
    const share = (button.current?.offsetWidth ?? 0) / Math.max(1, width);
    const animation = retargetConsole30(
      node,
      { transform: `scaleX(${find.open ? 1 : share})`, opacity: find.open ? '1' : '0' },
      plan ?? { duration: CONSOLE_MOTION30.off },
      changed && plan !== null,
      { transform: `scaleX(${find.open ? share : 1})`, opacity: find.open ? '0' : '1' },
    );
    animations.current = animation ? [animation] : [];
    if (field.current) {
      const text = retargetConsole30(
        field.current,
        { opacity: find.open ? '1' : '0' },
        { duration: CONSOLE_MOTION30.swap, easing: CONSOLE_OUT30 },
        changed && plan !== null,
        { opacity: find.open ? '0' : '1' },
      );
      if (text) animations.current.push(text);
    }
    if (find.open) lastWidth.current = width;
  }, [find.open, motion]);
  useLayoutEffect(() => {
    const node = paint.current,
      host = node?.parentElement;
    if (!node || !host) return;
    const observer = new ResizeObserver(() => {
      if (wasOpen.current) {
        lastWidth.current = host.clientWidth;
        node.style.width = `${host.clientWidth}px`;
      }
    });
    observer.observe(host);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => () => animations.current.forEach((a) => a.cancel()), []);
  const close = () => {
    find.close();
    button.current?.focus();
  };
  return (
    <div
      className="relative isolate flex min-w-0 flex-wrap items-center gap-1"
      role="search"
      aria-label={label}
    >
      <span ref={paint} data-console-search-paint="" aria-hidden="true" />
      <IconButton
        ref={button}
        icon={Search}
        label={label}
        size="sm"
        aria-expanded={find.open}
        onClick={find.open ? close : find.show}
      />
      {find.open && (
        <div ref={field} className="flex min-w-0 flex-1 flex-wrap items-center gap-1">
          <TextInput
            autoFocus
            aria-label={label}
            placeholder="Find"
            value={find.query}
            className="w-32 flex-1"
            onChange={(e) => {
              find.change(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                close();
              } else if (e.key === 'Enter') {
                e.preventDefault();
                e.stopPropagation();
                find.move(e.shiftKey ? -1 : 1);
              }
            }}
          />
          <span
            role="status"
            className="text-xs whitespace-nowrap text-muted tabular-nums"
            data-testid={countTestId}
          >
            <CountWords31
              words={find.count ? `${String(find.index + 1)} of ${String(find.count)}` : '0 of 0'}
            />
          </span>
          <IconButton icon={X} label={`Close ${label.toLocaleLowerCase()}`} size="sm" onClick={close} />
        </div>
      )}
    </div>
  );
}
