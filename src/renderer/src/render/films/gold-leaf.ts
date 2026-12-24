import { easeIn, easeOut, mix, part, smooth, type Film, type FilmFrame } from './film';
import { shaderFilm } from './shader-film';

/*
 * Gold leaf: thin sheets of gold drift in turning, lay themselves down one over the other with torn edges and fine
 * wrinkles, and a breath smooths them; the words are what the gold leaves bare. Going, the leaf lifts in flakes.
 */

const SHEETS = 6;
const SETTLE = 5400;
/** Each sheet's own chances: where it drifts from, how it turns, how it is torn. The same on every screen. */
const FATE = [
  [-0.42, 0.9, 0.31],
  [0.35, -0.7, 0.72],
  [-0.18, -0.55, 0.15],
  [0.52, 0.8, 0.93],
  [-0.6, 0.62, 0.48],
  [0.22, -0.95, 0.6],
] as const;
/** The order they land in, left to right but for two. */
const ORDER = [0, 2, 1, 4, 3, 5] as const;

/** A sheet's place and turn in the air: middle, half size, two foreshortenings, a turn, how far it has landed. */
function sheets(f: FilmFrame) {
  const [w, h] = [f.box.w / 2, f.box.h / 2];
  const each = (w * 2) / SHEETS;
  const place: number[] = [];
  const pose: number[] = [];
  for (let n = 0; n < SHEETS; n++) {
    const [drift = 0, twist = 0, torn = 0] = FATE[n] ?? [];
    const from = 30 + (ORDER[n] ?? n) * 105;
    const fly = f.phase === 'in' ? part(f.ms, from, from + 760) : 1;
    const down = easeOut(fly, 2.4);
    const air = 1 - down;
    const x = -w + each * (n + 0.5) + air * (drift * 210 - 40) + Math.sin(fly * 5.4 + torn * 6) * 26 * air;
    const y = air * (165 + 60 * torn) + Math.sin(fly * 7 + torn * 9) * 12 * air;
    place.push(x, y, each * 0.5 + 21 + 8 * torn, h + 7);
    // Turning over as it falls: narrow, wide, and flat when it lands.
    pose.push(
      Math.cos(air * (2.5 + twist * 0.7)) * mix(1, 0.92, air),
      Math.cos(air * 1.25 * Math.sign(twist)),
      air * twist * 0.85,
      f.phase === 'in' ? smooth(part(fly, 0, 0.16)) : 1,
    );
  }
  return { place, pose };
}

