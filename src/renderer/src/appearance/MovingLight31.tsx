import { useEffect, useRef } from 'react';
import { useLookMoving } from './LookMotion';
import '../styles/light31.css';

/*
 * The owner's "rich movable colours" (23 Dec 2026): in an extreme colour, three soft pools of its own light drift behind
 * the panels, over one curved line; the panels are smoked glass over them. Decoration only, never under a word that would
 * read less than 7 to 1 with every pool behind it at once (the colours' own sums), and never on a screen in the hall.
 *
 * Moved twelve times a second by hand, not by an endless animation: an endless one has the window drawn again 60 (or 120)
 * times a second, which an older Mac pays for all sabha long. At this pace (a few pixels a second, no edge to see) the
 * eye cannot tell. The holds are the app's own (shared/appearance/moving.ts): Moving Off, reduced motion, no graphics
 * chip, a slow computer that streams, a hidden window. Held, the light rests where it is.
 */
const STEP_MS = 84;
/** Each pool's middle and reach, in hundredths of the window, and its two slow turns, in seconds. */
const POOLS = [
  { x: 26, y: 90, dx: 18, dy: 14, a: 71, b: 97 },
  { x: 64, y: 16, dx: 18, dy: 18, a: 89, b: 61 },
  { x: 54, y: 74, dx: 28, dy: 12, a: 53, b: 83 },
] as const;

function place(el: HTMLElement, at: number, pool: (typeof POOLS)[number], n: number): void {
  const x = pool.x + pool.dx * Math.sin((at / pool.a) * 2 * Math.PI + n * 2);
  const y = pool.y + pool.dy * Math.cos((at / pool.b) * 2 * Math.PI + n);
  el.style.transform = `translate3d(${x.toFixed(2)}vw, ${y.toFixed(2)}vh, 0)`;
}

export function MovingLight31() {
  const { now, look } = useLookMoving();
  const host = useRef<HTMLDivElement>(null);
  const seconds = useRef(0);
  const lit = look.includes('light');
  const moving = now === 'moving';
  useEffect(() => {
    const pools = [...(host.current?.querySelectorAll<HTMLElement>('[data-pool31]') ?? [])];
    const draw = () => {
      pools.forEach((el, n) => {
        const pool = POOLS[n];
        if (pool) place(el, seconds.current, pool, n);
      });
    };
    draw();
    if (!lit || !moving) return;
    const timer = window.setInterval(() => {
      seconds.current += STEP_MS / 1000;
      draw();
    }, STEP_MS);
    return () => {
      window.clearInterval(timer);
    };
  }, [lit, moving]);
  if (!lit) return null;
  return (
    <div ref={host} aria-hidden="true" inert className="light31" data-testid="moving-light">
      {POOLS.map((_, n) => (
        <span key={n} data-pool31={n + 1} />
      ))}
      <span data-arc31="" />
    </div>
  );
}
