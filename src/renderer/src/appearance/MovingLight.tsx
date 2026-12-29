import { useEffect, useRef } from 'react';
import { followPace31 } from './light-pace';
import { useLookMoving } from './LookMotion';
import '../styles/light.css';

/*
 * The owner's "rich movable colours" (23 Dec 2026): in an extreme colour, three soft pools of its own light drift behind
 * the panels, over one curved line; the panels are smoked glass over them. Decoration only, never under a word that would
 * read less than 7 to 1 with every pool behind it at once (the colours' own sums), and never on a screen in the hall.
 *
 * Moved twelve times a second by hand, not by an endless animation: an endless one has the window drawn again 60 (or 120)
 * times a second, which an older Mac pays for all sabha long. At this pace (a few pixels a second, no edge to see) the
 * eye cannot tell. The holds are the app's own (shared/appearance/drawing/moving.ts): Moving Off, reduced motion, no graphics
 * chip, a slow computer that streams, a hidden window; and any computer that draws slowly (Intel's own graphics, few
 * cores or little memory), where each step had the whole window put together again. Held, the light rests where it is;
 * so it does while anything is live, on air or recorded and five minutes after, eased to its rest and on again
 * (light-pace.ts).
 *
 * Palace Sunrise ('blaze'; the owner, the same night: "more live colours") has five pools, a third quicker,
 * each swelling and fading in its own time so the colours together are never twice the same, and a light that runs along
 * the metal under the top bar. All in the same twelve steps a second, so it costs what the others do.
 *
 * A pool is a picture of 128 × 128 drawn once in its colour and stretched by the graphics chip, not a gradient the size
 * of the window: five of those took some 120 MB of its memory on a sharp screen, this a third of one.
 *
 * At rest it is no layers at all (alpha.33): the pools are drawn into the window's ground, where they stand. As layers five
 * of them had the graphics chip put the window together from seven pictures its size and not from one, at every frame of
 * whatever else moved: a video in LIVE, a dialog, a word typed.
 */
const STEP_MS = 84;
/**
 * Each pool's middle and reach, in hundredths of the window, its two slow turns, in seconds, and its half width, in
 * hundredths of the window's longer side. The colours' own sums know these numbers.
 */
export const POOLS = [
  { x: 26, y: 90, dx: 18, dy: 14, a: 71, b: 97, r: 36 },
  { x: 64, y: 16, dx: 18, dy: 18, a: 89, b: 61, r: 36 },
  { x: 54, y: 74, dx: 28, dy: 12, a: 53, b: 83, r: 24 },
] as const;
export const BLAZE = [
  { x: 22, y: 84, dx: 24, dy: 20, a: 47, b: 61, r: 40 },
  { x: 72, y: 18, dx: 24, dy: 20, a: 59, b: 43, r: 40 },
  { x: 50, y: 54, dx: 34, dy: 22, a: 37, b: 53, r: 24 },
  { x: 86, y: 82, dx: 18, dy: 22, a: 53, b: 41, r: 40 },
  { x: 10, y: 20, dx: 18, dy: 22, a: 41, b: 67, r: 40 },
] as const;
/** Each pool of a blaze between this and whole, in so many seconds; and one run along the metal. */
const FAINTEST = 0.6;
const SWELL_S = [19, 23, 13, 29, 17] as const;
const RUN_S = 13;

type Pool = Readonly<Record<'x' | 'y' | 'dx' | 'dy' | 'a' | 'b' | 'r', number>>;

const SIDE = 128;
/** The pool drawn in the colour it has now (light.css), whole at its middle and gone at its edge. */
function paint(el: HTMLCanvasElement): void {
  const colour = getComputedStyle(el).color;
  const ink = el.getContext('2d');
  if (!ink || el.dataset['ink'] === colour) return;
  el.dataset['ink'] = colour;
  const [r = '0', g = '0', b = '0'] = colour.match(/[\d.]+/gu) ?? [];
  const middle = SIDE / 2;
  const fade = ink.createRadialGradient(middle, middle, 0, middle, middle, middle);
  fade.addColorStop(0, colour);
  fade.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
  ink.clearRect(0, 0, SIDE, SIDE);
  ink.fillStyle = fade;
  ink.fillRect(0, 0, SIDE, SIDE);
}

/** Where a pool's middle is after `at` seconds, in hundredths of the window's width and height: the colours' sums follow it. */
export function poolAt31(pool: Pool, at: number, n: number): { x: number; y: number } {
  return {
    x: pool.x + pool.dx * Math.sin((at / pool.a) * 2 * Math.PI + n * 2),
    y: pool.y + pool.dy * Math.cos((at / pool.b) * 2 * Math.PI + n),
  };
}
function place(el: HTMLElement, at: number, pool: Pool, n: number): void {
  const { x, y } = poolAt31(pool, at, n);
  // Flat, not translate3d, which would make it a layer without a graphics chip too (light.css).
  el.style.transform = `translate(${x.toFixed(2)}vw, ${y.toFixed(2)}vh)`;
}

