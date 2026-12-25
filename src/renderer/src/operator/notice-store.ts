import { create } from 'zustand';

/**
 * The last problem to show the operator (for example "Slide 4 of 3 does not exist"). `media`: a notice of a new video
 * in Media (alpha.22: a row's trimmed video), offering Show in Media while that same notice is up. `undo`: a notice of
 * something the operator did themself (the sun switch leaving another colour, alpha.31), likewise: `run` takes it back,
 * where it can be, and there is nothing to report.
 */
export const useNotice = create<{
  text: string | null;
  media?: { text: string; mediaId: string } | null;
  undo?: { text: string; run?: (() => void) | undefined } | null;
}>(() => ({ text: null }));
