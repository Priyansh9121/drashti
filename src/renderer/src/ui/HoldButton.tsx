import { useEffect, useRef, useState } from 'react';
import type { ButtonProps } from './Button';
import { Button, iconSizes } from './Button';
import { Words31 } from './Answers31';
import './hold-button.css';
import type { HoldState } from './hold-press';
import { HoldPress } from './hold-press';
import { Trash2 } from './icons';
import { consolePointerMotion30 } from './use-console-motion30';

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
}: Omit<ButtonProps, 'children' | 'variant' | 'icon' | 'onClick'> & {
  /** "delete", "remove this address": what it says after "Hold to". */
  to: string;
  onHeld: () => void;
}) {
  const [state, setState] = useState<HoldState>('rest');
  const did = useRef(onHeld);
  useEffect(() => {
    did.current = onHeld;
  });
  const [press] = useState(() => new HoldPress(setState, () => did.current()));
  useEffect(() => () => press.end(), [press]);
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
          if (e.button === 0) press.hold(consolePointerMotion30(), e.timeStamp);
        }}
        onPointerUp={(e) => press.letGo(false, e.timeStamp)}
        onPointerLeave={(e) => press.letGo(false, e.timeStamp)}
        onPointerCancel={(e) => press.letGo(false, e.timeStamp)}
        // A finger held down asks for a menu.
        onContextMenu={(e) => e.preventDefault()}
        onKeyDown={(e) => {
          if (!PRESSED.has(e.key)) return;
          e.preventDefault();
          // A key still down from before is not taken hold of again.
          if (!e.repeat) press.hold(false, e.timeStamp);
        }}
        onKeyUp={(e) => {
          if (!PRESSED.has(e.key)) return;
          e.preventDefault();
          press.letGo(true, e.timeStamp);
        }}
        onBlur={() => press.drop()}
        onClick={(e) => {
          if (e.detail === 0) press.press();
        }}
      >
        <span data-hold-words="" data-longest={rest}>
          <Words31>
            {state === 'more' || state === 'keep' ? 'Keep holding' : state === 'again' ? 'Press again' : rest}
          </Words31>
        </span>
        <span data-hold-fill="" aria-hidden="true">
          <span>
            <span data-words={rest}>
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
