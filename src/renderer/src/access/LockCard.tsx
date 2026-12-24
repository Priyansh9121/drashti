import {
  type ButtonHTMLAttributes,
  lazy,
  type ReactNode,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { answering31, play31 } from '../motion/answers31';
import { CONSOLE_OUT30 } from '../motion/console-motion30';
import { showpiece31 } from '../motion/showpiece31';
import type { DataAttributes } from '../ui/cx';
import { Mark } from '../ui/Mark';
import type { WorldMood } from './AccessWorld';
import './lock-card.css';

/*
 * The one card of the access page (alpha.31, the owner's recording of 25 Dec): glass over a dark sky, with the lamp and
 * the name, one title, what the step needs, and Quit at its foot. The lock (LockApp.tsx), the stop (StopScreen.tsx) and a
 * self-test's locked window (LockedHere.tsx) stand on it. As a step changes what it holds, its frame glides to the new
 * height and the new part rises in: paint alone, for the mouse; what is typed or pressed is in its place at once.
 */
const AccessWorld = lazy(() =>
  import('./AccessWorld').then(
    (m) => ({ default: m.AccessWorld }),
    // Its file cannot be read: the sky stays plain. It never takes the card with it.
    () => ({ default: () => null }),
  ),
);

/** `opens` ends together with the light behind it (world/world-shot.ts). */
const CARD = { glide: 320, rise: 8, opens: 250, wide: 1.05 } as const;

export function LockCard({
  title,
  mood,
  step,
  opens = false,
  alert = false,
  foot,
  children,
  ...data
}: {
  title: string;
  /** How the sky behind it stands (AccessWorld.tsx). */
  mood: WorldMood;
  /** What the card holds, by name: another one rises in. */
  step?: string;
  /** Drashti opens: nothing on the card is pressed any more. */
  opens?: boolean;
  /** Read out at once. */
  alert?: boolean;
  foot?: ReactNode;
  children: ReactNode;
} & DataAttributes) {
  const card = useRef<HTMLElement>(null);
  // The card first: the sky is fetched once it has been drawn, and fades in behind it.
  const [drawn, setDrawn] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      setDrawn(true);
    });
    return () => {
      cancelAnimationFrame(frame);
    };
  }, []);
  const stood = useRef<{ step: string | undefined; top: number; height: number; width: number }>(undefined);
  useLayoutEffect(() => {
    const node = card.current;
    if (!node) return;
    const was = stood.current;
    const now = { step, top: node.offsetTop, height: node.offsetHeight, width: window.innerWidth };
    stood.current = now;
    if (!was || was.width !== now.width || !answering31()) return;
    const other = was.step !== step;
    // A field refused shakes (motion/answers-bindings31.ts): that is the one movement then.
    if (!other && (was.height === now.height || node.querySelector('[data-field-error31]'))) return;
    /** From where it stood, `y` px away, to where it is. */
    const glide = (part: string, y: number, start: Keyframe = {}, end: Keyframe = {}) => {
      const at = node.querySelector(`[data-lock-${part}]`);
      if (at)
        play31(
          at,
          [
            { translate: `0 ${String(y)}px`, ...start },
            { translate: '0 0', ...end },
          ],
          { duration: CARD.glide, easing: CONSOLE_OUT30 },
        );
    };
    const top = was.top - now.top;
    glide('frame', top, { scale: `1 ${String(was.height / now.height)}` }, { scale: '1 1' });
    glide('top', top);
    if (other) glide('inside', top + CARD.rise, { opacity: 0 }, { opacity: 1 });
    else glide('inside', top);
    glide('foot', top + was.height - now.height);
  });
  // The light is at its brightest (at once by a key, or where the sky does not move): the card opens out into it,
  // and stays so until Drashti's own window shows. Not on a slow computer, where that takes longer: its words stay.
  const opensOut = useCallback(() => {
    const node = card.current;
    if (!node?.closest('main')?.querySelector('[data-lives]') || !showpiece31()) return;
    node.animate([{}, { opacity: 0, scale: String(CARD.wide) }], {
      duration: CARD.opens,
      easing: CONSOLE_OUT30,
      fill: 'forwards',
    });
  }, []);
  return (
    <main data-lock-ground="" {...data}>
      {drawn && (
        <Suspense>
          <AccessWorld mood={mood} onArrived={opensOut} />
        </Suspense>
      )}
      <div data-lock-room="">
        <section ref={card} data-lock-card="" data-world-card="" inert={opens} aria-label={title}>
          <div data-lock-frame="" aria-hidden="true" />
          <div role={alert ? 'alert' : undefined}>
            <header data-lock-top="">
              <p className="flex items-center gap-2 text-sm font-medium text-muted">
                <Mark size={24} />
                Drashti
              </p>
              <h1
                tabIndex={-1}
                className="mt-4 font-display text-2xl leading-tight font-bold text-balance outline-none"
              >
                {title}
              </h1>
            </header>
            <div key={step} data-lock-inside="" className="mt-3 space-y-4">
              {children}
            </div>
          </div>
          {foot && (
            <footer data-lock-foot="" className="mt-4 flex flex-wrap items-center justify-between gap-x-3">
              {foot}
            </footer>
          )}
        </section>
      </div>
    </main>
  );
}

/** A way off the path, in quiet words. */
export function LockLink({ children, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & DataAttributes) {
  return (
    <button
      type="button"
      {...props}
      className="-mx-1 h-8 shrink-0 rounded-sm px-1 text-sm text-muted underline-offset-4 hover:text-fg hover:underline"
    >
      {children}
    </button>
  );
}
