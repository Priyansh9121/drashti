import { CONSOLE_MOTION30, CONSOLE_OUT30 } from '../motion/console-motion30';
import { retargetConsole30 } from '../motion/console-transition30';
import { useLayoutEffect, useRef, useState } from 'react';
import { consolePointerMotion30, useConsoleMotion30 } from '../ui/use-console-motion30';
import { createSkeletonDelay30, operatorImagesPending30, type SkeletonPhase30 } from './operator-skeleton30';
import './operator-skeleton30.css';

/** A private inert overlay inside an existing operator viewport. Never imported by output renderers. */
export function OperatorSkeleton30({
  identity,
  pending,
  rows = false,
}: {
  identity: string;
  pending?: boolean;
  rows?: boolean;
}) {
  const motion = useConsoleMotion30();
  return (
    <SkeletonPaint30 key={`${identity}-${String(motion)}`} pending={pending} rows={rows} motion={motion} />
  );
}
function SkeletonPaint30({ pending, rows, motion }: { pending?: boolean; rows: boolean; motion: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  // Whether the mouse is in use as it comes or goes: with 114 of these in a window, not asked of the page at every key.
  const [{ phase, moves }, setPhase] = useState<{ phase: SkeletonPhase30; moves: boolean }>({
    phase: 'hidden',
    moves: false,
  });
  const pendingRef = useRef(pending);
  useLayoutEffect(() => {
    pendingRef.current = pending;
  }, [pending]);
  const clockRef = useRef<ReturnType<typeof createSkeletonDelay30> | null>(null);
  useLayoutEffect(() => {
    const host = ref.current?.parentElement;
    if (!host) return;
    const clock = createSkeletonDelay30((next) => {
      if (next === 'leaving' && rows && consolePointerMotion30()) {
        const ready = host.querySelectorAll<HTMLElement>(
          '[data-testid="presentation-row"],[data-item-row],[data-testid="slide-thumb"],[data-testid="wallpaper-tile"]',
        );
        [...ready]
          .slice(0, 6)
          .forEach((row, index) =>
            retargetConsole30(
              row,
              { opacity: '1' },
              { duration: CONSOLE_MOTION30.handoff, delay: index * 40, easing: CONSOLE_OUT30 },
              true,
              { opacity: '0' },
            ),
          );
      }
      setPhase({ phase: next, moves: consolePointerMotion30() });
    }, motion);
    clockRef.current = clock;
    const update = () =>
      clock.pending(pendingRef.current ?? operatorImagesPending30([...host.querySelectorAll('img')]));
    update();
    host.addEventListener('load', update, true);
    host.addEventListener('error', update, true);
    const observer = new MutationObserver(update);
    observer.observe(host, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['src', 'srcset'],
    });
    return () => {
      clock.dispose();
      clockRef.current = null;
      observer.disconnect();
      host.removeEventListener('load', update, true);
      host.removeEventListener('error', update, true);
    };
  }, [motion, rows]);
  useLayoutEffect(() => {
    if (pending !== undefined) clockRef.current?.pending(pending);
  }, [pending]);
  return (
    <span
      ref={ref}
      aria-hidden="true"
      data-operator-skeleton30=""
      data-phase={phase}
      data-moves30={moves ? '' : undefined}
      data-rows={rows ? '' : undefined}
    >
      <span data-skeleton-shape30="" />
      <span data-skeleton-shape30="" />
      <span data-skeleton-shape30="" />
    </span>
  );
}
