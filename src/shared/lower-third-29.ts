import type { AnimationUnit } from './lower-third-animations';
import type { LowerThirdTier } from './lower-third-choreographies';

/** Owner-approved48 poses, ported from the frozen p2-fx source746cc935. No page or runtime dependency. */
export const LOWER_THIRD_29_IDS = [
  'hairline-centre',
  'hairline-type',
  'double-hairline',
  'ribbon-left',
  'ribbon-unfold',
  'ribbon-wave',
  'tab-pop-slide',
  'tab-stack',
  'tab-flip',
  'split-meet',
  'split-cross',
  'split-stagger',
  'sidebar-rise',
  'sidebar-push',
  'sidebar-glint',
  'corner-brackets',
  'corner-close',
  'corner-fill',
  'underline-sweep',
  'underline-dual',
  'underline-ink',
  'glint-edge',
  'glint-twice',
  'beam-gl',
  'word-cascade-up',
  'word-cascade-fade',
  'word-cascade-settle',
  'letter-rise',
  'letter-spread',
  'letter-drop',
  'type-caret',
  'type-both',
  'ticker-band',
  'ticker-in',
  'swap-roll',
  'swap-slide',
  'swap-cross',
  'plate-iris',
  'plate-shutter',
  'plate-slant',
  'plate-drop',
  'plate-breath',
  'gold-sparks',
  'gold-thread',
  'ribbon-gl',
  'particles-gl',
  'card-lift',
  'name-first',
] as const;
export type LowerThird29Id = (typeof LOWER_THIRD_29_IDS)[number];
export type ReviewedShapeKind =
  | 'line'
  | 'bar'
  | 'tab'
  | 'under'
  | 'under-half-l'
  | 'under-half-r'
  | 'top-edge'
  | 'bracket-tl'
  | 'bracket-br'
  | 'glint'
  | 'glint-v'
  | 'glint-under';
export type ReviewedLottie = 'wave' | 'ink' | 'thread' | 'sparks';
export type ReviewedShader = 'lt-beam' | 'lt-ribbon' | 'lt-particles';
export interface ReviewedPose {
  op?: number;
  x?: number;
  y?: number;
  xp?: number;
  yp?: number;
  s?: number;
  sx?: number;
  sy?: number;
  r?: number;
  org?: string;
  cl?: string;
  kind?: ReviewedShapeKind;
  bar?: boolean;
  clipBox?: boolean;
  /** Perspective rotateX in degrees (rework hinge); absent for every pre-rework pose. */
  rx?: number;
}
export interface ReviewedPoseFrame {
  panel?: ReviewedPose;
  accent?: ReviewedPose;
  flare?: ReviewedPose;
  name?: ReviewedPose;
  role?: ReviewedPose;
  nu?: (index: number, last: number) => ReviewedPose;
  ru?: (index: number, last: number) => ReviewedPose;
  caret?: { left: number; op: number };
  lottie?: number;
  gl?: { p: number; turn?: number };
}
export interface ReviewedLowerThird {
  id: LowerThird29Id;
  name: string;
  family: string;
  tier: LowerThirdTier;
  /** The frozen review's original label, retained independently of the final live tier rule. */
  sourceTier: LowerThirdTier;
  inMs: number;
  outMs: number;
  unit: Exclude<AnimationUnit, 'box'>;
  roleUnits: boolean;
  idle?: { periodMs: number };
  look?: 'bare';
  lottie?: ReviewedLottie;
  gl?: ReviewedShader;
  pose(progress: number, idle?: { turn?: number | null } | null): ReviewedPoseFrame;
}
type Extra = Partial<Pick<ReviewedLowerThird, 'unit' | 'roleUnits' | 'idle' | 'look' | 'lottie' | 'gl'>>;
const LT: ReviewedLowerThird[] = [];
function lt(
  id: LowerThird29Id,
  name: string,
  family: string,
  tier: LowerThirdTier,
  inMs: number,
  pose: ReviewedLowerThird['pose'],
  more: Extra = {},
) {
  LT.push({
    id,
    name,
    family,
    tier: tier === 'standard' ? 'pro' : tier,
    sourceTier: tier,
    inMs,
    outMs: Math.round(inMs * 0.7),
    unit: 'line',
    roleUnits: false,
    pose,
    ...more,
  });
}
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const seg = (p: number, a: number, b: number) => clamp((p - a) / (b - a));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const bez = (x1: number, y1: number, x2: number, y2: number) => {
  const cx = 3 * x1,
    bx = 3 * (x2 - x1) - cx,
    ax = 1 - cx - bx,
    cy = 3 * y1,
    by = 3 * (y2 - y1) - cy,
    ay = 1 - cy - by;
  const X = (t: number) => ((ax * t + bx) * t + cx) * t,
    Y = (t: number) => ((ay * t + by) * t + cy) * t,
    dX = (t: number) => (3 * ax * t + 2 * bx) * t + cx;
  return (x: number) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 6; i++) {
      const d = dX(t);
      if (Math.abs(d) < 1e-6) break;
      t -= (X(t) - x) / d;
    }
    return Y(clamp(t));
  };
};
const E = {
  lin: (t: number) => t,
  inQ: (t: number) => t * t,
  outQ: (t: number) => 1 - (1 - t) * (1 - t),
  io: (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  outC: (t: number) => 1 - Math.pow(1 - t, 3),
  inC: (t: number) => t * t * t,
  ioC: (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  outX: (t: number) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t)),
  inX: (t: number) => (t <= 0 ? 0 : Math.pow(2, 10 * t - 10)),
  outB: (t: number) => {
    const c1 = 1.2,
      c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  },
  outB2: (t: number) => {
    const c1 = 0.7,
      c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  },
  sine: (t: number) => -(Math.cos(Math.PI * t) - 1) / 2,
  // alpha.28 tokens (styles/app.css)
  out: bez(0.23, 1, 0.32, 1),
  in: bez(0.32, 0, 0.67, 0),
  glide: bez(0.2, 0, 0, 1),
  drawer: bez(0.32, 0.72, 0, 1),
  inout: bez(0.65, 0, 0.35, 1),
};
const swell = (turn: number) => Math.sin(Math.PI * clamp(turn)) ** 2;
const win = (turn: number, a: number, b: number) => seg(turn, a, b);

