/**
 * A held key presses a button once (alpha.31). The browser presses it again at each repeat of Enter: a held Enter on Next
 * ran through the slides. And it presses it as a held Space is let go, though the press itself was Next: a Black-out
 * clicked a moment before went on or off after the hand had left. The window's own keys leave repeats alone already
 * (operator/useKeymap.ts). A Space that is the button's own still presses it, once, as it is let go.
 */
export function installHeldPress(target: Window): () => void {
  const key = (event: KeyboardEvent) => {
    if (!event.repeat || (event.key !== 'Enter' && event.key !== ' ')) return;
    const at = event.target as Partial<Element> | null;
    if (at?.closest?.('button, summary, a[href]')) event.preventDefault();
  };
  target.addEventListener('keydown', key, true);
  return () => target.removeEventListener('keydown', key, true);
}
