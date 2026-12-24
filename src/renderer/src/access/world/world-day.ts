/*
 * One day of the sun over the access page's Earth (alpha.31, the owner's "universe/world like animation … lively"): where
 * everything stands at a moment, worked out from the seconds alone, so any moment can be drawn again. We hang in a low
 * orbit and look along it, towards the sunrise: the Earth turns towards us, the sun comes up over its edge, passes over
 * our heads and goes down behind us, and the night comes over the edge with the lights of the towns.
 *
 * The world of these numbers: the Earth's middle at 0, its radius 1, we above it on y, our way along z, left of it x.
 */
export type Vec3 = readonly [number, number, number];

/** The sun's day, and the Earth's own turn under us (true speeds would be 92 minutes for both). */
export const DAY_S = 60;
export const TURN_S = 600;
/** How far round the orbit we are as the page opens (0 to 1): India under us, large, its towns still lit. */
const TURN_AT_START = -18 / 360;
/**
 * The clouds' map stands so that the lights of India at dawn and of Malaysia, Singapore and Java in the first night lie
 * under a clear sky, with a third of the sea between them under cloud; it goes a little ahead of the ground.
 */
const CLOUDS_AT_START = TURN_AT_START + 69 / 360;
const CLOUDS_AHEAD = 0.035;

const RAD = Math.PI / 180;

export const clamp01 = (x: number): number => (x > 0 ? (x < 1 ? x : 1) : 0);
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
export function smooth(x: number): number {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
}
/** From 0 at `a` to 1 at `b`, smoothly; `a` may be the greater. */
export const between = (a: number, b: number, x: number): number => smooth((x - a) / (b - a));

/**
 * The sun's angle from noon in degrees at seconds of the day: ahead of us in the morning (+), behind us in the evening.
 * The page opens as it breaks over the edge (from 122 to 119), the finest moment there is and the one the still
 * picture shows; it stands high over it in seven seconds, lies long on the sea, and hurries through the night.
 */
const SUN: readonly (readonly [at: number, angle: number])[] = [
  [0, 120.5],
  [7, 115.5],
  [12, 106],
  [16, 94],
  [32, 61],
  [42, -38],
  [46, -70],
  [49, -96],
  [50.65, -162],
  [52.3, -228],
  [60, 120.5 - 360],
];

/** The curve through those points that never turns back (Fritsch and Carlson), round the day. */
export function sunAngle(seconds: number): number {
  const day = Math.floor(seconds / DAY_S);
  const s = seconds - day * DAY_S;
  const n = SUN.length - 1;
  const at = (i: number): readonly [number, number] => {
    const k = Math.floor(i / n);
    const [t, a] = SUN[i - k * n] ?? [0, 0];
    return [t + k * DAY_S, a - k * 360];
  };
  const slope = (i: number) => (at(i + 1)[1] - at(i)[1]) / (at(i + 1)[0] - at(i)[0]);
  const tangent = (i: number) => {
    const a = slope(i - 1),
      b = slope(i);
    return (2 * a * b) / (a + b);
  };
  let i = 0;
  while (i < n - 1 && s >= at(i + 1)[0]) i++;
  const [t0, a0] = at(i),
    [t1, a1] = at(i + 1);
  const h = t1 - t0,
    x = (s - t0) / h,
    x2 = x * x,
    x3 = x2 * x;
  const angle =
    a0 * (2 * x3 - 3 * x2 + 1) +
    a1 * (3 * x2 - 2 * x3) +
    h * (tangent(i) * (x3 - 2 * x2 + x) + tangent(i + 1) * (x3 - x2));
  return angle - day * 360;
}

export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const blend = (a: Vec3, ka: number, b: Vec3, kb: number): Vec3 => [
  a[0] * ka + b[0] * kb,
  a[1] * ka + b[1] * kb,
  a[2] * ka + b[2] * kb,
];
export function unit(a: Vec3): Vec3 {
  const l = Math.hypot(a[0], a[1], a[2]);
  return [a[0] / l, a[1] / l, a[2] / l];
}

