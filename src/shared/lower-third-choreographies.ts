import type { AnimationFrame, Pose } from './lower-third-animations';
import { MAX_LIGHTS, type MaxLightId } from './lower-third-max';
import type { DesignMotionId } from './lower-third-design-motions';
import { accentOf, type Css, hexAlpha } from './lower-third-motion-kit';
import type { LowerThirdLook } from './lower-thirds';

/*
 * alpha.28's choreographies (the owner, 10 Dec 2026: "the best ones, the most animated ones… standard templates and
 * pro templates, and max templates"). A design's move before them (lower-third-design-motions.ts) draws its accent,
 * opens its panel and slides its name and role in, and goes out as it came, backwards. A choreography times each part
 * on its own beat (the panel, the accent, a flare in Pro and Max, each line or word), comes in its own way, goes out
 * its OWN way (quicker, accelerating away, as broadcast graphics do), and, while it is up, may move gently (its idle).
 *
 * Ideas from the owner's motion guides (entrances decelerate and exits accelerate and are 30 to 50% shorter; one hero,
 * then the secondary parts; staggers under half a second) and from how news, sports and temple streams bring names in
 * (a line drawn first, the name rising from behind it, bars wiping from opposite sides, a light crossing once), in our
 * own words and code: no one's templates, art or code.
 *
 * Cheap to draw on a computer without a graphics chip, every one: only opacity, transform and an inset clip move,
 * never a filter, a blur or a shadow; a flare is one element with one gradient at most. Every frame is a pure function
 * of the time since it went up (or was taken off), so every hall screen, a key and fill pair, the stream and the phones
 * draw the same frame. It imports nothing at run time from lower-third-animations.ts, which joins these to its library.
 */

/** The gallery's tiers (the owner, 10 Dec 2026). */
export type LowerThirdTier = 'standard' | 'pro' | 'max';
export const LOWER_THIRD_TIERS: readonly LowerThirdTier[] = ['standard', 'pro', 'max'];
export const TIER_NAMES: Record<LowerThirdTier, string> = { standard: 'Standard', pro: 'Pro', max: 'Max' };

/**
 * A flare, a choreography's one extra piece inside its panel (Pro and Max): a glint of light crossing it, a block of
 * the second colour wiping over it, or a frame of the second colour drawn round its edge.
 */
export type FlareKind = 'glint' | 'block' | 'frame';

export interface Choreography {
  /** What it does, in plain words, as the studio names a move. */
  name: string;
  tier: LowerThirdTier;
  /** What its words move by: whole lines, or each word (the language's own words). */
  unit: 'line' | 'word';
  /** Its in and its own out (ms). */
  inMs: number;
  outMs: number;
  flare?: FlareKind;
  /**
   * Max only: its light, rendered in Blender (lower-third-max.ts), laid over the panel where a light may play. Without
   * it (a phone, no graphics chip, a clip not ready in time) its flare plays instead: its Pro version.
   */
  light?: MaxLightId;
  /** The design move before alpha.28 closest to it: what a phone page with older code plays. */
  nearest: DesignMotionId;
  /** Its frame `p` of the way in, or out (0 to 1, by time; the easing is its own), for so many units. */
  in(p: number, units: number): AnimationFrame;
  out(p: number, units: number): AnimationFrame;
  /** While it is up: one turn of a gentle move (0 up to 1), the same at 0 as where its in ended. */
  idle?: { periodMs: number; at(turn: number, units: number): AnimationFrame };
}

// ---- small helpers (pure) ---------------------------------------------------------------------------------------

const clamp01 = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x);
/** How far `p` is through the window from `a` to `b` (0 before it, 1 after). */
const win = (p: number, a: number, b: number) => clamp01((p - a) / (b - a));
/** Shown from the moment its window opens. */
const on = (w: number) => (w > 0 ? 1 : 0);
/** Gone the moment its window closes. */
const off = (w: number) => (w >= 1 ? 0 : 1);

// Easings: entrances decelerate (out), exits accelerate (in); each exactly 0 at 0 and 1 at 1.
const out3 = (x: number) => 1 - (1 - x) ** 3;
const in3 = (x: number) => x ** 3;
const outExpo = (x: number) => (x >= 1 ? 1 : 1 - 2 ** (-10 * x));
const sine = (x: number) => 0.5 - 0.5 * Math.cos(Math.PI * x);
/** Past its place and back once (a small overshoot). */
const outBack = (x: number) => {
  const c1 = 1.70158;
  return x >= 1 ? 1 : 1 + (c1 + 1) * (x - 1) ** 3 + c1 * (x - 1) ** 2;
};
/** A spring: past its place and back two or three times, settling. */
const spring = (x: number) => (x >= 1 ? 1 : 1 - Math.cos(x * Math.PI * 4.5) * Math.exp(-6 * x));

/** A number for CSS: rounded, and no "-0". */
const n = (x: number, places = 3) => {
  const r = Math.round(x * 10 ** places) / 10 ** places;
  return Object.is(r, -0) ? '0' : String(r);
};
const tiny = (x: number) => Math.abs(x) < 0.0005;
const move = (x: number, y: number) => (tiny(x) && tiny(y) ? '' : `translate(${n(x)}%, ${n(y)}%)`);
const scale = (sx: number, sy = sx) =>
  tiny(sx - 1) && tiny(sy - 1) ? '' : sx === sy ? `scale(${n(sx)})` : `scale(${n(sx)}, ${n(sy)})`;

