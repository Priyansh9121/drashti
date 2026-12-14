import type { HTMLAttributes } from 'react';

export type FilmstripPresentation = 'labelled' | 'compact' | null;

/** Keyboard scrolling stays in the native strip; it never dispatches a show command or scrolls the window. */
export function filmstripScrollLeft(
  left: number,
  width: number,
  content: number,
  key: string,
): number | null {
  if (![left, width, content].every(Number.isFinite) || width <= 0 || content < 0) return null;
  const maximum = Math.max(0, content - width);
  const step = Math.max(1, width - 16);
  const wanted =
    key === 'Home'
      ? 0
      : key === 'End'
        ? maximum
        : key === 'ArrowLeft'
          ? left - step
          : key === 'ArrowRight'
            ? left + step
            : null;
  return wanted === null ? null : Math.max(0, Math.min(maximum, wanted));
}
export function filmstripProps(presentation: FilmstripPresentation): HTMLAttributes<HTMLUListElement> {
  if (!presentation) return {};
  return {
    tabIndex: 0,
    onKeyDown(event) {
      if (
        event.target !== event.currentTarget ||
        event.ctrlKey ||
        event.altKey ||
        event.metaKey ||
        event.shiftKey
      )
        return;
      const strip = event.currentTarget;
      const left = filmstripScrollLeft(strip.scrollLeft, strip.clientWidth, strip.scrollWidth, event.key);
      if (left === null) return;
      event.preventDefault();
      event.stopPropagation();
      strip.scrollTo({ left, behavior: 'instant' });
    },
  };
}
