import type { ComponentProps } from 'react';

export type FilmstripPresentation = 'labelled' | 'compact' | null;

const GUTTER = '--compact-overlay-gutter';

/**
 * Stable React ref: keeps 11px under the compact pictures for the scrollbar, whichever kind the computer has. A classic
 * scrollbar takes its own share of them, an overlay one none.
 */
export function observeCompactFilmstrip(strip: HTMLUListElement | null): (() => void) | undefined {
  const view = strip?.ownerDocument.defaultView;
  if (!strip || !view) return;
  const previous = strip.style.getPropertyValue(GUTTER);
  let written = '';
  const measure = () => {
    const style = view.getComputedStyle(strip);
    const taken =
      strip.offsetHeight -
      strip.clientHeight -
      Number.parseFloat(style.borderTopWidth) -
      Number.parseFloat(style.borderBottomWidth);
    written = `${String(Math.max(0, 11 - taken))}px`;
    strip.style.setProperty(GUTTER, written);
  };
  measure();
  const observer = new view.ResizeObserver(measure);
  observer.observe(strip);
  return () => {
    observer.disconnect();
    if (strip.style.getPropertyValue(GUTTER) === written) strip.style.setProperty(GUTTER, previous);
  };
}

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
export function filmstripProps(presentation: FilmstripPresentation): ComponentProps<'ul'> {
  if (!presentation) return {};
  return {
    tabIndex: 0,
    ref: presentation === 'compact' ? observeCompactFilmstrip : undefined,
    onFocus:
      presentation === 'compact'
        ? (event) => {
            // A playlist deck may sit in the outer vertical scroller: expose its WHOLE inner strip first.
            if (event.target === event.currentTarget)
              event.currentTarget.scrollIntoView({
                block: 'nearest',
                inline: 'nearest',
                behavior: 'instant',
              });
          }
        : undefined,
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