type Clip = [number, number, number, number];

/** A pose from its parts, at rest where each is at rest (as lower-third-animations.ts makes them). */
function pose(opacity: number, parts: { transform?: string[]; clip?: Clip; origin?: string } = {}): Pose {
  const transform = (parts.transform ?? []).filter((t) => t !== '').join(' ');
  const c = parts.clip;
  const clip = c?.some((v) => v > 0.0005) ? `inset(${c.map((v) => `${n(v, 2)}%`).join(' ')})` : '';
  return {
    opacity: opacity >= 0.9995 ? 1 : clamp01(opacity),
    transform,
    clip,
    origin: transform === '' ? '' : (parts.origin ?? ''),
  };
}
const REST = pose(1);

/** A frame from its parts' poses: each part left out rests. */
function frame(parts: {
  box?: Pose;
  panel?: Pose;
  accent?: Pose;
  flare?: Pose;
  unit: (i: number) => Pose;
  line?: (i: number) => Pose;
}): AnimationFrame {
  return {
    box: parts.box ?? REST,
    panel: parts.panel ?? REST,
    accent: parts.accent ?? REST,
    ...(parts.flare && { flare: parts.flare }),
    unit: parts.unit,
    ...(parts.line && { line: parts.line }),
  };
}

/**
 * The window of the name (line 0) or a later line: a later one starts `gap` after the one before, never so late that
 * it cannot end by the end (`len` long).
 */
const lineWindow = (p: number, i: number, start: number, gap: number, len: number) => {
  const a = Math.min(start + gap * i, 1 - len);
  return win(p, a, a + len);
};

// ---- the Standard tier: animated, light on any computer (at most the panel, the accent and the lines) -------------

const HAIRLINE: Choreography = {
  name: 'Draw a hairline, raise the name from behind it',
  tier: 'standard',
  unit: 'line',
  inMs: 950,
  outMs: 620,
  nearest: 'design-draw-rise',
  in: (p) =>
    frame({
      panel: pose(win(p, 0, 0.3)),
      accent: (() => {
        const w = win(p, 0, 0.42);
        return pose(on(w), { transform: [scale(outExpo(w), 1)], origin: 'left center' });
      })(),
      unit: (i) => {
        if (i === 0) {
          const w = win(p, 0.22, 0.72);
          return pose(clamp01(w / 0.3), { transform: [move(0, 145 * (1 - out3(w)))] });
        }
        const w = lineWindow(p, i - 1, 0.42, 0.08, 0.5);
        return pose(clamp01(w / 0.5), { transform: [move(0, 40 * (1 - out3(w)))] });
      },
    }),
  out: (p) =>
    frame({
      panel: pose(1 - win(p, 0.6, 1)),
      accent: (() => {
        const w = win(p, 0.35, 1);
        return pose(off(w), { transform: [scale(1 - in3(w), 1)], origin: 'right center' });
      })(),
      unit: (i) => {
        const w = win(p, 0, i === 0 ? 0.55 : 0.45);
        return pose(1 - clamp01((w - 0.5) / 0.5), { transform: [move(0, (i === 0 ? 145 : 60) * in3(w))] });
      },
    }),
};

const KICKER_TAB: Choreography = {
  name: 'Pop the tab, open the panel out of it, slide the words from its edge',
  tier: 'standard',
  unit: 'line',
  inMs: 800,
  outMs: 520,
  nearest: 'design-slide-left',
  in: (p) =>
    frame({
      accent: (() => {
        const w = win(p, 0, 0.3);
        return pose(on(w), { transform: [scale(outBack(w))], origin: 'center' });
      })(),
      panel: (() => {
        const w = win(p, 0.18, 0.62);
        return pose(on(w), { clip: [0, 100 * (1 - outExpo(w)), 0, 0] });
      })(),
      unit: (i) => {
        const w = i === 0 ? win(p, 0.38, 0.82) : lineWindow(p, i - 1, 0.5, 0.06, 0.45);
        return pose(clamp01(w / 0.35), { transform: [move(-100 * (1 - out3(w)), 0)] });
      },
    }),
  out: (p) =>
    frame({
      unit: () => {
        const w = win(p, 0, 0.45);
        return pose(1 - clamp01((w - 0.5) / 0.5), { transform: [move(-100 * in3(w), 0)] });
      },
      panel: pose(1, { clip: [0, 100 * in3(win(p, 0.25, 0.75)), 0, 0] }),
      accent: (() => {
        const w = win(p, 0.65, 1);
        return pose(off(w), { transform: [scale(1 - in3(w))], origin: 'center' });
      })(),
    }),
};

