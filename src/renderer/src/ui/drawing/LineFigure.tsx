import { useEffect, useRef, useState } from 'react';
import type * as Drawn from './line-figure-drawn';
import type { Figure } from '../figures/iso';
import './line-figure.css';

/*
 * A line figure over the words of an empty place (alpha.31), where its icon's tile stands elsewhere (ui/panels/States.tsx): what
 * belongs there, drawn as on a workshop drawing from points in space (ui/figures/). Decoration only, hidden from a screen
 * reader. It answers the mouse once as it comes onto the place (a leaf turns, a plug comes up to its socket), stays so,
 * and goes back as it leaves. At every other time it is still, and so it is while anything is live, by key, and with less
 * motion asked for. In a short room it goes first, and the words and the keys keep theirs (line-figure.css).
 */
const FIGURES = {
  cable: () => import('../figures/cable'),
  calendar: () => import('../figures/calendar'),
  cards: () => import('../figures/cards'),
  clock: () => import('../figures/clock'),
  message: () => import('../figures/message'),
  microphone: () => import('../figures/microphone'),
  projector: () => import('../figures/projector'),
  reels: () => import('../figures/reels'),
  shelf: () => import('../figures/shelf'),
  slides: () => import('../figures/slides'),
  stand: () => import('../figures/stand'),
} as const satisfies Record<string, () => Promise<{ figure: Figure }>>;
type LineFigureName = keyof typeof FIGURES;

/** A figure with what draws it and has it answer the mouse: none of it is part of a window's start. */
type Shown = Pick<typeof Drawn, 'answersMouse' | 'viewOf'> & { figure: Figure };
/** The figures drawn before: there at once the next time. */
const shown = new Map<LineFigureName, Shown>();

export function LineFigure({ name }: { name: LineFigureName }) {
  const box = useRef<HTMLSpanElement>(null);
  const [drawn, setDrawn] = useState(() => shown.get(name));
  useEffect(() => {
    let gone = false;
    Promise.all([FIGURES[name](), import('./line-figure-drawn')]).then(
      ([{ figure }, { answersMouse, viewOf }]) => {
        const now = { figure, answersMouse, viewOf };
        shown.set(name, now);
        if (!gone) setDrawn(now);
      },
      // Its room stays empty: the words under it say everything.
      () => undefined,
    );
    return () => {
      gone = true;
    };
  }, [name]);
  useEffect(() => {
    return box.current && drawn ? drawn.answersMouse(box.current, drawn.figure) : undefined;
  }, [drawn]);
  return (
    <span ref={box} aria-hidden="true" data-empty-tile="" data-line-figure={name}>
      <svg viewBox={drawn?.viewOf(drawn.figure)}>
        {drawn?.figure(0).map(({ d, ink, tone }, i) => (
          <path key={i} d={d} data-ink={ink} data-tone={tone} />
        ))}
      </svg>
    </span>
  );
}
