/**
 * Independent tool pages close like their Cancel button on Escape, including while loading or showing an error.
 * At the window's bubble phase: a menu or dialog has had its turn first. A composition's Escape belongs to the IME.
 * Installed once for the page's lifetime; the returned function removes it when a shorter-lived owner needs to.
 */
export function installWindowEscape(target: Window): () => void {
  const key = (event: KeyboardEvent) => {
    if (
      event.key !== 'Escape' ||
      event.defaultPrevented ||
      event.isComposing ||
      event.repeat ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey
    )
      return;
    event.preventDefault();
    event.stopPropagation();
    target.close();
  };
  target.addEventListener('keydown', key);
  return () => target.removeEventListener('keydown', key);
}
