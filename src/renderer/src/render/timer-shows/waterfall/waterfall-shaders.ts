/*
 * A waterfall in a green forest (alpha.32): our Blender render of it, in shade and in the sun, whose water runs. The
 * render also told what each point of it is (map.webp): the water's way, how much a leaf sways, the pool, and where spray
 * hangs. PATH_INK follows the water half a way back and on, once; FALL_INK then moves the picture along those ways, and
 * DROP_NET throws drops where the water lands. Metres in the scene; the render is forest.py beside its films.
 */
export const ALL_NET = `#version 300 es
out vec2 vUv;
void main() { vUv = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0; gl_Position = vec4(vUv * 2.0 - 1.0, 0, 1); }`;

const HEAD = `#version 300 es
precision highp float;
`;

/** Everything comes round to itself in this many seconds. */
export const ROUND = 24;
/** Seconds in which a piece of the water goes its way, before another piece has taken its place. */
export const WAY = 0.75;
/** So many times the drops are thrown in a round, at the least and at the most. */
const THROWN = [18, 34] as const;
export const DROPS = 520;

/** The camera of the render: where it stands, where it looks, and half the width of what it sees a metre before it. */
const CAMERA = `
const vec3 AT = vec3(0.2, -13.2, 2.0);
const vec3 GO = normalize(vec3(0.6, 3.0, 4.45) - vec3(0.2, -13.2, 2.0));
const vec3 RIGHT = normalize(cross(GO, vec3(0, 0, 1)));
const vec3 UP = cross(RIGHT, GO);
const vec2 HALF = vec2(0.75, 0.421875);
const float TURN = 6.2831853 / ${ROUND.toFixed(1)};`;

/** How much water runs at a point: none at its lip, where it is too thin to be seen, nor where it lands. */
const WATER = `
float there(vec2 uv) { return textureLod(uMap, vec2(clamp(uv.x, 0.002, 0.998) * 0.5, 1.0 - uv.y), 0.0).b; }
float water(vec2 uv) { return smoothstep(0.35, 0.95, min(there(uv), min(there(uv + vec2(0, 0.032)), there(uv - vec2(0, 0.016))))); }
`;

/**
 * Where the water of each point was half a way and a quarter of a way ago, and where it will be; and which part of each half
 * it goes before it comes to its lip or lands: past that its way is only drawn on, and nothing is taken from there.
 */
export const PATH_INK = `${HEAD}
in vec2 vUv;
uniform sampler2D uMap;
layout(location = 0) out vec4 before;
layout(location = 1) out vec4 after;
layout(location = 2) out vec4 runs;
${WATER}
/** In parts of the picture a second. */
vec2 go(vec2 uv) {
  vec2 v = textureLod(uMap, vec2(min(uv.x, 0.998) * 0.5, 1.0 - uv.y), 0.0).rg * 2.0 - 1.0;
  return sign(v) * v * v * 0.9 * step(0.02, abs(v)) * vec2(0.5625, 1);
}
vec4 along(float way, out float part) {
  vec2 p = vUv, v = go(vUv), half_ = vec2(0);
  float had = water(vUv);
  part = had < 0.5 ? 0.0 : 1.3;
  for (int i = 0; i < 24; i++) {
    p += v * way / 48.0;
    if (part > 1.0) {
      float has = water(p);
      if (has < 0.5) part = (float(i) + clamp((had - 0.5) / max(had - has, 1e-4), 0.0, 1.0)) / 24.0;
      else v = go(p);
      had = has;
    }
    if (i == 11) half_ = p - vUv;
  }
  return vec4(p - vUv, half_);
}
void main() {
  runs = vec4(0);
  before = along(-${WAY.toFixed(2)}, runs.x);
  after = along(${WAY.toFixed(2)}, runs.y);
}`;

