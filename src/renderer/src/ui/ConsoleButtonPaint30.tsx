import { Children, Fragment, cloneElement, isValidElement, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { acceptSuccess30, CONSOLE_MOTION30, workProgress30 } from '../motion/console-motion30';
import type { SuccessKey30 } from '../motion/console-motion30';
import type { Icon } from './icons';
import { useConsoleMotion30 } from './use-console-motion30';
import './console-button-motion30.css';

/** Only text nodes gain paint wrappers: a public button and its layout never move. */
export function buttonWords30(children: ReactNode): ReactNode {
  return Children.map(children, (child) => {
    if ((typeof child === 'string' && child.trim()) || typeof child === 'number')
      return <span data-console-label30="">{child}</span>;
    if (isValidElement<{ children?: ReactNode }>(child) && child.type === Fragment)
      return cloneElement(child, undefined, buttonWords30(child.props.children));
    return child;
  });
}

/** The same little icon's identity changes; no control or readable text is blurred. */
export function ConsoleIcon30({
  icon: Shape,
  size,
  className,
}: {
  icon: Icon;
  size: number;
  className?: string;
}) {
  const enabled = useConsoleMotion30();
  const previous = useRef(Shape);
  const [old, setOld] = useState<Icon | null>(null);
  const host = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const before = previous.current;
    previous.current = Shape;
    if (!enabled || before === Shape) {
      if (!enabled) setOld(null);
      return;
    }
    setOld(() => before);
  }, [Shape, enabled]);
  useEffect(() => {
    if (!old || !host.current || !enabled) return;
    const glyphs = host.current.children;
    const incoming = glyphs[1]?.animate(
      [
        { opacity: 0, transform: 'scale(.6)', filter: 'blur(4px)' },
        { opacity: 1, transform: 'scale(1)', filter: 'blur(0px)' },
      ],
      { duration: CONSOLE_MOTION30.swap, easing: 'cubic-bezier(.2,.8,.2,1)' },
    );
    const outgoing = glyphs[0]?.animate(
      [
        { opacity: 1, transform: 'scale(1)', filter: 'blur(0px)' },
        { opacity: 0, transform: 'scale(.6)', filter: 'blur(4px)' },
      ],
      { duration: CONSOLE_MOTION30.swap, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'forwards' },
    );
    if (incoming) incoming.onfinish = () => setOld(null);
    return () => {
      incoming?.cancel();
      outgoing?.cancel();
    };
  }, [old, Shape, enabled]);
  const Old = old;
  return (
    <span
      ref={host}
      data-console-icon30=""
      className={className}
      style={{ display: 'inline-grid', width: size, height: size }}
      aria-hidden="true"
    >
      {Old && enabled && <Old size={size} style={{ gridArea: '1 / 1' }} />}
      <Shape size={size} style={{ gridArea: '1 / 1' }} />
    </span>
  );
}

export interface ButtonWork30 {
  /** Pass idle from the beginning to reserve Done's intrinsic room without resizing. */
  workState?: 'idle' | 'busy' | 'done';
  /** Undefined means unknown. Zero is real reported progress. */
  workProgress?: number;
  workId?: string;
  /** A new identity only after the operation actually succeeded. */
  successKey?: SuccessKey30;
}
export function useButtonPaint30({ workState, successKey }: ButtonWork30) {
  const enabled = useConsoleMotion30();
  const seen = useRef(successKey);
  const [ring, setRing] = useState(0);
  const [done, setDone] = useState(false);
  useEffect(() => {
    const signal = acceptSuccess30(seen.current, successKey);
    seen.current = signal.last;
    if (!signal.accepted) return;
    if (enabled) setRing((n) => n + 1);
    if (workState === 'done') setDone(true);
  }, [successKey, workState, enabled]);
  useEffect(() => {
    if (workState !== 'done') setDone(false);
  }, [workState]);
  useEffect(() => {
    if (!enabled) setRing(0);
    if (!ring) return;
    const timer = window.setTimeout(() => setRing(0), CONSOLE_MOTION30.ring);
    return () => window.clearTimeout(timer);
  }, [enabled, ring]);

  useEffect(() => {
    if (!done) return;
    const timer = window.setTimeout(() => setDone(false), CONSOLE_MOTION30.doneHold);
    return () => window.clearTimeout(timer);
  }, [done, successKey]);
  return { enabled, ring, done: workState === 'done' && done };
}
export function ButtonPaint30({
  enabled,
  ring,
  workState,
  workProgress,
}: ButtonWork30 & { enabled: boolean; ring: number }) {
  const progress = workProgress30(workState, workProgress);
  return (
    <>
      {enabled && (
        <span aria-hidden="true" data-console-shine30="">
          <span />
        </span>
      )}
      {enabled && ring > 0 && <span key={ring} aria-hidden="true" data-console-ring30="" />}
      {workState === 'busy' && (
        <span aria-hidden="true" data-console-work30={progress === undefined ? 'unknown' : 'known'}>
          <span style={progress === undefined ? undefined : { transform: `scaleX(${progress})` }} />
        </span>
      )}
    </>
  );
}
