import {
  blend,
  easeIn,
  easeInOut,
  easeOut,
  mix,
  part,
  smooth,
  type Film,
  type FilmColours,
  type FilmFrame,
} from './film';
import { shaderFilm } from './shader-film';

/*
 * Light drawing: one line of light, a pen's stroke in the dark, writes a lotus and runs on round the frame without
 * lifting; behind it the plate clears out of smoke. Going, the line is taken up from where it began, the smoke closes.
 */

const LEAD = 140;
/** The lotus's petals from the left: where each ends, how wide it is. They all start from one point. */
const PETALS = [
  [-57, -13, 15],
  [-38, 22, 17],
  [0, 41, 17],
  [38, 22, 17],
  [57, -13, 15],
] as const;
const ROOT = -31;
/** Its ring round a logo. */
const RING = 45;
/** Where the stroke meets the frame's lower edge, from the lotus's middle. */
const JOIN = -34;
/** Short straight pieces of each curve. */
const EACH = 7;
const STEM = 14;
const POINTS = PETALS.length * 2 * EACH + STEM + 1;

type Point = readonly [number, number];
/**
 * The stroke on a plate half as high as `h`: points, and how far along it each of them is. Round a logo it writes a
 * ring instead of the lotus.
 */
function stroke(h: number, logo: boolean) {
  const curves: (readonly [Point, Point, Point, Point])[] = [];
  const root: Point = [0, logo ? -RING : ROOT];
  const round = PETALS.length * 2;
  const arc = (i: number): readonly [Point, Point, Point, Point] => {
    const [a, b] = [(i / round) * Math.PI * 2, ((i + 1) / round) * Math.PI * 2];
    const pull = (4 / 3) * Math.tan((b - a) / 4) * RING;
    const on = (angle: number, off: number): Point => [
      -Math.sin(angle) * RING - Math.cos(angle) * off,
      -Math.cos(angle) * RING + Math.sin(angle) * off,
    ];
    return [on(a, 0), on(a, pull), on(b, -pull), on(b, 0)];
  };
  if (logo) for (let i = 0; i < round; i++) curves.push(arc(i));
  else
    for (const [x, y, wide] of PETALS) {
      const tip: Point = [x, y];
      const [dx, dy] = [x, y - ROOT];
      const long = Math.hypot(dx, dy);
      const [sx, sy] = [(-dy / long) * wide, (dx / long) * wide];
      const on = (t: number, side: number): Point => [dx * t + sx * side, ROOT + dy * t + sy * side];
      curves.push([root, on(0.3, 1.25), on(0.78, 0.8), tip], [tip, on(0.78, -0.8), on(0.3, -1.25), root]);
    }
  curves.push(
    logo ? [root, [-16, -RING], [-14, -h], [JOIN, -h]] : [root, [-4, ROOT - 14], [-6, -h], [JOIN, -h]],
  );
  const points = [root[0], root[1], 0, 0];
  let length = 0;
  let last: Point = root;
  for (const [i, [a, b, c, d]] of curves.entries()) {
    const pieces = i === curves.length - 1 ? STEM : EACH;
    for (let n = 1; n <= pieces; n++) {
      const t = n / pieces;
      const at = (axis: 0 | 1) =>
        (1 - t) ** 3 * a[axis] +
        3 * (1 - t) ** 2 * t * b[axis] +
        3 * (1 - t) * t * t * c[axis] +
        t ** 3 * d[axis];
      const p: Point = [at(0), at(1)];
      length += Math.hypot(p[0] - last[0], p[1] - last[1]);
      points.push(p[0], p[1], length, 0);
      last = p;
    }
  }
  return { points, length };
}