export const FALL_INK = `${HEAD}
in vec2 vUv;
uniform sampler2D uMap, uBefore, uAfter, uRuns, uShade, uSun;
uniform vec4 uFrom; // the part of the picture that is seen: its corner from the left and from below, and its size
uniform vec4 uNow; // seconds, how much sun, and how many times halved each picture is read
out vec4 ink;
${CAMERA}
float hash(vec2 p) { p = fract(p * vec2(0.1031, 0.1130)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
/** What is larger than this, in halvings of the picture, is the water's light and shape: it stays. */
const float LIGHT = 4.0;
vec3 seen(vec2 uv, float soft) {
  vec2 at = vec2(uv.x, 1.0 - uv.y);
  vec3 c = textureLod(uShade, at, max(uNow.z, soft)).rgb;
  return uNow.y > 0.0 ? mix(c, textureLod(uSun, at, max(uNow.w, soft - 0.4)).rgb, uNow.y) : c;
}
${WATER}
/** The fine of the water there, without its light, moved on by a part of its way (-0.5 to 0.5), and whether there is any. */
vec2 fine(vec2 uv, vec4 was, vec4 will, float part) {
  // What is here now was there then.
  vec4 w = part > 0.0 ? was : will;
  vec2 run = textureLod(uRuns, uv, 0.0).xy;
  float t = abs(part) * 2.0;
  vec2 from = uv + t * (4.0 * w.zw - w.xy) + t * t * (2.0 * w.xy - 4.0 * w.zw);
  const vec3 GREY = vec3(0.3, 0.55, 0.15);
  return vec2(
    dot(seen(from, 0.0), GREY) / max(dot(seen(from, LIGHT), GREY), 0.02) - 1.0,
    // Nor from the last of its way, where stones look through it.
    part > 0.0 ? smoothstep(0.0, 0.15, run.x - t) : smoothstep(0.1, 0.4, run.y - t)
  );
}
/** Waves on the pool: how the water leans, from the place where the fall lands and from a light wind. */
vec2 lean(vec2 p) {
  vec2 from = p - vec2(3.4, 1.6);
  float far = length(from), strong = 1.1 * smoothstep(0.3, 2.2, far) / (1.0 + 0.16 * far * far);
  vec2 way = from / max(far, 0.3);
  float turn = noise(p * 1.7) * 7.0 + noise(p * 0.6 + 5.0) * 4.0;
  vec2 l = way * strong * (cos(far * 5.2 - uNow.x * TURN * 27.0 + turn) + 0.7 * cos(far * 8.7 - uNow.x * TURN * 37.0 + turn * 1.7));
  l += vec2(0.35, 0.5) * cos(dot(p, vec2(2.1, 3.3)) + uNow.x * TURN * 9.0 + turn) * 0.35;
  return l + vec2(-0.4, 0.45) * cos(dot(p, vec2(-3.7, 4.9)) + uNow.x * TURN * 13.0 - turn) * 0.25;
}
void main() {
  vec2 uv = uFrom.xy + vUv * uFrom.zw;
  // Where it lands it goes over into its foam, which stands.
  float runs = water(uv) * smoothstep(0.0, 0.3, textureLod(uRuns, uv, 0.0).y);
  vec3 kind = textureLod(uMap, vec2(clamp(uv.x, 0.002, 0.998) * 0.5 + 0.5, 1.0 - uv.y), 0.0).rgb;
  float s = uNow.x * TURN;
  // Leaves sway, each bough in its own time.
  float bough = noise(uv * vec2(16, 9)) * 9.0;
  vec2 to = vec2(sin(s * 7.0 + bough) + 0.5 * sin(s * 12.0 + bough * 2.3), 0.6 * sin(s * 9.0 + bough * 1.4)) * 0.0009 * kind.r;
  // The pool: the picture in it bends with its waves.
  float glint = 0.0;
  if (kind.g > 0.01) {
    vec3 ray = GO + RIGHT * (uv.x * 2.0 - 1.0) * HALF.x + UP * (uv.y * 2.0 - 1.0) * HALF.y;
    if (ray.z < -0.001) {
      float far = -AT.z / ray.z;
      vec2 l = lean(AT.xy + ray.xy * far) * smoothstep(40.0, 6.0, far) * kind.g;
      to += l * vec2(0.0022, 0.0042) * (1.0 - 0.6 * smoothstep(8.0, 22.0, far));
      glint = l.y + 0.4 * l.x;
    }
  }
  vec3 still = seen(uv + to, 0.0), c = still;
  c *= 1.0 + 0.16 * glint;
  if (runs > 0.0) {
    vec4 was = textureLod(uBefore, uv, 0.0), will = textureLod(uAfter, uv, 0.0);
    // Two pieces of the way, one in the middle of it as the other begins anew, unseen; not everywhere at the same time.
    float a = fract(uNow.x / ${WAY.toFixed(2)} + 0.9 * noise(vec2(uv.x * 9.0, 4.0))), b = fract(a + 0.5), wa = 1.0 - abs(2.0 * a - 1.0);
    wa = wa * wa * (3.0 - 2.0 * wa);
    vec2 one = fine(uv, was, will, a - 0.5), two = fine(uv, was, will, b - 0.5);
    one.y *= wa;
    two.y *= 1.0 - wa;
    float d = (one.x * one.y + two.x * two.y) / sqrt(max(one.y * one.y + two.y * two.y, 0.01));
    // Its light stays where it is; only what is fine in it runs.
    c = mix(c, seen(uv, LIGHT) * max(1.0 + d, 0.0), runs * smoothstep(0.0, 0.35, one.y + two.y));
  }
  // Spray hangs over the places where the water lands, and drifts.
  float mist = noise(uv * vec2(9, 6) + vec2(s * 4.0, -s * 3.0) * 0.16 + 3.0) * 0.6 + noise(uv * vec2(19, 13) - vec2(s * 3.0, s * 5.0) * 0.16) * 0.4;
  float hangs = kind.b * mist * mist;
  c += (1.0 - c) * hangs * mix(vec3(0.20, 0.26, 0.28), vec3(0.42, 0.38, 0.31), uNow.y);
  if (uNow.y > 0.0) {
    // The sun's beams through the crowns, and the bow it makes in the spray.
    vec2 from = (uv - vec2(0.40, 1.16)) * vec2(1.7778, 1.0);
    float turn = atan(from.x, -from.y), beam = noise(vec2(turn * 15.0 + 7.0, 2.0)) * noise(vec2(turn * 34.0 + 0.6 * sin(s * 2.0), 5.0));
    beam *= smoothstep(1.5, 0.3, length(from)) * smoothstep(0.05, 0.3, turn) * smoothstep(1.25, 0.75, turn);
    c += (1.0 - c) * vec3(1.0, 0.9, 0.68) * beam * 0.38 * uNow.y;
    vec2 bow = (uv - vec2(0.565, 0.02)) * vec2(1.7778, 1.0);
    float r = (length(bow) - 0.33) / 0.036;
    vec3 band = exp(-3.0 * (vec3(r) - vec3(0.62, 0.0, -0.62)) * (vec3(r) - vec3(0.62, 0.0, -0.62)));
    c += (1.0 - c) * band * vec3(0.9, 0.72, 0.95) * 0.17 * smoothstep(0.05, 0.6, kind.b) * smoothstep(0.35, 1.0, uNow.y) * smoothstep(-0.1, 0.12, bow.x + 0.18);
  }
  ink = vec4(c, 1);
}`;

