import type { ComponentProps } from 'react';

export type FilmstripPresentation = 'labelled' | 'compact' | null;

export interface CompactFilmstripDimensions {
  readonly thumbnailWidth: number;
  readonly thumbnailHeight: number;
  readonly cardWidth: number;
  readonly cardHeight: number;
}

/** The actual strip content box already excludes its scrollbar and padding. */
export function compactFilmstripDimensions(contentHeight: number): CompactFilmstripDimensions | null {
  if (!Number.isFinite(contentHeight) || contentHeight < 40) return null;
  // Two native2px state borders surround an integer16:9 picture. Spacing stays on the4px grid.
  const unit = Math.floor((contentHeight - 4) / 9);
  return {
    thumbnailWidth: unit * 16,
    thumbnailHeight: unit * 9,
    cardWidth: unit * 16 + 4,
    cardHeight: unit * 9 + 4,
  };
}

/** Stable React ref: resize only the compact N pictures, never their116px region or remembered View size. */
export function observeCompactFilmstrip(strip: HTMLUListElement | null): (() => void) | undefined {
  const view = strip?.ownerDocument.defaultView;
  if (!strip || !view) return;
  const previous = new Map<string, string>();
  const written = new Map<string, string>();
  const write = (name: string, value: number) => {
    if (!previous.has(name)) previous.set(name, strip.style.getPropertyValue(name));
    const text = `${String(value)}px`;
    written.set(name, text);
    strip.style.setProperty(name, text);
  };
  const measure = () => {
    const before = view.getComputedStyle(strip);
    const nativeGutter =
      strip.offsetHeight -
      strip.clientHeight -
      Number.parseFloat(before.borderTopWidth) -
      Number.parseFloat(before.borderBottomWidth);
    // Classic bars already own layout room. Overlay bars get their own12px bottom lane on the4px grid.
    write('--compact-overlay-gutter', nativeGutter > 0 ? 0 : 12);
    const style = view.getComputedStyle(strip);
    // clientHeight excludes the real classic scrollbar; subtract only actual inner padding, never a guessed11px.
    const height =
      strip.clientHeight - Number.parseFloat(style.paddingTop) - Number.parseFloat(style.paddingBottom);
    const fitted = compactFilmstripDimensions(height);
    // An undersized host stays visibly diagnosable; no viewport/floor/target-size waiver is hidden here.
    const box = fitted ?? compactFilmstripDimensions(40);
    if (!box) return;
    write('--compact-thumbnail-width', box.thumbnailWidth);
    write('--compact-thumbnail-height', box.thumbnailHeight);
    write('--compact-card-width', box.cardWidth);
    write('--compact-card-height', box.cardHeight);
  };
  measure();
  const observer = new view.ResizeObserver(measure);
  observer.observe(strip);
  return () => {
    observer.disconnect();
    for (const [name, value] of written)
      if (strip.style.getPropertyValue(name) === value)
        strip.style.setProperty(name, previous.get(name) ?? '');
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