const LETTERBOX: Choreography = {
  name: 'Draw a line from the centre, open the panel up and down from it',
  tier: 'standard',
  unit: 'line',
  inMs: 900,
  outMs: 560,
  nearest: 'design-centre-wipe',
  in: (p) =>
    frame({
      accent: (() => {
        const w = win(p, 0, 0.35);
        return pose(on(w), { transform: [scale(outExpo(w), 1)], origin: 'center' });
      })(),
      panel: (() => {
        const w = win(p, 0.22, 0.66);
        const cut = 50 * (1 - out3(w));
        return pose(on(w), { clip: [cut, 0, cut, 0] });
      })(),
      unit: (i) => {
        const w = i === 0 ? win(p, 0.42, 0.84) : lineWindow(p, i - 1, 0.52, 0.06, 0.42);
        return pose(clamp01(w / 0.35), { transform: [move(0, (i === 0 ? 100 : -100) * (1 - out3(w)))] });
      },
    }),
  out: (p) =>
    frame({
      unit: (i) => {
        const w = win(p, 0, 0.4);
        return pose(1 - w, { transform: [move(0, (i === 0 ? 50 : -50) * in3(w))] });
      },
      panel: (() => {
        const cut = 50 * in3(win(p, 0.25, 0.72));
        return pose(1, { clip: [cut, 0, cut, 0] });
      })(),
      accent: (() => {
        const w = win(p, 0.6, 1);
        return pose(off(w), { transform: [scale(1 - in3(w), 1)], origin: 'center' });
      })(),
    }),
};

const CROSS_BARS: Choreography = {
  name: 'Wipe the name bar from the left and the role bar from the right',
  tier: 'standard',
  unit: 'line',
  inMs: 850,
  outMs: 560,
  nearest: 'design-slide-left',
  in: (p) =>
    frame({
      panel: pose(win(p, 0, 0.2)),
      line: (i) => {
        const w = i === 0 ? win(p, 0, 0.5) : lineWindow(p, i - 1, 0.16, 0.06, 0.5);
        const cut = 100 * (1 - outExpo(w));
        return pose(on(w), { clip: i === 0 ? [0, cut, 0, 0] : [0, 0, 0, cut] });
      },
      unit: (i) => {
        const w = i === 0 ? win(p, 0.25, 0.7) : lineWindow(p, i - 1, 0.4, 0.06, 0.5);
        return pose(clamp01(w / 0.4), { transform: [move((i === 0 ? -40 : 40) * (1 - out3(w)), 0)] });
      },
      accent: (() => {
        const w = win(p, 0.62, 0.92);
        return pose(on(w), { transform: [scale(outBack(w), 1)], origin: 'left center' });
      })(),
    }),
  out: (p) =>
    frame({
      panel: pose(1 - win(p, 0.7, 1)),
      unit: () => pose(1 - win(p, 0, 0.4)),
      // The bars leave crossing: the name's to the right, the role's to the left.
      line: (i) => {
        const cut = 100 * in3(win(p, 0.1, 0.75));
        return pose(1, { clip: i === 0 ? [0, 0, 0, cut] : [0, cut, 0, 0] });
      },
      accent: (() => {
        const w = win(p, 0, 0.5);
        return pose(off(w), { transform: [scale(1 - in3(w), 1)], origin: 'right center' });
      })(),
    }),
};

const SIDE_RULE: Choreography = {
  name: 'Draw the side bar up, slide the words out from behind it',
  tier: 'standard',
  unit: 'line',
  inMs: 900,
  outMs: 560,
  nearest: 'design-reveal-up',
  in: (p) =>
    frame({
      accent: (() => {
        const w = win(p, 0, 0.4);
        return pose(on(w), { transform: [scale(1, outExpo(w))], origin: 'center bottom' });
      })(),
      panel: (() => {
        const w = win(p, 0.25, 0.7);
        return pose(out3(w), { transform: [move(-8 * (1 - out3(w)), 0)] });
      })(),
      unit: (i) => {
        const w = i === 0 ? win(p, 0.32, 0.78) : lineWindow(p, i - 1, 0.46, 0.06, 0.46);
        return pose(clamp01(w / 0.3), { transform: [move(-100 * (1 - out3(w)), 0)] });
      },
    }),
  out: (p) =>
    frame({
      unit: () => {
        const w = win(p, 0, 0.5);
        return pose(1 - clamp01((w - 0.5) / 0.5), { transform: [move(-100 * in3(w), 0)] });
      },
      panel: pose(1 - win(p, 0.3, 0.75)),
      accent: (() => {
        const w = win(p, 0.6, 1);
        return pose(off(w), { transform: [scale(1, 1 - in3(w))], origin: 'center bottom' });
      })(),
    }),
};

const SOFT_CARD: Choreography = {
  name: 'Rise the card and settle it, then the lines in turn',
  tier: 'standard',
  unit: 'line',
  inMs: 850,
  outMs: 520,
  nearest: 'design-lift',
  in: (p) =>
    frame({
      panel: (() => {
        const w = win(p, 0, 0.55);
        return pose(clamp01(w / 0.5), { transform: [move(0, 30 * (1 - out3(w)))] });
      })(),
      accent: (() => {
        const w = win(p, 0.45, 0.85);
        return pose(on(w), { transform: [scale(out3(w), 1)], origin: 'left center' });
      })(),
      unit: (i) => {
        const w = i === 0 ? win(p, 0.25, 0.72) : lineWindow(p, i - 1, 0.36, 0.1, 0.5);
        return pose(clamp01(w / 0.45), { transform: [move(0, 60 * (1 - out3(w)))] });
      },
    }),
  out: (p) =>
    frame({
      panel: (() => {
        const w = win(p, 0.15, 1);
        return pose(1 - w, { transform: [move(0, 20 * in3(w))] });
      })(),
      accent: pose(1 - win(p, 0, 0.5)),
      unit: () => {
        const w = win(p, 0, 0.45);
        return pose(1 - w, { transform: [move(0, 25 * in3(w))] });
      },
    }),
};

