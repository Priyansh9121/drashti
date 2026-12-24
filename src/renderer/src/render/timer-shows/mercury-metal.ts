import { BEADS, FINE, ROOM_AT } from './forms';
import type { ShowFrame } from './frame';
import { smooth, unit } from './kit';

/*
 * What Mercury (mercury.ts) is seen by (alpha.31): the studio that its metal mirrors, and the program that works its
 * light out for each point: how high the liquid stands there, which way its surface looks, and what of the studio that
 * way shows.
 */

/** Drops in one place at the most: those a digit runs in, what strays from it, and what runs along the glass. */
export const DROPS = BEADS + 12;
/** How far down a digit's place its feet are: the glass begins there. */
export const FOOT = 0.912;

/** The studio's picture, so many points each way. */
const STUDIO = 256;
/** 1 between two ends, soft at both. */
const lies = (v: number, from: number, to: number, soft: number): number =>
  smooth(unit((v - from) / soft + 0.5)) * (1 - smooth(unit((v - to) / soft + 0.5)));

/**
 * The light that comes from the studio to a surface which looks to the right (`x`) and down (`y`), 0 to 1 each, and else
 * at the hall: a wide lamp overhead, a tall white one at the left, a warm one at the right, a card behind the hall with
 * a sharp lower edge, and a warm horizon round a dark floor. Red, green and blue, 1 a bright white.
 */
export function studioLight(x: number, y: number): [number, number, number] {
  const z = Math.sqrt(Math.max(0, 1 - x * x - y * y));
  const [right, up, front] = [2 * z * x, -2 * z * y, 2 * z * z - 1];
  let [r, g, b] = [0, 0, 0];
  const add = (a: number, red: number, green: number, blue: number): void => {
    r += a * red;
    g += a * green;
    b += a * blue;
  };
  // The room itself: dim over the horizon, all but black under it.
  if (up > 0) add(0.07 + 0.1 * (1 - up), 0.86, 0.93, 1.08);
  else {
    add(0.02 + 0.2 * Math.exp(up * 16), 1.05, 0.92, 0.76);
    add(0.2 * lies(up, -0.84, -0.42, 0.34) * (0.6 + 0.4 * front), 1.06, 0.95, 0.82);
  }
  add(1.3 * Math.exp(-(((up + 0.015) / 0.045) ** 2)), 1.12, 0.85, 0.55);
  if (up > 0.04) {
    const on = lies(right / up, -2.1, 2.1, 0.5) * lies(front / up, -0.75, 1.15, 0.22);
    // Cooler towards the one lamp, warmer towards the other.
    const warm = 0.07 * unit(0.5 + (0.4 * right) / up) - 0.035;
    add(on * (1.5 + 0.9 * unit(0.5 + front / up)), 1 + warm, 0.99, 0.98 - 2 * warm);
  }
  if (right < -0.04)
    add(3.4 * lies(up / -right, -0.18, 1.5, 0.12) * lies(front / -right, -0.42, 0.1, 0.1), 0.84, 0.95, 1.2);
  if (right > 0.04)
    add(2.3 * lies(up / right, -0.12, 1.3, 0.12) * lies(front / right, -0.12, 0.2, 0.1), 1.24, 0.9, 0.52);
  if (front > 0.1) {
    const on = lies(right / front, -1.5, 1.5, 0.7) * lies(up / front, 0.03, 1.7, 0.05);
    add(on * (0.34 + 0.3 * unit(up / front)), 0.88, 0.96, 1.1);
  }
  // From behind, along its very edge.
  add(0.55 * unit((-front - 0.72) / 0.28), 0.9, 0.96, 1.08);
  return [r, g, b];
}
let studio: Float32Array | null = null;
/** The studio as a picture, by where a surface looks: made once. */
export function studioPicture(): { w: number; at: Float32Array } {
  if (studio) return { w: STUDIO, at: studio };
  const at = new Float32Array(4 * STUDIO * STUDIO);
  for (let j = 0; j < STUDIO; j++)
    for (let i = 0; i < STUDIO; i++) {
      let [x, y] = [(2 * (i + 0.5)) / STUDIO - 1, (2 * (j + 0.5)) / STUDIO - 1];
      const far = Math.hypot(x, y);
      if (far > 0.998) [x, y] = [(x / far) * 0.998, (y / far) * 0.998];
      at.set([...studioLight(x, y), 1], 4 * (j * STUDIO + i));
    }
  return { w: STUDIO, at: (studio = at) };
}

/**
 * How much of red, green and blue a material in the operator's colour, or its warning's, throws back: a picture's own
 * red, green and blue are taken by it. A dark one is made lighter, for it is to be read from the back of the hall.
 */
