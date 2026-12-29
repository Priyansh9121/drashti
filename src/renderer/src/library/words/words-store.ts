import { create } from 'zustand';
import { pulsePressed31 } from '../../motion/showpieces/pulse';
import { clickPresentation, loadLibrary } from '../list/library-store';

/*
 * The words window (the library's New…): words pasted or typed as plain text (the lyrics format of
 * src/shared/words/lyrics.ts), made into a new presentation. The words of one already made are changed on its slides, in
 * the slide editor.
 */

interface WordsView {
  open: boolean;
  name: string;
  text: string;
  saving: boolean;
  problem: string | null;
}

const closed: WordsView = { open: false, name: '', text: '', saving: false, problem: null };

export const useWords = create<WordsView>(() => closed);

export function newFromWords(): void {
  useWords.setState({ ...closed, open: true });
}

export function closeWords(): void {
  useWords.setState(closed);
}

/** Make slides: the new presentation, chosen in the library's list. */
export async function makeSlides(): Promise<void> {
  const { open, text, name, saving } = useWords.getState();
  if (!open || saving) return;
  useWords.setState({ saving: true, problem: null });
  const making = useWords.getState();
  const result = await window.drashti.library.newFromWords(name, text);
  // Closed meanwhile, and maybe opened again on other words: those are not what was answered.
  const here = useWords.getState() === making;
  if (!result.ok) {
    if (here) useWords.setState({ saving: false, problem: result.message });
    return;
  }
  pulsePressed31({ mine: true });
  if (here) closeWords();
  await loadLibrary();
  clickPresentation(result.id, { toggle: false, range: false });
}
