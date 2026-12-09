import { useLayoutEffect, useState } from 'react';
import type { RefObject } from 'react';

/**
 * How tall the first element under `root` matching `selector` is laid out (canvas pixels: offsetHeight, which no
 * entrance's transform changes), 0 while there is none; measured before the screen paints and again whenever it
 * changes size (more lines, a font arriving). `key` names what it shows, so a new one is looked for when it changes.
 * alpha.27 (ui-output12): what a message band really takes, where a one-line guess was used and a two-line band ran
 * under the messages above it.
 */
export function useHeightOf(root: RefObject<HTMLElement | null>, selector: string, key: string): number {
  const [height, setHeight] = useState(0);
  useLayoutEffect(() => {
    const element = root.current?.querySelector<HTMLElement>(selector) ?? null;
    const measure = () => {
      const h = element?.isConnected ? element.offsetHeight : 0;
      setHeight((was) => (was === h ? was : h));
    };
    measure();
    if (!element) return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, [root, selector, key]);
  return height;
}
