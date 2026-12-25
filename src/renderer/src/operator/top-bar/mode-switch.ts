import { useEffect, useRef } from 'react';
import type { MouseEvent } from 'react';
import { answered, useNotice } from '../notices/notice-store';

/** How soon the second press of Enter must come to count as the switch's double-click (ms). */
export const AGAIN_MS = 2000;

/**
 * How long after one click its words come (ms): a double-click's second is there by then. Said at the first click, the
 * notice came in and went again under every change of mode, and the second click waited for it (alpha.31).
 */
export const WORDS_MS = 350;

/** What a mode's switch does with its clicks. */
export interface DoubleClickSwitch {
  onClick: (e: MouseEvent) => void;
  onDoubleClick: () => void;
}

/**
 * A mode's switch (the owner, 11 Nov 2026: a double-click goes to Simple Mode and a double-click goes back to Pro Mode,
 * with nothing else): one click says to double-click it, and a double-click switches, with nothing asked or typed.
 * From the keyboard (Enter; Space is Next everywhere in the window), Enter twice, the second within two seconds, the
 * first saying to press it again. `name` is the button's words, which are also the mode it goes to.
 */
export function useDoubleClickSwitch(name: string, go: () => void): DoubleClickSwitch {
  const pressedAt = useRef(-Infinity);
  const words = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(
    () => () => {
      clearTimeout(words.current);
    },
    [],
  );
  const onDoubleClick = () => {
    clearTimeout(words.current);
    pressedAt.current = -Infinity;
    answered({ ok: true });
    go();
  };
  const onClick = (e: MouseEvent) => {
    // One click that stays alone says what to do; a double-click's second waits for the double-click itself.
    if (e.detail === 1) {
      clearTimeout(words.current);
      words.current = setTimeout(() => {
        useNotice.setState({ text: `Double-click ${name} to switch to ${name}.` });
      }, WORDS_MS);
    }
    if (e.detail !== 0) return;
    const now = performance.now();
    if (now - pressedAt.current <= AGAIN_MS) {
      onDoubleClick();
      return;
    }
    pressedAt.current = now;
    useNotice.setState({ text: `Press Enter again to switch to ${name}.` });
  };
  return { onClick, onDoubleClick };
}
