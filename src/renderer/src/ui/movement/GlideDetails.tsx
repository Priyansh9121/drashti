import {
  Children,
  isValidElement,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentPropsWithoutRef,
  type ReactElement,
  type HTMLAttributes,
} from 'react';
import { consolePointerStarts30 } from '../../motion/console/console-pointer-bindings';
import { trackConsoleAnimation30 } from '../../motion/console/console-transition';
import { CONSOLE_OUT30 } from '../../motion/console/console-motion';
/** Native disclosure semantics, with only its private body retaining flow while it closes. */
export function GlideDetails30({
  children,
  ...props
}: Omit<ComponentPropsWithoutRef<'details'>, 'open' | 'onToggle'>) {
  const [open, setOpen] = useState(false),
    [closing, setClosing] = useState(false);
  const body = useRef<HTMLDivElement>(null),
    moving = useRef<Animation | null>(null);
  const pending = useRef<{ from: number; duration: number } | null>(null);
  useLayoutEffect(() => {
    const node = body.current,
      plan = pending.current;
    pending.current = null;
    if (!node || !plan) return;
    const target = open ? node.scrollHeight : 0;
    const a = trackConsoleAnimation30(
      node.animate([{ height: `${plan.from}px` }, { height: `${target}px` }], {
        duration: plan.duration,
        easing: CONSOLE_OUT30,
        fill: 'none',
      }),
    );
    moving.current = a;
    const done = () => {
      if (moving.current === a) {
        moving.current = null;
        setClosing(false);
      }
    };
    a.addEventListener('finish', done, { once: true });
    a.addEventListener('cancel', done, { once: true });
    return () => {
      a.cancel();
      if (moving.current === a) moving.current = null;
    };
  }, [open]);
  const parts = Children.toArray(children),
    first = parts[0];
  if (!isValidElement(first) || first.type !== 'summary')
    throw new Error('A disclosure needs its native summary first');
  const summary = first as ReactElement<HTMLAttributes<HTMLElement>>;
  return (
    <details {...props} open={open || closing}>
      <summary
        {...summary.props}
        aria-expanded={open}
        onClick={(event) => {
          summary.props.onClick?.(event);
          if (event.defaultPrevented) return;
          event.preventDefault();
          const node = body.current,
            doc = event.currentTarget.ownerDocument;
          const animate =
            event.detail > 0 &&
            consolePointerStarts30(doc) &&
            !event.currentTarget.closest('details')?.querySelector('[data-show-control]');
          const from = node?.getBoundingClientRect().height ?? 0;
          moving.current?.cancel();
          moving.current = null;
          pending.current = animate ? { from: Math.round(from), duration: open ? 150 : 200 } : null;
          setClosing(animate && open);
          setOpen(!open);
        }}
      />
      <div
        ref={body}
        data-collapse-body30=""
        inert={!open}
        aria-hidden={!open || undefined}
        style={{ height: open ? 'auto' : 0, overflow: 'clip' }}
      >
        {parts.slice(1)}
      </div>
    </details>
  );
}