export function throwsBack(f: ShowFrame): [number, number, number] {
  const own = f.warn ?? f.color;
  if (own === null) return [1, 1, 1];
  const [r = 1, g = 1, b = 1] = [1, 3, 5].map((at) => parseInt(own.slice(at, at + 2), 16) / 255);
  const most = Math.max(r, g, b, 0.02);
  const up = Math.max(1, 0.85 / most);
  return [r * up, g * up, b * up];
}
/**
 * How far a light as bright as `v` in the picture (0 to 1) stays the lamp's own: a colour lies in the metal's shade and
 * its middle, and goes out of what shines.
 */
export const shines = (v: number): number => 0.1 + 0.66 * smooth(unit((v - 0.62) / 0.35));

/**
 * uCell: where the place of a digit begins, in the picture's pixels, and its height. uGlass: how far down the glass
 * begins that mirrors it, 0 for the metal itself, and how much it mirrors. uHas: whether the character there and the one
 * before it count (1 or 0), and how many drops do. uLess: how much of the two has run off. uRise: how far the character
 * has risen from the glass. uBall: a ball, or the line one spreads to: its middle, and how wide and high it is.
 */
export const METAL = `
uniform sampler2D uPicture0, uPicture1, uPicture2;
uniform vec3 uCell;
uniform vec2 uGlass, uLess, uSpin;
uniform vec3 uHas, uMetal, uGlow, uDrops[${String(DROPS)}];
uniform vec4 uBall, uSway, uRing;
uniform float uNeck, uLive, uRise;

// The four numbers of a form at a point, without a kink between the points it was worked out for.
vec4 formAt(sampler2D form, vec2 p) {
  vec2 at = p * ${FINE.toFixed(1)} + ${(ROOM_AT - 0.5).toFixed(1)}, i = floor(at), f = at - i, a = 1. - f;
  vec2 w0 = a * a * a / 6., w3 = f * f * f / 6., w1 = (4. - 6. * f * f + 3. * f * f * f) / 6., w2 = 1. - w0 - w1 - w3;
  vec2 low = w0 + w1, high = w2 + w3, size = vec2(textureSize(form, 0));
  vec2 from = (i - .5 + w1 / low) / size, to = (i + 1.5 + w3 / high) / size;
  return low.y * (low.x * texture(form, from) + high.x * texture(form, vec2(to.x, from.y)))
    + high.y * (low.x * texture(form, vec2(from.x, to.y)) + high.x * texture(form, to));
}

const float FOOT = ${String(FOOT)};
// How the square of the metal's height grows to the right and down, and that square.
vec3 metal(vec2 p) {
  vec3 only = vec3(0., 0., -1.), all = vec3(0.);
  float many = 0.;
  if (uHas.x > 0.) {
    only = formAt(uPicture1, vec2(p.x, FOOT - (FOOT - p.y) / uRise)).xyz - vec3(0., 0., uLess.x);
    only.y /= uRise;
    if (uHas.y + uHas.z + uBall.w <= 0.) return only;
    float w = exp(only.z / uNeck);
    all += w * only;
    many += w;
  }
  if (uHas.y > 0.) {
    vec3 was = formAt(uPicture2, p).xyz - vec3(0., 0., uLess.y);
    float w = exp(was.z / uNeck);
    all += w * was;
    many += w;
  }
  if (uHas.z > 0.)
    for (int i = 0; i < int(uHas.z); i++) {
      vec2 away = p - uDrops[i].xy;
      vec3 drop = vec3(-2. * away, uDrops[i].z - dot(away, away));
      float w = exp(drop.z / uNeck);
      all += w * drop;
      many += w;
    }
  if (uBall.w > 0.) {
    vec2 q = (p - uBall.xy) / uBall.zw;
    float far = max(length(q), 1e-4), grows = max(length(q / uBall.zw / far), 1e-3);
    // Round from its edge in, and never past its middle.
    float deep = min(uBall.w, 1. / grows), out1 = 1. - min((1. - far) / grows / deep, 1.), high = uBall.w * uBall.w;
    vec3 ball = vec3(-2. * high * out1 / deep * q / uBall.zw / far / grows, high * (1. - out1 * out1));
    if (many <= 0.) return ball;
    float w = exp(clamp(ball.z / uNeck, -60., 60.));
    all += w * ball;
    many += w;
  }
  return vec3(all.xy / max(many, 1e-20), uNeck * log(max(many, 1e-20)));
}

// What the surface leans by: it is never quite still, and rings run through it from its middle.
vec2 leans(vec2 p) {
  vec2 q = (p * uCell.z + uCell.xy) / uView.y * 2.4;
  vec2 sway = vec2(cos(4.1 * q.x + 2.3 * q.y + uSway.x) + .6 * cos(9.3 * q.y - 3.7 * q.x + uSway.y),
    cos(3.4 * q.y - 2.9 * q.x + uSway.z) + .6 * cos(8.1 * q.x + 5.2 * q.y + uSway.w));
  vec2 away = p - uRing.xy;
  float far = length(away), wave = (far - uRing.z) * 9.;
  return uLive * sway + uRing.w * sin(wave * 3.) * exp(-wave * wave) * away / max(far, .02);
}

void main() {
  bool under = uGlass.x > 0.;
  vec2 at = under ? vec2(vAt.x, 2. * uGlass.x - vAt.y) : vAt;
  float down = under ? (vAt.y - uGlass.x) / uCell.z : 0.;
  vec2 p = (at - uCell.xy) / uCell.z;
  vec3 u = metal(p);
  float inside = u.z / max(length(u.xy), .03) * uCell.z;
  float soft = 1. + down * uCell.z * .05;
  float solid = clamp(inside / soft + .5, 0., 1.);
  float seen = under ? uGlass.y * exp(-3.4 * down) * smoothstep(0., .012, down + .006) : 1.;
  // Its light on what is round it.
  float near = exp(min(inside, 0.) / (uCell.z * .05));
  vec3 lit = uGlow * near * near;
  color = vec4(lit * (1. - solid) * seen, 0.);
  if (solid <= 0.) return;
  float z = sqrt(max(u.z, 0.));
  vec3 n = normalize(vec3(-u.xy - 2. * z * leans(p), 2. * z + .004));
  // What it shows lies the same way round it wherever it stands, but for a little; the studio may turn round it.
  vec2 look = n.xy * .97 + (vAt / uView - .5) * vec2(.22, .1);
  look *= min(1., .985 / max(length(look), 1e-3));
  float up = sqrt(1. - dot(look, look));
  vec3 way = vec3(2. * up * look, 2. * up * up - 1.);
  way.xz = vec2(way.x * uSpin.x + way.z * uSpin.y, way.z * uSpin.x - way.x * uSpin.y);
  look = way.xy / sqrt(max(2. * (1. + way.z), 1e-6));
  vec3 light = texture(uPicture0, look * .5 + .5, down * 6.).rgb;
  light = pow(1. - exp(-1.55 * light), vec3(1. / 2.2));
  light *= mix(uMetal, vec3(1.), .1 + .66 * smoothstep(.62, .97, light.g));
  color = mix(color, vec4(light * seen, seen), solid);
}`;

