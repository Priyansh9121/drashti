/**
 * Every press on the page, once and before anything on the page hears it: what shuts an open menu or picker (Menu.tsx,
 * wallpapers/WallpaperPicker.tsx). It is the mouse's press, which a finger that only scrolls never gives. A disabled
 * button gives none (Chromium), so on one it is the pointer going down, which presses nothing, whatever a finger does
 * next.
 */
export function onPagePress(press: (target: EventTarget | null) => void): () => void {
  const hear = (event: Event) => {
    const off = event.target instanceof Element && event.target.closest(':disabled') !== null;
    if (off === (event.type === 'pointerdown')) press(event.target);
  };
  const types = ['pointerdown', 'mousedown'];
  for (const type of types) document.addEventListener(type, hear, true);
  return () => {
    for (const type of types) document.removeEventListener(type, hear, true);
  };
}
