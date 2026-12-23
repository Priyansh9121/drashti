import { useLayoutEffect, useRef } from 'react';
import { keepClear31 } from '../motion/stage31';

/**
 * What a dialog dims of the window behind it: all but LIVE, its buttons and the warnings (motion/stage31.ts). Paint of
 * its own under the dialog, first in what covers the window; that takes every press outside the dialog as ever (but for
 * one beside the show, whose dim alone takes them: Dialog.tsx, besideShow). The dialog's paper after it is `relative`, so
 * it lies over the dim by its order alone: with a z-index of its own under the paper, axe took the dim to lie over the
 * dialog's words.
 */
export function Dim31() {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => (ref.current ? keepClear31(ref.current) : undefined), []);
  return <span ref={ref} aria-hidden="true" data-dim31="" className="absolute inset-0 bg-black/60" />;
}
