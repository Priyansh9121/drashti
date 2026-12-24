import { chunk31 } from '../ui/chunk31';

/*
 * The library's New timer slide (editor/NewTimerSlide.tsx), a chunk of its own (sc-pstart, for the owner's older Intel
 * Macs: the operator window's start, tests/e2e/page-weight.spec.ts), asked for once the window has drawn and is idle
 * (LazyDialogs.tsx), so it is there before it is first opened. Opened sooner, it shows once it is there.
 */
export const newTimerSlide = chunk31(() => import('../editor/NewTimerSlide'));
export const NewTimerSlideInLibrary = newTimerSlide.part((m) => m.NewTimerSlideInLibrary);
