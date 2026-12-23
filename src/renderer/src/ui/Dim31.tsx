import { useLayoutEffect, useRef } from 'react';
import { keepClear31 } from '../motion/stage31';

/**
 * What a dialog dims of the window behind it: all but LIVE, its buttons and the warnings (motion/stage31.ts). Paint of
 * its own under the dialog, first in what covers the window; that takes every press outside the dialog as ever.
 */
export function Dim31() {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => (ref.current ? keepClear31(ref.current) : undefined), []);
  return <span ref={ref} aria-hidden="true" data-dim31="" className="absolute inset-0 -z-10 bg-black/60" />;
}
