import { slidesOf } from '../../../shared/decks/slide-edit';
import { type EditorView, showSlide, useEditor } from './editor-store';

/*
 * Several slides chosen at once in the slide list (alpha.31): with Shift, with Cmd (Ctrl on Windows), or by ticking them
 * after "Choose slides". One state for slides and PDF pages alike (editor-store.ts: chosenSlides, choosingSlides). None
 * chosen: what is done to slides is done to the one shown.
 */

/** The slides an action is for: the chosen ones, else the one shown (while ticking, none until one is ticked). */
export function slidesToActOn(s: EditorView): readonly string[] {
  if (s.chosenSlides.length > 0) return s.chosenSlides;
  return s.slideId === null || s.choosingSlides || s.doc?.master?.id === s.slideId ? [] : [s.slideId];
}

/** These slides chosen: put in the presentation's order, without any it does not have. None: nothing chosen. */
export function setChosenSlides(ids: readonly string[]): void {
  const { doc, chosenSlides: was } = useEditor.getState();
  const want = new Set(ids);
  const next = doc && want.size > 0 ? slidesOf(doc).flatMap((s) => (want.has(s.id) ? [s.id] : [])) : [];
  if (next.length === was.length && next.every((id, i) => id === was[i])) return;
  useEditor.setState({ chosenSlides: next });
}

export function clearChosenSlides(): void {
  setChosenSlides([]);
  useEditor.setState({ choosingSlides: false });
}

/** "Choose slides" on (nothing ticked yet) or off again. */
export function chooseSlides(on: boolean): void {
  setChosenSlides([]);
  useEditor.setState({ choosingSlides: on });
}

/**
 * A press on a slide in the list, which shows it: that one alone (`only`), it as well or no longer (`toggle`: Cmd, Ctrl
 * or a tick), or all from the slide shown to it (`through`: Shift). `show`: the arrows while ticking, the ticks as they are.
 */
export function chooseSlide(id: string, how: 'only' | 'toggle' | 'through' | 'show'): void {
  const { doc, slideId: shown, chosenSlides: chosen, choosingSlides } = useEditor.getState();
  if (!doc) return;
  if (how === 'only') {
    showSlide(id);
    return;
  }
  const all = slidesOf(doc).map((s) => s.id);
  const before = chosen.length > 0 || choosingSlides || shown === null ? chosen : [shown];
  let next: readonly string[];
  if (how === 'show') next = chosen;
  else if (how === 'toggle') next = before.includes(id) ? before.filter((x) => x !== id) : [...before, id];
  else {
    const [from, to] = [all.indexOf(shown ?? id), all.indexOf(id)];
    next = [...before, ...all.slice(Math.max(0, Math.min(from, to)), Math.max(from, to) + 1)];
  }
  showSlide(id);
  setChosenSlides(next);
}

// A slide taken out, by a change, Undo or Redo, is no longer chosen, and one moved keeps its place among them.
useEditor.subscribe((s, was) => {
  if (s.doc !== was.doc && s.chosenSlides.length > 0) setChosenSlides(s.chosenSlides);
});
