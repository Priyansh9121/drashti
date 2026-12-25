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
 * Crystal slab: a thick slab of clear dark glass, its edges cut and polished, turns in from the side in true
 * perspective and comes to rest square to the hall; one light runs through it from end to end, and the words are lit
 * where it passes. Going, it turns away on its own middle until only its bright edge is left, and that closes.
 */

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
// The room it stands in, seen from one place on the glass: a wide soft lamp above, tall panes of light to the sides, a
// floor that gives some of it back, night between. Moving along the glass moves through the room.
vec3 room(vec3 r, float along) {
  float x = r.x + along * 0.30;
  float lamp = smoothstep(0.10, 0.34, r.y) * mix(0.62, 1.0, smoothstep(1.0, 0.55, r.y));
  lamp *= 0.42 + 0.58 * smoothstep(0.62, 0.10, abs(x + 0.24)) + 0.30 * smoothstep(0.10, 0.03, abs(x - 0.42));
  float panes = smoothstep(0.24, 0.46, abs(x)) * smoothstep(0.62, 0.30, abs(r.y)) * (x > 0.0 ? 1.0 : 0.45);
  float back = smoothstep(-0.16, -0.50, r.y) * (0.16 + 0.36 * smoothstep(0.50, 0.0, abs(x + 0.10)));
  return uLight * (lamp * 1.25 + panes * 0.62 + 0.045) + mix(uLight, vec3(1.0, 0.80, 0.58), 0.45) * back;
}
// The lamp's light parted into its colours, where it leaves the slab: low, to the right.
vec3 parted(float along) {
  vec3 from = (vec3(along) - vec3(0.42, 0.47, 0.525)) / vec3(0.072, 0.062, 0.076);
  vec3 each = exp(-from * from) * vec3(1.0, 0.80, 1.0);
  return mix(each, vec3(dot(each, vec3(0.3333))), 0.28);
}
// Light and cover of one ray that meets the glass at "at", on the face "by".
vec4 glass(vec3 at, vec3 d, vec3 by, vec2 p) {
  float along = at.x / uHalf.x;
  float facing = clamp(-dot(d, by), 0.0, 1.0);
  float mirror = 0.04 + 0.96 * pow(1.0 - facing, 5.0);
  vec3 tint = mix(uGround * 5.0 + 0.10, vec3(1.0), 0.35);
  // Through the glass to where it leaves: turned back inside at a cut edge, it goes on once more.
  vec3 from = at, in_ = refract(d, by, 0.658), off, beyond;
  float way = 0.0;
  bool straight = false, back = false;
  for (int i = 0; i < 2; i++) {
    float come, go;
    vec3 b;
    meets(from, in_, come, go, b, off);
    way += go;
    beyond = refract(in_, -off, 1.52);
    back = dot(beyond, beyond) < 0.5;
    straight = i == 0 && by.z > 0.9 && off.z < -0.9;
    if (straight || !back || i == 1) break;
    from += in_ * go - off * 0.01;
    in_ = reflect(in_, off);
    tint *= 0.85;
  }
  // Where the room is seen from here: mirrored in the face, and, through a cut edge, by red, green and blue, which part
  // a little.
  vec3 seen = vec3(0.0), light = vec3(0.0), to[4];
  to[0] = reflect(d, by);
  to[1] = to[2] = to[3] = back ? reflect(in_, off) : beyond;
  if (!straight && !back) {
    vec3 red = refract(in_, -off, 1.46), blue = refract(in_, -off, 1.58);
    if (dot(red, red) > 0.5) to[1] = red;
    if (dot(blue, blue) > 0.5) to[3] = blue;
  }
  for (int i = 0; i < (straight ? 1 : 4); i++) {
    vec3 there = room(toRoom(to[i]), along);
    if (i == 0) light = there * mirror;
    else seen[i - 1] = there[i - 1];
  }
  float s = (at.x + at.y * 0.35) / uHalf.x - uGlass.y;
  float beam = exp(-s * s * 26.0);
  float trail = exp(-max(-s, 0.0) * 3.0) * step(s, 0.0) * smoothstep(1.6, 1.0, uGlass.y);
  if (straight) {
    // Through the clear face, and out at the back: the picture behind, and dark enough that the words read over it.
    float high = smoothstep(-uHalf.y, uHalf.y, at.y);
    vec3 body = uGround * (0.50 + 0.45 * high);
    float edge = min(uHalf.x - abs(at.x), uHalf.y - abs(at.y)) - CUT;
    body += uLight * 0.06 * exp(-max(edge, 0.0) / 9.0);
    // The finest line where the face meets its cut edges, bright above and to the left.
    float upper = smoothstep(-0.3, 0.9, at.y / uHalf.y - at.x / uHalf.x * 0.35);
    light += uLight * exp(-edge * edge / 1.1) * mix(0.10, 0.62, upper);
    // A broad, faint shine lies across it.
    float shine = (at.x * 0.8 + at.y * 2.2 + uHalf.x * 0.42) / 150.0;
    body += uLight * 0.030 * smoothstep(1.0, 0.75, abs(shine)) * high;
    float round_ = words(p, 3.4);
    light += uLight * (beam * 0.16 + trail * 0.05 + round_ * round_ * (0.10 * uGlass.w + 0.5 * beam));
    body *= 1.0 - 0.6 * words(p + vec2(-2.8, 3.6), 1.8) * uGlass.w;
    float solid = 0.80 * uOpacity;
    return vec4(body * solid + light * uOpacity, solid);
  }
  // The lamp stands above and to the left: that end of every edge is the brighter one.
  seen *= tint * exp(-way / 260.0) * mix(1.55, 0.80, smoothstep(-1.0, 0.7, along));
  seen += uGround * 0.55;
  light += uLight * (beam * 0.95 + trail * 0.10);
  light += parted(along) * smoothstep(-0.3, -0.75, by.y) * 0.62 * uGlass.w;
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
  // Some of the lamp comes through and lies on the shadow, wide and soft.
  float through = exp(-pow((fall.x + stands.x * 0.24) / (stands.x * 0.42), 2.0)) * smoothstep(-16.0, 4.0, far) * smoothstep(26.0, 4.0, far);
  through *= smoothstep(0.4, 1.0, -fall.y / max(stands.y, 1.0)) * 0.085 * uGlass.z;
  // And under its lower edge the parted colours, thrown aslant.
  float low = (-fall.y - stands.y) / 30.0;
  vec3 thrown = parted((fall.x + 8.0) / stands.x - 0.05 * low) * smoothstep(-0.9, 0.1, low) * exp(-max(low, 0.0) * 2.4) * 0.20 * uGlass.w;
  c = vec4(uLight * through + thrown, shade) * uOpacity;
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
  int many = alike ? 1 : 4;
  for (int i = 0; i < many; i++) if (hit[i] > 0.5) slab += glass(at[i], to[i], by[i], p) / float(many);
  // The one spark, where the lamp meets the corner.
  vec2 spark = abs(p - vec2(uTurn.z - h.x + 8.0, h.y - 7.0));
  float sparks = exp(-dot(spark, spark) / 14.0) + 0.55 * exp(-spark.x / 13.0 - spark.y * 1.1) + 0.55 * exp(-spark.y / 9.0 - spark.x * 1.1);
  slab.rgb += mix(uLight, vec3(1.0), 0.5) * sparks * uGlass.w * uOpacity * abs(uTurn.x);
  slab.a = max(slab.a, clamp(max(slab.r, max(slab.g, slab.b)), 0.0, 1.0));
  return over(c, slab * uGlass.z);
}
`;

const inks = ({ ink, light }: FilmColours) => [ink, blend(ink, light, 0.45)];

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
  line: (colours, line) => ({ color: inks(colours)[line] ?? inks(colours).at(-1) }),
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
  make: shaderFilm(
    GLSL,
    (f) => {
      const m = moment(f);
      return {
        uTurn: [Math.cos(m.yaw), Math.sin(m.yaw), m.x, m.z],
        uGlass: [m.tall, m.run, m.there, m.lit],
      };
    },
    inks,
  ),
};
