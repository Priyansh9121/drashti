import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { cx } from './cx';
import { duration, easing, motionOff } from '../movement/motion';

/*
 * Drashti's own art (alpha.28, ui29 P13; the owner's "we use blender to create the best UI AS WELL", 10 Dec 2026):
 * pictures made in Blender for a few places, each at 1x and 2x, light and dark (assets/art,
 * reports/ui29/P13-art-slots.md). They are decoration: hidden from screen readers, and nothing waits on them.
 *
 * The operator window's first drawing never holds one (its first drawing is what the perf check measures, and a
 * picture would add its own way of drawing): the vector drawing the place always had is drawn first, and the picture
 * takes its place only after two frames and once it has decoded, in the same box, so nothing moves. It comes in as the
 * drawing goes, over --dur-exit (at once when nothing moves: Reduce motion, or Interface motion Off). A file that
 * cannot load keeps the drawing. Light or dark follows the window's scheme, which the appearance sets
 * (appearance-service's themeSource), so a <picture> switches by itself.
 */

/** The art's slots, as the files are named (`<slot>-<theme>@<scale>x.png`). */
export const ART_SLOTS = [
  'emblem-topbar',
  'emblem-welcome',
  'emblem-opening',
  'empty',
  'empty-compact',
  'empty-start',
  'about',
] as const;
export type ArtSlot = (typeof ART_SLOTS)[number];

/** Slots drawn for dark only (the opening plays from black). */
export const DARK_ONLY: readonly ArtSlot[] = ['emblem-opening'];

const FILES = import.meta.glob<string>('../../assets/art/*.png', {
  eager: true,
  query: '?url',
  import: 'default',
});

/** The file's URL, or null if it is not there. */
export function artUrl(slot: ArtSlot, theme: 'light' | 'dark', scale: 1 | 2): string | null {
  const t = DARK_ONLY.includes(slot) ? 'dark' : theme;
  return FILES[`../../assets/art/${slot}-${t}@${String(scale)}x.png`] ?? null;
}

function srcSet(slot: ArtSlot, theme: 'light' | 'dark'): string | null {
  const one = artUrl(slot, theme, 1);
  const two = artUrl(slot, theme, 2);
  return one && two ? `${one} 1x, ${two} 2x` : null;
}

export function Art({
  slot,
  pictures,
  width,
  height,
  box,
  shift = 0,
  hold = false,
  over,
  className,
  children,
}: {
  slot: ArtSlot;
  /** A place's own two pictures, one for every screen's sharpness, loaded with it (About's rendered lamps). */
  pictures?: Readonly<Record<'light' | 'dark', string>>;
  width: number;
  height: number;
  /** The drawing's box, where it is not the picture's (the lit lamp's is 1.7 × 1.25 its size): the picture is centred in it. */
  box?: { width: number; height: number };
  /** CSS pixels down its box the picture is drawn (shared/controls/art-places.ts): a transform, so nothing around it moves. */
  shift?: number;
  /** The drawing stays while this is so: its own motion is still playing (the first start's lamp lighting). */
  hold?: boolean;
  /** Drawn over the picture, moved with it (the unlit lamp's one wisp of smoke as its place arrives). */
  over?: ReactNode;
  /** The box's own classes: the place's margins, kept the same before and after the picture. */
  className?: string;
  /** The vector drawing the place always had: drawn first, and kept if the picture cannot load. */
  children: ReactNode;
}) {
  const [ready, setReady] = useState(false);
  /** The picture has come in, and the drawing is gone. */
  const [done, setDone] = useState(false);
  const boxRef = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (hold) return;
    let live = true;
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => {
        const dark = window.matchMedia('(prefers-color-scheme: dark)').matches;
        const theme = dark ? 'dark' : 'light';
        const set = pictures?.[theme] ?? srcSet(slot, theme);
        if (!set) return;
        const probe = new Image();
        probe.srcset = set;
        probe.decode().then(
          () => {
            if (!live) return;
            setReady(true);
            // Nothing moves (Reduce motion, or Interface motion Off): the picture is simply there.
            if (motionOff()) setDone(true);
          },
          () => undefined,
        );
      });
    });
    return () => {
      live = false;
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, [slot, pictures, hold]);
  // The picture comes in as the drawing goes, then the drawing is dropped (and the fades cancelled with it: nothing is
  // left running, nor held at its end). Started before the picture is first painted, so it never shows whole first.
  useLayoutEffect(() => {
    const el = boxRef.current;
    if (!ready || done || !el) return;
    let live = true;
    // The drawing leaving and the picture arriving: the motion tokens for anything leaving (app.css).
    const timing = { duration: duration('dur-exit'), easing: easing('ease-out'), fill: 'both' } as const;
    const fades = [...el.children].map((part) =>
      part.animate(
        part.matches('[data-art-drawing]')
          ? [{ opacity: 1 }, { opacity: 0 }]
          : [{ opacity: 0 }, { opacity: 1 }],
        timing,
      ),
    );
    const end = () => {
      if (live) setDone(true);
    };
    void Promise.allSettled(fades.map((f) => f.finished)).then(end);
    return () => {
      live = false;
      for (const f of fades) f.cancel();
    };
  }, [ready, done]);
  const light = pictures?.light ?? srcSet(slot, 'light');
  const dark = pictures?.dark ?? srcSet(slot, 'dark');
  const shown = ready && light !== null && dark !== null;
  const moved = shift ? { transform: `translateY(${String(shift)}px)` } : undefined;
  return (
    <span
      ref={boxRef}
      data-art={slot}
      aria-hidden="true"
      className={cx('inline-grid shrink-0 place-items-center', className)}
      style={box ? { width: box.width, height: box.height } : undefined}
    >
      {/* The drawing keeps its place in the tree, so its own motion (the lamp lighting) never starts again. */}
      {!done && (
        <span data-art-drawing="" className="col-start-1 row-start-1 grid place-items-center">
          {children}
        </span>
      )}
      {shown && (
        <picture className="col-start-1 row-start-1" style={moved}>
          <source media="(prefers-color-scheme: dark)" srcSet={dark} />
          <img srcSet={light} alt="" width={width} height={height} draggable={false} className="block" />
        </picture>
      )}
      {shown && over && (
        <span data-art-over="" className="pointer-events-none col-start-1 row-start-1 grid" style={moved}>
          {over}
        </span>
      )}
    </span>
  );
}