const NAME_LANDS: Choreography = {
  name: 'Land the name with a spring, snap the line under it',
  tier: 'standard',
  unit: 'line',
  inMs: 850,
  outMs: 520,
  nearest: 'design-centre-pop',
  in: (p) =>
    frame({
      panel: pose(win(p, 0, 0.35)),
      accent: (() => {
        const w = win(p, 0.4, 0.72);
        return pose(on(w), { transform: [scale(outBack(w), 1)], origin: 'left center' });
      })(),
      unit: (i) => {
        if (i === 0) {
          const w = win(p, 0.08, 0.7);
          return pose(clamp01(w / 0.3), {
            transform: [scale(1.16 - 0.16 * spring(w))],
            origin: 'left center',
          });
        }
        const w = lineWindow(p, i - 1, 0.5, 0.05, 0.45);
        return pose(clamp01(w / 0.4), { transform: [move(0, 100 * (1 - out3(w)))] });
      },
    }),
  out: (p) =>
    frame({
      panel: pose(1 - win(p, 0.4, 1)),
      accent: (() => {
        const w = win(p, 0.3, 0.8);
        return pose(off(w), { transform: [scale(1 - in3(w), 1)], origin: 'right center' });
      })(),
      unit: (i) => {
        if (i === 0) {
          const w = win(p, 0, 0.6);
          return pose(1 - w, { transform: [scale(1 + 0.06 * in3(w))], origin: 'left center' });
        }
        const w = win(p, 0, 0.5);
        return pose(1 - w, { transform: [move(0, 100 * in3(w))] });
      },
    }),
};

const DIYA_CALM: Choreography = {
  name: 'Light a small flame of colour, draw the line from it, fade the words up gently',
  tier: 'standard',
  unit: 'line',
  inMs: 1400,
  outMs: 900,
  nearest: 'design-reveal-up',
  in: (p) =>
    frame({
      // A small warm dot first, then the line drawn out of it.
      accent: pose(win(p, 0, 0.18), {
        transform: [scale(0.03 + 0.97 * sine(win(p, 0.14, 0.55)), 1)],
        origin: 'left center',
      }),
      panel: (() => {
        const w = win(p, 0.25, 0.75);
        return pose(sine(w), { transform: [move(0, 8 * (1 - sine(w)))] });
      })(),
      unit: (i) => {
        const w = i === 0 ? win(p, 0.45, 0.85) : lineWindow(p, i - 1, 0.58, 0.07, 0.4);
        return pose(sine(w), { transform: [move(0, 25 * (1 - sine(w)))] });
      },
    }),
  out: (p) =>
    frame({
      unit: () => {
        const w = win(p, 0, 0.45);
        return pose(1 - sine(w), { transform: [move(0, 10 * sine(w))] });
      },
      panel: (() => {
        const w = win(p, 0.15, 0.75);
        return pose(1 - sine(w), { transform: [move(0, 6 * sine(w))] });
      })(),
      // The line draws back into its dot, and the dot goes last.
      accent: pose(1 - win(p, 0.82, 1), {
        transform: [scale(1 - 0.97 * sine(win(p, 0.45, 0.82)), 1)],
        origin: 'left center',
      }),
    }),
};

// ---- the Pro tier: richer (masks, layers, kinetic words), a flare, and an idle while up ----------------------------

const inExpo = (x: number) => (x <= 0 ? 0 : 2 ** (10 * x - 10));
/** Smoothly from 0 to 1 and back over one turn of an idle. */
const swell = (turn: number) => 0.5 - 0.5 * Math.cos(2 * Math.PI * turn);
const skew = (deg: number) => (tiny(deg) ? '' : `skewX(${n(deg, 2)}deg)`);
const tilt = (deg: number) => (tiny(deg) ? '' : `perspective(600px) rotateX(${n(deg, 2)}deg)`);
/** Hidden, waiting: a flare at rest. */
const HIDDEN = pose(0);

/**
 * A glint crossing its panel `w` of the way (0 to 1), left to right or back: shown only while it crosses. From its rest
 * just past the left edge (lower-third-choreographies' flareCss) to just past the right is 380% of its own width.
 */
const glint = (w: number, back = false, strength = 1) =>
  w <= 0 || w >= 1 ? HIDDEN : pose(strength, { transform: [move(380 * (back ? 1 - sine(w) : sine(w)), 0)] });

/** A block of the second colour `x`% of its width across from its rest just left of the panel (100: covering it). */
const block = (x: number, extra = '') =>
  x <= 0 || x >= 200 ? HIDDEN : pose(1, { transform: [move(x, 0), extra] });

/** A frame of a Pro choreography at rest but for its idle's own parts. */
const idleFrame = (parts: { panel?: Pose; accent?: Pose; flare?: Pose; line?: (i: number) => Pose }) =>
  frame({ ...parts, unit: () => REST });

