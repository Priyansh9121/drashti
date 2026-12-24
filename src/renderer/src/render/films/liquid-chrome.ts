import { easeIn, easeOut, mix, part, smooth, type Film, type FilmFrame } from './film';
import { shaderFilm } from './shader-film';

/*
 * Liquid chrome: a bead of mercury gathers, falls and spreads into a mirror-bright bar whose edge rocks and settles;
 * the words come up cut into it. Going, the bar draws together into one bead again, and that drops out of the picture.
 */

const GATHER = 250;
const HITS = 480;

/** A thing pushed and let settle: 0 at once, 1 at rest, past it and back `swings` times. */
const settle = (t: number, swings: number, damp: number) =>
  t <= 0 ? 0 : t >= 1 ? 1 : 1 - Math.exp(-damp * t) * Math.cos(swings * Math.PI * 2 * t) * (1 - t);

function shape(f: FilmFrame) {
  const [w, h] = [f.box.w / 2, f.box.h / 2];
  const { ms } = f;
  if (f.phase === 'rest') return { half: [w, h], at: [0, 0], rock: 0, wave: 0, beads: 0 };
  if (f.phase === 'in') {
    const grown = easeOut(part(ms, 0, GATHER), 2);
    const fall = easeIn(part(ms, GATHER * 0.72, HITS), 2.2);
    const spread = part(ms, HITS, 1220);
    const r = 34 * grown;
    const y = mix(h + 120, 0, fall);
    if (ms < HITS)
      return {
        half: [r * (1 - 0.24 * fall), r * (1 + 0.5 * fall)],
        at: [0, y],
        rock: 0.8 * (1 - fall),
        wave: 0,
        beads: 0,
      };
    // It lands flat and thin, runs out to both sides, then stands up to its height.
    return {
      half: [mix(30, w, settle(spread, 0.62, 5.2)), mix(38, h, settle(part(ms, HITS + 40, 1420), 1.2, 4.6))],
      at: [0, 0],
      rock: 5.5 * Math.exp(-3.2 * part(ms, HITS, 1700)) * (1 - smooth(part(ms, 1250, 1700))),
      wave: Math.exp(-3 * part(ms, HITS, 1650)) * (1 - smooth(part(ms, 1200, 1690))),
      beads: Math.sin(Math.PI * part(ms, HITS - 10, 1000)),
    };
  }
  const draw = easeIn(part(ms, 90, 420), 2.4);
  const fall = easeIn(part(ms, 380, f.outMs), 2);
  const left = 1 - smooth(part(ms, 560, f.outMs));
  return {
    half: [
      mix(w, 34, draw) * (1 - 0.3 * fall) * left,
      mix(h, 34, smooth(part(ms, 60, 420))) * (1 + 0.55 * fall) * left,
    ],
    at: [0, -(h + 150) * fall],
    rock: 5 * Math.sin(Math.PI * part(ms, 60, 480)),
    wave: 0.6 * Math.sin(Math.PI * part(ms, 0, 460)),
    beads: 0,
  };
}

