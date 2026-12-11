import { useEffect, useState, type ReactNode } from 'react';

/*
 * Drashti's own art (alpha.28, ui29 P13; the owner's "we use blender to create the best UI AS WELL", 10 Dec 2026):
 * pictures made in Blender for a few places, each at 1x and 2x, light and dark (assets/art,
 * reports/ui29/P13-art-slots.md). They are decoration: hidden from screen readers, and nothing waits on them.
 *
 * The operator window's first drawing never holds one (its first drawing is what the perf check measures, and a
 * picture would add its own way of drawing): the vector drawing the place always had is drawn first, and the picture
 * takes its place only after two frames and once it has decoded, in the same box, so nothing moves. A file that cannot
 * load keeps the drawing. Light or dark follows the window's scheme, which the appearance sets (appearance-service's
 * themeSource), so a <picture> switches by itself.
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

const FILES = import.meta.glob<string>('../assets/art/*.png', {
  eager: true,
  query: '?url',
  import: 'default',
});

/** The file's URL, or null if it is not there. */
export function artUrl(slot: ArtSlot, theme: 'light' | 'dark', scale: 1 | 2): string | null {
  const t = DARK_ONLY.includes(slot) ? 'dark' : theme;
  return FILES[`../assets/art/${slot}-${t}@${String(scale)}x.png`] ?? null;
}

function srcSet(slot: ArtSlot, theme: 'light' | 'dark'): string | null {
  const one = artUrl(slot, theme, 1);
  const two = artUrl(slot, theme, 2);
  return one && two ? `${one} 1x, ${two} 2x` : null;
}

export function Art({
  slot,
  width,
  height,
  children,
}: {
  slot: ArtSlot;
  width: number;
  height: number;
  /** The vector drawing the place always had: drawn first, and kept if the picture cannot load. */
  children: ReactNode;
}) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let live = true;
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => {
        const dark = window.matchMedia('(prefers-color-scheme: dark)').matches;
        const set = srcSet(slot, dark ? 'dark' : 'light');
        if (!set) return;
        const probe = new Image();
        probe.srcset = set;
        probe.decode().then(
          () => {
            if (live) setReady(true);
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
  }, [slot]);
  const light = srcSet(slot, 'light');
  const dark = srcSet(slot, 'dark');
  if (!ready || !light || !dark) return <>{children}</>;
  return (
    <picture className="inline-grid shrink-0 place-items-center" aria-hidden="true" data-art={slot}>
      <source media="(prefers-color-scheme: dark)" srcSet={dark} />
      <img srcSet={light} alt="" width={width} height={height} draggable={false} className="block" />
    </picture>
  );
}