const GLSL = `
uniform vec4 uPlace[${String(SHEETS)}];
uniform vec4 uPose[${String(SHEETS)}];
uniform vec2 uBare;    // from where to where of its length the words are laid bare
uniform vec4 uAir;     // how much of it lies, where the breath is, lifted (0 to 1), where the light stands

vec2 turned(vec2 p, float a) { float s = sin(a), c = cos(a); return vec2(c * p.x + s * p.y, c * p.y - s * p.x); }
// A torn edge: long tears and small ones.
float torn(vec2 p, float seed) {
  return (noise(p * 0.0050 + seed).x - 0.5) * 15.0 + (noise(p * 0.021 + seed * 3.1).y - 0.5) * 6.0;
}
// Broad noise without grain: a small copy of it, joined smoothly.
vec4 soft(vec2 p) {
  p = p * 64.0 + 0.5;
  vec2 i = floor(p), f = p - i;
  return textureLod(uNoise, (i + f * f * f * (f * (f * 6.0 - 15.0) + 10.0) - 0.5) / 64.0, 2.0);
}
// How high it stands: long folds, sharp along their backs, and shallow waves between them.
float folds(vec2 p, float seed) {
  vec2 bent = p + (soft(p * 0.0016 + seed).zw - 0.5) * 46.0;
  float a = 1.0 - abs(soft(bent * vec2(0.0030, 0.0016) + seed).x - 0.5) * 2.0;
  float b = 1.0 - abs(soft(bent.yx * vec2(0.0036, 0.0022) + seed * 1.7).y - 0.5) * 2.0;
  return a * a * a * a * 5.0 + b * b * b * b * b * b * 3.4 + soft(p * 0.0046 + seed).x * 5.0;
}
vec3 gold(vec2 p, vec3 n, float bright) {
  // What it mirrors: tall warm lamps standing aslant along it, a deep brown room between them.
  vec3 r = reflect(normalize(vec3(p.x * 0.00062, p.y * 0.0016 - 0.05, -1.0)), n);
  float at = r.x * 0.9 - r.y * 0.55;
  float lamps = smoothstep(0.34, 0.0, abs(at + 0.20)) + 0.8 * smoothstep(0.26, 0.0, abs(at - 0.36)) + smoothstep(0.35, 0.9, r.y) * 0.9;
  float away = smoothstep(0.10, 0.75, abs(at - 0.09) * 0.4 + max(-r.y, 0.0));
  vec3 c = uGround * (0.74 + 0.46 * lamps - 0.36 * away) * bright;
  // Gold deepens to red where it is dim and pales where it is lit.
  c *= mix(vec3(1.0, 0.86, 0.62), vec3(1.0), smoothstep(0.35, 0.95, lamps + 0.55 - away));
  return c + uLight * pow(clamp(lamps, 0.0, 1.0), 4.0) * 0.26;
}
vec4 film(vec2 p) {
  vec4 c = vec4(0.0);
  float across_ = (p.x + uHalf.x) / (2.0 * uHalf.x);
  // Lifting: the leaf breaks into flakes, each going up and away in its own time, from the left.
  float gone = 0.0;
  vec2 at = p;
  float thin = 1.0;
  if (uAir.z > 0.0) {
    for (int k = 0; k < 2; k++) {
      vec2 cell = floor(at / 30.0 + noise(at * 0.006).xy * 1.7);
      vec4 fate = noise(cell * 0.137 + 0.21);
      float across = clamp((cell.x * 30.0 + uHalf.x) / (2.0 * uHalf.x), 0.0, 1.0);
      gone = clamp((uAir.z * 1.75 - across * 0.45 - fate.x * 0.55) / 0.55, 0.0, 1.0);
      if (k == 0) at = p - vec2(34.0 * (fate.y - 0.25), 105.0 + 70.0 * fate.z) * gone * gone;
    }
    vec2 tile = at / 30.0 + noise(at * 0.006).xy * 1.7;
    vec2 mid = abs(fract(tile) - 0.5) + (noise(at * 0.013).zw - 0.5) * 0.16 * step(0.001, gone);
    thin = smoothstep(0.5, 0.42, max(mid.x, mid.y) + gone * 0.62 - 0.02 * step(gone, 0.001));
    if (gone <= 0.001) thin = 1.0;
  }
  for (int i = 0; i < ${String(SHEETS)}; i++) {
    float seed = float(i) * 0.173 + 0.07;
    vec4 place = uPlace[i], pose = uPose[i];
    vec2 flat_ = vec2(abs(pose.x) < 0.05 ? 0.05 : pose.x, max(pose.y, 0.12));
    vec2 q = turned(at - place.xy, pose.z) / flat_;
    vec2 far = abs(q) - place.zw;
    if (max(far.x, far.y) > 22.0) continue;
    float d = box(q, place.zw, 5.0) + torn(q + place.xy, seed);
    float air = clamp(length(place.xy - vec2(place.x, 0.0)) / 120.0, 0.0, 1.0);
    // The shadow it drops on what lies under it, wider the higher it flies.
    float under = smoothstep(9.0 + 26.0 * air, -9.0, box(q - vec2(5.0, -7.0) * (1.0 + 2.0 * air), place.zw, 5.0) + torn(q + place.xy, seed));
    c.rgb *= 1.0 - 0.36 * under * pose.w * (1.0 - gone);
    float cover = inside(d * min(abs(flat_.x), flat_.y)) * pose.w;
    if (cover <= 0.0) continue;
    // Smoothed where the breath has passed, but never quite.
    float deep = mix(0.12, 1.0, max(air, smoothstep(-0.12, 0.10, (q.x + place.x + uHalf.x) / (2.0 * uHalf.x) - uAir.y)));
    vec2 s = q + place.xy;
    float f0 = folds(s, seed);
    vec2 slope = vec2(folds(s + vec2(1.2, 0.0), seed) - f0, folds(s + vec2(0.0, 1.2), seed) - f0) / 1.2;
    vec2 lean = -slope * mix(0.30, 1.5, deep) + vec2(pose.z * 0.5 + (1.0 - abs(pose.x)) * 0.8 * sign(pose.x), (1.0 - pose.y) * 0.7);
    lean += 0.16 * smoothstep(7.0, 0.0, -d) * normalize(q / place.zw + 0.001);
    vec3 n = normalize(vec3(lean + vec2(-0.06, 0.10), 1.0));
    float side = pose.x < 0.0 ? 0.72 : 1.0;
    vec3 leaf = gold(p, n, side * mix(0.93, 1.07, noise(vec2(seed, seed * 2.0)).z));
    // Where two lie over each other the gold is a little deeper; its torn edge catches the light.
    leaf += uLight * smoothstep(1.6, 0.3, abs(d + 0.9)) * mix(0.14, 0.34, deep);
    c = over(c, vec4(leaf, 1.0) * cover);
  }
  c *= thin * (1.0 - smoothstep(0.62, 1.0, gone));
  // A slow light over the finished gold.
  float g = (p.x + p.y * 0.6 - uAir.w) / 120.0;
  c.rgb += uLight * 0.16 * exp(-g * g) * c.a;
  // Bare where the words are: they are pressed in, their lower edge lit.
  float shows = smoothstep(uBare.x, uBare.x + 0.12, across_) * smoothstep(uBare.y + 0.12, uBare.y, across_);
  float cut = words(p, 0.0);
  float lip = max(words(p + vec2(-0.8, 1.3), 0.7) - cut, 0.0);
  float dark = max(words(p + vec2(0.6, -1.1), 1.1) - cut, 0.0);
  c.rgb += uLight * lip * 0.50 * c.a * shows;
  c.rgb *= 1.0 - 0.42 * dark * shows;
  // What the whole sheet throws on the picture behind it, once it lies.
  float shade = 0.36 * smoothstep(24.0, -22.0, box(p + vec2(-5.0, 12.0), uHalf, 20.0)) * uAir.x;
  shade *= smoothstep(1.0, 0.5, uAir.z * 2.4 - across_ * 0.9);
  return over(vec4(0.0, 0.0, 0.0, shade * uOpacity), c * uOpacity);
}
`;

