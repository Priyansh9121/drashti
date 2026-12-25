import { type PointerEvent, useEffect, useEffectEvent, useRef } from 'react';
import type { SoundKind } from '../../../shared/video-and-sound/sound';
import { IconButton } from '../ui/buttons/Button';
import { Minus, Plus } from '../ui/drawing/icons';
import { FINE_STEP, gripAt, KEY_STEP, levelAt, type Wheel, wheeled } from './level-steps';

/*
 * The hand on a level of the Sound desk (alpha.31, the owner: "needs to be easier to voice up and down"): its rail, − and
 * + at the rail's ends, the wheel over its row, and the arrow keys. The rail is the native slider still, with its name
 * and its words; in a contrast theme it is wholly the system's own.
 */

const ARROWS: Readonly<Record<string, 1 | -1 | undefined>> = {
  ArrowUp: 1,
  ArrowRight: 1,
  ArrowDown: -1,
  ArrowLeft: -1,
};

/** The row's and the rail's part in it; `by` takes the level so much on from where it was last asked to be. */
export function useLevelHands(level: number, turn: (level: number) => void) {
  // Not from where it was last drawn: a held key and a quick hand ask more than once between two pictures.
  const asked = useRef(level);
  useEffect(() => {
    asked.current = level;
  }, [level]);
  const to = (value: number) => {
    const next = Math.min(100, Math.max(0, Math.round(value)));
    if (next === asked.current) return;
    asked.current = next;
    turn(next);
  };
  const by = (steps: number) => {
    to(asked.current + steps);
  };
  const row = useRef<HTMLDivElement>(null);
  const step = useEffectEvent((steps: number) => {
    by(steps * FINE_STEP);
  });
  useEffect(() => {
    const el = row.current;
    if (!el) return;
    let wheel: Wheel | null = null;
    let came = performance.now();
    const comes = (e: globalThis.PointerEvent) => {
      came = e.timeStamp;
      wheel = null;
    };
    const turned = (e: WheelEvent) => {
      if (e.ctrlKey) return;
      // Two fingers go along the rail as well as up and down.
      const far = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      const px = e.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? far : far * 33;
      const next = wheeled(wheel, came, e.timeStamp, px);
      wheel = next.wheel;
      if (!wheel.ours) return;
      e.preventDefault();
      if (next.steps !== 0) step(next.steps);
    };
    el.addEventListener('pointerenter', comes);
    // React's own wheel cannot keep the page from scrolling with it.
    el.addEventListener('wheel', turned, { passive: false });
    return () => {
      el.removeEventListener('pointerenter', comes);
      el.removeEventListener('wheel', turned);
    };
  }, []);
  /** Held: how far from the thumb's middle it was taken, so that it never jumps to the hand (in the level's hundredths). */
  const held = useRef<number | null>(null);
  const along = (e: PointerEvent<HTMLInputElement>) => {
    const { left, width } = e.currentTarget.getBoundingClientRect();
    return [e.clientX - left, width] as const;
  };
  const letGo = () => {
    held.current = null;
  };
  return {
    row,
    by,
    rail: {
      onPointerDown: (e: PointerEvent<HTMLInputElement>) => {
        // A finger's pull is the browser's own: it follows a touch by itself, and two hands on one thumb would tremble.
        if (e.button !== 0 || e.pointerType === 'touch') return;
        if (window.matchMedia('(forced-colors: active)').matches) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        held.current = gripAt(...along(e), asked.current);
        to(levelAt(...along(e)) - held.current);
      },
      // The browser's own hand would set it from the thumb's middle.
      onMouseDown: (e: React.MouseEvent<HTMLInputElement>) => {
        if (held.current === null) return;
        e.preventDefault();
        e.currentTarget.focus({ preventScroll: true, focusVisible: false });
      },
      onPointerMove: (e: PointerEvent<HTMLInputElement>) => {
        // Let go where the window did not hear it.
        if (e.buttons === 0) letGo();
        if (held.current !== null) to(levelAt(...along(e)) - held.current);
      },
      onPointerUp: letGo,
      onLostPointerCapture: letGo,
      onKeyDown: (e: React.KeyboardEvent) => {
        const way = ARROWS[e.key];
        if (way === undefined || e.metaKey || e.ctrlKey || e.altKey) return;
        e.preventDefault();
        by(way * FINE_STEP);
      },
    },
  };
}

/** − or + held this long goes on by itself, one in a hundred each `HELD_EVERY_MS`: a fifth of the whole in a second. */
const HELD_AFTER_MS = 400;
const HELD_EVERY_MS = 50;

/** − or + at a rail's end: a press is a step, at once; held, the level goes steadily on, and stops as it is let go. */
export function StepKey({
  kind,
  name,
  way,
  by,
}: {
  kind: SoundKind;
  name: string;
  way: 1 | -1;
  by: (steps: number) => void;
}) {
  const held = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const letGo = () => {
    clearTimeout(held.current);
  };
  useEffect(() => {
    // A window that is left hears nothing of the hand's going: the level never runs on alone.
    const left = () => {
      clearTimeout(held.current);
    };
    window.addEventListener('blur', left);
    return () => {
      window.removeEventListener('blur', left);
      left();
    };
  }, []);
  const goOn = () => {
    by(way);
    held.current = setTimeout(goOn, HELD_EVERY_MS);
  };
  return (
    <IconButton
      instant
      variant="secondary"
      icon={way < 0 ? Minus : Plus}
      label={name}
      data-testid={`sound-${way < 0 ? 'less' : 'more'}-${kind}`}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        letGo();
        by(way * KEY_STEP);
        held.current = setTimeout(goOn, HELD_AFTER_MS);
      }}
      onPointerUp={letGo}
      onPointerCancel={letGo}
      onLostPointerCapture={letGo}
      // A finger held down asks for a menu.
      onContextMenu={(e) => {
        e.preventDefault();
      }}
      onClick={(e) => {
        // The keyboard's and a screen reader's: the hand's was its press.
        if (e.detail === 0) by(way * KEY_STEP);
      }}
    />
  );
}
