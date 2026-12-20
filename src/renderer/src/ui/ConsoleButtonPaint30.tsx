import { Children, Fragment, cloneElement, isValidElement, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import {
  acceptSuccess30,
  CONSOLE_MOTION30,
  CONSOLE_OUT30,
  workProgress30,
  consoleIconFrames30,
} from '../motion/console-motion30';
import type { SuccessKey30 } from '../motion/console-motion30';
import type { Icon } from './icons';
import { useConsoleMotion30 } from './use-console-motion30';
import './console-button-motion30.css';

/** Only text nodes gain paint wrappers: a public button and its layout never move. */
export function buttonWords30(children: ReactNode): ReactNode {
  return Children.map(children, (child) => {
    if ((typeof child === 'string' && child.trim()) || typeof child === 'number')
      return (
        <span data-console-label30="" data-console-motion-paint30="">
          {child}
        </span>
      );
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
  const [glyph, setGlyph] = useState<{ now: Icon; old: Icon | null; enabled: boolean }>({
    now: Shape,
    old: null,
    enabled,
  });
  if (glyph.now !== Shape || glyph.enabled !== enabled)
    setGlyph({ now: Shape, old: enabled && glyph.now !== Shape ? glyph.now : null, enabled });
  const old = glyph.old;
  const host = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!old || !host.current || !enabled) return;
    const glyphs = host.current.children;
    const incoming = glyphs[1]?.animate(consoleIconFrames30(true), {
      duration: CONSOLE_MOTION30.swap,
      easing: CONSOLE_OUT30,
    });
    const outgoing = glyphs[0]?.animate(consoleIconFrames30(false), {
      duration: CONSOLE_MOTION30.swap,
      easing: CONSOLE_OUT30,
      fill: 'forwards',
    });
    if (incoming) incoming.onfinish = () => setGlyph((current) => ({ ...current, old: null }));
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
      data-console-motion-paint30=""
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
  const [paint, setPaint] = useState<{
    seen: SuccessKey30 | undefined;
    ring: number;
    done: SuccessKey30 | undefined;
    enabled: boolean;
  }>({ seen: successKey, ring: 0, done: undefined, enabled });
  const signal = acceptSuccess30(paint.seen, successKey);
  if (signal.accepted || paint.enabled !== enabled)
    setPaint({
      seen: signal.last,
      ring: enabled ? (signal.accepted ? paint.ring + 1 : paint.ring) : 0,
      done: signal.accepted && workState === 'done' ? successKey : paint.done,
      enabled,
    });
  useEffect(() => {
    if (!paint.ring) return;
    const timer = window.setTimeout(
      () => setPaint((current) => ({ ...current, ring: 0 })),
      CONSOLE_MOTION30.ring,
    );
    return () => window.clearTimeout(timer);
  }, [paint.ring]);
  useEffect(() => {
    if (paint.done === undefined) return;
    const timer = window.setTimeout(
      () => setPaint((current) => ({ ...current, done: undefined })),
      CONSOLE_MOTION30.doneHold,
    );
    return () => window.clearTimeout(timer);
  }, [paint.done]);
  return {
    enabled,
    ring: paint.ring,
    done: workState === 'done' && paint.done !== undefined && paint.done === successKey,
  };
}

export function ButtonPaint30({
  enabled,
  ring,
  shine = false,
  workState,
  workProgress,
}: ButtonWork30 & { enabled: boolean; ring: number; shine?: boolean }) {
  const progress = workProgress30(workState, workProgress);
  return (
    <>
      {enabled && shine && (
        <span aria-hidden="true" data-console-shine30="">
          <span data-console-motion-paint30="" />
        </span>
      )}
      {enabled && ring > 0 && (
        <span key={ring} aria-hidden="true" data-console-ring30="" data-console-motion-paint30="" />
      )}
      {workState === 'busy' && (
        <span aria-hidden="true" data-console-work30={progress === undefined ? 'unknown' : 'known'}>
          <span
            data-console-motion-paint30=""
            style={progress === undefined ? undefined : { transform: `scaleX(${progress})` }}
          />
        </span>
      )}
    </>
  );
}

/** Confirmed show feedback paints one inert ring without rerendering the LIVE transport. */
export function pulseButton30(target: HTMLButtonElement | null): void {
  if (!target || target.ownerDocument.documentElement.dataset['consoleMotion30'] !== 'on') return;
  target.querySelector(':scope > [data-console-ring30]')?.remove();
  const paint = target.ownerDocument.createElement('span');
  paint.setAttribute('aria-hidden', 'true');
  paint.dataset['consoleRing30'] = '';
  paint.dataset['consoleMotionPaint30'] = '';
  const remove = () => {
    paint.removeEventListener('animationend', remove);
    paint.removeEventListener('animationcancel', remove);
    paint.remove();
  };
  paint.addEventListener('animationend', remove, { once: true });
  paint.addEventListener('animationcancel', remove, { once: true });
  target.append(paint);
}
