import { useLayoutEffect, useRef, useState } from 'react';
import { consolePointerMotion30, useConsoleMotion30 } from '../../ui/buttons/use-console-motion';
import { createSkeletonDelay30, operatorImagesPending30, type SkeletonPhase30 } from './operator-skeleton';
import './operator-skeleton.css';

/** What is waited for: one picture (the box itself), a list's rows, a grid of tiles, or an open playlist's slides. */
export type SkeletonShape31 = 'picture' | 'rows' | 'tiles' | 'slides';
/** How many places of its shape stand there: enough for a tall window, cut at the box's own foot. */
const PLACES: Record<Exclude<SkeletonShape31, 'picture'>, number> = { rows: 14, tiles: 18, slides: 14 };

/**
 * A private inert overlay inside an existing operator viewport. Never imported by output renderers. Waited for longer
 * than 150 ms, what comes stands there first in its own shape under a slow light like a cloud's; the real thing, in its
 * place under it from its first frame, is then wiped in from left to right, so nothing ever jumps in size. One picture's
 * place has the light drawn still, and fades: a window holds sixty of them at once, and the slower the computer reads the
 * pictures, the longer they stand there.
 */
export function OperatorSkeleton30({
  identity,
  pending,
  rows = false,
  shape = rows ? 'rows' : 'picture',
}: {
  identity: string;
  pending?: boolean;
  rows?: boolean;
  shape?: SkeletonShape31;
}) {
  const motion = useConsoleMotion30();
  return (
    <SkeletonPaint30 key={`${identity}-${String(motion)}`} pending={pending} shape={shape} motion={motion} />
  );
}
function SkeletonPaint30({
  pending,
  shape,
  motion,
}: {
  pending?: boolean;
  shape: SkeletonShape31;
  motion: boolean;
}) {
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
  }, [motion]);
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
      data-rows={shape === 'picture' ? undefined : ''}
      data-shape31={shape}
    >
      {/* Drawn only while it is seen: a window holds over a hundred of these, so a picture's place is one still part. */}
      {phase !== 'hidden' && shape === 'picture' && <span data-skeleton-face31="" />}
      {phase !== 'hidden' && shape !== 'picture' && (
        <span data-skeleton-wipe31="">
          <span data-skeleton-face31="">
            {Array.from({ length: PLACES[shape] }, (_, i) => (
              <span key={i} data-skeleton-shape30="">
                <i />
                <i />
                <i />
              </span>
            ))}
            <span data-skeleton-cloud31="">
              <i />
              <i />
              <i />
            </span>
          </span>
        </span>
      )}
    </span>
  );
}
