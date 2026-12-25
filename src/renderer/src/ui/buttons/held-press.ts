/** The detail of a pointercancel the page tells as a row goes with the hand (playlists/carry.ts): the mouse still holds it. */
export const STILL_HELD = 31;

/**
 * A held key presses a button once (alpha.31). The browser presses it again at each repeat of Enter: a held Enter on Next
 * ran through the slides. And it presses it as a held Space is let go, though the press itself was Next: a Black-out
 * clicked a moment before went on or off after the hand had left. The window's own keys leave repeats alone already
 * (operator/keys/useKeymap.ts). A Space that is the button's own still presses it, once, as it is let go.
 * Nor does Space press the button the mouse holds down just then: the browser did, so a hand on Next and another on Space
 * in the same moment went on three times, not two. The mouse presses it itself as it is let go.
 *
 * And a word an input method is still making (Gujarati typed in English letters on a Mac) keeps its own keys: the Enter
 * that takes the word showed a message in the hall with half of it, and the Escape that drops it closed the dialog round
 * it, or emptied a search. Only the field hears them. The keys no word is made with, F1 to F12 and those held with Cmd or Ctrl, go on to the
 * page as ever, which leaves them alone or takes them from the menu (operator/keys/useKeymap.ts).
 */
export function installHeldPress(target: Window): () => void {
  const key = (event: KeyboardEvent) => {
    if (
      // eslint-disable-next-line @typescript-eslint/no-deprecated -- a word's first key is told in no other way
      (event.isComposing || event.keyCode === 229) &&
      !event.metaKey &&
      !event.ctrlKey &&
      !/^F\d/u.test(event.key)
    ) {
      event.stopImmediatePropagation();
      if (event.key === 'Escape') event.preventDefault();
      return;
    }
    if (!event.repeat || (event.key !== 'Enter' && event.key !== ' ')) return;
    const at = event.target as Partial<Element> | null;
    if (at?.closest?.('button, summary, a[href]')) event.preventDefault();
  };
  let mouseHeld = false;
  /** The mouse's last move told of no button. */
  let loose = false;
  const mouse = (event: PointerEvent) => {
    if (event.detail === STILL_HELD) return;
    mouseHeld = event.type === 'pointerdown';
    loose = false;
  };
  const away = () => {
    mouseHeld = false;
  };
  // Let go where the page was never told of it: by the second move with no button, as in playlists/carry.ts.
  const moved = (event: PointerEvent) => {
    if (!mouseHeld) return;
    const none = event.buttons === 0;
    if (none && loose) away();
    loose = none;
  };
  const letGo = (event: KeyboardEvent) => {
    const at = event.target as Partial<Element> | null;
    if (mouseHeld && event.key === ' ' && at?.closest?.('button')) event.preventDefault();
  };
  const mouses = ['pointerdown', 'pointerup', 'pointercancel'] as const;
  target.addEventListener('keydown', key, true);
  target.addEventListener('keyup', letGo, true);
  // Let go over another app, should that ever not be told: it is held no more.
  target.addEventListener('blur', away);
  target.addEventListener('pointermove', moved, { capture: true, passive: true });
  for (const type of mouses) target.addEventListener(type, mouse, true);
  return () => {
    target.removeEventListener('keydown', key, true);
    target.removeEventListener('keyup', letGo, true);
    target.removeEventListener('blur', away);
    target.removeEventListener('pointermove', moved, true);
    for (const type of mouses) target.removeEventListener(type, mouse, true);
  };
}
