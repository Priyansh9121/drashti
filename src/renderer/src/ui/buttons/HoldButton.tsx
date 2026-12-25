import { useEffect, useEffectEvent, useRef, useState } from 'react';
import type { ButtonProps } from './Button';
import { Button, iconSizes } from './Button';
import { Words31 } from '../movement/Answers31';
import './hold-button.css';
import type { HoldState } from './hold-press';
import { HoldPress } from './hold-press';
import { Trash2 } from '../drawing/icons';
import { consoleAnswerMotion30 } from './use-console-motion';

const PRESSED = new Set(['Enter', ' ']);

/**
 * What takes something away for good, with no Undo: "Hold to delete". It fills as it is held, and its bin opens at the
 * end; let go early, it runs back out and nothing is gone. What Undo brings back stays one press (a danger Button).
 */
export function HoldButton({
  to,
  onHeld,
  size = 'md',
  ...props
}: Omit<ButtonProps, 'children' | 'variant' | 'icon' | 'onClick' | 'busy' | 'waits'> & {
  /** "delete", "remove this address": what it says after "Hold to". */
  to: string;
  onHeld: () => void;
}) {
  const [state, setState] = useState<HoldState>('rest');
  const did = useEffectEvent(onHeld);
  const press = useRef<HoldPress>(null);
  useEffect(() => {
    const made = new HoldPress(setState, () => did());
    press.current = made;
    return () => made.end();
  }, []);
  const rest = `Hold to ${to}`;
  return (
    <>
      <Button
        aria-description="Keep it held for a second, or press it twice."
        {...props}
        size={size}
        variant="danger"
        icon={Trash2}
        data-hold={state}
        onPointerDown={(e) => {
          if (e.button === 0) press.current?.hold(consoleAnswerMotion30(), e.timeStamp);
        }}
        onPointerUp={(e) => press.current?.letGo(false, e.timeStamp)}
        onPointerLeave={(e) => press.current?.letGo(false, e.timeStamp)}
        onPointerCancel={(e) => press.current?.letGo(false, e.timeStamp)}
        // A finger held down asks for a menu.
        onContextMenu={(e) => e.preventDefault()}
        onKeyDown={(e) => {
          if (!PRESSED.has(e.key)) return;
          e.preventDefault();
          // A key still down from before is not taken hold of again.
          if (!e.repeat) press.current?.hold(false, e.timeStamp);
        }}
        onKeyUp={(e) => {
          if (!PRESSED.has(e.key)) return;
          e.preventDefault();
          press.current?.letGo(true, e.timeStamp);
        }}
        onBlur={() => press.current?.drop()}
        onClick={(e) => {
          if (e.detail === 0) press.current?.press();
        }}
      >
        <span data-hold-words="" data-longest={rest}>
          <Words31>
            {state === 'more' || state === 'keep' ? 'Keep holding' : state === 'again' ? 'Press again' : rest}
          </Words31>
        </span>
        <span data-hold-fill="" aria-hidden="true">
          <span data-hold-moves="">
            <span data-hold-moves="" data-words={rest}>
              <Trash2 size={iconSizes[size]} />
            </span>
          </span>
        </span>
      </Button>
      <span role="status" className="sr-only">
        {state === 'more' ? `Keep it held to ${to}.` : state === 'again' ? `Press it again to ${to}.` : ''}
      </span>
    </>
  );
}