/** The lotus as a picture for the plain card, in the light's own colour. */
function lotus(light: string): string {
  const { points } = stroke(60, false);
  const at = points.slice(0, (points.length / 4 - STEM) * 4);
  const path = at
    .map((v, i) => (i % 4 === 0 ? (v + 70).toFixed(1) : i % 4 === 1 ? (62 - v).toFixed(1) : ''))
    .join(' ');
  const drawn = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 140 124"><path d="M${path}" fill="none" stroke="${light}" stroke-width="2.4" stroke-linejoin="round"/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(drawn)}")`;
}

function moment(f: FilmFrame) {
  const { ms, phase } = f;
  if (phase === 'rest') return { from: 0, to: 1.02, head: 0, clear: 1, warm: 0.14 };
  if (phase === 'in') {
    const to = easeInOut(part(ms, 0, 1240)) * 0.55 + easeOut(part(ms, 0, 1240), 1.6) * 0.45;
    return {
      from: 0,
      to: to * 1.02,
      head: smooth(part(ms, 0, 90)) * (1 - smooth(part(ms, 1180, 1400))),
      clear: smooth(part(ms, 300, 1500)),
      warm: mix(1, 0.14, smooth(part(ms, 1100, f.inMs))),
    };
  }
  return {
    from: easeInOut(part(ms, 90, f.outMs)) * 1.04,
    to: 1.04,
    head: smooth(part(ms, 60, 180)) * (1 - smooth(part(ms, f.outMs - 110, f.outMs))),
    clear: 1 - smooth(part(ms, 60, 560)),
    warm: smooth(part(ms, 40, 200)) * 0.86 + 0.14,
  };
}

const GLSL = `
const int STEPS = ${String(POINTS - 1)};
uniform vec4 uPath[STEPS + 1];
uniform vec4 uLine;    // where the light has been taken up to, written to, the glowing head, how warm it still is
uniform float uDeep;   // the shadow under the words
uniform vec4 uPlate;   // smoke cleared, the flourish's middle x, its length, seconds
const float R = 14.0;

/** Along the frame from where the stroke meets it, left, up and round: x how far along, y how far off. */
vec2 frame_(vec2 p, vec2 h) {
  float d = abs(box(p, h, R));
  vec2 a = vec2(p.x + h.x, p.y + h.y);
  float w = 2.0 * h.x, t = 2.0 * h.y;
  float low = -p.y - h.y, high = p.y - h.y, right = p.x - h.x, left = -p.x - h.x;
  float most = max(max(low, high), max(right, left));
  float s = most == low ? a.x : most == right ? w + a.y : most == high ? w + t + (w - a.x) : 2.0 * w + t + (t - a.y);
  return vec2(mod(uPlate.y + ${JOIN.toFixed(1)} + h.x - clamp(s, 0.0, 2.0 * (w + t)), 2.0 * (w + t)), d);
}
// A stroke of light at a distance: a fine core and the air round it.
float glow(float d, float hot) {
  float core = d * fine(2.4);
  return exp(-core * core / 1.1) * 1.25 + (0.55 / (1.0 + d * d * 0.16) + 0.16 * exp(-d / 17.0)) * hot;
}

