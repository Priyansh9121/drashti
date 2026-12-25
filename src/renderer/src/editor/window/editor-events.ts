import type { EditSlidesOpen } from '../../../../shared/decks/slide-edit';
import { askBeforeClosing, isDirty, switchTo, type EditorView } from '../editor-store';
import { finishTextEditing } from '../words/TextBoxEditor';

/**
 * Changes not saved, words still being typed too: what "Not saved yet" says, and what closing the window, opening other
 * slides or quitting Drashti asks about.
 */
export const editorHasChanges = (state: EditorView): boolean =>
  isDirty(state) || (state.editing !== null && state.typing.undo > 0);

/** The operator asks this window to edit a presentation, possibly at another slide. */
export function editAsked(open: EditSlidesOpen): void {
  finishTextEditing();
  switchTo(open);
}

/** The window's close button asks its page whether anything needs keeping first. */
export function closeAsked(): void {
  finishTextEditing();
  askBeforeClosing();
}
