import { flourish31 } from '../../motion/showpieces/showpiece';
import type { Figure } from '../figures/iso';

export { viewOf } from '../figures/iso';

/** How long its answer takes. */
const ANSWER_MS = 320;

/** Off gently, and to rest without going past it. */
const eased = (t: number): number => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);

/** It answers a mouse that comes onto its whole place, words and all. */
export function answersMouse(box: HTMLElement, figure: Figure): () => void {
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