export const goldLeaf: Film = {
  font: 'Noto Serif',
  type: [
    [54, 700, 0],
    [28, 700, 0.01],
    [25, 700, 0.01],
  ],
  pad: [26, 58, 28, 58],
  bleed: [200, 90, 60, 90],
  colours: { ground: '#e2b54e', ink: '#2a1206', light: '#fff1c4' },
  settleMs: SETTLE,
  line: ({ ink }) => ({ color: ink }),
  words({ phase, ms }, line) {
    if (phase === 'rest') return { opacity: 1 };
    if (phase === 'in') {
      // Bare as each sheet lies down, left to right.
      const t = part(ms, 640 + line * 70, 1400 + line * 70);
      return { opacity: smooth(part(t, 0, 0.35)), to: smooth(t) };
    }
    const t = easeIn(part(ms, 0, 360), 1.3);
    return { opacity: 1 - smooth(part(t, 0.4, 1)), from: t };
  },
  card: ({ ground, light }) => ({
    borderRadius: 'calc(var(--film) * 5)',
    background: `linear-gradient(105deg, ${ground} 0%, color-mix(in srgb, ${light} 55%, ${ground}) 22%, ${ground} 40%, color-mix(in srgb, ${light} 30%, ${ground}) 66%, ${ground} 82%, color-mix(in srgb, ${light} 45%, ${ground}) 100%)`,
    boxShadow: `inset 0 1px 0 ${light}, 0 calc(var(--film) * 8) calc(var(--film) * 20) rgba(0, 0, 0, 0.4)`,
  }),
  make: shaderFilm(GLSL, (f) => {
    const { place, pose } = sheets(f);
    const breath = f.phase === 'rest' ? part(f.ms, 500, SETTLE) : 0;
    const reach = f.box.w * 0.8;
    const bare = f.phase === 'in' ? smooth(part(f.ms, 640, 1400)) : 1;
    const gone = f.phase === 'out' ? easeIn(part(f.ms, 0, 360), 1.3) : 0;
    return {
      uPlace: place,
      uPose: pose,
      uBare: [mix(-0.2, 1.12, gone), mix(-0.12, 1.12, bare)],
      uAir: [
        f.phase === 'in'
          ? smooth(part(f.ms, 500, 1300))
          : f.phase === 'out'
            ? 1 - smooth(part(f.ms, 60, 480))
            : 1,
        f.phase === 'in' ? mix(-0.2, 1.3, smooth(part(f.ms, 980, f.inMs))) : 1.3,
        f.phase === 'out' ? part(f.ms, 0, f.outMs) : 0,
        breath > 0 && breath < 1 ? mix(-reach, reach, smooth(breath)) : 1e5,
      ],
    };
  }),
};
