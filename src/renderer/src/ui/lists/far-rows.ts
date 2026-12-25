import { type RefObject, useLayoutEffect } from 'react';

/*
 * A long list's rows more than a screenful out of sight are each closed in themselves (alpha.31). At each frame in which
 * anything in the window changes the browser goes through all the window holds, for what is where, what is under the
 * mouse and what is painted over what: with the 100,000 elements of a playlist of 300 rows, 60 ms a frame, and 6 s of the
 * 10 in which a hundred rows put back were drawn. A row whose inside can reach nothing outside it is passed over whole.
 *
 * Every row stays in the page, for Find, a drag, the keyboard and a screen reader, and keeps the height it had, so the
 * list is as long as ever. Not `content-visibility: auto`, which passes over more: with it Chromium 152 tells a screen
 * reader nothing of what is in the row. None that is in sight, or near it, is marked, so nothing seen is cut off.
 */
const FAR = 'data-far31';
/** A row no higher than this holds next to nothing: marking it would cost more than it spares. */
const LIGHT_PX = 160;

/** Follows the rows (the children with `attribute`) of `list`, which scrolls. Returns what ends it: none is marked then. */
export function followFarRows(list: HTMLElement, attribute: string): () => void {
  /** When each row's inside last changed: what was seen of its height before that says nothing any more. */
  const changedAt = new WeakMap<Element, number>();
  const near = (row: Element): void => {
    if (!row.hasAttribute(FAR)) return;
    row.removeAttribute(FAR);
    Object.assign((row as HTMLElement).style, { contain: '', containIntrinsicHeight: '' });
  };
  const far = (row: Element, height: number): void => {
    row.setAttribute(FAR, '');
    // On itself, and no custom property: all in the row would inherit one, and be styled again for it.
    Object.assign((row as HTMLElement).style, {
      contain: 'strict',
      containIntrinsicHeight: `${String(height)}px`,
    });
  };
  const sight = new IntersectionObserver(
    (seen) => {
      for (const { target, isIntersecting, boundingClientRect, time } of seen) {
        if (isIntersecting) near(target);
        else if (
          !target.hasAttribute(FAR) &&
          boundingClientRect.height > LIGHT_PX &&
          time > (changedAt.get(target) ?? -1)
        )
          far(target, boundingClientRect.height);
      }
    },
    { root: list, rootMargin: '100% 0px' },
  );
  // A row near sight has another height with nothing put into it or taken out (the marks themselves may round one by a
  // part of a pixel): the list is wider, or laid out otherwise, and so is every row out of sight.
  let width = list.clientWidth;
  const heights = new WeakMap<Element, number>();
  let soon = 0;
  const size = new ResizeObserver((seen) => {
    let other = list.clientWidth !== width;
    width = list.clientWidth;
    for (const { target, contentRect } of seen) {
      if (target === list) continue;
      const had = heights.get(target);
      heights.set(target, contentRect.height);
      other ||= had !== undefined && !target.hasAttribute(FAR) && Math.abs(had - contentRect.height) > 1;
    }
    if (!other) return;
    cancelAnimationFrame(soon);
    soon = requestAnimationFrame(() => {
      rows().forEach(again);
    });
  });
  /** As high as it now is by itself, and looked at again. */
  const again = (row: Element): void => {
    changedAt.set(row, performance.now());
    near(row);
    heights.delete(row);
    sight.unobserve(row);
    size.unobserve(row);
    if (row.parentElement === list && row.hasAttribute(attribute)) watch(row);
  };
  const watch = (row: Element): void => {
    sight.observe(row);
    size.observe(row);
  };
  const rows = (): Element[] => [...list.children].filter((child) => child.hasAttribute(attribute));
  const changes = new MutationObserver((records) => {
    const changed = new Set<Element>();
    for (const { target, addedNodes, removedNodes } of records) {
      if (target === list) {
        for (const node of [...addedNodes, ...removedNodes]) if (node instanceof Element) changed.add(node);
        continue;
      }
      const row = (target as Element).closest(`[${attribute}]`);
      if (row) changed.add(row);
    }
    changed.forEach(again);
  });
  changes.observe(list, { childList: true, subtree: true });
  size.observe(list);
  rows().forEach(watch);
  return () => {
    sight.disconnect();
    changes.disconnect();
    size.disconnect();
    cancelAnimationFrame(soon);
    rows().forEach(near);
  };
}

/** Follows the rows of the list in `ref`; from the start again where `layout`, how they are laid out, changes. */
export function useFarRows(ref: RefObject<HTMLElement | null>, layout: string, attribute: string): void {
  useLayoutEffect(
    () => (ref.current ? followFarRows(ref.current, attribute) : undefined),
    [ref, layout, attribute],
  );
}