const GLINT_PLATE: Choreography = {
  name: 'Settle the plate, cross it with one glint of light, raise the words in step',
  tier: 'pro',
  unit: 'line',
  inMs: 950,
  outMs: 600,
  flare: 'glint',
  nearest: 'design-centre-pop',
  in: (p) =>
    frame({
      panel: (() => {
        const w = win(p, 0, 0.4);
        return pose(clamp01(w / 0.6), { transform: [scale(0.96 + 0.04 * out3(w))], origin: 'center' });
      })(),
      flare: glint(win(p, 0.35, 0.85)),
      accent: (() => {
        const w = win(p, 0.3, 0.7);
        return pose(on(w), { transform: [scale(out3(w), 1)], origin: 'left center' });
      })(),
      unit: (i) => {
        const w = i === 0 ? win(p, 0.3, 0.75) : lineWindow(p, i - 1, 0.4, 0.08, 0.45);
        return pose(clamp01(w / 0.4), { transform: [move(0, 60 * (1 - out3(w)))] });
      },
    }),
  out: (p) =>
    frame({
      flare: glint(win(p, 0, 0.5), true),
      panel: (() => {
        const w = win(p, 0.3, 1);
        return pose(1 - w, { transform: [scale(1 - 0.04 * in3(w)), move(0, 4 * in3(w))], origin: 'center' });
      })(),
      accent: pose(1 - win(p, 0.2, 0.7)),
      unit: () => pose(1 - win(p, 0.1, 0.55)),
    }),
  idle: { periodMs: 8000, at: (turn) => idleFrame({ flare: glint(win(turn, 0.7, 0.88)) }) },
};

const SLANT_WHIP: Choreography = {
  name: 'Shoot a slash of colour across, whip the panel in behind it, straighten the name',
  tier: 'pro',
  unit: 'line',
  inMs: 700,
  outMs: 420,
  flare: 'block',
  nearest: 'design-slide-left',
  in: (p) =>
    frame({
      flare: block(200 * out3(win(p, 0, 0.45)), skew(-20)),
      panel: (() => {
        const w = win(p, 0.15, 0.6);
        return pose(clamp01(w / 0.3), {
          transform: [move(-30 * (1 - outBack(w)), 0), skew(-12 * (1 - out3(w)))],
          origin: 'left center',
        });
      })(),
      accent: (() => {
        const w = win(p, 0.45, 0.75);
        return pose(on(w), { transform: [scale(outExpo(w), 1)], origin: 'left center' });
      })(),
      unit: (i) => {
        if (i === 0) {
          const w = win(p, 0.3, 0.75);
          return pose(clamp01(w / 0.3), {
            transform: [move(-25 * (1 - out3(w)), 0), skew(-14 * (1 - out3(w)))],
            origin: 'left center',
          });
        }
        const w = lineWindow(p, i - 1, 0.42, 0.06, 0.45);
        return pose(clamp01(w / 0.3), { transform: [move(-20 * (1 - out3(w)), 0)] });
      },
    }),
  // The whole of it whips off to the right, accelerating.
  out: (p) =>
    frame({
      box: pose(1 - win(p, 0.6, 1), {
        transform: [move(110 * inExpo(p), 0), skew(-10 * in3(p))],
        origin: 'left center',
      }),
      unit: () => REST,
      flare: HIDDEN,
    }),
};

const COLOUR_CHASE: Choreography = {
  name: 'Wipe a block of colour in, let it run off and uncover the band and words',
  tier: 'pro',
  unit: 'line',
  inMs: 900,
  outMs: 560,
  flare: 'block',
  nearest: 'design-draw-rise',
  in: (p) => {
    const a = win(p, 0, 0.45);
    const b = win(p, 0.45, 0.85);
    return frame({
      // The band opens behind the block, which covers what is open, then runs off to the right.
      panel: pose(on(a), { clip: [0, 100 * (1 - outExpo(a)), 0, 0] }),
      flare: a <= 0 || b >= 1 ? HIDDEN : block(a < 1 ? 100 * outExpo(a) : 100 + 100 * sine(b)),
      accent: (() => {
        const w = win(p, 0.7, 0.95);
        return pose(on(w), { transform: [scale(out3(w), 1)], origin: 'left center' });
      })(),
      unit: (i) => {
        const w = i === 0 ? win(p, 0.55, 0.9) : lineWindow(p, i - 1, 0.62, 0.06, 0.38);
        return pose(clamp01(w / 0.35), { transform: [move(-30 * (1 - out3(w)), 0)] });
      },
    });
  },
  out: (p) => {
    const a = win(p, 0, 0.5);
    const b = win(p, 0.5, 1);
    return frame({
      // The block comes back over the band, then carries it away to the right.
      flare: a <= 0 || b >= 1 ? HIDDEN : block(b > 0 ? 100 + 100 * in3(b) : 100 * out3(a)),
      panel: pose(1, { clip: [0, 0, 0, 100 * in3(b)] }),
      accent: pose(1 - win(p, 0, 0.4)),
      unit: () => pose(1 - win(p, 0, 0.3)),
    });
  },
};

