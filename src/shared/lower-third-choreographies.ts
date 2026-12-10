import type { AnimationFrame, Pose } from './lower-third-animations';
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

// ---- the registry ------------------------------------------------------------------------------------------------

/**
 * Every choreography, by the id a lower third keeps. Never delete one: a lower third saved with it could no longer go
 * up as it was made (a template the Performance run finds not smooth is left out of lower-third-designs-28.ts instead).
 */
export const CHOREOGRAPHIES = {
  'lt28-hairline': HAIRLINE,
  'lt28-kicker-tab': KICKER_TAB,
  'lt28-letterbox': LETTERBOX,
  'lt28-cross-bars': CROSS_BARS,
  'lt28-side-rule': SIDE_RULE,
  'lt28-soft-card': SOFT_CARD,
  'lt28-name-lands': NAME_LANDS,
  'lt28-diya-calm': DIYA_CALM,
} as const satisfies Record<string, Choreography>;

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
