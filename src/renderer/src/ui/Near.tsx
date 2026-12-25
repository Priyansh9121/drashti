import { type ComponentProps, type ReactNode, useEffect, useRef, useState } from 'react';
import type { Nearing31 } from './lists/in-sight';

/**
 * A picture's box in a tile: its size and its place are there from the first, and what is costly in it is drawn once it
 * is near, as its grid's one watcher says, and kept from then on.
 */
export function Near31({
  nearing,
  children,
  ...box
}: { nearing: Nearing31 } & Omit<ComponentProps<'span'>, 'ref'>): ReactNode {
  const place = useRef<HTMLSpanElement>(null);
  const [near, setNear] = useState(false);
  useEffect(
    () =>
      place.current
        ? nearing(place.current, () => {
            setNear(true);
          })
        : undefined,
    [nearing],
  );
  return (
    <span ref={place} data-picture-wanted={near ? undefined : ''} {...box}>
      {near && children}
    </span>
  );
}