const WORD_PUNCH: Choreography = {
  name: 'Grow the slab, punch each word in, a slow light along it while up',
  tier: 'pro',
  unit: 'word',
  inMs: 1000,
  outMs: 600,
  flare: 'glint',
  nearest: 'design-centre-pop',
  in: (p, units) => {
    const step = Math.min(0.06, 0.4 / Math.max(1, units - 1));
    const w = win(p, 0, 0.35);
    return frame({
      panel: pose(on(w), { clip: [0, 100 * (1 - outExpo(w)), 0, 0] }),
      // The words' line masks stand still, there from the moment the slab starts.
      line: () => pose(on(w)),
      flare: HIDDEN,
      accent: (() => {
        const w = win(p, 0.75, 1);
        return pose(on(w), { transform: [scale(outBack(w), 1)], origin: 'left center' });
      })(),
      unit: (i) => {
        const w = win(p, 0.2 + i * step, 0.55 + i * step);
        return pose(clamp01(w / 0.3), { transform: [scale(1.25 - 0.25 * out3(w))], origin: 'center' });
      },
    });
  },
  out: (p, units) => {
    const step = Math.min(0.05, 0.35 / Math.max(1, units - 1));
    return frame({
      panel: pose(1, { clip: [0, 100 * in3(win(p, 0.5, 1)), 0, 0] }),
      line: () => pose(off(win(p, 0.5, 1))),
      flare: HIDDEN,
      accent: pose(1 - win(p, 0.3, 0.6)),
      // The words drop out last first.
      unit: (i) => {
        const a = (units - 1 - i) * step;
        const w = win(p, a, a + 0.3);
        return pose(1 - w, { transform: [move(0, 120 * in3(w))] });
      },
    });
  },
  idle: {
    periodMs: 6000,
    at: (turn) => frame({ line: () => REST, flare: glint(win(turn, 0.75, 0.92)), unit: () => REST }),
  },
};

const LAYER_STACK: Choreography = {
  name: 'Slide the layers in one behind the other, then the words from behind',
  tier: 'pro',
  unit: 'line',
  inMs: 1000,
  outMs: 560,
  flare: 'block',
  nearest: 'design-slide-left',
  in: (p) =>
    frame({
      // The slab of colour crosses first and fastest, the panel after it, slower: depth.
      flare: block(200 * out3(win(p, 0, 0.5))),
      panel: (() => {
        const w = win(p, 0.1, 0.6);
        return pose(clamp01(w / 0.5), { transform: [move(-25 * (1 - out3(w)), 0)] });
      })(),
      accent: (() => {
        const w = win(p, 0.45, 0.8);
        return pose(on(w), { transform: [scale(out3(w), 1)], origin: 'left center' });
      })(),
      unit: (i) => {
        const w = i === 0 ? win(p, 0.5, 0.85) : lineWindow(p, i - 1, 0.6, 0.06, 0.35);
        return pose(clamp01(w / 0.3), { transform: [move(0, 145 * (1 - out3(w)))] });
      },
    }),
  out: (p) =>
    frame({
      flare: HIDDEN,
      unit: () => {
        const w = win(p, 0, 0.35);
        return pose(1 - w, { transform: [move(0, -40 * in3(w))] });
      },
      accent: pose(1 - win(p, 0, 0.4)),
      panel: (() => {
        const w = win(p, 0.25, 0.85);
        return pose(1 - w, { transform: [move(25 * in3(w), 0)] });
      })(),
    }),
  idle: { periodMs: 8000, at: (turn) => idleFrame({ flare: HIDDEN, accent: pose(1 - 0.3 * swell(turn)) }) },
};

const EDGE_TRACE: Choreography = {
  name: 'Draw a frame from the corner, fill the panel, raise the words',
  tier: 'pro',
  unit: 'line',
  inMs: 1100,
  outMs: 650,
  flare: 'frame',
  nearest: 'design-reveal-up',
  in: (p) =>
    frame({
      flare: (() => {
        const w = win(p, 0, 0.5);
        const cut = 100 * (1 - out3(w));
        return pose(on(w), { clip: [0, cut, cut, 0] });
      })(),
      panel: pose(out3(win(p, 0.4, 0.75))),
      accent: (() => {
        const w = win(p, 0.6, 0.85);
        return pose(on(w), { transform: [scale(out3(w), 1)], origin: 'left center' });
      })(),
      unit: (i) => {
        const w = i === 0 ? win(p, 0.5, 0.85) : lineWindow(p, i - 1, 0.6, 0.06, 0.35);
        return pose(clamp01(w / 0.35), { transform: [move(0, 60 * (1 - out3(w)))] });
      },
    }),
  out: (p) =>
    frame({
      unit: () => pose(1 - win(p, 0, 0.35)),
      accent: pose(1 - win(p, 0, 0.4)),
      panel: pose(1 - win(p, 0.2, 0.6)),
      // The frame draws back into the far corner.
      flare: (() => {
        const cut = 100 * in3(win(p, 0.4, 1));
        return pose(1, { clip: [cut, 0, 0, cut] });
      })(),
    }),
  idle: { periodMs: 6000, at: (turn) => idleFrame({ flare: pose(1 - 0.45 * swell(turn)) }) },
};

