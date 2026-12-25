import { isTyping } from '../../operator/keys/useKeymap';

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
type Own = Partial<Record<How, () => unknown>>;

const HISTORY: Partial<Record<string, How>> = { historyUndo: 'undo', historyRedo: 'redo' };

/** The keyboard is in this field, and its typing is Chromium's to take back (a slide's text box has steps of its own). */
const typedIn = (el: EventTarget | null) =>
  el === document.activeElement && isTyping(el) && !(el as HTMLElement).isContentEditable;

/** A key held down repeats many times in this long. */
const HELD_MS = 500;

/** What is open over the window with steps of its own, the last opened last. */
const over: Own[] = [];

/** While something with steps of its own is open here, Undo and Redo are its (or nothing), never what is behind it. */
export function ownUndo(steps: Own): () => void {
  over.push(steps);
  return () => void over.splice(over.indexOf(steps), 1);
}

/** Chromium takes back typing only in the field the keyboard is in; elsewhere `instead`, if anything. */
export function refuseElsewhere(instead?: (how: How) => void): () => void {
  const refuse = (e: InputEvent) => {
    const how = HISTORY[e.inputType];
    if (!how || typedIn(e.target)) return;
    e.preventDefault();
    instead?.(how);
  };
  document.addEventListener('beforeinput', refuse, true);
  return () => {
    document.removeEventListener('beforeinput', refuse, true);
  };
}

/** Answer Undo and Redo in this window, `own` its last change. Gives back how to stop. */
export function answerUndo(own: Own): () => void {
  // A key held in a field takes back its typing and stops there: never an evening's changes after it. On a Mac too the
  // page hears a key before the menu does, which gets only what the page left (Chromium's performKeyEquivalent:).
  let held = -Infinity;
  const press = (e: KeyboardEvent) => {
    held = e.repeat ? performance.now() : -Infinity;
  };
  const ownLast = (how: How) => {
    if (!isTyping(document.activeElement) || performance.now() - held > HELD_MS)
      (over.at(-1) ?? own)[how]?.();
  };
  const asked = (how: How) => () => {
    // eslint-disable-next-line @typescript-eslint/no-deprecated -- nothing else says whether anything typed can be undone
    if (typedIn(document.activeElement) && document.queryCommandEnabled(how))
      void window.drashti.app.undoTyping(how);
    else ownLast(how);
  };
  document.addEventListener('keydown', press, true);
  const { app } = window.drashti;
  const off = [refuseElsewhere(ownLast), app.onUndo(asked('undo')), app.onRedo(asked('redo'))];
  return () => {
    document.removeEventListener('keydown', press, true);
    for (const stop of off) stop();
  };
}