vec4 film(vec2 p) {
  vec2 h = uHalf;
  float whole = uPlate.z + 4.0 * (h.x + h.y);
  float begun = uLine.x * whole, written = uLine.y * whole;
  vec4 c = vec4(0.0);

  // The plate behind: ink-dark, clearing out of smoke from where the pen has been.
  float d = box(p, h, R);
  // Smoke curls: it is carried aside by itself.
  vec2 curl = (noise(p * 0.00055 + vec2(uPlate.w * 0.035, 0.2)).xz - 0.5) * 0.16;
  float smoke = noise(p * vec2(0.00060, 0.00095) + curl + vec2(uPlate.w * 0.05, -uPlate.w * 0.03)).x * 0.72;
  smoke += noise(p * 0.0016 + curl * 1.7 - vec2(uPlate.w * 0.07, 0.0)).z * 0.28;
  float across = (p.x + h.x) / (2.0 * h.x);
  float there = smoothstep(0.0, 0.62, uPlate.x * 2.0 - across * 0.60 - smoke * 0.76);
  float shade = 0.40 * smoothstep(30.0, -26.0, box(p + vec2(-5.0, 13.0), h, 24.0)) * there;
  c = vec4(0.0, 0.0, 0.0, shade);
  float cover = inside(d);
  if (cover > 0.0) {
    vec3 ink = uGround * (0.80 + 0.5 * smoothstep(-h.y, h.y, p.y));
    ink += uLight * 0.030 * exp(-length((p - vec2(uPlate.y, 0.0)) * vec2(1.0, 1.4)) / 170.0);
    // Smoke still in the room is lit by the line.
    float edge = there * (1.0 - there) * 4.0;
    ink += uLight * edge * (0.05 + 0.16 * smoke) * uLine.w;
    ink *= 1.0 - 0.5 * uDeep * words(p + vec2(-1.4, 2.2), 2.2);
    c = over(c, vec4(ink, 1.0) * cover * there * uOpacity);
  }

  // The line itself: the flourish first, then the frame, one stroke.
  float best = 1e5, along = 0.0;
  vec2 q = p - vec2(uPlate.y, 0.0);
  if (abs(q.x) < 150.0) {
    for (int i = 0; i < STEPS; i++) {
      vec2 a = uPath[i].xy, b = uPath[i + 1].xy - a;
      float t = clamp(dot(q - a, b) / dot(b, b), 0.0, 1.0);
      float s = mix(uPath[i].z, uPath[i + 1].z, t);
      // Only what is written now: past the pen there is nothing to be near.
      if (s > written || s < begun) t = clamp((clamp(s, begun, written) - uPath[i].z) / max(uPath[i + 1].z - uPath[i].z, 0.01), 0.0, 1.0);
      if (uPath[i].z > written || uPath[i + 1].z < begun) continue;
      float e = length(q - a - b * t);
      if (e < best) { best = e; along = uPath[i].z; }
    }
  }
  // A pen's line: thick where it turns down, fine at both ends.
  float swell = 0.55 + 0.75 * sin(3.14159 * clamp(along / uPlate.z, 0.0, 1.0));
  float hot = uLine.w;
  float light = best < 1e4 ? glow(best / swell, 0.25 + 0.75 * hot) : 0.0;
  vec2 f = frame_(p, h);
  float s = uPlate.z + f.x;
  float off = length(vec2(max(0.0, max(s - written, begun - s)), f.y));
  // Dimmer the longer ago it was written.
  float age = mix(0.55, 1.0, exp(-max(written - s, 0.0) / 420.0)), much = 0.25 + 0.75 * hot;
  light = max(light, glow(off / 0.86, much) * mix(0.62, age, hot));
  // Where it closes, its beginning and its end lie side by side, each as round as a pen leaves it.
  float close_ = length(p - vec2(uPlate.y + ${JOIN.toFixed(1)}, -h.y));
  if (begun < whole && written >= whole) { light = max(light, glow(close_ / 0.86, much) * mix(0.62, 1.0, hot)); off = min(off, close_); }
  if (begun <= uPlate.z && written > uPlate.z) {
    age = mix(0.55, 1.0, exp((uPlate.z - written) / 420.0));
    light = max(light, glow(close_ / 0.86, much) * mix(0.62, age, hot));
    off = min(off, close_);
  }
  // Written on a bright picture, it is held by a breath of shade.
  float held = min(best, off);
  c = over(c, vec4(uGround * 0.3, 1.0) * 0.42 * exp(-held * held / 130.0) * (1.0 - 0.8 * there));
  vec3 lit = uLight * light * mix(0.72, 1.35, hot) + vec3(1.0) * light * light * 0.22 * hot;
  c = over(c, vec4(lit, clamp(max(lit.r, lit.g), 0.0, 1.0)));

  // The head: a true light, brighter than anything near it.
  if (uLine.z > 0.001) {
    float at = uLine.x > 0.0 ? begun : written;
    vec2 head;
    if (at < uPlate.z) {
      head = uPath[0].xy;
      for (int i = 0; i < STEPS; i++)
        if (uPath[i].z <= at) head = mix(uPath[i].xy, uPath[i + 1].xy, clamp((at - uPath[i].z) / max(uPath[i + 1].z - uPath[i].z, 0.01), 0.0, 1.0));
      head.x += uPlate.y;
    } else {
      float g = mod(uPlate.y + ${JOIN.toFixed(1)} + h.x - (at - uPlate.z), 4.0 * (h.x + h.y)), w = 2.0 * h.x, t = 2.0 * h.y;
      head = g < w ? vec2(g - h.x, -h.y) : g < w + t ? vec2(h.x, g - w - h.y) : g < 2.0 * w + t ? vec2(h.x - (g - w - t), h.y) : vec2(-h.x, h.y - (g - 2.0 * w - t));
      vec2 corner = abs(head) - h + R;
      if (corner.x > 0.0 && corner.y > 0.0) head = sign(head) * (h - R + normalize(corner) * R);
    }
    float r2 = dot(p - head, p - head);
    float burn = exp(-r2 / 11.0) * 3.0 + 9.0 / (11.0 + r2) + 0.24 * exp(-sqrt(r2) / 26.0) + 0.05 * exp(-sqrt(r2) / 80.0);
    vec3 flame = mix(uLight, vec3(1.0), clamp(burn * 0.5, 0.0, 0.9)) * burn * uLine.z;
    c = over(c, vec4(flame, clamp(max(flame.r, flame.g), 0.0, 1.0)));
  }
  return c;
}
`;

const inks = ({ ink, light }: FilmColours) => [ink, blend(ink, light, 0.5)];

export const lightDrawing: Film = {
  font: 'Libre Baskerville',
  type: [
    [48, 400, 0.005],
    [26, 400, 0.02],
    [23, 400, 0.02],
  ],
  pad: [30, 62, 32, 14],
  lead: LEAD,
  bleed: [84, 64, 84, 64],
  colours: { ground: '#0d0f16', ink: '#fdf6e8', light: '#f3d49a' },
  line: (colours, line) => ({ color: inks(colours)[line] ?? inks(colours).at(-1) }),
  words({ phase, ms, inMs }, line) {
    if (phase === 'rest') return { opacity: 1 };
    if (phase === 'in') {
      const t = easeInOut(part(ms, 560 + line * 130, Math.min(inMs - 20, 1320 + line * 130)));
      return { opacity: smooth(part(t, 0, 0.5)), to: t };
    }
    const t = easeIn(part(ms, 40 + line * 30, 430 + line * 30), 1.6);
    return { opacity: 1 - smooth(part(t, 0.6, 1)), from: t };
  },
  card: ({ ground, light }, logo) => ({
    borderRadius: 'calc(var(--film) * 14)',
    background: `${logo ? '' : `${lotus(light)} calc(var(--film) * ${String(LEAD / 2 - 68)}) 50% / calc(var(--film) * 140) no-repeat, `}radial-gradient(circle at calc(var(--film) * 72) 50%, color-mix(in srgb, ${light} 12%, ${ground}), ${ground} calc(var(--film) * 220))`,
    boxShadow: `inset 0 0 0 max(1px, calc(var(--film) * 1.4)) ${light}, 0 calc(var(--film) * 12) calc(var(--film) * 28) rgba(0, 0, 0, 0.42)`,
  }),
  make: shaderFilm(
    GLSL,
    (f) => {
      const m = moment(f);
      const { points, length } = stroke(f.box.h / 2, f.logo);
      return {
        uPath: points,
        uLine: [m.from, m.to, m.head, m.warm],
        uDeep:
          f.phase === 'rest' ? 1 : f.phase === 'in' ? smooth(part(f.ms, 1100, 1650)) : 1 - part(f.ms, 0, 150),
        uPlate: [
          m.clear,
          -f.box.w / 2 + 14 + LEAD / 2,
          length,
          (f.phase === 'in' ? f.ms : f.phase === 'rest' ? f.inMs : f.inMs + f.ms) / 1000,
        ],
      };
    },
    inks,
  ),
};