const TICKER_FLIP: Choreography = {
  name: 'Wipe the name bar in, flip the role down into place, pop the tab',
  tier: 'pro',
  unit: 'line',
  inMs: 900,
  outMs: 540,
  nearest: 'design-draw-drop',
  in: (p) =>
    frame({
      panel: (() => {
        const w = win(p, 0, 0.45);
        return pose(on(w), { clip: [0, 100 * (1 - outExpo(w)), 0, 0] });
      })(),
      accent: (() => {
        const w = win(p, 0.35, 0.6);
        return pose(on(w), { transform: [scale(outBack(w))], origin: 'center' });
      })(),
      unit: (i) => {
        if (i === 0) {
          const w = win(p, 0.25, 0.65);
          return pose(clamp01(w / 0.35), { transform: [move(-30 * (1 - out3(w)), 0)] });
        }
        const w = lineWindow(p, i - 1, 0.5, 0.08, 0.45);
        return pose(clamp01(w / 0.25), { transform: [tilt(-90 * (1 - out3(w)))], origin: 'center top' });
      },
    }),
  out: (p) =>
    frame({
      unit: (i) => {
        if (i === 0) return pose(1 - win(p, 0.1, 0.5));
        const w = win(p, 0, 0.45);
        return pose(1 - clamp01((w - 0.5) / 0.5), { transform: [tilt(-90 * in3(w))], origin: 'center top' });
      },
      panel: pose(1, { clip: [0, 0, 0, 100 * in3(win(p, 0.3, 0.85))] }),
      accent: (() => {
        const w = win(p, 0.6, 1);
        return pose(off(w), { transform: [scale(1 - in3(w))], origin: 'center' });
      })(),
    }),
  idle: { periodMs: 5000, at: (turn) => idleFrame({ accent: pose(1 - 0.4 * swell(turn)) }) },
};

const AARTI_SWEEP: Choreography = {
  name: 'Fade the ribbon in, pass a soft golden light across it, raise the words',
  tier: 'pro',
  unit: 'line',
  inMs: 1300,
  outMs: 850,
  flare: 'glint',
  nearest: 'design-reveal-up',
  in: (p) =>
    frame({
      panel: pose(sine(win(p, 0, 0.4))),
      flare: glint(win(p, 0.25, 0.8), false, 0.8),
      accent: (() => {
        const w = win(p, 0.35, 0.7);
        return pose(on(w), { transform: [scale(sine(w), 1)], origin: 'center' });
      })(),
      unit: (i) => {
        const w = i === 0 ? win(p, 0.45, 0.85) : lineWindow(p, i - 1, 0.58, 0.07, 0.4);
        return pose(sine(w), { transform: [move(0, 30 * (1 - sine(w)))] });
      },
    }),
  out: (p) =>
    frame({
      flare: glint(win(p, 0, 0.5), true, 0.8),
      unit: () => pose(1 - sine(win(p, 0, 0.4))),
      panel: (() => {
        const w = win(p, 0.3, 1);
        return pose(1 - sine(w), { transform: [move(0, 8 * sine(w))] });
      })(),
      accent: pose(1 - win(p, 0.2, 0.6)),
    }),
  idle: { periodMs: 9000, at: (turn) => idleFrame({ flare: glint(win(turn, 0.72, 0.92), false, 0.6) }) },
};

// ---- the Max tier: a choreography timed to its Blender light; without the light, its flare plays (its Pro version) --

/** The first moment (p, to a hundredth) at which `ok` holds, or 1. */
const firstP = (ok: (p: number) => boolean) => Array.from({ length: 101 }, (_, i) => i / 100).find(ok) ?? 1;

/**
 * A Max choreography over a strip light: its panel opens just behind the light's head, wherever the clip has it, and
 * closes behind it going back; the words rise once the light is a third of the way across. Without the light (its Pro
 * version) a glint crosses as the light would.
 */
function lightSweep(light: MaxLightId, name: string, nearest: DesignMotionId): Choreography {
  const timing = MAX_LIGHTS[light];
  const enters = firstP((p) => timing.headIn(p) > 0);
  const third = firstP((p) => timing.headIn(p) >= 0.33);
  const across = firstP((p) => timing.headIn(p) >= 1);
  const leaves = firstP((p) => timing.headOut(p) <= 0);
  return {
    name,
    tier: 'max',
    unit: 'line',
    inMs: timing.inMs,
    outMs: timing.outMs,
    flare: 'glint',
    light,
    nearest,
    in: (p) => {
      const h = timing.headIn(p);
      return frame({
        panel: pose(h > 0 ? 1 : 0, { clip: [0, 100 * (1 - h), 0, 0] }),
        flare: glint(win(p, enters, across)),
        accent: (() => {
          const w = win(p, Math.max(third, across - 0.15), Math.min(1, across + 0.15));
          return pose(on(w), { transform: [scale(out3(w), 1)], origin: 'left center' });
        })(),
        unit: (i) => {
          const w =
            i === 0 ? win(p, third, Math.min(1, third + 0.45)) : lineWindow(p, i - 1, third + 0.1, 0.08, 0.4);
          return pose(clamp01(w / 0.3), { transform: [move(0, 145 * (1 - out3(w)))] });
        },
      });
    },
    // The light sweeps back and the panel closes behind it, the words already gone.
    out: (p) => {
      const h = timing.headOut(p);
      return frame({
        panel: pose(h > 0 ? 1 : 0, { clip: [0, 100 * (1 - h), 0, 0] }),
        flare: glint(win(p, 0, leaves), true),
        accent: pose(1 - win(p, 0, 0.3)),
        unit: () => {
          const w = win(p, 0, 0.4);
          return pose(1 - w, { transform: [move(0, -30 * in3(w))] });
        },
      });
    },
    idle: {
      periodMs: timing.loopMs,
      at: (turn) => idleFrame({ flare: glint(win(turn, 0.15, 0.65), false, 0.6) }),
    },
  };
}

