import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Words31 } from './Answers31';
import type { DataAttributes } from './cx';
import { cx } from './cx';
import type { Icon } from './icons';
import { CircleAlert, Loader } from './icons';
import { EMPTY_TILE } from './empty-tile';
import { WordReveal31 } from '../motion/WordReveal31';
import { useArrival } from './motion';
import './states.css';

/**
 * Nothing here yet: what this place is for, and how to fill it (alpha.28 UI P2, welcome audit E0): three beats, what is
 * empty (its title, a heading), why it matters (one line), and ONE way on (`action`, the place's own existing handler).
 * Its icon sits on a quiet tile (`data-empty-tile`) that each Layout draws its own way (ui/states.css): Saral's warm
 * tile, Ek's larger one, Rekha's square ruled one. No gradient and no layer of its own: the GPU warm-up draws the same
 * tile (ui/structure-warm-up.tsx).
 */
export function EmptyState({
  icon: IconShape,
  figure,
  title,
  children,
  action,
  compact = false,
  lamp = false,
  first = lamp,
  className,
  ...data
}: {
  icon?: Icon;
  /** A line figure in the icon's stead (ui/LineFigure.tsx): what belongs here, drawn. */
  figure?: ReactNode;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  compact?: boolean;
  /**
   * One of the window's places (the library, the playlists, an open playlist): it arrives once (`lamp-empty`, named for
   * the unlit lamp it showed until 11 Dec 2026; the owner, of that diya: "Both of those"). Its icon, as everywhere else.
   */
  lamp?: boolean;
  /** Empty because it has not been used yet, not for a search or a filter: its title unfolds word by word (alpha.31). */
  first?: boolean;
  className?: string;
} & DataAttributes) {
  const arriving = useArrival(lamp ? 'empty' : null);
  return (
    <div
      className={cx(
        'flex flex-col items-center justify-center text-center text-muted',
        compact ? 'gap-1.5 px-3 py-4' : 'gap-2 px-6 py-10',
        lamp && 'lamp-empty',
        className,
      )}
      data-empty={compact ? 'compact' : ''}
      // An empty place settles as it arrives, once.
      data-motion={arriving}
      {...data}
    >
      {figure}
      {IconShape && (
        <span aria-hidden="true" data-empty-tile="" className={EMPTY_TILE[compact ? 'compact' : 'full']}>
          <IconShape size={compact ? 20 : 28} aria-hidden="true" strokeWidth={1.5} />
        </span>
      )}
      {/* A heading (E0c), so a screen reader's list of headings finds the place and what it lacks; a sentence-case
          title, so each Layout draws it in its titles' face (font-display), never as a section label (ruling 16:0x). */}
      <h3
        className={cx('font-display font-medium text-balance text-fg', compact ? 'text-sm' : 'text-base')}
        data-empty-title=""
      >
        {first ? <WordReveal31 text={title} /> : title}
      </h3>
      {children && (
        <div className={cx('max-w-sm text-pretty', compact ? 'text-xs' : 'text-sm')} data-empty-body="">
          {children}
        </div>
      )}
      {action && (
        <div className="mt-1 flex flex-wrap items-center justify-center gap-2" data-empty-action="">
          {action}
        </div>
      )}
    </div>
  );
}

/**
 * The whole of a place, for what it holds while it has nothing else to show (Session 51): centred while it fits,
 * and from its top, scrolling, when it does not (a small window, a notice or the open playlist above it), so none
 * of it is ever cut off or drawn under the show controls and the status bar below. The middle's empty places use
 * it: Start here, a playlist item's note, a video input item's view, a presentation with no slides yet and one that
 * could not be opened. Centred with nothing to scroll, Start here's third step ran under the status bar in a
 * 1024 × 645 window, out of reach.
 */
export function CentredPlace({ children, ...data }: { children: ReactNode } & DataAttributes) {
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto" {...data}>
      {/* Auto margins centre it while there is room, and give way to its top when there is not. */}
      <div className="my-auto">{children}</div>
    </div>
  );
}

/** How long a wait goes unsaid: most answers come sooner, and a word that flashes up and away is noise. */
export const LOADING_AFTER_MS = 500;

/**
 * Waiting for something to arrive (Sessions 31–36): said only after half a second, or at once where the
 * wait is known to be long (`immediate`: starting the stream's picture, asking for an update). Its status
 * box is there from the start, its words hidden until then (keeping their room), so a screen reader hears
 * them as they come. The box says when it came and when its words showed (`data-since`, `data-shown-at`:
 * performance.now() as each reached the page, Session 37), so the half second can be checked on any machine.
 *
 * `unseen` (alpha.31): for a place whose shapes already stand there while it waits (OperatorSkeleton30). Those are drawn
 * and say nothing, so a screen reader is told here, in the same words after the same half second; no sign is drawn.
 */
export function Loading({
  label = 'Loading…',
  className,
  immediate = false,
  unseen = false,
}: {
  label?: string;
  className?: string;
  immediate?: boolean;
  unseen?: boolean;
}) {
  const [shown, setShown] = useState(immediate);
  const box = useRef<HTMLDivElement>(null);
  // Written as the page takes each in, before the half second's timer is even set (layout effects run first).
  useLayoutEffect(() => {
    box.current?.setAttribute('data-since', performance.now().toFixed(1));
  }, []);
  useLayoutEffect(() => {
    if (shown) box.current?.setAttribute('data-shown-at', performance.now().toFixed(1));
  }, [shown]);
  useEffect(() => {
    if (shown) return;
    const timer = setTimeout(() => {
      setShown(true);
    }, LOADING_AFTER_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [shown]);
  return (
    <div
      ref={box}
      role="status"
      className={
        unseen ? 'sr-only' : cx('flex items-center justify-center gap-2 p-4 text-sm text-muted', className)
      }
    >
      <span
        className={cx('flex items-center gap-2', !shown && 'invisible')}
        data-shown={shown ? 'true' : undefined}
      >
        {unseen ? (
          label
        ) : (
          <>
            <Loader size={16} aria-hidden="true" className="shrink-0 animate-spin" />
            <Words31>{label}</Words31>
          </>
        )}
      </span>
    </div>
  );
}

/** Something could not be done or shown: what happened, and a way on. */
export function ErrorState({
  title,
  children,
  action,
  className,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div role="alert" className={cx('flex flex-col items-center gap-2 px-6 py-8 text-center', className)}>
      <CircleAlert size={28} aria-hidden="true" className="text-danger" />
      <p className="text-base font-medium text-fg">{title}</p>
      {children && <div className="max-w-sm text-sm text-muted">{children}</div>}
      {action}
    </div>
  );
}
