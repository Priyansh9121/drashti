import {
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
 * Brass and steel: a brass post stands up, two halves of a steel plate slide out from behind it one after the other
 * and shut on each other, and a brass lock turns a quarter and stops: then the words are there. Going, the lock turns
 * on, the halves part and are drawn in, and the post goes down.
 */

const LEAD = 152;
/** A part that is driven home: fast, then a hard, exact stop. */
const drive = (t: number) => easeInOut(t) * 0.35 + easeOut(t, 2.6) * 0.65;

function moment(f: FilmFrame) {
  const { ms, phase } = f;
  const w = f.box.w - LEAD + 30;
  const quarter = Math.PI / 2;
  if (phase === 'rest') return { post: 1, top: 0, low: 0, part: 0, lock: 0, ring: 0, pins: 1, home: 0 };
  if (phase === 'in')
    return {
      post: drive(part(ms, 0, 340)),
      top: -w * (1 - drive(part(ms, 260, 800))),
      low: -w * (1 - drive(part(ms, 380, 920))),
      part: 7 * (1 - easeOut(part(ms, 900, 1010), 2)),
      lock: -quarter * (1 - easeInOut(part(ms, 1000, 1330))),
      ring: quarter * 1.5 * (1 - easeInOut(part(ms, 120, 1330))),
      pins: easeOut(part(ms, 940, 1130), 2),
      home: Math.sin(Math.PI * part(ms, 1290, 1620)),
    };
  return {
    post: 1 - easeIn(part(ms, 470, f.outMs), 2.2),
    top: -w * easeInOut(part(ms, 210, 520)),
    low: -w * easeInOut(part(ms, 270, 580)),
    part: 9 * easeOut(part(ms, 110, 220), 2),
    lock: quarter * easeInOut(part(ms, 0, 170)),
    ring: -quarter * easeInOut(part(ms, 0, 420)),
    pins: 1 - easeIn(part(ms, 40, 150), 2),
    home: 0,
  };
}

const GLSL = `
uniform vec4 uSlide;   // upper half, lower half, how far apart, the post's height (0 to 1)
uniform vec4 uTurn;    // the lock, its ring, the pins, the light as it shuts
uniform float uCut;    // how deep the words are cut
const float R = 9.0;

// Light on brushed metal: long across the brushing, broken by its grain.
float brushed(float across, float lamp, float grain) {
  float a = (across - lamp) / 260.0 + grain * 0.35;
  return exp(-a * a) * 0.95;
}
vec3 steel(vec2 p, float d, float high) {
  float grain = noise(vec2(p.x * 0.0009, p.y * 0.085)).x - 0.5 + (noise(vec2(p.x * 0.004, p.y * 0.21)).y - 0.5) * 0.7;
  float shine = 0.52 + brushed(p.x - p.y * 0.5, -uHalf.x * 0.30, grain) * 0.95 + brushed(p.x - p.y * 0.5, uHalf.x * 0.86, grain) * 0.5;
  vec3 c = uGround * shine * (1.0 + grain * 0.42) * (0.86 + 0.24 * high);
  // Its chamfer: bright above, dark below.
  float edge = smoothstep(3.2, 1.0, -d);
  return mix(c, c * mix(0.35, 3.6, high) + vec3(0.05) * high, edge);
}
vec3 brass(vec2 n, float shine) {
  float up = dot(normalize(n + vec2(0.0001)), normalize(vec2(-0.45, 0.89))) * min(length(n), 1.0);
  return uLight * (0.34 + 0.62 * shine + 0.55 * max(up, 0.0) - 0.22 * max(-up, 0.0)) + vec3(1.0, 0.93, 0.78) * pow(max(up, 0.0), 5.0) * 0.5;
}
// One half of the plate: the upper has a tongue that the lower takes.
float half_(vec2 p, float upper) {
  float seam = 8.0 * (smoothstep(-0.18, -0.16, p.x / uHalf.x) - smoothstep(0.44, 0.46, p.x / uHalf.x));
  float whole = box(p, uHalf, R);
  return max(whole, upper > 0.5 ? seam - p.y - 4.0 : p.y + 4.0 - seam);
}
vec4 lay(vec4 c, vec3 metal, float cover) { return over(c, vec4(metal, 1.0) * cover); }
float drop(float d, float soft) { return smoothstep(soft, -soft * 0.7, d); }

vec4 film(vec2 p) {
  vec4 c = vec4(0.0);
  float postX = -uHalf.x + ${(LEAD / 2).toFixed(1)};
  float right = p.x - (postX + 20.0);
  // Out from behind the post: the long part to the right, the short end to the left of it.
  vec2 slid = right > -20.0 ? uSlide.xy : clamp(-uSlide.xy, 0.0, 72.0);
  vec2 a = p - vec2(slid.x, uSlide.z), b = p - vec2(slid.y, -uSlide.z);
  float da = half_(a, 1.0), db = half_(b, 0.0);
  float there = step(0.02, uSlide.w);
  float shade = 0.44 * max(drop(half_(a + vec2(-6.0, 13.0), 1.0), 26.0), drop(half_(b + vec2(-6.0, 13.0), 0.0), 26.0)) * there;
  // To the left only as the short end comes out.
  shade *= mix(smoothstep(-34.0, 8.0, right), 1.0, smoothstep(72.0, 0.0, max(-uSlide.x, -uSlide.y)));
  c = vec4(0.0, 0.0, 0.0, shade);
  float high = smoothstep(-uHalf.y, uHalf.y, p.y);
  float cb = inside(db) * there;
  if (cb > 0.0) c = lay(c, steel(b, db, smoothstep(-uHalf.y, 0.0, b.y)) * (1.0 - 0.5 * drop(half_(a + vec2(-1.0, 4.0), 1.0), 6.0) * step(0.0, da)), cb);
  float ca = inside(da) * there;
  if (ca > 0.0) c = lay(c, steel(a, da, smoothstep(0.0, uHalf.y, a.y)), ca);
  // As they shut, a thread of light along the joint.
  float joint = min(abs(da), abs(db));
  c.rgb += uLight * exp(-joint * joint / 2.0) * uTurn.w * 0.5 * c.a * step(max(da, db), 3.0) * smoothstep(0.0, 60.0, right);

  // Two pins at the far end, pushed in and turned.
  for (int i = 0; i < 2; i++) {
    vec2 q = p - vec2(uHalf.x - 24.0, (i == 0 ? 1.0 : -1.0) * (uHalf.y - 24.0));
    float r = mix(15.0, 7.5, uTurn.z);
    float d = length(q) - r;
    if (d > 16.0 || uTurn.z <= 0.0) continue;
    c.rgb *= 1.0 - 0.55 * drop(length(q + vec2(-1.5, 2.5)) - r, 5.0) * uTurn.z;
    float turn = uTurn.x + (i == 0 ? 0.6 : -0.5);
    float slot = abs(dot(q, vec2(sin(turn), cos(turn))));
    vec3 m = brass(q / r * smoothstep(-3.5, 0.0, d), 0.45) * mix(0.28, 1.0, smoothstep(0.7, 1.5, slot + step(r - 2.0, length(q)) * 3.0));
    c = lay(c, m, inside(d) * smoothstep(0.0, 0.25, uTurn.z));
  }

  // The post, standing up out of the plate's foot, and the lock on it.
  vec2 half2 = vec2(20.0, (uHalf.y + 11.0) * uSlide.w);
  vec2 q = p - vec2(postX, -(uHalf.y + 11.0) * (1.0 - uSlide.w));
  float d = box(q, half2, 4.0);
  c.rgb *= 1.0 - 0.5 * drop(box(q + vec2(-5.0, 6.0), half2, 4.0), 11.0) * step(0.02, uSlide.w);
  if (uSlide.w > 0.02) {
    float grain = noise(vec2(q.x * 0.11, q.y * 0.0012)).x - 0.5;
    float round_ = q.x / 20.0;
    float shine = exp(-pow((round_ + 0.38) * 3.0, 2.0)) * 1.05 + exp(-pow((round_ - 0.72) * 5.0, 2.0)) * 0.4 + grain * 0.24;
    vec3 m = brass(vec2(round_ * 0.4, 0.0), shine) * (0.9 + 0.2 * high);
    m *= mix(1.45, 1.0, smoothstep(0.0, 2.0, -d));
    c = lay(c, m, inside(d));
  }
  float up = smoothstep(0.62, 1.0, uSlide.w);
  if (up > 0.0) {
    vec2 k = p - vec2(postX, -(uHalf.y + 11.0) * 2.0 * (1.0 - uSlide.w));
    float r = length(k), turn = atan(k.y, k.x);
    c.rgb *= 1.0 - 0.60 * drop(length(k + vec2(-4.0, 7.0)) - 52.0, 13.0) * up;
    float dr = r - 52.0;
    if (dr < 1.5) {
      // The steel ring, with its marks, turned on a lathe: light in two fans that never turn.
      float fan = pow(abs(cos(turn - 2.05)), 14.0) + 0.45 * pow(abs(cos(turn - 0.65)), 22.0);
      float grain = noise(vec2(r * 0.045, 0.3)).x - 0.5;
      vec3 m = uGround * (0.75 + fan * 3.4 + grain * 0.7) + vec3(0.012);
      float mark = abs(fract((turn + uTurn.y) / 6.2831853 * 24.0) - 0.5);
      m = mix(m, uLight * 0.9, smoothstep(0.42, 0.455, mark) * step(43.5, r) * step(r, 49.0));
      m *= mix(2.4 * smoothstep(-0.4, 1.0, k.y / r) + 0.25, 1.0, smoothstep(0.0, 1.8, -dr));
      c = lay(c, m, inside(dr) * up);
    }
    float dl = r - 38.0;
    if (dl < 9.0) {
      c.rgb *= 1.0 - 0.6 * drop(length(k + vec2(-2.0, 3.0)) - 38.0, 6.0) * up * step(0.0, dl);
      float fan = pow(abs(cos(turn - 2.05)), 8.0) + 0.5 * pow(abs(cos(turn - 0.5)), 16.0);
      float grain = noise(vec2(r * 0.052, 0.7)).y - 0.5;
      vec3 m = uLight * (0.36 + fan * 0.95 + grain * 0.22) + vec3(1.0, 0.95, 0.82) * fan * 0.16;
      m *= mix(1.7 * smoothstep(-0.5, 1.0, k.y / max(r, 1.0)) + 0.3, 1.0, smoothstep(0.0, 2.2, -dl));
      // Its slot: straight up and down when it is shut.
      vec2 s = vec2(cos(uTurn.x) * k.x + sin(uTurn.x) * k.y, cos(uTurn.x) * k.y - sin(uTurn.x) * k.x);
      float slot = box(s, vec2(4.2, 23.0), 4.0);
      m = mix(m, uGround * 0.16, inside(slot));
      m += uLight * smoothstep(1.8, 0.4, abs(slot - 0.9)) * smoothstep(0.0, 1.0, (s.x - s.y * 0.2) / 5.0) * 0.5;
      c = lay(c, m, inside(dl) * up);
    }
  }
  // The words, cut and filled with brass: a dark upper lip, a lit lower one.
  float cut = words(p, 0.0), deep = uCut;
  float dark = max(words(p + vec2(0.7, -1.2), 1.0) - cut, 0.0);
  float lip = max(words(p + vec2(-0.8, 1.3), 0.7) - cut, 0.0);
  c.rgb = c.rgb * (1.0 - 0.7 * dark * deep) + uGround * lip * 1.6 * deep * c.a;
  return c * uOpacity;
}
`;

const inks = ({ ink }: FilmColours) => [ink];

export const brassSteel: Film = {
  font: 'Montserrat',
  type: [
    [51, 700, 0],
    [28, 700, 0.015],
    [25, 700, 0.015],
  ],
  pad: [27, 64, 29, 0],
  lead: LEAD,
  bleed: [40, 50, 110, 50],
  colours: { ground: '#3a3f48', ink: '#fbedcb', light: '#dfae52' },
  line: (colours, line) => ({ color: inks(colours)[line] ?? inks(colours).at(-1) }),
  words({ phase, ms }, line) {
    if (phase === 'rest') return { opacity: 1 };
    if (phase === 'in') {
      const t = part(ms, 1040 + line * 70, 1500 + line * 70);
      return { opacity: smooth(part(t, 0, 0.4)), to: easeInOut(t) };
    }
    return { opacity: 1 - smooth(part(ms, 0, 150)) };
  },
  card: ({ ground, light }) => ({
    borderRadius: 'calc(var(--film) * 9)',
    background: `linear-gradient(#1b1508, #1b1508) calc(var(--film) * ${String(LEAD / 2 - 3)}) 50% / calc(var(--film) * 6) calc(var(--film) * 34) no-repeat, radial-gradient(circle at calc(var(--film) * ${String(LEAD / 2)}) 50%, color-mix(in srgb, ${light} 70%, #ffffff), ${light} calc(var(--film) * 31), color-mix(in srgb, ${ground} 70%, #000000) calc(var(--film) * 32), color-mix(in srgb, ${ground} 80%, #ffffff) calc(var(--film) * 42), transparent calc(var(--film) * 43)), linear-gradient(90deg, transparent calc(var(--film) * 48), ${light} 0, color-mix(in srgb, ${light} 60%, #ffffff) calc(var(--film) * 60), ${light} calc(var(--film) * 88), transparent 0), linear-gradient(100deg, ${ground} 0%, color-mix(in srgb, ${ground} 84%, #ffffff) 30%, ${ground} 62%, color-mix(in srgb, ${ground} 90%, #ffffff) 100%)`,
    boxShadow:
      'inset 0 1px 0 rgba(255, 255, 255, 0.4), 0 calc(var(--film) * 12) calc(var(--film) * 26) rgba(0, 0, 0, 0.42)',
  }),
  make: shaderFilm(
    GLSL,
    (f) => {
      const m = moment(f);
      return {
        uSlide: [m.top, m.low, m.part, m.post],
        uTurn: [m.lock, m.ring, m.pins, m.home],
        uCut:
          f.phase === 'rest' ? 1 : f.phase === 'in' ? smooth(part(f.ms, 1330, 1640)) : 1 - part(f.ms, 0, 110),
      };
    },
    inks,
  ),
};
