import {
  type ComponentProps,
  createContext,
  type ReactNode,
  type RefObject,
  startTransition,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { flushSync } from 'react-dom';
import { type Nearing31, watching31 } from './lists/in-sight';

/*
 * The pictures of lists and grids (alpha.33): asked for a screenful before they are in sight, decoded off the page's own
 * thread, and let go once three screenfuls away, their boxes staying as they are. A picture in none of these boxes (the
 * screens, Next, what prints) is asked for at once, as ever.
 */
const coming = watching31(null, { screenfuls: 1 });
const leaving = watching31(null, { screenfuls: 3 });
/** Whether a list has just gone on by half a screenful or more: what is near sight there is drawn in the same frame. */
let jumps = false;
const comingWhole = watching31(null, {
  screenfuls: 1,
  // An open playlist's, each with its deck's slides.
  rows: '[data-item-row]',
  jumped: (say) => {
    jumps = true;
    try {
      flushSync(say);
    } finally {
      jumps = false;
    }
  },
});

/** Whether the pictures of the box round this are wanted now; null in no such box. */
const Wanted = createContext<boolean | null>(null);

/**
 * Whether the pictures in `box` are wanted now. `whole`: all that is in it comes and goes with them, between the page's
 * other work. `folded`: its row is not shown; looked at again as it is.
 */
function useWanted(box: RefObject<Element | null>, whole = false, folded = false): boolean {
  const [wanted, setWanted] = useState(false);
  // In the window as its list opens: with the list's first frame, not one after it.
  useLayoutEffect(() => {
    if (folded) return;
    const at = box.current?.getBoundingClientRect();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- in the same frame: a list drawn anew never blinks
    if (at && at.height > 0 && at.bottom > 0 && at.top < window.innerHeight) setWanted(true);
  }, [box, folded]);
  useEffect(() => {
    const part = box.current;
    if (!part) return;
    const set = (now: boolean) => {
      if (!whole || jumps) setWanted(now);
      else
        startTransition(() => {
          setWanted(now);
        });
    };
    if (!wanted)
      return (whole ? comingWhole : coming)(part, (near) => {
        if (near) set(true);
      });
    return leaving(part, (near) => {
      // In a list that is hidden and not scrolled away, its pictures stay, for when it is shown again; so too while a
      // part of the window is held as it changes colour (ui/switches/day-was.ts, content-visibility).
      if (!near && part.checkVisibility()) set(false);
    });
  }, [box, wanted, whole]);
  return wanted;
}

/** Whether a picture's copies (sharpened, blurred) may be loaded now. */
export const usePictureWanted = (): boolean => useContext(Wanted) !== false;

/** Whether this is a picture of a list: what it lacks can wait until the list stands. */
export const useInList = (): boolean => useContext(Wanted) !== null;

/** What an <img> is given for its address, by whether it is in a list, and wanted there. */
export function useListPicture(): (
  src: string,
  decoding?: 'sync',
) => { decoding?: 'sync' | 'async'; src?: string } {
  const wanted = useContext(Wanted);
  return (src, decoding) =>
    wanted === null ? { decoding, src } : { decoding: 'async', src: wanted ? src : undefined };
}

/** The box of a list's picture: what is in it is drawn at once, words and all, and its pictures come when wanted. */
export function PictureBox({ children, ...box }: Omit<ComponentProps<'span'>, 'ref'>): ReactNode {
  const place = useRef<HTMLSpanElement>(null);
  const wanted = useWanted(place);
  return (
    <span ref={place} {...box}>
      <Wanted value={wanted}>{children}</Wanted>
    </span>
  );
}

/**
 * The box of a slide's small picture in a list, its size its own and its words beside it too: a screenful before it is in
 * sight all of it is drawn, and three screenfuls away all of it goes. An open playlist of sixty songs held 780 slides
 * drawn, each with its boxes measured, for the twenty in sight (alpha.33). `up`: drawn wherever it is, for it comes into
 * view in the very frame it is live.
 */
export function SlideBox({
  up,
  folded,
  children,
  ...box
}: { up: boolean; folded: boolean } & Omit<ComponentProps<'span'>, 'ref'>): ReactNode {
  const place = useRef<HTMLSpanElement>(null);
  const wanted = useWanted(place, true, folded);
  return (
    <span ref={place} {...box}>
      {(wanted || up) && <Wanted value={true}>{children}</Wanted>}
    </span>
  );
}

/**
 * A picture's box in a tile: its size and its place are there from the first, and what is costly in it is drawn once it
 * is near, as its grid's one watcher says, and kept from then on, but for its pictures.
 */
export function Near31({
  nearing,
  atOnce = false,
  children,
  ...box
}: { nearing: Nearing31; atOnce?: boolean } & Omit<ComponentProps<'span'>, 'ref'>): ReactNode {
  const place = useRef<HTMLSpanElement>(null);
  const [near, setNear] = useState(atOnce);
  const wanted = useWanted(place);
  useEffect(
    () =>
      !near && place.current
        ? nearing(place.current, () => {
            setNear(true);
          })
        : undefined,
    [near, nearing],
  );
  return (
    <span ref={place} data-picture-wanted={near ? undefined : ''} {...box}>
      {near && <Wanted value={wanted}>{children}</Wanted>}
    </span>
  );
}