/**
 * The black glass the metal stands on, which ends far behind it in a line of warm light, and what the lamps leave in it.
 * uFloor: how far down the metal stands (0 to 1), where the line is above that, and how warm it is. uLine: the metal
 * itself as a line at the end: its middle, half its length (in the picture's height), and how much light it gives.
 */
export const GLASS = `
uniform vec3 uFloor, uLine;
void main() {
  vec2 q = vec2(vAt.x / uView.x - .5, vAt.y / uView.y - uFloor.x);
  float y = q.y + uFloor.y, far = abs(y), px = 1. / uView.y;
  float wide = exp(-q.x * q.x * 11.);
  vec3 light = vec3(1., .8, .55) * uFloor.z * wide
    * (.62 * exp(-far * far / (px * px * 2.2 + 1.5e-6)) + .15 * exp(-far * 60.) + .075 * exp(-far * (y > 0. ? 13. : 8.)));
  if (y > 0.) {
    vec2 at = (vec2(q.x) - vec2(-.27, .31) * (1. + 1.1 * y)) / (.045 + .16 * y);
    vec2 streaks = exp(-at * at) * smoothstep(0., .06, y) * exp(-y * 4.2);
    light += vec3(.5, .56, .66) * streaks.x * .17 + vec3(.66, .52, .36) * streaks.y * .13;
  }
  if (uLine.z > 0.) {
    vec2 off = vec2(max(abs(vAt.x / uView.y - uLine.x) - .7 * uLine.y, 0.) * .4, q.y * (y > uFloor.y ? 1.6 : 1.));
    float beside = length(off);
    light += uLine.z * vec3(1., .72, .42) * (.2 * exp(-beside * 30.) + .07 * exp(-beside * 8.));
  }
  // A little of the room is seen over the line, and it is all gone at the picture's two sides.
  if (y < 0.) light += vec3(.056, .058, .066) * exp(y * 3.4) * exp(-q.x * q.x * 6.);
  float solid = .97 * smoothstep(0., .13, .5 - abs(q.x));
  float grain = fract(sin(dot(floor(vAt), vec2(12.9898, 78.233))) * 43758.5453) - .5;
  color = vec4(max(light * mix(.3, 1., solid) + grain / 255. * solid, 0.), solid);
}`;
