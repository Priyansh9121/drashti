import type { KeyboardEvent } from 'react';

/**
 * A key that shows something only while it is held, by the mouse, a finger or the keyboard. Another window taking the
 * keyboard, or Tab, lets it go too: the key's own letting go is heard there and not here.
 */
export function whileHeld(hold: (held: boolean) => void) {
  const letGo = () => hold(false);
  return {
    onPointerDown: () => hold(true),
    onPointerUp: letGo,
    onPointerLeave: letGo,
    onKeyDown: (e: KeyboardEvent) => {
      if (e.key === ' ' || e.key === 'Enter') hold(true);
    },
    onKeyUp: letGo,
    onBlur: letGo,
  };
}
