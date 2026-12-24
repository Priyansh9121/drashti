import { useEffect, useRef, useState } from 'react';
import { flourish31 } from '../motion/showpiece31';
import type { Figure } from './figures/iso';
import { viewOf } from './figures/iso';
import './line-figure.css';

/*
 * A line figure over the words of an empty place (alpha.31), where its icon's tile stands elsewhere (ui/States.tsx): what
 * belongs there, drawn as on a workshop drawing from points in space (ui/figures/). Decoration only, hidden from a screen
 * reader. It answers the mouse once as it comes onto the place (a leaf turns, a plug comes up to its socket), stays so,
 * and goes back as it leaves. At every other time it is still, and so it is while anything is live, by key, and with less
 * motion asked for. In a short room it goes first, and the words and the keys keep theirs (line-figure.css).
 */
const FIGURES = {
  cable: () => import('./figures/cable'),
  calendar: () => import('./figures/calendar'),
  cards: () => import('./figures/cards'),
  clock: () => import('./figures/clock'),
  message: () => import('./figures/message'),
  microphone: () => import('./figures/microphone'),
  projector: () => import('./figures/projector'),
  reels: () => import('./figures/reels'),
  shelf: () => import('./figures/shelf'),
  slides: () => import('./figures/slides'),
  stand: () => import('./figures/stand'),
} as const satisfies Record<string, () => Promise<{ figure: Figure }>>;
type LineFigureName = keyof typeof FIGURES;

/** How long its answer takes. */
const ANSWER_MS = 320;

/** The figures drawn before: there at once the next time. */
const drawn = new Map<LineFigureName, Figure>();

export function LineFigure({ name }: { name: LineFigureName }) {
  const box = useRef<HTMLSpanElement>(null);
  const [figure, setFigure] = useState(() => drawn.get(name));
  useEffect(() => {
    let gone = false;
    FIGURES[name]().then(
      (code) => {
        drawn.set(name, code.figure);
        if (!gone) setFigure(() => code.figure);
      },
      // Its room stays empty: the words under it say everything.
      () => undefined,
    );
    return () => {
      gone = true;
    };
  }, [name]);
  useEffect(() => {
    if (box.current && figure) return answersMouse(box.current, figure);
  }, [figure]);
  return (
    <span ref={box} aria-hidden="true" data-empty-tile="" data-line-figure={name}>
      <svg viewBox={figure && viewOf(figure)}>
        {figure?.(0).map(({ d, ink, tone }, i) => (
          <path key={i} d={d} data-ink={ink} data-tone={tone} />
        ))}
      </svg>
    </span>
  );
}

/** Off gently, and to rest without going past it. */
const eased = (t: number): number => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);

/** It answers a mouse that comes onto its whole place, words and all. */
function answersMouse(box: HTMLElement, figure: Figure): () => void {
  const place = box.closest<HTMLElement>('[data-empty]') ?? box;
  const paths = [...box.querySelectorAll('path')];
  let t = 0;
  let next = 0;
  const draw = (to: number) => {
    t = to;
    for (const [i, { d }] of figure(t).entries()) {
      const path = paths[i];
      if (path && path.getAttribute('d') !== d) path.setAttribute('d', d);
    }
  };
  const goes = (to: 0 | 1) => {
    cancelAnimationFrame(next);
    // Something went live meanwhile, or the hand is on the keys: back at rest at once.
    if (!flourish31()) {
      if (t !== 0) draw(0);
      return;
    }
    const from = t;
    const start = performance.now();
    const step = (now: number) => {
      const way = Math.min(1, Math.max(0, now - start) / ANSWER_MS);
      draw(from + (to - from) * eased(way));
      if (way < 1) next = requestAnimationFrame(step);
    };
    next = requestAnimationFrame(step);
  };
  const comes = (event: PointerEvent) => {
    if (event.pointerType === 'mouse') goes(1);
  };
  const leaves = () => {
    goes(0);
  };
  place.addEventListener('pointerenter', comes);
  place.addEventListener('pointerleave', leaves);
  return () => {
    cancelAnimationFrame(next);
    place.removeEventListener('pointerenter', comes);
    place.removeEventListener('pointerleave', leaves);
  };
}