const GLSL = `
uniform vec4 uShape;   // half sizes, middle
uniform vec4 uMoves;   // rocking of the edge, waves on the face, thrown beads, seconds
uniform vec2 uGlint;   // where across, how strong
uniform float uCut;    // how deep the words are cut

float near(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.0) / k;
  return min(a, b) - h * h * k * 0.25;
}
float body(vec2 p) {
  vec2 q = p - uShape.zw;
  float low = min(uShape.x, uShape.y);
  // The edge rocks as mercury does: long swells running round it.
  float swell = sin(q.x * 0.021 + uMoves.w * 9.0) * 0.6 + sin(q.x * 0.047 - uMoves.w * 13.0) * 0.4;
  float d = box(q, uShape.xy, min(low, mix(30.0, low, clamp(uMoves.x * 0.18, 0.0, 1.0)))) + swell * uMoves.x;
  if (uMoves.z > 0.001) {
    vec2 far = vec2(uShape.x + 26.0 * uMoves.z + 8.0, 9.0 * uMoves.z);
    vec2 s = vec2(abs(q.x), q.y);
    d = near(d, length(s - far) - 9.0 * uMoves.z, 20.0);
    d = near(d, length(s - far - vec2(30.0 * uMoves.z, 15.0 * uMoves.z)) - 5.0 * uMoves.z, 14.0);
  }
  return d;
}
// The room the metal mirrors: a pale ceiling, brighter upwards, with three tall soft lamps leaning in it, a dark floor.
vec3 room(vec3 r) {
  float up = r.y;
  vec3 ceiling = mix(vec3(0.40, 0.43, 0.49), vec3(0.90, 0.92, 0.95), smoothstep(0.0, 0.62, up));
  vec3 floor_ = mix(vec3(0.022, 0.026, 0.036), vec3(0.36, 0.33, 0.31), smoothstep(-0.10, -0.95, up));
  vec3 c = mix(floor_, ceiling, smoothstep(-0.030, 0.018, up));
  float at = r.x - up * 0.30;
  float lamps = smoothstep(0.085, 0.045, abs(at + 0.20)) + 0.75 * smoothstep(0.035, 0.012, abs(at + 0.055)) + 0.85 * smoothstep(0.12, 0.05, abs(at - 0.24));
  c += lamps * vec3(0.30, 0.30, 0.29) * smoothstep(0.03, 0.20, up);
  float high = smoothstep(0.52, 0.62, up) * smoothstep(0.92, 0.80, up);
  c += high * vec3(1.30, 1.27, 1.21) * smoothstep(0.95, 0.2, abs(r.x + 0.25));
  c += vec3(0.42, 0.45, 0.52) * smoothstep(0.62, 0.92, -r.x) * smoothstep(-0.5, 0.5, up);
  return c;
}
vec4 film(vec2 p) {
  float d = body(p);
  // What it throws on the picture behind: close and soft, down and to the right.
  float shade = 0.46 * smoothstep(26.0, -26.0, body(p + vec2(-6.0, 13.0)));
  vec4 c = vec4(0.0, 0.0, 0.0, shade * uOpacity);
  float cover = inside(d);
  if (cover <= 0.0) return c;
  vec2 e = vec2(1.2, 0.0);
  vec2 slope = vec2(body(p + e) - d, body(p + e.yx) - d) / 1.2;
  float round_ = min(24.0, min(uShape.x, uShape.y) * 0.95);
  float in_ = clamp(-d / round_, 0.0, 1.0);
  // A drop's edge: upright at the rim, level within.
  float tilt = 1.0 - in_;
  tilt = tilt * tilt * (1.35 - 0.35 * tilt);
  vec2 lean = slope * tilt * 1.02;
  // Rings run out from where it fell.
  float far = length((p - uShape.zw) * vec2(0.55, 1.0));
  lean += normalize(p - uShape.zw + 0.001) * sin(far * 0.075 - uMoves.w * 34.0) * 0.20 * uMoves.y * in_ * exp(-far * 0.0022);
  // A mirror is never quite flat.
  vec4 n1 = noise(p * vec2(0.00045, 0.0011));
  lean += (n1.xy - 0.5) * 0.09 * in_;
  vec3 n = normalize(vec3(lean, sqrt(max(1.0 - dot(lean, lean), 0.02))));
  // Bright where the words stand; the floor's dark line shows only under them.
  vec2 way = p / uHalf;
  float bow = way.x * way.x * way.x * way.x;
  vec3 eye = normalize(vec3(way.x * 0.34, (way.y + 0.80 - 0.10 * bow) * 0.24, -1.0));
  vec3 metal = room(reflect(eye, n)) * uGround;
  // One long breath of light over the resting metal.
  float glint = (p.x + p.y * 0.55 - uGlint.x) / 150.0;
  metal += uLight * uGlint.y * exp(-glint * glint) * 0.30;
  // Cut into it: the upper lip in shadow, the lower lip lit.
  float cut = words(p, 0.0);
  float lit = max(words(p + vec2(-0.9, 1.5), 0.8) - cut, 0.0);
  float dark = max(words(p + vec2(0.7, -1.2), 1.2) - cut, 0.0);
  metal = mix(metal, vec3(1.25), lit * 0.85 * uCut) * (1.0 - 0.45 * dark * uCut);
  // A dark, thin rim where it turns away.
  metal *= mix(0.35, 1.0, smoothstep(0.0, 2.4, -d));
  return over(c, vec4(metal, 1.0) * cover * uOpacity);
}
`;

const SETTLE = 5200;

export const liquidChrome: Film = {
  font: 'Montserrat',
  type: [
    [54, 700, -0.005],
    [29, 700, 0.01],
    [25, 700, 0.01],
  ],
  pad: [24, 56, 26, 56],
  bleed: [190, 70, 90, 70],
  colours: { ground: '#f2f4f7', ink: '#101318', light: '#ffffff' },
  settleMs: SETTLE,
  line: ({ ink }, line) => ({ color: line === 0 ? ink : `color-mix(in srgb, ${ink} 88%, #8a92a0)` }),
  words({ phase, ms }, line) {
    if (phase === 'rest') return { opacity: 1 };
    if (phase === 'in') {
      const t = part(ms, 960 + line * 110, 1420 + line * 110);
      return { opacity: smooth(part(t, 0, 0.7)), y: 20 * (1 - easeOut(t)) };
    }
    const t = part(ms, 0, 190);
    return { opacity: 1 - smooth(t), y: 9 * easeIn(t, 2) };
  },
  card: ({ ground }) => ({
    borderRadius: 'calc(var(--film) * 30)',
    background: `linear-gradient(180deg, #ffffff 0%, ${ground} 16%, color-mix(in srgb, ${ground} 82%, #6b7480) 74%, color-mix(in srgb, ${ground} 55%, #1c2027) 92%, ${ground} 100%)`,
    boxShadow: '0 calc(var(--film) * 12) calc(var(--film) * 26) rgba(0, 0, 0, 0.42)',
  }),
  make: shaderFilm(GLSL, (f) => {
    const { half, at, rock, wave, beads } = shape(f);
    const seconds = (f.phase === 'in' ? f.ms : f.phase === 'rest' ? f.inMs : f.inMs + f.ms) / 1000;
    const breath = f.phase === 'rest' ? part(f.ms, 500, SETTLE) : f.phase === 'in' ? 0 : 1;
    return {
      uShape: [half[0] ?? 0, half[1] ?? 0, at[0] ?? 0, at[1] ?? 0],
      uMoves: [rock, wave, beads, seconds],
      uGlint: [mix(-f.box.w * 0.75, f.box.w * 0.75, smooth(breath)), Math.sin(Math.PI * breath)],
      uCut:
        f.phase === 'rest' ? 1 : f.phase === 'in' ? smooth(part(f.ms, 1300, 1680)) : 1 - part(f.ms, 0, 100),
    };
  }),
};
