import { type ComponentProps, lazy, Suspense } from 'react';
import type * as NewTimerSlideModule from '../editor/NewTimerSlide';

/*
 * The library's New timer slide (editor/NewTimerSlide.tsx), a chunk of its own (sc-pstart, for the owner's older Intel
 * Macs: the operator window's start, tests/e2e/page-weight.spec.ts), asked for once the window has drawn and is idle
 * (LazyDialogs.tsx), so it is there before it is first opened. Opened sooner, it shows once it is there.
 */
export const loadNewTimerSlide = () => import('../editor/NewTimerSlide');
const Now = lazy(() => loadNewTimerSlide().then((m) => ({ default: m.NewTimerSlideInLibrary })));

export function NewTimerSlideInLibrary(
  props: ComponentProps<typeof NewTimerSlideModule.NewTimerSlideInLibrary>,
) {
  return (
    <Suspense fallback={null}>
      <Now {...props} />
    </Suspense>
  );
}