/** Where the camera hangs and looks. Angles in degrees; `lens` is half the height of the picture at distance 1. */
export interface Orbit {
  height: number;
  /** Down from level, to the left of our way, and the picture's own lean. */
  pitch: number;
  yaw: number;
  roll: number;
  lens: number;
}
export interface Camera {
  height: number;
  right: Vec3;
  up: Vec3;
  ahead: Vec3;
  lens: number;
}
export function cameraOf(o: Orbit): Camera {
  const p = o.pitch * RAD,
    y = o.yaw * RAD,
    r = o.roll * RAD;
  const ahead: Vec3 = [Math.cos(p) * Math.sin(y), -Math.sin(p), Math.cos(p) * Math.cos(y)];
  const level = unit(cross(ahead, [0, 1, 0]));
  const over = cross(level, ahead);
  return {
    height: o.height,
    ahead,
    right: blend(level, Math.cos(r), over, Math.sin(r)),
    up: blend(level, -Math.sin(r), over, Math.cos(r)),
    lens: o.lens,
  };
}

/** Where a far thing stands on the picture: its middle 0, half its height 1; null where it is not before us. */
export function onPicture(way: Vec3, camera: Camera): readonly [number, number] | null {
  const z = dot(way, camera.ahead);
  return z < 0.05 ? null : [dot(way, camera.right) / z / camera.lens, dot(way, camera.up) / z / camera.lens];
}

/**
 * The orbit the page is seen from, by the shape of its window: the Earth's edge from the left side, under the middle,
 * down to the right, the sun's place on it clear of the card; in a narrow window the card stands in the middle, so the
 * Earth lies lower.
 */
export function orbitOf(width: number, height: number): Orbit {
  const wide = between(0.95, 1.45, width / height);
  return {
    height: 0.27,
    pitch: mix(26, 33.5, wide),
    yaw: mix(0, 4, wide),
    roll: mix(8, 17, wide),
    lens: mix(0.42, 0.385, wide),
  };
}

/** The sun's place: it rises over the edge to the left of the card and goes up over our left shoulder. */
export function sunOf(angle: number): Vec3 {
  const a = angle * RAD;
  const side = 31 * RAD;
  const rise: Vec3 = [Math.sin(side), 0, Math.cos(side)];
  const noon: Vec3 = unit([0.3, 1, 0]);
  const morning = unit(blend(rise, 1, noon, -dot(rise, noon)));
  return blend(noon, Math.cos(a), morning, Math.sin(a));
}

/** Everything the drawing asks of a moment. */
export interface Moment {
  sun: Vec3;
  /** Round the orbit, 0 to 1: the ground's and the clouds'. */
  turn: number;
  clouds: number;
  /** Slow change of the weather, in seconds. */
  weather: number;
  exposure: number;
  /** How plainly the stars are seen. */
  stars: number;
  /** The sky's own slow turn. */
  sky: number;
}
/** The sun's angle and the seconds of the Earth's turn go together, but for the arrival, which calls the sun to the edge. */
export function momentAt(angle: number, turnSeconds: number): Moment {
  const turn = turnSeconds / TURN_S;
  const a = ((((angle + 180) % 360) + 360) % 360) - 180;
  // Night (0) to full day (1): the eye opens in the dark, slowly closes before the sun.
  const day = a >= 0 ? between(132, 62, a) : between(-106, -52, a);
  const round = (x: number) => x - Math.floor(x);
  return {
    sun: sunOf(angle),
    turn: round(TURN_AT_START + turn),
    clouds: round(CLOUDS_AT_START + turn * (1 + CLOUDS_AHEAD)),
    weather: turnSeconds,
    exposure: mix(2.6, 0.9, day),
    stars: mix(0.5, 1, a >= 0 ? between(108, 134, a) : between(-84, -126, a)),
    sky: turnSeconds * 0.0042,
  };
}
