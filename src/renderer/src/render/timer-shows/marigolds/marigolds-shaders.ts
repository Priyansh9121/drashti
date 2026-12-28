/*
 * A garden of marigolds in the morning (alpha.32): our Blender render of it, taken apart (layers.py beside its film). `far`
 * is the wood, the haze and the rows with the sun's shafts, and `shafts` what those add; `mid` the plants before them,
 * `front` two blossoms close to us, out of focus. The petals of the two great blossoms are in `left` and `right`, six
 * pictures of each from half open to full; `flow` says how each petal goes from one of them to the next, so that they open
 * truly. All is told in points of a picture of 1920 by 1080, from its top left corner; `far` goes on 432 above it.
 */

/** Everything comes round to itself in this many seconds. */
export const ROUND = 48;
/** How many pictures there are of each great blossom, and the places of those two: their corner and size. */
export const STAGES = 6;
export const LEFT = [60, 436, 544, 452] as const;
export const RIGHT = [1360, 520, 512, 400] as const;

const vec = (of: readonly number[]): string => `vec${String(of.length)}(${of.join(', ')})`;

export const GARDEN_INK = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uFar, uShafts, uMid, uLeft, uRight, uFlow, uFront;
uniform vec4 uFrom; // the part that is seen: its top left corner and its size
uniform vec4 uNow; // seconds, how often the pictures are halved, how far the day has come, how warm its sun is
uniform vec4 uTime; // where the time stands: its middle, and how far the dusk about it reaches
uniform vec4 uSway; // how far the wind bends the plants on the left, in the middle, on the right, and those close to us
uniform vec4 uOpen; // how far each great blossom is open, 0 to 5; how strong the shafts are, and those behind the time
uniform vec3 uGust; // the breath of wind over the rows: how near it has come, and how strong it is; how dark the sky is behind words above
uniform vec4 uDrop; // the drop of dew: its place, its size, and how bright it glints
out vec4 ink;
const float TURN = 6.2831853, ROUND = ${ROUND.toFixed(1)};
const vec4 LEFT = ${vec(LEFT)}, RIGHT = ${vec(RIGHT)};
const vec2 SUN = vec2(-706, -524);
float hash(vec2 p) { p = fract(p * vec2(0.1031, 0.1130)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f *= f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y); }
/** The same, along a line that comes round to itself after so many. */
float wave(float x, float many) { float i = floor(x), f = x - i; f *= f * (3.0 - 2.0 * f); return mix(hash(vec2(mod(i, many), many)), hash(vec2(mod(i + 1.0, many), many)), f); }
vec4 over(vec4 on, vec4 below) { return on + below * (1.0 - on.a); }
/** A great blossom's petals at a point of its picture, between two of its stages. */
vec4 petals(sampler2D of, vec2 p, vec4 box, float open, float row) {
  vec2 q = (p - box.xy) / box.zw;
  if (any(lessThan(q, vec2(0))) || any(greaterThan(q, vec2(1)))) return vec4(0);
  float n = min(floor(open), ${(STAGES - 2).toFixed(1)}), part = open - n, lod = min(uNow.y, 3.0);
  // How far each petal has to go, in points.
  vec2 go = (textureLod(uFlow, (vec2(n, row) + clamp(q, 0.01, 0.99)) / vec2(${(STAGES - 1).toFixed(1)}, 2), 0.0).rg * 255.0 - 128.0) * 0.5 / box.zw;
  vec2 a = clamp(q - go * part, 0.003, 0.997), b = clamp(q + go * (1.0 - part), 0.003, 0.997);
  vec2 cell = vec2(1.0 / 3.0, 0.5);
  vec4 was = textureLod(of, (vec2(mod(n, 3.0), floor(n / 3.0)) + a) * cell, lod), now = textureLod(of, (vec2(mod(n + 1.0, 3.0), floor((n + 1.0) / 3.0)) + b) * cell, lod);
  return mix(was, now, smoothstep(0.25, 0.75, part));
}
/** The wood, the haze and the rows. */
vec3 far(vec2 p, float lod) {
  // The breath of wind runs over the rows towards us: the blossoms lean before it, and show their light side.
  float near = clamp((p.y - 640.0) / 440.0, 0.0, 1.0), rows = smoothstep(632.0, 660.0, p.y), breath = uGust.y * exp(-pow((sqrt(near) - uGust.x) / 0.20, 2.0)) * rows;
  float t = uNow.x * TURN / ROUND;
  p.x += rows * (0.6 + 5.0 * near) * (sin(t * 13.0 + p.x * 0.011 + near * 9.0) + 0.5 * sin(t * 22.0 + p.x * 0.023)) * 0.5 + breath * (3.0 + 17.0 * near);
  vec2 at = vec2(p.x / 1920.0, (p.y + 432.0) / 1512.0);
  vec3 c = textureLod(uFar, at, lod).rgb, add = (textureLod(uShafts, at, 0.0).rgb - 0.25) / 1.4;
  // The shafts drift: each as wide as a gap in the leaves, seen from the sun.
  vec2 d = p - SUN; float turn = atan(d.y, d.x) * 34.0;
  float strong = uOpen.z * (0.66 + 0.68 * wave(turn + uNow.x * 8.0 / ROUND, 8.0 * 32.0));
  vec2 behind = (p - uTime.xy) / vec2(620, 330);
  return c + add * (strong - 1.0 + uOpen.w * exp(-dot(behind, behind))) + c * breath * vec3(0.55, 0.42, 0.16);
}
/** Pollen in the light: soft specks, each on its own slow way. */
float pollen(vec2 p, float size, float seed) {
  float t = uNow.x / ROUND; vec2 q = p / size + vec2(-t * 3.0, t * 2.0 + seed), cell = floor(q), id = mod(cell, vec2(3.0 * 16.0, 2.0 * 16.0));
  float h = hash(id + seed), k = hash(id + seed + 5.7); if (h > 0.42) return 0.0;
  vec2 g = fract(q) - 0.5 - 0.26 * vec2(sin(TURN * (t * floor(4.0 + 5.0 * k) + h * 9.0)), cos(TURN * (t * floor(3.0 + 6.0 * h) + k)));
  float r = length(g) * size, wide = 1.6 + 3.4 * k * k;
  return smoothstep(wide + 1.0, wide * 0.25, r) * mix(0.75, 0.25, k * k) * (0.6 + 0.4 * sin(TURN * (t * floor(9.0 + 8.0 * h) + k)));
}
void main() {
  vec2 p = uFrom.xy + vec2(vUv.x, 1.0 - vUv.y) * uFrom.zw;
  float lod = uNow.y, t = uNow.x * TURN / ROUND, hidden = 0.0;
  vec3 c = far(p, max(0.0, lod - 1.0));
  if (p.y < 632.0) {
    vec2 a = (p - vec2(180, 60)) / vec2(620, 420), away = (p - uTime.xy) / (uTime.zw * 1.15);
    float lit = exp(-dot(a, a)) * uOpen.z * (1.0 - exp(-dot(away, away)));
    if (lit > 0.02) c += vec3(1.0, 0.74, 0.36) * lit * (pollen(p, 120.0, 1.3) + pollen(p + 61.0, 84.0, 7.9));
  }
  // The wind bends a plant the more, the higher it stands; its leaves tremble a little for themselves.
  float high = clamp((1200.0 - p.y) / 700.0, 0.0, 1.3), side = smoothstep(420.0, 900.0, p.x) - smoothstep(1000.0, 1300.0, p.x);
  float bend = mix(p.x < 960.0 ? uSway.x : uSway.z, uSway.y, clamp(side, 0.0, 1.0)) * high * high;
  vec2 q = p - vec2(bend, abs(bend) * 0.10);
  if (p.y > 340.0) {
    vec2 leaf = vec2(sin(t * 29.0 + p.x * 0.021 + p.y * 0.013), sin(t * 37.0 + p.x * 0.017 - p.y * 0.019)) * vec2(0.5, 0.9);
    vec4 near = textureLod(uMid, (q + leaf - vec2(0, 344)) / vec2(1920, 736), lod);
    near.a *= step(344.0, q.y); near.rgb *= step(344.0, q.y);
    near = over(p.x < 960.0 ? petals(uLeft, q, LEFT, uOpen.x, 0.0) : petals(uRight, q, RIGHT, uOpen.y, 1.0), near);
    // Two blossoms close to us, out of focus.
    float close = (1240.0 - p.y) / 400.0;
    if (p.y > 730.0) { vec4 front = textureLod(uFront, (p - vec2(uSway.w * close, 720)) / vec2(1920, 360), max(0.0, lod - 1.0)); near = over(front, near); hidden = front.a; }
    c = c * (1.0 - near.a) + near.rgb;
  }
  // First light is cool and dim; the day comes with the time that goes.
  c = mix(mix(vec3(dot(c, vec3(0.3, 0.6, 0.1))), c, 0.74) * vec3(0.50, 0.60, 0.80), c, uNow.z);
  // The sky above the wood keeps back.
  c *= 1.0 - 0.42 * smoothstep(120.0, -330.0, p.y);
  vec2 s = (p - vec2(-160, -120)) / vec2(1500, 900);
  c = 1.0 - pow(1.0 - min(c, 0.985), 1.0 + uNow.w * vec3(0.66, 0.36, 0.12) * (0.45 + 0.75 * exp(-dot(s, s))));
  // Behind the time it is dusk.
  vec2 d = (p - uTime.xy) / uTime.zw; float dusk = exp(-pow(dot(d, d), 1.25));
  c = pow(max(c, 0.0), vec3(1.0 + 0.50 * dusk)) * (1.0 - 0.46 * dusk);
  if (uGust.z > 0.0) { vec2 e = vec2((vUv.x - 0.5) / 0.62, (vUv.y - 0.89) / 0.17); c *= 1.0 - uGust.z * exp(-pow(dot(e, e), 1.2)); }
  // A drop of dew, clear and round: the garden is upside down in it.
  vec2 w = p - uDrop.xy; float r = length(w) / max(uDrop.z, 0.01);
  if (uDrop.z > 0.3 && r < 14.0) {
    if (r < 1.25) {
      vec2 n = w / uDrop.z; vec3 in_ = textureLod(uFar, vec2((p.x - n.x * 240.0) / 1920.0, (700.0 - n.y * 330.0 + 432.0) / 1512.0), 2.0).rgb;
      in_ = in_ * (1.25 - 0.75 * smoothstep(0.55, 1.0, r)) + vec3(1.0, 0.93, 0.78) * (smoothstep(0.30, 0.10, length(n + vec2(0.36, 0.42))) + 0.35 * smoothstep(0.45, 0.0, length(n - vec2(0.30, 0.50))));
      c = mix(c, in_, smoothstep(1.0 + 0.8 / uDrop.z, 1.0 - 0.8 / uDrop.z, r) * (1.0 - hidden));
    }
    vec2 g = abs(w + uDrop.z * vec2(0.36, 0.42)) / uDrop.z;
    c += vec3(1.0, 0.86, 0.58) * uDrop.w * (exp(-g.x * 0.55 - g.y * 5.0) + exp(-g.y * 0.55 - g.x * 5.0) + 0.5 * exp(-dot(g, g) * 0.5)) * (1.0 - hidden);
  }
  // A breath of grain, so that no step is seen in the haze.
  ink = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 160.0, 1);
}`;
