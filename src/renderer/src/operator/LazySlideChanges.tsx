import { chunk31 } from '../ui/chunk31';

/** The main window's Slide changes (library/SlideChangesInLibrary.tsx), a chunk of its own as New timer slide is. */
export const slideChanges = chunk31(() => import('../library/SlideChangesInLibrary'));
export const SlideChangesInLibrary = slideChanges.part((m) => m.SlideChangesInLibrary);