/** The pools as they stand, as one ground: the last of them on top. `inks`: each one's colour, and how strong it is now. */
export function restingLight31(
  pools: readonly Pool[],
  at: number,
  inks: readonly { ink: string; seen: number }[],
): string {
  return pools
    .flatMap((pool, n) => {
      const { ink, seen } = inks[n] ?? {};
      const [r, g, b, a = '1'] = ink?.match(/[\d.]+/gu) ?? [];
      if (r === undefined || g === undefined || b === undefined || seen === undefined) return [];
      const { x, y } = poolAt31(pool, at, n);
      const colour = `${r}, ${g}, ${b}`;
      return `radial-gradient(circle ${String(pool.r)}vmax at ${x.toFixed(2)}vw ${y.toFixed(2)}vh, rgba(${colour}, ${(Number(a) * seen).toFixed(4)}), rgba(${colour}, 0))`;
    })
    .reverse()
    .join(', ');
}

/** `bar`: which top bar stands over it now (the practice show draws its own): the run along the metal follows the new one. */
export function MovingLight31({ bar: over = 'show' }: { bar?: string }) {
  const { now, look, weak } = useLookMoving();
  const host = useRef<HTMLDivElement>(null);
  const seconds = useRef(0);
  const run = useRef<HTMLSpanElement>(null);
  const lit = look.includes('light');
  const blaze = look.includes('blaze');
  const moving = now === 'moving' && !weak;
  useEffect(() => {
    const pools = [...(host.current?.querySelectorAll('canvas') ?? [])];
    const still = host.current?.querySelector<HTMLElement>('[data-still]');
    let pace = 0;
    const paintAll = () => {
      pools.forEach(paint);
      rest();
    };
    /** Drawn into the ground while it rests, layers again as it moves on. */
    const rest = () => {
      const rests = pace === 0;
      host.current?.toggleAttribute('data-rests', rests);
      run.current?.parentElement?.toggleAttribute('data-rests', rests);
      if (!still) return;
      still.style.backgroundImage = rests
        ? restingLight31(
            blaze ? BLAZE : POOLS,
            seconds.current,
            pools.map((el) => ({ ink: el.dataset['ink'] ?? '', seen: Number(el.style.opacity || 1) })),
          )
        : '';
    };
    const draw = () => {
      const at = seconds.current;
      pools.forEach((el, n) => {
        const pool = (blaze ? BLAZE : POOLS)[n];
        if (pool) place(el, at, pool, n);
        const swell = Math.sin((at / (SWELL_S[n] ?? 1)) * 2 * Math.PI + n * 1.7);
        el.style.opacity = blaze ? (FAINTEST + (1 - FAINTEST) * (0.5 + swell / 2)).toFixed(3) : '';
      });
      if (run.current)
        run.current.style.transform = `translate(${(((at / RUN_S) % 1) * 140 - 40).toFixed(2)}vw, 0)`;
    };
    draw();
    paintAll();
    if (!lit) return;
    // Another colour chosen: its values come with or just after the root's own attributes.
    let later = 0;
    const chosen = new MutationObserver(() => {
      paintAll();
      window.clearTimeout(later);
      later = window.setTimeout(paintAll, 250);
    });
    chosen.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-appearance', 'style'],
    });
    // The run lies on the metal along the top bar's foot, whatever the bar's height.
    const ground = host.current;
    const bar = ground?.parentElement?.querySelector('header');
    const metal = run.current?.parentElement;
    const sized = new ResizeObserver(() => {
      if (!bar || !metal || !ground) return;
      const foot = bar.getBoundingClientRect().bottom - ground.getBoundingClientRect().top;
      metal.style.top = `${String(Math.round(foot) - 2)}px`;
    });
    if (bar && metal) sized.observe(bar);
    let timer = 0;
    const leave = moving
      ? followPace31((now) => {
          const rested = pace === 0;
          pace = now;
          if (rested !== (pace === 0)) rest();
          if (pace === 0) {
            window.clearInterval(timer);
            timer = 0;
          } else if (timer === 0)
            timer = window.setInterval(() => {
              seconds.current += (STEP_MS / 1000) * pace;
              draw();
            }, STEP_MS);
        })
      : undefined;
    return () => {
      leave?.();
      window.clearInterval(timer);
      window.clearTimeout(later);
      chosen.disconnect();
      sized.disconnect();
    };
  }, [blaze, lit, moving, over]);
  if (!lit) return null;
  return (
    <>
      <div ref={host} aria-hidden="true" inert className="light31" data-testid="moving-light">
        {/* Under the pools: over them it would be a layer of its own, the size of the window, for one thin line. */}
        <span data-arc="" />
        {(blaze ? BLAZE : POOLS).map(({ r }, n) => (
          <canvas
            key={n}
            data-pool={n + 1}
            width={SIDE}
            height={SIDE}
            style={{ left: `${-r}vmax`, top: `${-r}vmax`, width: `${2 * r}vmax`, height: `${2 * r}vmax` }}
          />
        ))}
        <span data-still="" />
      </div>
      {blaze && (
        <div aria-hidden="true" inert className="light31" data-run31="">
          <span ref={run} />
        </div>
      )}
    </>
  );
}