/** Drops: thrown up where the water lands, on the shelf and in the pool, each on its own way as anything thrown goes. */
export const DROP_NET = `${HEAD}
uniform vec4 uFrom, uNow;
uniform float uHigh; // points down the screen
out float vSeen;
${CAMERA}
float hash(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
void main() {
  float n = float(gl_VertexID) + 1.0, times = floor(mix(${THROWN[0].toFixed(1)}, ${THROWN[1].toFixed(1)}, hash(n * 3.1)));
  float turn = uNow.x / ${ROUND.toFixed(1)} * times + hash(n * 7.7), k = floor(turn), age = fract(turn) * ${ROUND.toFixed(1)} / times;
  k = mod(k, times) + n * 40.0;
  bool shelf = n > ${(DROPS * 0.62).toFixed(1)};
  float side = hash(k * 1.3) + hash(k * 2.9) - 1.0, up = (shelf ? 1.2 : 1.7) + 2.3 * hash(k * 4.1) * hash(k * 5.3);
  vec3 p = vec3(3.4 + side * (shelf ? 1.5 : 2.1), shelf ? 0.9 : 1.1, shelf ? 3.3 : 0.05);
  vec3 v = vec3(side * 1.1 + (hash(k * 6.7) - 0.5) * 1.5, -0.4 - 1.5 * hash(k * 8.3), up);
  p += v * age - vec3(0, 0, 4.9) * age * age;
  vec3 d = p - AT;
  float far = dot(d, GO);
  vec2 uv = 0.5 + 0.5 * vec2(dot(d, RIGHT), dot(d, UP)) / far / HALF;
  float lives = 2.0 * up / 9.8;
  vSeen = smoothstep(0.0, 0.06, age) * smoothstep(lives, lives * 0.8, age) * (0.25 + 0.5 * hash(k * 9.1));
  gl_Position = vec4((uv - uFrom.xy) / uFrom.zw * 2.0 - 1.0, 0, 1);
  gl_PointSize = max(1.0, uHigh / 1080.0 / uFrom.w * mix(1.6, 4.2, hash(k * 11.9)));
}`;

export const DROP_INK = `${HEAD}
uniform vec4 uNow;
in float vSeen;
out vec4 ink;
void main() {
  float a = vSeen * smoothstep(1.0, 0.2, length(gl_PointCoord * 2.0 - 1.0));
  ink = vec4(mix(vec3(0.72, 0.84, 0.88), vec3(1.0, 0.96, 0.86), uNow.y) * a, a);
}`;