const inL = (e: number) => `inset(0 ${(100 * (1 - e)).toFixed(2)}% 0 0)`;
const inR = (e: number) => `inset(0 0 0 ${(100 * (1 - e)).toFixed(2)}%)`;
const inUp = (e: number) => `inset(${(100 * (1 - e)).toFixed(2)}% 0 0 0)`;
const inV = (e: number) => `inset(${(50 * (1 - e)).toFixed(2)}% 0 ${(50 * (1 - e)).toFixed(2)}% 0)`;
const stag = (p: number, i: number, c: number, a: number, spread: number, each: number) =>
  seg(p, a + spread * (i / Math.max(1, c)), a + spread * (i / Math.max(1, c)) + each);

// Hairlines
lt(
  'hairline-centre',
  'Draw a hairline from the centre, lift the name above it and drop the role below',
  'Hairline',
  'standard',
  800,
  (p) => ({
    accent: { sx: E.out(seg(p, 0, 0.4)), op: 1, kind: 'line' },
    panel: { op: 0.0 },
    name: { y: 24 * (1 - E.out(seg(p, 0.3, 0.8))), op: seg(p, 0.3, 0.6), cl: inUp(E.out(seg(p, 0.3, 0.8))) },
    role: { y: -24 * (1 - E.out(seg(p, 0.4, 0.9))), op: seg(p, 0.4, 0.7) },
  }),
  { look: 'bare' },
);
lt(
  'hairline-type',
  'Draw a hairline left to right, type the name along it',
  'Hairline',
  'standard',
  900,
  (p) => ({
    accent: { sx: E.out(seg(p, 0, 0.35)), org: '0% 50%', op: 1, kind: 'line' },
    panel: { op: 0.9 * seg(p, 0, 0.3) },
    name: { op: 1 },
    nu: (i, c) => ({ op: p >= 0.3 + 0.55 * (i / Math.max(1, c)) ? 1 : 0 }),
    role: { op: E.out(seg(p, 0.8, 1)) },
  }),
  { unit: 'letter' },
);
lt(
  'double-hairline',
  'Two hairlines meet from either side, then part to frame the name',
  'Hairline',
  'pro',
  900,
  (p) => {
    const m = E.out(seg(p, 0, 0.4)),
      part = E.out(seg(p, 0.4, 0.75));
    return {
      accent: { x: -40 * (1 - m), y: -46 * part, sx: 1, op: m, kind: 'line' },
      flare: { x: 40 * (1 - m), y: 46 * part, op: m, kind: 'line' },
      panel: { op: 0.85 * seg(p, 0.45, 0.8) },
      name: { op: E.out(seg(p, 0.5, 0.9)), s: lerp(0.97, 1, E.out(seg(p, 0.5, 0.9))) },
      role: { op: E.out(seg(p, 0.6, 1)) },
    };
  },
);
// Ribbons
lt(
  'ribbon-left',
  'Unroll a ribbon from the left; the words ride in on it',
  'Ribbon',
  'standard',
  850,
  (p) => ({
    panel: { cl: inL(E.out(seg(p, 0, 0.55))), op: 1 },
    accent: { sx: E.out(seg(p, 0.5, 0.9)), org: '0% 50%', op: 1, kind: 'line' },
    name: { x: -20 * (1 - E.out(seg(p, 0.25, 0.75))), op: seg(p, 0.25, 0.6) },
    role: { x: -14 * (1 - E.out(seg(p, 0.35, 0.85))), op: seg(p, 0.35, 0.7) },
  }),
);
lt('ribbon-unfold', 'Unfold the ribbon from a narrow edge', 'Ribbon', 'pro', 850, (p) => ({
  panel: { sx: lerp(0.06, 1, E.outB2(seg(p, 0.1, 0.65))), org: '0% 50%', op: seg(p, 0, 0.15) },
  accent: { sy: E.out(seg(p, 0, 0.2)), org: '50% 100%', op: 1, kind: 'bar' },
  name: { op: E.out(seg(p, 0.5, 0.85)) },
  role: { op: E.out(seg(p, 0.6, 0.95)) },
}));
lt(
  'ribbon-wave',
  'Draw a golden wave, then settle the name on it',
  'Ribbon',
  'max',
  900,
  (p) => ({
    lottie: seg(p, 0, 0.7),
    panel: { op: 0.9 * E.out(seg(p, 0.35, 0.7)) },
    name: { y: 20 * (1 - E.out(seg(p, 0.45, 0.85))), op: seg(p, 0.45, 0.75) },
    role: { op: E.out(seg(p, 0.6, 1)) },
  }),
  { lottie: 'wave' },
);
// Tabs
lt('tab-pop-slide', 'Pop a gold tab, slide the plate out of it', 'Tab', 'standard', 850, (p) => ({
  accent: { s: E.outB(seg(p, 0, 0.3)), op: seg(p, 0, 0.1), kind: 'tab' },
  panel: { cl: inL(E.out(seg(p, 0.2, 0.65))), op: 1 },
  name: { x: -16 * (1 - E.out(seg(p, 0.35, 0.8))), op: seg(p, 0.35, 0.65) },
  role: { x: -10 * (1 - E.out(seg(p, 0.45, 0.9))), op: seg(p, 0.45, 0.75) },
}));
lt('tab-stack', 'Pop the tab, stack the name and then the role on it', 'Tab', 'standard', 900, (p) => ({
  accent: { s: E.outB(seg(p, 0, 0.3)), op: seg(p, 0, 0.1), kind: 'tab' },
  panel: { op: E.out(seg(p, 0.15, 0.5)) },
  name: { y: 24 * (1 - E.out(seg(p, 0.25, 0.6))), cl: inUp(E.out(seg(p, 0.25, 0.6))), op: 1 },
  role: { y: 24 * (1 - E.out(seg(p, 0.45, 0.85))), cl: inUp(E.out(seg(p, 0.45, 0.85))), op: 1 },
}));
lt('tab-flip', 'Turn the tab down on its hinge, then open the plate', 'Tab', 'pro', 900, (p) => ({
  accent: { r: -90 * (1 - E.outB2(seg(p, 0, 0.35))), org: '0% 0%', op: seg(p, 0, 0.1), kind: 'tab' },
  panel: { cl: inL(E.out(seg(p, 0.3, 0.7))), op: 1 },
  name: { op: E.out(seg(p, 0.45, 0.8)) },
  role: { op: E.out(seg(p, 0.55, 0.9)) },
}));
// Split bars
lt(
  'split-meet',
  'The name bar comes from the left and the role bar from the right; they meet',
  'Split bars',
  'standard',
  850,
  (p) => ({
    panel: { cl: inL(E.out(seg(p, 0, 0.5))), op: 1 },
    name: { x: -24 * (1 - E.out(seg(p, 0.2, 0.75))), op: seg(p, 0.2, 0.5) },
    role: { x: 24 * (1 - E.out(seg(p, 0.25, 0.8))), op: seg(p, 0.25, 0.55), bar: true },
  }),
);
lt('split-cross', 'Bars cross past each other, then settle into place', 'Split bars', 'pro', 900, (p) => ({
  panel: { op: E.out(seg(p, 0, 0.3)) },
  name: { x: lerp(-24, 0, E.outB2(seg(p, 0.1, 0.8))), op: seg(p, 0.1, 0.4) },
  role: { x: lerp(24, 0, E.outB2(seg(p, 0.15, 0.85))), op: seg(p, 0.15, 0.45), bar: true },
}));
lt(
  'split-stagger',
  'Wipe the name bar in, then the role bar under it',
  'Split bars',
  'standard',
  850,
  (p) => ({
    panel: { cl: inL(E.out(seg(p, 0, 0.45))), op: 1 },
    name: { op: E.out(seg(p, 0.25, 0.55)) },
    role: { cl: inL(E.out(seg(p, 0.4, 0.85))), op: 1, bar: true },
  }),
);
// Side bars
lt(
  'sidebar-rise',
  'Raise a gold side bar; the words slide out from behind it',
  'Side bar',
  'standard',
  850,
  (p) => ({
    accent: { sy: E.out(seg(p, 0, 0.35)), org: '50% 100%', op: 1, kind: 'bar' },
    panel: { op: 0.9 * seg(p, 0.2, 0.7) },
    name: { x: -24 * (1 - E.out(seg(p, 0.3, 0.75))), cl: inL(E.out(seg(p, 0.3, 0.75))), op: 1 },
    role: { x: -20 * (1 - E.out(seg(p, 0.4, 0.85))), cl: inL(E.out(seg(p, 0.4, 0.85))), op: 1 },
  }),
);
lt('sidebar-push', 'Grow the side bar and push the plate open with it', 'Side bar', 'standard', 900, (p) => ({
  accent: { sy: E.out(seg(p, 0, 0.3)), org: '50% 100%', op: 1, kind: 'bar' },
  panel: { sx: E.drawer(seg(p, 0.25, 0.7)), org: '0% 50%', op: 1 },
  name: { op: E.out(seg(p, 0.5, 0.85)) },
  role: { op: E.out(seg(p, 0.6, 0.95)) },
}));
lt(
  'sidebar-glint',
  'Raise the side bar; one glint runs down it, and again while it is up',
  'Side bar',
  'pro',
  900,
  (p, k) => ({
    accent: { sy: E.out(seg(p, 0, 0.35)), org: '50% 100%', op: 1, kind: 'bar' },
    panel: { op: 0.9 * seg(p, 0.2, 0.6) },
    flare: {
      yp: lerp(-120, 120, k?.turn != null ? win(k.turn, 0, 0.12) : seg(p, 0.4, 0.8)),
      op: k?.turn != null ? (k.turn < 0.12 ? 1 : 0) : p > 0.4 && p < 0.8 ? 1 : 0,
      kind: 'glint-v',
    },
    name: { op: E.out(seg(p, 0.35, 0.7)) },
    role: { op: E.out(seg(p, 0.45, 0.8)) },
  }),
  { idle: { periodMs: 7000 } },
);
// Corners
lt(
  'corner-brackets',
  'Two corner brackets slide in and hold the name between them',
  'Corner',
  'standard',
  850,
  (p) => ({
    accent: {
      x: -24 * (1 - E.out(seg(p, 0, 0.45))),
      y: -24 * (1 - E.out(seg(p, 0, 0.45))),
      op: seg(p, 0, 0.2),
      kind: 'bracket-tl',
    },
    flare: {
      x: 24 * (1 - E.out(seg(p, 0.05, 0.5))),
      y: 24 * (1 - E.out(seg(p, 0.05, 0.5))),
      op: seg(p, 0.05, 0.25),
      kind: 'bracket-br',
    },
    panel: { op: 0.85 * seg(p, 0.3, 0.7) },
    name: { s: lerp(0.96, 1, E.out(seg(p, 0.35, 0.8))), op: seg(p, 0.35, 0.7) },
    role: { op: E.out(seg(p, 0.5, 0.9)) },
  }),
);
lt('corner-close', 'Brackets close in on the name, then open out to the plate', 'Corner', 'pro', 900, (p) => {
  const c = E.out(seg(p, 0, 0.35)),
    o = E.out(seg(p, 0.4, 0.75));
  return {
    accent: {
      x: lerp(-40, -6, c) + 6 * o,
      y: lerp(-30, -4, c) + 4 * o,
      op: seg(p, 0, 0.2),
      kind: 'bracket-tl',
    },
    flare: { x: lerp(40, 6, c) - 6 * o, y: lerp(30, 4, c) - 4 * o, op: seg(p, 0, 0.2), kind: 'bracket-br' },
    panel: { op: 0.85 * o },
    name: { op: E.out(seg(p, 0.3, 0.6)) },
    role: { op: E.out(seg(p, 0.55, 0.9)) },
  };
});
lt('corner-fill', 'Fill the plate from its corner on a diagonal', 'Corner', 'standard', 850, (p) => {
  const k = 200 * E.out(seg(p, 0, 0.6));
  return {
    panel: { cl: `polygon(0% 0%, ${k}% 0%, ${k - 100}% 100%, 0% 100%)`, op: 1 },
    accent: { sx: E.out(seg(p, 0.5, 0.85)), org: '0% 50%', op: 1, kind: 'line' },
    name: { op: E.out(seg(p, 0.4, 0.8)) },
    role: { op: E.out(seg(p, 0.5, 0.9)) },
  };
});
// Underlines
lt(
  'underline-sweep',
  'The name fades up; an underline sweeps under it, and glints while it is up',
  'Underline',
  'standard',
  900,
  (p, k) => ({
    name: { y: 12 * (1 - E.out(seg(p, 0, 0.5))), op: seg(p, 0, 0.4) },
    accent: { sx: E.out(seg(p, 0.35, 0.8)), org: '0% 50%', op: 1, kind: 'under' },
    flare: {
      xp: lerp(-10, 110, k?.turn != null ? win(k.turn, 0, 0.1) : 0),
      op: k?.turn != null && k.turn < 0.1 ? 0.9 : 0,
      kind: 'glint-under',
    },
    panel: { op: 0.0 },
    role: { op: E.out(seg(p, 0.5, 0.95)) },
  }),
  { idle: { periodMs: 8000 }, look: 'bare' },
);
lt(
  'underline-dual',
  'Two underlines sweep in from opposite ends and meet',
  'Underline',
  'standard',
  900,
  (p) => ({
    name: { op: E.out(seg(p, 0, 0.45)) },
    accent: { sx: E.out(seg(p, 0.2, 0.7)), org: '0% 50%', op: 1, kind: 'under-half-l' },
    flare: { sx: E.out(seg(p, 0.2, 0.7)), org: '100% 50%', op: 1, kind: 'under-half-r' },
    panel: { op: 0 },
    role: { op: E.out(seg(p, 0.55, 0.95)) },
  }),
  { look: 'bare' },
);
lt(
  'underline-ink',
  'Ink an underline stroke under the name, as if by hand',
  'Underline',
  'pro',
  900,
  (p) => ({
    name: { op: E.out(seg(p, 0, 0.4)) },
    lottie: seg(p, 0.3, 0.8),
    panel: { op: 0 },
    role: { op: E.out(seg(p, 0.6, 1)) },
  }),
  { lottie: 'ink', look: 'bare' },
);
// Glints
lt(
  'glint-edge',
  'Draw the plate’s top edge in light, then fill the plate',
  'Glint',
  'pro',
  900,
  (p, k) => ({
    accent: { sx: E.out(seg(p, 0, 0.4)), org: '0% 50%', op: 1, kind: 'top-edge' },
    panel: { cl: `inset(0 0 ${(100 * (1 - E.out(seg(p, 0.3, 0.7)))).toFixed(2)}% 0)`, op: 1 },
    flare: {
      xp: lerp(-30, 130, k?.turn != null ? win(k.turn, 0, 0.12) : 0),
      op: k?.turn != null && k.turn < 0.12 ? 0.8 : 0,
      kind: 'glint',
    },
    name: { op: E.out(seg(p, 0.5, 0.85)) },
    role: { op: E.out(seg(p, 0.6, 0.95)) },
  }),
  { idle: { periodMs: 8000 } },
);
lt('glint-twice', 'Two quick glints cross the plate as the words land', 'Glint', 'pro', 900, (p) => ({
  panel: { op: E.out(seg(p, 0, 0.35)), s: lerp(0.98, 1, E.out(seg(p, 0, 0.35))) },
  flare: {
    xp: p < 0.6 ? lerp(-30, 130, seg(p, 0.3, 0.55)) : lerp(-30, 130, seg(p, 0.6, 0.85)),
    op: (p > 0.3 && p < 0.55) || (p > 0.6 && p < 0.85) ? 0.85 : 0,
    kind: 'glint',
  },
  name: { y: 10 * (1 - E.out(seg(p, 0.3, 0.7))), op: seg(p, 0.3, 0.6) },
  role: { op: E.out(seg(p, 0.55, 0.95)) },
}));
lt(
  'beam-gl',
  'A beam of light sweeps across the plate (WebGL)',
  'Glint',
  'max',
  900,
  (p) => ({
    panel: { op: E.out(seg(p, 0, 0.35)) },
    gl: { p: seg(p, 0.15, 0.85) },
    name: { op: E.out(seg(p, 0.35, 0.7)) },
    role: { op: E.out(seg(p, 0.5, 0.9)) },
  }),
  { gl: 'lt-beam' },
);
// Word cascades
lt(
  'word-cascade-up',
  'The name rises word by word; the role follows',
  'Word cascade',
  'standard',
  900,
  (p) => ({
    panel: { op: E.out(seg(p, 0, 0.3)) },
    name: { op: 1 },
    nu: (i, c) => {
      const u = E.out(stag(p, i, c, 0.15, 0.35, 0.35));
      return { y: 24 * (1 - u), op: u };
    },
    role: { op: E.out(seg(p, 0.6, 1)) },
  }),
  { unit: 'word' },
);
lt(
  'word-cascade-fade',
  'Words fade in one after another, slowly',
  'Word cascade',
  'standard',
  900,
  (p) => ({
    panel: { op: E.out(seg(p, 0, 0.25)) },
    name: { op: 1 },
    nu: (i, c) => ({ op: E.io(stag(p, i, c, 0.1, 0.5, 0.3)) }),
    role: { op: E.io(seg(p, 0.65, 1)) },
  }),
  { unit: 'word' },
);
lt(
  'word-cascade-settle',
  'Words settle in from a touch larger',
  'Word cascade',
  'pro',
  900,
  (p) => ({
    panel: { op: E.out(seg(p, 0, 0.3)) },
    name: { op: 1 },
    nu: (i, c) => {
      const u = E.out(stag(p, i, c, 0.15, 0.4, 0.35));
      return { s: lerp(1.06, 1, u), op: u };
    },
    role: { op: E.out(seg(p, 0.6, 1)) },
  }),
  { unit: 'word' },
);
// Letters
lt(
  'letter-rise',
  'Letters rise into the name one by one',
  'Letters',
  'pro',
  900,
  (p) => ({
    panel: { op: E.out(seg(p, 0, 0.3)) },
    name: { op: 1, cl: 'inset(0 -4px 0 -4px)' },
    nu: (i, c) => {
      const u = E.out(stag(p, i, c, 0.1, 0.55, 0.25));
      return { y: 24 * (1 - u), op: u };
    },
    role: { op: E.out(seg(p, 0.7, 1)) },
  }),
  { unit: 'letter' },
);
lt(
  'letter-spread',
  'Letters gather in from wide spacing',
  'Letters',
  'pro',
  900,
  (p) => ({
    panel: { op: E.out(seg(p, 0, 0.3)) },
    name: { op: 1 },
    nu: (i, c) => {
      const u = E.out(seg(p, 0.1, 0.7));
      return { x: (i - (c - 1) / 2) * 2.4 * (1 - u), op: u };
    },
    role: { op: E.out(seg(p, 0.6, 1)) },
  }),
  { unit: 'letter' },
);
lt(
  'letter-drop',
  'Letters drop gently into place',
  'Letters',
  'pro',
  900,
  (p) => ({
    panel: { op: E.out(seg(p, 0, 0.3)) },
    name: { op: 1 },
    nu: (i, c) => {
      const u = E.outB2(stag(p, i, c, 0.1, 0.55, 0.28));
      return { y: -24 * (1 - u), op: seg(stag(p, i, c, 0.1, 0.55, 0.28), 0, 0.5) };
    },
    role: { op: E.out(seg(p, 0.7, 1)) },
  }),
  { unit: 'letter' },
);
// Typewriter
lt(
  'type-caret',
  'Type the name with a caret, then the role fades in',
  'Typewriter',
  'standard',
  900,
  (p) => {
    const k = seg(p, 0.15, 0.8);
    return {
      panel: { op: E.out(seg(p, 0, 0.2)) },
      name: { op: 1 },
      nu: (i, c) => ({ op: k >= (i + 1) / (c + 1) ? 1 : 0 }),
      caret: { left: 100 * k, op: p < 0.9 ? 1 : 1 - seg(p, 0.9, 1) },
      role: { op: E.out(seg(p, 0.8, 1)) },
    };
  },
  { unit: 'letter' },
);
lt(
  'type-both',
  'Type the name, then the role, letter by letter',
  'Typewriter',
  'standard',
  900,
  (p) => ({
    panel: { op: E.out(seg(p, 0, 0.15)) },
    name: { op: 1 },
    nu: (i, c) => ({ op: seg(p, 0.1, 0.55) >= (i + 1) / (c + 1) ? 1 : 0 }),
    role: { op: 1 },
    ru: (i, c) => ({ op: seg(p, 0.55, 0.95) >= (i + 1) / (c + 1) ? 1 : 0 }),
  }),
  { unit: 'letter', roleUnits: true },
);
// Ticker
lt(
  'ticker-band',
  'A ticker band runs in under the name from the right; the role lands on it and stays',
  'Ticker',
  'pro',
  900,
  (p) => ({
    panel: { op: E.out(seg(p, 0, 0.35)) },
    name: { op: E.out(seg(p, 0.15, 0.55)) },
    role: { op: 1, bar: true, cl: inR(E.out(seg(p, 0.3, 0.75))) },
    ru: (i, c) => ({ op: E.out(stag(p, i, c, 0.55, 0.25, 0.2)) }),
  }),
  { unit: 'word', roleUnits: true },
);
lt('ticker-in', 'The role scrolls in from the right and stops', 'Ticker', 'standard', 900, (p) => ({
  panel: { cl: inL(E.out(seg(p, 0, 0.45))), op: 1 },
  name: { op: E.out(seg(p, 0.25, 0.6)) },
  role: { xp: 100 * (1 - E.out(seg(p, 0.45, 1))), op: 1, clipBox: true },
}));
// Swaps
lt(
  'swap-roll',
  'The name rolls up into place like a counter; the role rolls down',
  'Swap',
  'standard',
  850,
  (p) => ({
    panel: { op: E.out(seg(p, 0, 0.3)) },
    name: { y: 24 * (1 - E.out(seg(p, 0.2, 0.65))), op: E.out(seg(p, 0.2, 0.5)), clipBox: true },
    role: { y: -24 * (1 - E.out(seg(p, 0.35, 0.8))), op: E.out(seg(p, 0.35, 0.65)), clipBox: true },
  }),
);
lt(
  'swap-slide',
  'The name slides in from the left as the role slides in from the right',
  'Swap',
  'standard',
  850,
  (p) => ({
    panel: { op: E.out(seg(p, 0, 0.35)) },
    name: { x: -24 * (1 - E.out(seg(p, 0.15, 0.7))), op: seg(p, 0.15, 0.5) },
    role: { x: 24 * (1 - E.out(seg(p, 0.2, 0.75))), op: seg(p, 0.2, 0.55) },
  }),
);
lt('swap-cross', 'Name and role cross into place from each other’s lines', 'Swap', 'pro', 900, (p) => ({
  panel: { op: E.out(seg(p, 0, 0.3)) },
  name: { y: 24 * (1 - E.out(seg(p, 0.15, 0.7))), op: seg(p, 0.15, 0.5) },
  role: { y: -24 * (1 - E.out(seg(p, 0.2, 0.75))), op: seg(p, 0.2, 0.55) },
}));
// Plates
lt('plate-iris', 'Open the plate from a small circle at its edge', 'Plate', 'pro', 900, (p) => ({
  panel: { cl: `circle(${(160 * E.ioC(seg(p, 0, 0.6))).toFixed(2)}% at 6% 50%)`, op: 1 },
  name: { op: E.out(seg(p, 0.4, 0.8)) },
  role: { op: E.out(seg(p, 0.5, 0.9)) },
}));
lt('plate-shutter', 'Open the plate like a shutter, top and bottom', 'Plate', 'standard', 800, (p) => ({
  panel: { cl: inV(E.out(seg(p, 0, 0.5))), op: 1 },
  accent: { sx: E.out(seg(p, 0.35, 0.75)), op: 1, kind: 'line' },
  name: { op: E.out(seg(p, 0.35, 0.75)) },
  role: { op: E.out(seg(p, 0.45, 0.85)) },
}));
lt('plate-slant', 'Wipe the plate on a slant; the words follow its edge', 'Plate', 'pro', 900, (p) => {
  const k = 200 * E.out(seg(p, 0, 0.6)),
    k2 = 200 * E.out(seg(p, 0.2, 0.8));
  return {
    panel: { cl: `polygon(0% 0%, ${k}% 0%, ${k - 30}% 100%, 0% 100%)`, op: 1 },
    name: { cl: `polygon(0% 0%, ${k2}% 0%, ${k2 - 30}% 100%, 0% 100%)`, op: 1 },
    role: { op: E.out(seg(p, 0.6, 1)) },
  };
});
lt('plate-drop', 'The plate drops softly into place with a short settle', 'Plate', 'standard', 800, (p) => ({
  panel: { y: -30 * (1 - E.outB2(seg(p, 0, 0.55))), op: seg(p, 0, 0.2) },
  name: { op: E.out(seg(p, 0.35, 0.75)) },
  role: { op: E.out(seg(p, 0.45, 0.85)) },
}));
lt(
  'plate-breath',
  'The plate breathes in; the name settles; the accent swells now and then',
  'Plate',
  'standard',
  900,
  (p, k) => ({
    panel: { s: lerp(0.96, 1, E.out(seg(p, 0, 0.5))), op: E.out(seg(p, 0, 0.4)) },
    accent: {
      op: k?.turn != null ? 1 - 0.35 * swell(win(k.turn, 0, 0.14)) : E.out(seg(p, 0.3, 0.7)),
      kind: 'bar',
    },
    name: { s: lerp(1.04, 1, E.out(seg(p, 0.3, 0.75))), op: seg(p, 0.3, 0.65) },
    role: { op: E.out(seg(p, 0.5, 0.9)) },
  }),
  { idle: { periodMs: 6000 } },
);
// Lottie ornaments and three flares (Max)
lt(
  'gold-sparks',
  'A few gold sparks mark the name as it fades up',
  'Ornament',
  'max',
  900,
  (p) => ({
    lottie: seg(p, 0.15, 0.95),
    panel: { op: 0.9 * E.out(seg(p, 0, 0.35)) },
    name: { op: E.out(seg(p, 0.25, 0.65)) },
    role: { op: E.out(seg(p, 0.45, 0.85)) },
  }),
  { lottie: 'sparks' },
);
lt(
  'gold-thread',
  'A gold thread runs round the plate, then the words come up',
  'Ornament',
  'max',
  900,
  (p) => ({
    lottie: seg(p, 0, 0.6),
    panel: { op: 0.9 * E.out(seg(p, 0.3, 0.7)) },
    name: { op: E.out(seg(p, 0.5, 0.85)) },
    role: { op: E.out(seg(p, 0.6, 0.95)) },
  }),
  { lottie: 'thread' },
);
lt(
  'ribbon-gl',
  'A soft ribbon of light flows under the name; a pulse runs along it while up (WebGL)',
  'Ornament',
  'max',
  900,
  (p, k) => ({
    panel: { op: 0.85 * E.out(seg(p, 0.2, 0.6)) },
    gl: { p: seg(p, 0, 0.7), turn: k?.turn ?? -1 },
    name: { op: E.out(seg(p, 0.35, 0.75)) },
    role: { op: E.out(seg(p, 0.5, 0.9)) },
  }),
  { gl: 'lt-ribbon', idle: { periodMs: 8000 } },
);
lt(
  'particles-gl',
  'Gold particles gather into the accent line (WebGL)',
  'Ornament',
  'max',
  900,
  (p) => ({
    gl: { p: seg(p, 0, 0.65) },
    accent: { sx: 1, op: seg(p, 0.55, 0.7), kind: 'line' },
    panel: { op: 0.85 * E.out(seg(p, 0.5, 0.8)) },
    name: { op: E.out(seg(p, 0.6, 0.9)) },
    role: { op: E.out(seg(p, 0.7, 1)) },
  }),
  { gl: 'lt-particles' },
);
lt(
  'card-lift',
  'Lift the card from below with its shadow line, then the role',
  'Plate',
  'standard',
  800,
  (p) => ({
    panel: { y: 40 * (1 - E.out(seg(p, 0, 0.5))), op: E.out(seg(p, 0, 0.3)) },
    accent: { sx: E.out(seg(p, 0.3, 0.6)), op: 1, kind: 'under' },
    name: { y: 24 * (1 - E.out(seg(p, 0.05, 0.55))), op: E.out(seg(p, 0.05, 0.35)) },
    role: { op: E.out(seg(p, 0.5, 0.9)) },
  }),
);
lt('name-first', 'The name alone first, then the plate grows round it', 'Plate', 'pro', 900, (p) => ({
  name: { op: E.out(seg(p, 0, 0.35)) },
  panel: { sx: E.drawer(seg(p, 0.3, 0.75)), sy: E.drawer(seg(p, 0.3, 0.75)), org: '30% 50%', op: 1 },
  accent: { sx: E.out(seg(p, 0.6, 0.9)), op: 1, kind: 'line' },
  role: { op: E.out(seg(p, 0.65, 1)) },
}));

export const REVIEWED_LOWER_THIRDS: readonly ReviewedLowerThird[] = LT;
const BY_ID = new Map<string, ReviewedLowerThird>(LT.map((item) => [item.id, item]));
export const reviewedLowerThird = (id: string): ReviewedLowerThird | null => BY_ID.get(id) ?? null;
