import { easeIn, easeOut, mix, part, smooth, type Film, type FilmColours, type FilmFrame } from './film';
import { shaderFilm } from './shader-film';

/*
 * Gold leaf: thin sheets of gold drift in turning, lay themselves down one over the other with torn edges and fine
 * wrinkles, and a breath smooths them; the words are what the gold leaves bare. Going, the leaf lifts in flakes.
 */

const SHEETS = 6;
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
uniform vec3 uAir;     // how much of it lies, where the breath is, lifted (0 to 1)

vec2 turned(vec2 p, float a) { float s = sin(a), c = cos(a); return vec2(c * p.x + s * p.y, c * p.y - s * p.x); }
// A torn edge: long tears and small ones.
float torn(vec2 p, float seed) {
  return (noise(p * 0.0042 + seed).x - 0.5) * 14.0 + (noise(p * 0.012 + seed * 3.1).y - 0.5) * 4.0;
}
// A broad, even noise round 0 and its slope, reckoned here: the chip's own joining has steps that show in a mirror.
vec2 chance(ivec2 i) { return (texelFetch(uNoise, (i * 7) & 255, 0).xy - 0.5) * 4.0; }
// Two numbers of a flake's own, 0 to 1, with nothing alike in its neighbours.
vec2 own(ivec2 i) {
  uvec2 v = uvec2(i + 4096) * uvec2(1664525u, 1013904223u) + uvec2(uint(i.y + 4096), uint(i.x + 4096)) * 2654435769u;
  v ^= v >> 15u; v *= 2246822519u; v ^= v.yx >> 13u;
  return vec2(v & 65535u) / 65535.0;
}
vec3 broad(vec2 p) {
  ivec2 i = ivec2(floor(p));
  vec2 f = p - floor(p);
  vec2 s = f * f * f * (f * (f * 6.0 - 15.0) + 10.0), ds = 30.0 * f * f * (f * (f - 2.0) + 1.0);
  vec2 a = chance(i), b = chance(i + ivec2(1, 0)), c = chance(i + ivec2(0, 1)), d = chance(i + 1);
  float va = dot(a, f), vb = dot(b, f - vec2(1.0, 0.0)), vc = dot(c, f - vec2(0.0, 1.0)), vd = dot(d, f - 1.0);
  float k = va - vb - vc + vd;
  return vec3(va + s.x * (vb - va) + s.y * (vc - va) + s.x * s.y * k,
              a + s.x * (b - a) + s.y * (c - a) + s.x * s.y * (a - b - c + d) + ds * (s.yx * k + vec2(vb, vc) - va));
}
// A fold where a noise passes 0: sharp on its back. Its slope.
vec2 fold(vec3 n, float thin) { return -2.0 * thin * n.x * exp(-n.x * n.x * thin) * n.yz; }
/** How the leaf leans: long folds two ways, here deep and there none, and shallow waves between them. */
vec2 leans(vec2 p, float seed) {
  vec3 warp = broad(p * 0.011 + seed * 90.0);
  vec2 bent = p + warp.yz * 16.0;
  vec2 one = vec2(0.0125, 0.0060), two = vec2(0.0070, 0.0145);
  float some = smoothstep(-0.25, 0.35, warp.x);
  vec2 lean = fold(broad(bent * one + seed * 131.0), 260.0) * one * mix(0.5, 2.6, some);
  lean += fold(broad(bent * two + seed * 57.0 + 9.0), 340.0) * two * mix(2.2, 0.4, some);
  return lean + warp.yz * 0.011 * 5.0 + broad(p * 0.034 + seed * 23.0).yz * 0.034 * 1.1;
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
  // Lifting: the leaf comes apart into flakes, each growing smaller in its own time, from the left, while the air
  // carries them all up and away.
  float gone = 0.0, thin = 1.0;
  vec2 at = p, tips = vec2(0.0);
  if (uAir.z > 0.0) {
    for (int k = 0; k < 2; k++) {
      float g = max(uAir.z * 1.5 - clamp((at.x + uHalf.x) / (2.0 * uHalf.x), 0.0, 1.0) * 0.55, 0.0);
      at = p - (vec2(52.0, 118.0) + (noise(p * 0.0019).xy - 0.5) * vec2(300.0, 210.0)) * g * g;
    }
    vec2 q = (at + (noise(at * 0.011).xy - 0.5) * 12.0) / 31.0, mine = vec2(0.0);
    ivec2 base = ivec2(floor(q)), of = base;
    float best = 1e5, rim = 1e5;
    for (int k = 0; k < 9; k++) {
      ivec2 i = base + ivec2(k % 3 - 1, k / 3 - 1);
      vec2 to = vec2(i) + 0.03 + 0.94 * own(i) - q;
      if (dot(to, to) < best) { best = dot(to, to); mine = to; of = i; }
    }
    for (int k = 0; k < 25; k++) {
      ivec2 i = of + ivec2(k % 5 - 2, k / 5 - 2);
      vec2 to = vec2(i) + 0.03 + 0.94 * own(i) - q;
      if (i != of) rim = min(rim, dot(0.5 * (to + mine), normalize(to - mine)));
    }
    vec2 fate = own(of + 977);
    gone = clamp((uAir.z * 1.75 - clamp((float(of.x) + 0.5) * 31.0 / (2.0 * uHalf.x) + 0.5, 0.0, 1.0) * 0.55 - fate.x * 0.45) / 0.55, 0.0, 1.0);
    if (gone > 0.0) thin = clamp((rim - gone * 0.62) * 31.0 * uPixels + 0.5, 0.0, 1.0);
    tips = (fate - 0.5) * gone * vec2(2.6, 3.4);
  }
  for (int i = 0; i < ${String(SHEETS)}; i++) {
    float seed = float(i) * 0.173 + 0.07;
    vec4 place = uPlace[i], pose = uPose[i];
    vec2 flat_ = vec2(abs(pose.x) < 0.05 ? 0.05 : pose.x, max(pose.y, 0.12));
    vec2 q = turned(at - place.xy, pose.z) / flat_;
    vec2 far = abs(q) - place.zw;
    if (max(far.x, far.y) > 22.0) continue;
    // Where on the lying leaf it belongs: its tears and folds are its own, wherever it flies.
    vec2 s = q + vec2(((float(i) + 0.5) / ${String(SHEETS)}.0 * 2.0 - 1.0) * uHalf.x, 0.0);
    // Beside each other torn each its own way; above and below as one long sheet, so that no edge lies inside another.
    vec2 rim = far + vec2(torn(s, seed), torn(s, 0.4));
    float d = length(max(rim + 5.0, 0.0)) + min(max(rim.x, rim.y) + 5.0, 0.0) - 5.0;
    float air = clamp(length(place.xy - vec2(place.x, 0.0)) / 120.0, 0.0, 1.0);
    // The shadow it drops on what lies under it, wider the higher it flies.
    float under = smoothstep(9.0 + 26.0 * air, -9.0, box(q - vec2(5.0, -7.0) * (1.0 + 2.0 * air), place.zw, 5.0) + torn(s, seed));
    c.rgb *= 1.0 - 0.36 * under * pose.w * (1.0 - gone);
    float cover = inside(d * min(abs(flat_.x), flat_.y)) * pose.w;
    if (cover <= 0.0) continue;
    // Smoothed where the breath has passed, but never quite.
    float deep = mix(0.12, 1.0, max(air, smoothstep(-0.12, 0.10, (s.x + uHalf.x) / (2.0 * uHalf.x) - uAir.y)));
    vec2 slope = leans(s, seed);
    // Pressed smooth where the words stand.
    slope *= mix(0.2, 1.0, smoothstep(-12.0, 16.0, box(p, uHalf - vec2(52.0, 20.0), 12.0)));
    vec2 lean = -slope * mix(0.55, 1.5, deep) + vec2(pose.z * 0.5 + (1.0 - abs(pose.x)) * 0.8 * sign(pose.x), (1.0 - pose.y) * 0.7);
    lean += 0.16 * smoothstep(7.0, 0.0, -d) * normalize(q / place.zw + 0.001);
    vec3 n = normalize(vec3(lean + tips + vec2(-0.06, 0.10), 1.0));
    float side = pose.x < 0.0 ? 0.72 : 1.0;
    vec3 leaf = gold(p, n, side * mix(0.93, 1.07, noise(vec2(seed, seed * 2.0)).z));
    // Where two lie over each other the gold is a little deeper; its torn edge catches the light.
    leaf += uLight * smoothstep(1.6, 0.3, abs(d + 0.9)) * mix(0.14, 0.34, deep);
    c = over(c, vec4(leaf, 1.0) * cover);
  }
  c *= thin;
  // Bare where the words are: they are pressed in, their lower edge lit.
  float shows = smoothstep(uBare.x, uBare.x + 0.12, across_) * smoothstep(uBare.y + 0.12, uBare.y, across_);
  float cut = words(p, 0.0);
  float lip = max(words(p + vec2(-0.8, 1.3), 0.7) - cut, 0.0);
  float dark = max(words(p + vec2(0.6, -1.1), 1.1) - cut, 0.0);
  c.rgb += uLight * lip * 0.50 * c.a * shows * engraved();
  c.rgb *= 1.0 - 0.42 * dark * shows;
  // What the whole sheet throws on the picture behind it, once it lies.
  float shade = 0.36 * smoothstep(24.0, -22.0, box(p + vec2(-5.0, 12.0), uHalf, 20.0)) * uAir.x;
  shade *= smoothstep(1.0, 0.5, uAir.z * 3.6 - across_ * 1.1);
  return over(vec4(0.0, 0.0, 0.0, shade * uOpacity), c * uOpacity);
}
`;

const inks = ({ ink }: FilmColours) => [ink];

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
  line: (colours, line) => ({ color: inks(colours)[line] ?? inks(colours).at(-1) }),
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
  make: shaderFilm(
    GLSL,
    (f) => {
      const { place, pose } = sheets(f);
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
        ],
      };
    },
    inks,
  ),
};
