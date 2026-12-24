import { easeIn, easeInOut, easeOut, mix, part, smooth, type Film, type FilmFrame } from './film';
import { shaderFilm } from './shader-film';

/*
 * Crystal slab: a thick slab of clear dark glass, its edges cut and polished, turns in from the side in true
 * perspective and comes to rest square to the hall; one light runs through it from end to end, and the words are lit
 * where it passes. Going, it turns away on its own middle until only its bright edge is left, and that closes.
 */

const SETTLE = 5600;

function moment(f: FilmFrame) {
  const { ms, phase } = f;
  const w = f.box.w / 2;
  if (phase === 'rest') return { yaw: 0, x: 0, z: 0, tall: 1, run: 1.6, there: 1, lit: 1 };
  if (phase === 'in') {
    const come = easeOut(part(ms, 0, 1120), 2.8);
    return {
      yaw: mix(-1.5, 0, come),
      x: mix(Math.min(520, w * 1.1), 0, easeOut(part(ms, 0, 1040), 2.6)),
      z: mix(-260, 0, come),
      tall: 1,
      run: mix(-1.35, 1.6, easeInOut(part(ms, 760, 1640))),
      there: smooth(part(ms, 0, 160)),
      lit: smooth(part(ms, 1000, 1600)),
    };
  }
  const turn = easeIn(part(ms, 60, 500), 2);
  return {
    yaw: mix(0, Math.PI / 2, turn),
    x: 0,
    z: 0,
    tall: 1 - easeIn(part(ms, 470, f.outMs), 2.2),
    run: 1.6,
    there: 1 - smooth(part(ms, f.outMs - 60, f.outMs)),
    lit: 1 - smooth(part(ms, 0, 160)),
  };
}

