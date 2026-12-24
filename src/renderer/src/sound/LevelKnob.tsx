import { type CSSProperties, type RefObject, useEffect, useRef, useState } from 'react';
import { isKeyboardFocused } from '../operator/focus-origin';
import { handMotion31 } from '../ui/use-console-motion30';
import {
  giveAt,
  type Hand,
  handAt,
  LAMPS,
  lampsAt,
  markAt,
  typedAfter,
  typedLevel,
  typesNumber,
  type Wheel,
  wheelAt,
  wheeled,
} from './knob';

/*
 * A level as a round knob in a ring of small lamps (alpha.31), in the Sound desk. Only its picture and its ways of being
 * turned are new: the level itself is still the row's own native slider, clear over it, with its keys, its name and its
 * words. Where the picture is not drawn (a contrast theme), that slider is what is seen, and moves as it always did.
 */

const lamps = Array.from({ length: LAMPS }, (_, i) => {
  const at = ((markAt((i / (LAMPS - 1)) * 100) - 90) * Math.PI) / 180;
  return { cx: (Math.cos(at) * 19).toFixed(2), cy: (Math.sin(at) * 19).toFixed(2) };
});

/** The knob's picture at a level: its lamps, none of them while it is muted, and its mark, which stays. */
export function LevelKnob({
  level,
  muted,
  give,
  picture,
}: {
  level: number;
  muted: boolean;
  /** Under the hand: how far past its end it is turned (degrees), else null. */
  give: number | null;
  picture: RefObject<HTMLSpanElement | null>;
}) {
  const lit = muted ? 0 : lampsAt(level);
  return (
    <span
      ref={picture}
      aria-hidden="true"
      className="level-knob"
      data-held={give === null ? undefined : ''}
      data-dark={muted ? '' : undefined}
      style={{ '--level-mark': `${String(markAt(level) + (give ?? 0))}deg` } as CSSProperties}
    >
      <svg viewBox="-21 -21 42 42">
        {lamps.map((lamp, i) => (
          <circle key={lamp.cx + lamp.cy} {...lamp} r={1.25} data-lit={i < lit ? '' : undefined} />
        ))}
      </svg>
      <i>
        <b />
      </i>
    </span>
  );
}

/** How long a pressed knob waits for a number's next digit. */
const READY_MS = 5000;

/**
 * The hand, the wheel and the typed number on the slider that lies over a knob. `turn` takes the level turned to; the
 * slider's own keys stay its own. A number is taken only where it was plainly asked for, by a press that did not turn the
 * knob or by coming to it with Tab: after a turn by the mouse, digits and Enter are a slide's number to the operator, and
 * must never be the hall's sound. `typed` is null while none is, and empty while the first digit is waited for.
 */
export function useKnob(level: number, turn: (level: number) => void) {
  const picture = useRef<HTMLSpanElement>(null);
  const slider = useRef<HTMLInputElement>(null);
  const hand = useRef<Hand | null>(null);
  const wheel = useRef<Wheel | null>(null);
  const came = useRef(0);
  const [give, setGive] = useState<number | null>(null);
  const [typed, setTyped] = useState<string | null>(null);
  // Finer than the whole numbers sent: a slow hand's and a trackpad's small steps add up.
  const exact = useRef(level);
  useEffect(() => {
    if (typed === null) return;
    const gone = setTimeout(() => {
      if (!isKeyboardFocused(slider.current)) setTyped(null);
    }, READY_MS);
    return () => {
      clearTimeout(gone);
    };
  }, [typed]);
  useEffect(() => {
    if (Math.round(exact.current) !== level) exact.current = level;
  }, [level]);
  const drawn = () => picture.current?.checkVisibility() === true;
  const turnTo = (next: number) => {
    // Beside what was last sent, not last drawn: a quick hand moves more than once between two pictures.
    const sent = Math.round(exact.current);
    exact.current = next;
    setTyped(null);
    if (Math.round(next) !== sent) turn(Math.round(next));
  };
  const onWheel = useRef<(e: WheelEvent) => void>(() => undefined);
  useEffect(() => {
    onWheel.current = (e) => {
      if (!drawn() || e.ctrlKey) return;
      wheel.current = wheelAt(wheel.current, came.current, e.timeStamp);
      if (!wheel.current.ours) return;
      e.preventDefault();
      const px = e.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? e.deltaY : e.deltaY * 33;
      turnTo(wheeled(exact.current, px));
    };
  });
  useEffect(() => {
    const el = slider.current;
    const hear = (e: WheelEvent) => {
      onWheel.current(e);
    };
    // React's own wheel cannot keep the page from scrolling with it.
    el?.addEventListener('wheel', hear, { passive: false });
    return () => {
      el?.removeEventListener('wheel', hear);
    };
  }, []);
  const letGo = () => {
    hand.current = null;
    setGive(null);
  };
  const from = (e: React.PointerEvent<HTMLInputElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - (box.left + box.width / 2), y: e.clientY - (box.top + box.height / 2) };
  };
  return {
    picture,
    drawn,
    give,
    typed,
    slider: {
      ref: slider,
      onPointerEnter: (e: React.PointerEvent) => {
        came.current = e.timeStamp;
        wheel.current = null;
      },
      onPointerDown: (e: React.PointerEvent<HTMLInputElement>) => {
        if (e.button !== 0 || !drawn()) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        hand.current = { at: from(e), level: exact.current, turns: null, past: 0 };
      },
      // The slider under the hand would jump to where it was pressed.
      onMouseDown: (e: React.MouseEvent<HTMLInputElement>) => {
        if (e.button !== 0 || !drawn()) return;
        e.preventDefault();
        e.currentTarget.focus({ preventScroll: true, focusVisible: false });
      },
      onPointerMove: (e: React.PointerEvent<HTMLInputElement>) => {
        if (!hand.current) return;
        // Let go where the window did not hear it.
        if (e.buttons === 0) {
          letGo();
          return;
        }
        const next = handAt(hand.current, from(e));
        if (next === hand.current) return;
        hand.current = next;
        setGive(handMotion31() ? giveAt(next.past) : 0);
        turnTo(next.level);
      },
      onPointerUp: () => {
        if (hand.current && !hand.current.turns) setTyped('');
        letGo();
      },
      onLostPointerCapture: letGo,
      onDoubleClick: () => {
        if (drawn()) turnTo(100);
      },
      onBlur: () => {
        setTyped(null);
      },
      onKeyDown: (e: React.KeyboardEvent) => {
        if (e.metaKey || e.ctrlKey || e.altKey) return;
        if (typesNumber(e.key)) {
          if (typed === null && !isKeyboardFocused(e.currentTarget)) return;
          e.preventDefault();
          setTyped(typedAfter(typed ?? '', e.key));
          return;
        }
        // Shift alone types a digit on some keyboards.
        if (typed === null || e.key.length === 1 || e.key === 'Shift') return;
        if (e.key === 'Enter' || e.key === 'Escape') e.preventDefault();
        if (e.key === 'Enter' && typed !== '') turnTo(typedLevel(typed));
        else setTyped(null);
      },
    },
  };
}
