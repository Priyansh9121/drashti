import { create } from 'zustand';

/**
 * The last problem to show the operator (for example "Slide 4 of 3 does not exist"). `media`: a notice of a new video
 * in Media (alpha.22: a row's trimmed video), offering Show in Media while that same notice is up.
 */
export const useNotice = create<{ text: string | null; media?: { text: string; mediaId: string } | null }>(
  () => ({ text: null }),
);