const GLSL = `
uniform vec4 uTurn;    // cos, sin of its turn, its middle x and depth
uniform vec4 uGlass;   // how tall, where the light runs (-1 to 1 of its length), how much is there, how lit the words
uniform float uBreath;
const float EYE = 1500.0;
const float T = 21.0;    // half as thick as it is
const float CUT = 15.0;  // how wide its polished edges are
const float S = 0.70710678;
const int FACES = 9;
const vec3 N[FACES] = vec3[](
  vec3(1.0, 0.0, 0.0), vec3(0.0, 1.0, 0.0), vec3(0.0, 0.0, 1.0),
  vec3(S, 0.0, S), vec3(S, 0.0, -S), vec3(0.0, S, S), vec3(0.0, S, -S), vec3(S, S, 0.0), vec3(S, -S, 0.0));
float K[FACES];

vec3 toSlab(vec3 v) { return vec3(uTurn.x * v.x - uTurn.y * v.z, v.y, uTurn.y * v.x + uTurn.x * v.z); }
vec3 toRoom(vec3 v) { return vec3(uTurn.x * v.x + uTurn.y * v.z, v.y, uTurn.x * v.z - uTurn.y * v.x); }

/** Where a ray meets the glass and leaves it, and the faces it does so by. */
bool meets(vec3 o, vec3 d, out float come, out float go, out vec3 by, out vec3 off) {
  come = -1e5; go = 1e5; by = off = vec3(0.0, 0.0, 1.0);
  for (int i = 0; i < FACES; i++) {
    float a = dot(N[i], d), b = dot(N[i], o);
    a = abs(a) < 1e-5 ? 1e-5 : a;
    float way = a > 0.0 ? 1.0 : -1.0;
    float t0 = (-way * K[i] - b) / a, t1 = (way * K[i] - b) / a;
    if (t0 > come) { come = t0; by = -way * N[i]; }
    if (t1 < go) { go = t1; off = way * N[i]; }
  }
  return go > come;
}
// The room it stands in: a wide soft lamp above left, a thin strip right of it, a warm low glow, night between.
vec3 room(vec3 r) {
  float lamp = smoothstep(0.22, 0.40, r.y) * smoothstep(0.93, 0.80, r.y) * smoothstep(0.80, 0.50, abs(r.x + 0.18));
  float strip = smoothstep(0.075, 0.03, abs(r.x - 0.60 + r.y * 0.2)) * smoothstep(0.72, 0.4, abs(r.y));
  float low = smoothstep(0.0, -0.55, r.y) * smoothstep(-1.0, -0.6, r.y);
  return uLight * (lamp * 1.55 + strip * 1.1 + 0.05 + 0.09 * smoothstep(-0.2, 0.6, r.y)) + vec3(1.0, 0.72, 0.42) * low * 0.16;
}
// Light and cover of one ray that meets the glass at "at", on the face "by".
vec4 glass(vec3 at, vec3 d, vec3 by, vec2 p) {
  float facing = clamp(-dot(d, by), 0.0, 1.0);
  float mirror = 0.04 + 0.96 * pow(1.0 - facing, 5.0);
  vec3 light = room(toRoom(reflect(d, by))) * mirror;
  vec3 in_ = refract(d, by, 0.658);
  float a, way;
  vec3 b, off;
  meets(at, in_, a, way, b, off);
  vec3 leaves = at + in_ * way;
  vec3 beyond = refract(in_, -off, 1.52);
  bool straight = by.z > 0.9 && off.z < -0.9;
  float s = (at.x + at.y * 0.35) / uHalf.x - uGlass.y;
  float beam = exp(-s * s * 26.0);
  float trail = exp(-max(-s, 0.0) * 3.0) * step(s, 0.0) * smoothstep(1.6, 1.0, uGlass.y);
  vec3 tint = mix(uGround * 5.0 + 0.10, vec3(1.0), 0.35);
  if (straight) {
    // Through the clear face, and out at the back: the picture behind, and dark enough that the words read over it.
    float high = smoothstep(-uHalf.y, uHalf.y, at.y);
    vec3 body = uGround * (0.50 + 0.45 * high);
    float edge = min(uHalf.x - abs(at.x), uHalf.y - abs(at.y)) - CUT;
    body += uLight * 0.07 * exp(-max(edge, 0.0) / 7.0);
    // A broad, faint shine lies across it.
    float shine = (at.x * 0.8 + at.y * 2.2 + uHalf.x * 0.42) / 150.0;
    body += uLight * 0.030 * smoothstep(1.0, 0.75, abs(shine)) * high;
    float round_ = words(p, 3.4);
    light += uLight * (beam * 0.16 + trail * 0.05 + round_ * round_ * (0.10 * uGlass.w + 0.5 * beam + 0.10 * uBreath) + uBreath * 0.012);
    body *= 1.0 - 0.6 * words(p + vec2(-2.8, 3.6), 1.8) * uGlass.w;
    float solid = 0.80 * uOpacity;
    return vec4(body * solid + light * uOpacity, solid);
  }
  // By a cut edge: turned back inside or bent far aside, it shows the room, not the picture; red and blue part a little.
  vec3 seen;
  if (dot(beyond, beyond) < 0.5) {
    vec3 back = reflect(in_, off), last;
    float c0, w2;
    vec3 b2;
    meets(leaves - off * 0.01, back, c0, w2, b2, last);
    vec3 out_ = refract(back, -last, 1.52);
    if (dot(out_, out_) < 0.5) out_ = reflect(back, last);
    seen = room(toRoom(out_)) * 0.85;
    way += w2;
  } else {
    vec3 red = refract(in_, -off, 1.49), blue = refract(in_, -off, 1.55);
    vec3 mid = room(toRoom(beyond));
    seen = vec3(dot(red, red) < 0.5 ? mid.r : room(toRoom(red)).r, mid.g, dot(blue, blue) < 0.5 ? mid.b : room(toRoom(blue)).b);
  }
  seen *= tint * exp(-way / 260.0);
  seen += uGround * 0.35;
  light += uLight * (beam * 0.95 + trail * 0.10 + uBreath * 0.05);
  return vec4(seen * 0.94 * uOpacity + light * uOpacity, 0.94 * uOpacity);
}
vec4 film(vec2 p) {
  vec4 c = vec4(0.0);
  if (uGlass.x <= 0.002) return c;
  vec3 h = vec3(uHalf.x, uHalf.y * uGlass.x, T);
  float cut_ = min(CUT, h.y * 0.6);
  K[0] = h.x; K[1] = h.y; K[2] = h.z;
  K[3] = K[4] = (h.x + h.z - cut_) * S;
  K[5] = K[6] = (h.y + h.z - cut_) * S;
  K[7] = K[8] = (h.x + h.y - 7.0 * uGlass.x) * S;
  // Its shadow on the picture, as wide as it stands to us, with the light it lets through lying in it.
  vec2 stands = vec2(h.x * abs(uTurn.x) + T * abs(uTurn.y), h.y);
  vec2 fall = p - vec2(uTurn.z, 0.0) + vec2(-8.0, 17.0);
  float far = box(fall, stands, 24.0);
  float shade = 0.44 * smoothstep(34.0, -28.0, far) * uGlass.z;
  float through = exp(-pow((far + 6.0) / 5.0, 2.0)) * smoothstep(0.2, 1.0, -fall.y / max(stands.y, 1.0)) * 0.10 * uGlass.z;
  c = vec4(uLight * through, shade) * uOpacity;
  if (box(p - vec2(uTurn.z, 0.0), stands * 1.12 + 8.0, 1.0) > 0.0) return c;

  // The front face at rest lies in the picture itself, so that the words on it are exactly their own size. Four rays
  // to a pixel find its edges; where all four meet the same face, one of them is enough for the light.
  vec3 from = toSlab(vec3(-uTurn.z, 0.0, EYE + T - uTurn.w));
  float a, b;
  vec3 off, by[4], at[4], to[4];
  float hit[4];
  float hits = 0.0;
  bool alike = true;
  for (int i = 0; i < 4; i++) {
    vec2 aside = vec2(i == 0 ? -0.375 : i == 1 ? 0.125 : i == 2 ? 0.375 : -0.125, i == 0 ? 0.125 : i == 1 ? 0.375 : i == 2 ? -0.125 : -0.375) / uPixels;
    to[i] = toSlab(normalize(vec3(p + aside, -EYE)));
    hit[i] = meets(from, to[i], a, b, by[i], off) ? 1.0 : 0.0;
    at[i] = from + to[i] * a;
    hits += hit[i];
    alike = alike && hit[i] > 0.5 && dot(by[i], by[0]) > 0.99;
  }
  if (hits < 0.5) return c;
  vec4 slab = vec4(0.0);
  if (alike) slab = glass(at[0], to[0], by[0], p);
  else {
    for (int i = 0; i < 4; i++) if (hit[i] > 0.5) slab += glass(at[i], to[i], by[i], p) * 0.25;
    // The finest line of light where two faces meet.
    if (hits > 3.5) slab.rgb += uLight * 0.22 * uOpacity * smoothstep(-0.6, 0.6, by[0].y + by[2].y - by[0].x);
  }
  slab.a = max(slab.a, clamp(max(slab.r, max(slab.g, slab.b)), 0.0, 1.0));
  return over(c, slab * uGlass.z);
}
`;