const GOLDEN_STREAK = lightSweep(
  'golden-streak',
  'Shoot a streak of light along the top, open the panel behind it, raise the words',
  'design-draw-rise',
);
const GLASS_RIBBON = lightSweep(
  'glass-ribbon',
  'Unfurl the band behind a twisting glossy edge, raise the words, a highlight gliding while up',
  'design-draw-rise',
);
const EMBER_GATHER = lightSweep(
  'ember-gather',
  'Swirl embers in to gather along the lower edge, open the panel as they land, raise the words',
  'design-reveal-up',
);
const DIYA_FLAME = lightSweep(
  'diya-flame',
  'Kindle the diya’s flame on the band’s start, extend the panel from it, raise the words',
  'design-reveal-up',
);
const GOLDEN_LOTUS = lightSweep(
  'golden-lotus',
  'Open a gold lotus on the band’s start, extend the panel from it, raise the words',
  'design-reveal-up',
);
const LIGHT_RAYS = lightSweep(
  'light-rays',
  'Sweep soft rays of light across, lighting the panel open behind them, raise the words',
  'design-slide-left',
);

// ---- the registry ------------------------------------------------------------------------------------------------

/**
 * Every choreography, by the id a lower third keeps. Never delete one: a lower third saved with it could no longer go
 * up as it was made (a template the Performance run finds not smooth is left out of lower-third-designs-28.ts instead).
 */
const BARE = {
  'lt28-hairline': HAIRLINE,
  'lt28-kicker-tab': KICKER_TAB,
  'lt28-letterbox': LETTERBOX,
  'lt28-cross-bars': CROSS_BARS,
  'lt28-side-rule': SIDE_RULE,
  'lt28-soft-card': SOFT_CARD,
  'lt28-name-lands': NAME_LANDS,
  'lt28-diya-calm': DIYA_CALM,
  'lt28-glint-plate': GLINT_PLATE,
  'lt28-slant-whip': SLANT_WHIP,
  'lt28-colour-chase': COLOUR_CHASE,
  'lt28-word-punch': WORD_PUNCH,
  'lt28-layer-stack': LAYER_STACK,
  'lt28-edge-trace': EDGE_TRACE,
  'lt28-ticker-flip': TICKER_FLIP,
  'lt28-aarti-sweep': AARTI_SWEEP,
  'lt28-golden-streak': GOLDEN_STREAK,
  'lt28-glass-ribbon': GLASS_RIBBON,
  'lt28-ember-gather': EMBER_GATHER,
  'lt28-light-rays': LIGHT_RAYS,
  'lt28-diya-flame': DIYA_FLAME,
  'lt28-golden-lotus': GOLDEN_LOTUS,
} as const satisfies Record<string, Choreography>;

/**
 * A lower third's logo (alpha.28), in each one's own frames: Standard's moves with its panel; Pro and Max pop it in on
 * a beat of its own once the panel has begun to open (past its size and back), and let it go first on the way out.
 */
function withLogo(c: Choreography): Choreography {
  const pops = c.tier !== 'standard';
  return {
    ...c,
    in: (p, units) => {
      const f = c.in(p, units);
      if (f.logo) return f;
      const w = win(p, 0.3, 0.65);
      return { ...f, logo: pops ? pose(on(w), { transform: [scale(outBack(w))] }) : (f.panel ?? REST) };
    },
    out: (p, units) => {
      const f = c.out(p, units);
      if (f.logo) return f;
      const w = win(p, 0, 0.45);
      return {
        ...f,
        logo: pops ? pose(1 - w, { transform: [scale(1 - 0.35 * in3(w))] }) : (f.panel ?? REST),
      };
    },
  };
}

export const CHOREOGRAPHIES = Object.fromEntries(
  Object.entries(BARE).map(([id, c]) => [id, withLogo(c)]),
) as Record<keyof typeof BARE, Choreography>;

export type ChoreographyId = keyof typeof CHOREOGRAPHIES;
export const CHOREOGRAPHY_IDS = Object.keys(CHOREOGRAPHIES) as readonly ChoreographyId[];
export const isChoreography = (id: string): id is ChoreographyId => Object.hasOwn(CHOREOGRAPHIES, id);

/** A choreography by its id (or none), as a plain Choreography. */
export const choreographyOf = (id: string): Choreography | null =>
  isChoreography(id) ? CHOREOGRAPHIES[id] : null;

// ---- the flare's own drawing -------------------------------------------------------------------------------------

/**
 * How a flare is drawn inside its panel, at rest: a glint and a block wait just past the panel's left edge (the panel
 * hides them: they show only while they cross), a frame lies on the panel's edge. One gradient at most, no filter.
 */
export function flareCss(kind: FlareKind, look: LowerThirdLook): Css {
  const accent = accentOf(look);
  switch (kind) {
    case 'glint':
      return {
        position: 'absolute',
        top: 0,
        bottom: 0,
        left: '-45%',
        width: '40%',
        background: `linear-gradient(105deg, transparent 20%, ${hexAlpha('#ffffff', 0.42)} 50%, transparent 80%)`,
        pointerEvents: 'none',
      };
    case 'block':
      return {
        position: 'absolute',
        top: 0,
        bottom: 0,
        left: '-100%',
        width: '100%',
        background: accent,
        pointerEvents: 'none',
      };
    case 'frame':
      return {
        position: 'absolute',
        inset: 0,
        border: `max(2px, 0.07em) solid ${accent}`,
        borderRadius: 'inherit',
        pointerEvents: 'none',
      };
  }
}
