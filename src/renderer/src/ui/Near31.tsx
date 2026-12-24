import { type ReactNode, useEffect, useRef, useState } from 'react';
import type { Nearing31 } from './in-sight31';

/**
 * What is costly in a tile (its picture), drawn once the tile is near, as its grid's one watcher says, and kept from
 * then on. It fills its parent, which has its size and its place from the first.
 */
export function Near31({ nearing, children }: { nearing: Nearing31; children: ReactNode }): ReactNode {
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
  return near ? children : <span ref={place} data-picture-wanted="" className="absolute inset-0" />;
}
