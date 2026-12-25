import { chunk31 } from '../../ui/chunk';

/** The main window's Slide changes (library/list/SlideChangesInLibrary.tsx), a chunk of its own as New timer slide is. */
export const slideChanges = chunk31(() => import('../../library/list/SlideChangesInLibrary'));
export const SlideChangesInLibrary = slideChanges.part((m) => m.SlideChangesInLibrary);
