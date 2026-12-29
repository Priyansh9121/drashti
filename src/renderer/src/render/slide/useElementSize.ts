import { useLayoutEffect, useState } from 'react';
import type { RefObject } from 'react';
import { flushSync } from 'react-dom';
import type { Size } from '../../../../shared/screens/scaling';

const told = new WeakMap<Element, (entry: ResizeObserverEntry) => void>();
let together: ResizeObserver | null = null;
/** One watcher for them all, so that React draws once however many there are. */
const watchTogether = () =>
  (together ??= new ResizeObserver((entries) => {
    flushSync(() => {
      for (const entry of entries) told.get(entry.target)?.(entry);
    });
  }));

/**
 * The element's content-box size, kept current with a ResizeObserver. `sameFrame`: what is drawn by it has its new size
 * in the very frame its box has. Else a frame or more later, on an old Mac many: as the operator window was made larger,
 * each slide's picture trembled in its box (alpha.33).
 */
export function useElementSize(
  ref: RefObject<HTMLElement | null>,
  fractional = false,
  sameFrame = false,
): Size {
  const [size, setSize] = useState<Size>({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = (entry?: ResizeObserverEntry) => {
      // Unpadded thumbnail viewports need their fractional layout size for exact fitting.
      const measured = fractional
        ? (entry?.contentRect ?? el.getBoundingClientRect())
        : { width: el.clientWidth, height: el.clientHeight };
      const { width, height } = measured;
      setSize((prev) => (prev.width === width && prev.height === height ? prev : { width, height }));
    };
    update();
    if (sameFrame) {
      told.set(el, update);
      watchTogether().observe(el);
      return () => {
        told.delete(el);
        watchTogether().unobserve(el);
      };
    }
    const observer = new ResizeObserver((entries) => update(entries[0]));
    observer.observe(el);
    return () => {
      observer.disconnect();
    };
  }, [ref, fractional, sameFrame]);
  return size;
}
