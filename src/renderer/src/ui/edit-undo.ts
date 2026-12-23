import { isTyping } from '../operator/useKeymap';

/*
 * Undo and Redo belong to where the keyboard is (alpha.31): in a field that has something of its own to take back, the
 * field; anywhere else, the window's own last change. Never both, and never a letter out of a field nobody is in:
 * Chromium keeps one list of what was typed for the whole page and takes back the last of it, wherever the keyboard is.
 * Until then a word typed in the library's search lost a letter to the Undo of a deletion made after it, the search got
 * the keyboard, and what was deleted stayed deleted.
 *
 * Chromium says whose typing it is about to take back before it does (beforeinput, at that field), from the menu and for
 * Windows' own Ctrl+Z alike: another field's is refused, and the window's own change is taken back in its place. From the
 * Edit menu it is asked at all only with the keyboard in a field.
 */

type How = 'undo' | 'redo';

const HISTORY: Partial<Record<string, How>> = { historyUndo: 'undo', historyRedo: 'redo' };

/** The keyboard is in this field, and its typing is Chromium's to take back (a slide's text box has steps of its own). */
const typedIn = (el: EventTarget | null) =>
  el === document.activeElement && isTyping(el) && !(el as HTMLElement).isContentEditable;

/** Answer Undo and Redo in this window, `own` its last change. Gives back how to stop. */
export function answerUndo(own: Partial<Record<How, () => void>>): () => void {
  const refuse = (e: InputEvent) => {
    const how = HISTORY[e.inputType];
    if (!how || typedIn(e.target)) return;
    e.preventDefault();
    own[how]?.();
  };
  const asked = (how: How) => () => {
    // eslint-disable-next-line @typescript-eslint/no-deprecated -- nothing else says whether anything typed can be undone
    if (typedIn(document.activeElement) && document.queryCommandEnabled(how))
      void window.drashti.app.undoTyping(how);
    else own[how]?.();
  };
  document.addEventListener('beforeinput', refuse, true);
  const { onUndo, onRedo } = window.drashti.app;
  const off = [onUndo(asked('undo')), onRedo(asked('redo'))];
  return () => {
    document.removeEventListener('beforeinput', refuse, true);
    for (const stop of off) stop();
  };
}
