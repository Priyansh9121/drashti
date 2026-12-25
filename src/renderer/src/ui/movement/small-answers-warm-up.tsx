import type { CSSProperties } from 'react';
import { ListPlus } from '../drawing/icons';

/** A row being dragged, faint as one: all of it at once, under two round clips that meet at a corner. */
export const FaintRow = ({ style }: { style: CSSProperties }) => (
  <span className="absolute block h-3.5 w-10 overflow-hidden rounded-lg" style={style}>
    <span className="absolute top-px left-px block h-3 w-9 overflow-hidden rounded-xs">
      <span className="block h-full bg-panel-3 text-xs leading-none" style={{ opacity: 0.45 }}>
        Aa
      </span>
    </span>
  </span>
);

/** A curve, drawn again each turn (structure-warm-up.tsx). */
export const Curve = () => (
  <svg width={160} height={54} viewBox="0 0 160 54" className="absolute left-0" style={{ top: 58 }}>
    <path d="M0 0C220 0 0 54 160 54" fill="none" stroke="#3c4a5a" strokeWidth={2} />
  </svg>
);

/** How soft a new figure or icon is on its way, in half device pixels: each step is blurred by another drawing. */
const STEPS = [0.6, 1.2, 1.8, 4, 6.5] as const;
const HALF = 'var(--structure-warm-half, 0.5px)';
const OWN = { position: 'absolute', zIndex: 1, willChange: 'transform' } as const;
const BETWEEN = { transform: `translate(${HALF}, ${HALF})` };
const TURNED = { transform: `translate(${HALF}, ${HALF}) rotate(1deg)` };
const soft = (steps: number): CSSProperties => ({
  ...OWN,
  top: 8,
  opacity: 0.65,
  filter: `blur(calc(${HALF} * ${String(steps)}))`,
  willChange: 'transform, filter, opacity',
});

/**
 * alpha.31's small answers, each on a tile of its own, drawn with the structural warm-up (structure-warm-up.tsx) under its
 * covers. A number's new figure and a key's new icon come out of a blur of some 4 px (RollNumber.tsx,
 * ConsoleButtonPaint.tsx), and an empty playlist's words out of 6 (motion/showpieces/word-reveal.css), which passes through five
 * ways of drawing to none, and two more where it is turned or cut; what fades and turns as one piece; a picture waited
 * for has a light drawn into a picture first (operator/start/operator-skeleton.css); a dragged row, and a round edge thicker
 * on one side, with no curve beside them; a shade in a box and under it, as a screen of ordinary sharpness has them; one in
 * a box of straight corners; and a key's own, all but sharp, as it is for the last moment of its going (Button.tsx's fade).
 * Made on the first playlist chosen, the first Library and the first drag otherwise
 * (tests/e2e/transitions/motionpanels-warm-pipelines.spec.ts).
 */
export function SmallAnswers() {
  return (
    <>
      {STEPS.map((steps, n) => (
        <span key={steps} className="text-xs" style={{ ...soft(steps), left: 8 + 24 * n, ...BETWEEN }}>
          Aa
        </span>
      ))}
      <span className="text-xs" style={{ ...soft(4), ...TURNED, left: 128 }}>
        Aa
      </span>
      <span className="block overflow-hidden" style={{ ...OWN, left: 144, top: 8, width: 12, height: 12 }}>
        <span
          className="text-xs"
          style={{ ...soft(4), ...BETWEEN, left: -12, top: -12, width: 36, height: 36 }}
        >
          Aa Aa Aa
        </span>
      </span>
      <span
        className="text-xs"
        style={{ ...OWN, ...TURNED, left: 168, top: 8, opacity: 0.65, willChange: 'transform, opacity' }}
      >
        Aa
        <span style={{ ...OWN, left: 8, top: 0 }}>Aa</span>
      </span>
      <span
        style={{
          ...OWN,
          left: 8,
          top: 40,
          width: 24,
          height: 24,
          background: 'radial-gradient(75% 110% at 32% 38%, rgba(60,74,90,0.35), transparent) 0 0 / 8px 8px',
          boxShadow: 'inset 0 1px 3px rgba(60,74,90,0.35)',
        }}
      />
      <span
        className="rounded-lg border border-l-3 border-line/60"
        style={{ ...OWN, left: 40, top: 40, width: 40, height: 32 }}
      />
      <FaintRow style={{ ...OWN, left: 88, top: 40 }} />
      <span
        className="rounded-md"
        style={{
          ...OWN,
          left: 136,
          top: 40,
          width: 72,
          height: 32,
          boxShadow: `inset 0 9px 4px -6px rgba(60,74,90,0.35), 0 6px 22px rgba(60,74,90,0.35), 0 0 ${HALF} rgba(60,74,90,0.35)`,
        }}
      />
      {/* A chosen playlist's own plate, see-through (shine.css), drawn again with nothing but a curve; and a shade in it.
          Beside them a round light, drawn once. */}
      <span data-warm-look="" style={{ ...OWN, left: 8, top: 8, width: 224, height: 112 }}>
        <Curve />
        <span
          className="absolute top-1 right-1 size-8 rounded-md"
          style={{ background: 'radial-gradient(rgba(60,74,90,0.35), transparent)' }}
        />
        <span
          className="absolute h-3 w-10"
          style={{
            left: 52,
            top: 98,
            background: 'linear-gradient(var(--color-line), transparent)',
            boxShadow: 'inset 0 1px 3px rgba(60,74,90,0.35)',
          }}
        />
      </span>
      {/* Its icon is drawn again each turn, and with it the middle of the key, where its edge is not in sight. */}
      <span data-warm-look="" style={{ ...OWN, left: 8, top: 76 }}>
        <span
          data-variant="secondary"
          className="flex h-8 w-18 items-center justify-center rounded-md border"
        >
          <ListPlus size={14} aria-hidden="true" />
        </span>
      </span>
      {/* The hollow a dragged row leaves (motion/cards/drag-lift.css), its shade on the way to none: each step is softened by
          another drawing, and in another way still where the row is large (over 16,384 device pixels; this is 20,000). */}
      <span
        style={{
          ...OWN,
          left: 8,
          top: 40,
          width: `calc(${HALF} * 400)`,
          height: `calc(${HALF} * 200)`,
          boxShadow: [1, 2, 3.5, 6]
            .map((steps) => `inset 0 0 calc(${HALF} * ${String(steps)}) rgba(60,74,90,0.35)`)
            .join(', '),
        }}
      />
      {/* The cut of a panel that pours out of its key (motion/showpieces/pour.ts), off whole pixels as on its way: a whole
          tile of it is drawn in a way of its own. 60 device pixels, with the two it has on each side, are one (64). High
          up: in a small window the LIVE picture leaves this drawing some 186 x 91 px, and cut off at its foot it is not
          a whole one. */}
      <span
        style={{
          ...OWN,
          ...BETWEEN,
          left: 116,
          top: 28,
          width: `calc(${HALF} * 120)`,
          height: `calc(${HALF} * 120)`,
          maskImage: 'linear-gradient(transparent, #000)',
        }}
      >
        <span className="text-xs" style={OWN}>
          Aa
        </span>
      </span>
    </>
  );
}
