import { type CSSProperties, type RefObject, useEffect, useRef, useState } from 'react';
import {
  type Hand,
  handAt,
  LAMPS,
  lampsAt,
  markAt,
  typedAfter,
  typedLevel,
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
  held,
  picture,
}: {
  level: number;
  muted: boolean;
  held: boolean;
  picture: RefObject<HTMLSpanElement | null>;
}) {
  const lit = muted ? 0 : lampsAt(level);
  return (
    <span
      ref={picture}
      aria-hidden="true"
      className="level-knob"
      data-held={held ? '' : undefined}
      data-dark={muted ? '' : undefined}
      style={{ '--level-mark': `${String(markAt(level))}deg` } as CSSProperties}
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

/**
 * The hand, the wheel and the typed number on the slider that lies over a knob. `turn` takes the level turned to; the
 * slider's own keys stay its own.
 */
export function useKnob(level: number, turn: (level: number) => void) {
  const picture = useRef<HTMLSpanElement>(null);
  const slider = useRef<HTMLInputElement>(null);
  const hand = useRef<Hand | null>(null);
  const wheel = useRef<Wheel | null>(null);
  const came = useRef(0);
  const [held, setHeld] = useState(false);
  const [typed, setTyped] = useState<string | null>(null);
  // Finer than the whole numbers sent: a slow hand's and a trackpad's small steps add up.
  const exact = useRef(level);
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
    setHeld(false);
  };
  const from = (e: React.PointerEvent<HTMLInputElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - (box.left + box.width / 2), y: e.clientY - (box.top + box.height / 2) };
  };
  return {
    picture,
    held,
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
        hand.current = { at: from(e), level: exact.current, turns: null };
      },
      // The slider under the hand would jump to where it was pressed.
      onMouseDown: (e: React.MouseEvent<HTMLInputElement>) => {
        if (e.button !== 0 || !drawn()) return;
        e.preventDefault();
        e.currentTarget.focus({ preventScroll: true });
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
        setHeld(true);
        turnTo(next.level);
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
        const next = typedAfter(typed, e.key);
        if (next === typed && !(typed !== null && ['Enter', 'Escape'].includes(e.key))) return;
        e.preventDefault();
        if (e.key === 'Enter' && typed !== null) turnTo(typedLevel(typed));
        else setTyped(e.key === 'Escape' ? null : next);
      },
    },
  };
}
