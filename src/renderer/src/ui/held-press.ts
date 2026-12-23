/**
 * A held key presses a button once (alpha.31). The browser presses it again at each repeat of Enter: a held Enter on Next
 * ran through the slides. And it presses it as a held Space is let go, though the press itself was Next: a Black-out
 * clicked a moment before went on or off after the hand had left. The window's own keys leave repeats alone already
 * (operator/useKeymap.ts). A Space that is the button's own still presses it, once, as it is let go.
 * Nor does Space press the button the mouse holds down just then: the browser did, so a hand on Next and another on Space
 * in the same moment went on three times, not two. The mouse presses it itself as it is let go.
 */
export function installHeldPress(target: Window): () => void {
  const key = (event: KeyboardEvent) => {
    if (!event.repeat || (event.key !== 'Enter' && event.key !== ' ')) return;
    const at = event.target as Partial<Element> | null;
    if (at?.closest?.('button, summary, a[href]')) event.preventDefault();
  };
  let mouseHeld = false;
  const mouse = (event: PointerEvent) => {
    mouseHeld = event.type === 'pointerdown';
  };
  const away = () => {
    mouseHeld = false;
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
  for (const type of mouses) target.addEventListener(type, mouse, true);
  return () => {
    target.removeEventListener('keydown', key, true);
    target.removeEventListener('keyup', letGo, true);
    target.removeEventListener('blur', away);
    for (const type of mouses) target.removeEventListener(type, mouse, true);
  };
}