export const crystalSlab: Film = {
  font: 'Montserrat',
  type: [
    [52, 700, 0],
    [28, 400, 0.02],
    [25, 400, 0.02],
  ],
  pad: [32, 64, 34, 64],
  bleed: [70, 340, 90, 90],
  colours: { ground: '#1b2536', ink: '#ffffff', light: '#dfeaff' },
  settleMs: SETTLE,
  line: ({ ink, light }, line) => ({ color: line === 0 ? ink : `color-mix(in srgb, ${ink} 55%, ${light})` }),
  words({ phase, ms, box }, line) {
    if (phase === 'rest') return { opacity: 1 };
    if (phase === 'in') {
      // Lit as the light passes.
      const run = mix(-1.35, 1.6, easeInOut(part(ms, 760, 1640)));
      const reach = ((run + 1) / 2) * box.w - 64 + 20 * line;
      return { opacity: smooth(part(ms, 900, 1150)), to: Math.max(0, Math.min(1, reach / (box.w - 128))) };
    }
    return { opacity: 1 - smooth(part(ms, 0, 170)) };
  },
  card: ({ ground, light }) => ({
    borderRadius: 'calc(var(--film) * 7)',
    background: `linear-gradient(180deg, color-mix(in srgb, ${light} 16%, ${ground}) 0%, ${ground} 22%, ${ground} 80%, color-mix(in srgb, ${light} 8%, ${ground}) 100%)`,
    boxShadow: `inset 0 0 0 max(1px, calc(var(--film) * 1.2)) color-mix(in srgb, ${light} 55%, transparent), inset 0 0 calc(var(--film) * 16) color-mix(in srgb, ${light} 30%, transparent), 0 calc(var(--film) * 14) calc(var(--film) * 30) rgba(0, 0, 0, 0.4)`,
  }),
  make: shaderFilm(GLSL, (f) => {
    const m = moment(f);
    return {
      uTurn: [Math.cos(m.yaw), Math.sin(m.yaw), m.x, m.z],
      uGlass: [m.tall, m.run, m.there, m.lit],
      uBreath: f.phase === 'rest' ? Math.sin(Math.PI * part(f.ms, 500, SETTLE)) ** 2 : 0,
    };
  }),
};
