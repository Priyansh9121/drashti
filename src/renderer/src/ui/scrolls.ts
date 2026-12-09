import { useEffect, useLayoutEffect, useRef, useState } from 'react';

/**
 * Whether an element scrolls now (its content taller than it), kept current as it or a child changes size or a
 * child comes or goes: a ref callback and the answer. A scrolling box with nothing focusable in it takes the
 * keyboard (tabIndex 0) only while it scrolls, so the text at 200% can still be scrolled with the keys and axe's
 * scrollable-region-focusable holds (the old Simple Mode window's middle first, 23 Oct 2026; Session 55, the
 * Wallpapers panel's "No wallpapers yet").
 */
export function useScrolls(): [(el: HTMLElement | null) => void, boolean] {
  const [el, setEl] = useState<HTMLElement | null>(null);
  const [scrolls, setScrolls] = useState(false);
  useEffect(() => {
    if (!el) return;
    const check = () => {
      setScrolls(el.scrollHeight > el.clientHeight + 1);
    };
    const sizes = new ResizeObserver(check);
    const watch = () => {
      sizes.disconnect();
      sizes.observe(el);
      for (const child of el.children) sizes.observe(child);
      check();
    };
    const children = new MutationObserver(watch);
    children.observe(el, { childList: true });
    watch();
    return () => {
      children.disconnect();
      sizes.disconnect();
    };
  }, [el]);
  return [setEl, scrolls];
}

/** What keysWhileScrolls reads and writes: an element, or a stand-in for one in a test. */
export type KeysBox = Pick<
  HTMLElement,
  'scrollHeight' | 'clientHeight' | 'getAttribute' | 'setAttribute' | 'removeAttribute'
>;

/**
 * A box that scrolls with nothing in it to take focus is a Tab stop with a name (role group) while it scrolls, and
 * no stop otherwise; `name` null wants no stop at all. Written on the element itself, at once: never a render later,
 * where a check that reads the page between (axe's scrollable-region-focusable, B's gate and A's trial5 on a slow Mac
 * at 1024 × 645) found it scrolling with no stop yet.
 */
export function keysWhileScrolls(el: KeysBox, name: string | null): void {
  const on = name !== null && el.scrollHeight > el.clientHeight + 1;
  const put = (attr: string, value: string | null) => {
    if (value === null) {
      if (el.getAttribute(attr) !== null) el.removeAttribute(attr);
    } else if (el.getAttribute(attr) !== value) el.setAttribute(attr, value);
  };
  put('tabindex', on ? '0' : null);
  put('role', on ? 'group' : null);
  put('aria-label', on ? name : null);
}

/**
 * keysWhileScrolls kept current from inside the observers' own callbacks, which run after layout and before the
 * frame is drawn: as it or a child changes size (ResizeObserver), and as anything in it comes, goes or moves
 * (MutationObserver). Returns the stop. The observers are made by the caller's functions, so a test can drive them.
 */
export function watchKeysWhileScrolls(
  el: KeysBox & Pick<HTMLElement, 'children'>,
  name: () => string | null,
  observers: {
    sizes: (check: () => void) => Pick<ResizeObserver, 'observe' | 'disconnect'>;
    content: (
      changed: (records?: readonly Pick<MutationRecord, 'target'>[]) => void,
    ) => Pick<MutationObserver, 'observe' | 'disconnect'>;
  },
): () => void {
  const check = () => {
    keysWhileScrolls(el, name());
  };
  const sizes = observers.sizes(check);
  const watch = () => {
    sizes.disconnect();
    sizes.observe(el as unknown as Element);
    for (const child of el.children) sizes.observe(child);
    check();
  };
  // Its own children came or went: watch the new ones too. Deeper, a check is enough (and costs no layout while no
  // stop is wanted: keysWhileScrolls measures only then).
  const content = observers.content((records) => {
    if (records === undefined || records.some((r) => (r.target as unknown) === el)) watch();
    else check();
  });
  content.observe(el as unknown as Node, { childList: true, subtree: true });
  watch();
  return () => {
    content.disconnect();
    sizes.disconnect();
  };
}

/**
 * The hook: a ref callback for the box. `name` (null for no stop) is applied after every commit, in a layout effect,
 * before the frame is drawn, and from the observers between commits.
 */
export function useKeysWhileScrolls(name: string | null): (el: HTMLElement | null) => void {
  const [el, setEl] = useState<HTMLElement | null>(null);
  const wanted = useRef(name);
  useLayoutEffect(() => {
    wanted.current = name;
    if (el) keysWhileScrolls(el, name);
  });
  useLayoutEffect(() => {
    if (!el) return;
    return watchKeysWhileScrolls(el, () => wanted.current, {
      sizes: (check) => new ResizeObserver(check),
      content: (changed) => new MutationObserver(changed),
    });
  }, [el]);
  return setEl;
}
