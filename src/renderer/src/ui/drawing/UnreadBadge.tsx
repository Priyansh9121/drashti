import { useLayoutEffect, useRef, type HTMLAttributes, type RefObject } from 'react';
import { trackConsoleAnimation30 } from '../../motion/console/console-transition';
import { CONSOLE_MOTION30, CONSOLE_OUT30 } from '../../motion/console/console-motion';
import { consolePointerMotion30, useConsoleMotion30 } from '../buttons/use-console-motion';
import { noteUnreadSource30, privatePhoneBadge30, unreadArrivalFrames30 } from './unread-motion';
import { RollNumber30 } from '../numbers/RollNumber';
export function useUnreadArrival30(
  ref: RefObject<HTMLElement | null>,
  count: number,
  phone = false,
  source = true,
) {
  const running = useRef<Animation | null>(null);
  const before = useRef(0),
    enabled = useConsoleMotion30();
  useLayoutEffect(() => {
    const node = ref.current,
      was = before.current;
    before.current = count;
    if (!node || !source) return;
    const arrival = noteUnreadSource30(node.ownerDocument, count);
    const frames = unreadArrivalFrames30(
      was,
      count,
      arrival &&
        ((enabled && consolePointerMotion30()) || (phone && privatePhoneBadge30(node.ownerDocument))),
    );
    if (
      !count ||
      (!(enabled && consolePointerMotion30()) && !(phone && privatePhoneBadge30(node.ownerDocument)))
    )
      running.current?.cancel();
    if (!frames) return;
    running.current?.cancel();
    running.current = trackConsoleAnimation30(
      node.animate(frames, { duration: CONSOLE_MOTION30.hover, easing: CONSOLE_OUT30, fill: 'none' }),
    );
  }, [ref, count, enabled, phone, source]);
  useLayoutEffect(() => () => running.current?.cancel(), []);
}
export function useUnreadSource30(count: number) {
  useLayoutEffect(() => {
    noteUnreadSource30(document, count);
  }, [count]);
}
export function UnreadBadge30({
  count,
  phone = false,
  children,
  ...props
}: HTMLAttributes<HTMLSpanElement> & { count: number; phone?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  useUnreadArrival30(ref, count, phone);
  return (
    <span
      {...props}
      ref={ref}
      data-unread-arrival30=""
      data-unread-count30={count}
      style={{ display: 'inline-flex', ...props.style }}
    >
      {children ?? (
        <>
          <RollNumber30 value={Math.min(99, count)} phone={phone} />
          {count > 99 ? '+' : null}
        </>
      )}
    </span>
  );
}
