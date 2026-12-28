/*
 * Snow on a quiet valley (alpha.32): our Blender render of it (valley.py beside its film), taken apart. `dusk` and `night`
 * are the valley without a lamp, as the time begins and as it ends; `lamps` and `lantern` are only the light that the ten
 * houses and the lantern give, and `shares` which part of it comes from which house; `map` says how far each point is and
 * which boughs sway. The smoke, the haze and the snow are made here. Read in points of the picture of 1920 by 1080, from its
 * top left corner.
 */

/** Everything comes round to itself in this many seconds. */
export const ROUND = 120;
/** How many flakes fall. */
export const FLAKES = 3200;
/** Where the houses' light and the lantern's are in the picture: the corner, and the size. */
export const LAMPS = [464, 624, 1152, 304] as const;
export const LANTERN = [0, 416, 944, 656] as const;

const HEAD = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uMap;
uniform vec4 uFrom; // the part of the picture that is seen: its corner from the left and from below, and its size
uniform vec4 uNow; // seconds, how often the pictures are halved, how far the night has come, how bright the lantern is
uniform vec4 uTime; // where the time stands in the picture: its middle, and how far the dark about it reaches
const float TURN = 6.2831853 / ${ROUND.toFixed(1)};
const vec2 SIZE = vec2(1920, 1080);
/** How far a point is: log2 of its metres in 7 parts. The map's upper two thirds. */
float far(vec2 uv) { return textureLod(uMap, vec2(uv.x, clamp(1.0 - uv.y, 0.002, 0.998) * 0.66667), 0.0).r; }
`;

export const VALLEY_INK = `${HEAD}
in vec2 vUv;
uniform sampler2D uDusk, uNight, uLamps, uLantern, uShares;
uniform float uHomes[12]; // how bright each house's lamps are; two more that are none
uniform vec4 uCalls; // the house that has just come up: its place, how much, and how warm the whole village is
out vec4 ink;
float hash(vec2 p) { p = fract(p * vec2(0.1031, 0.1130)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
/** Smooth chance that comes round to itself after so many upwards. */
float noise(vec2 p, float round_) {
  vec2 i = floor(p), f = fract(p); f *= f * (3.0 - 2.0 * f); float a = mod(i.y, round_), b = mod(i.y + 1.0, round_);
  return mix(mix(hash(vec2(i.x, a)), hash(vec2(i.x + 1.0, a)), f.x), mix(hash(vec2(i.x, b)), hash(vec2(i.x + 1.0, b)), f.x), f.y);
}
vec3 light(vec3 c) { return pow(c, vec3(2.2)); }
bool inside(vec2 at) { return all(greaterThan(at, vec2(0))) && all(lessThan(at, vec2(1))); }
vec3 share(int n, vec2 at) { return textureLod(uShares, (clamp(at, 0.004, 0.996) + vec2(n & 1, n >> 1)) * 0.5, 0.0).rgb; }
/** Smoke from a chimney: thin and quick at its foot, wide and torn above; nothing where the house is cold. */
float smoke(vec2 p, vec2 foot, float tall, float seed) {
  vec2 q = (p - foot) * vec2(1, -1) / tall;
  if (q.y < 0.0 || q.y > 1.0 || abs(q.x - 0.12) > 0.5) return 0.0;
  float t = uNow.x, lean = 0.16 * pow(q.y, 1.5) + 0.05 * q.y * sin(q.y * 7.0 - t * TURN * 22.0 + seed), wide = 0.022 + 0.11 * pow(q.y, 0.75);
  float x = (q.x - lean) / wide, n = noise(vec2(x * 0.7 + seed, q.y * 5.0 - t * 0.4), 48.0) * 0.6 + noise(vec2(x * 1.5 + seed * 2.0, q.y * 11.0 - t * 0.8), 96.0) * 0.4;
  return exp(-x * x * 1.3) * smoothstep(0.18, 0.72, n) * smoothstep(0.0, 0.04, q.y) * pow(1.0 - q.y, 1.3);
}
void main() {
  vec2 uv = uFrom.xy + vUv * uFrom.zw;
  float s = uNow.x * TURN, away = far(uv);
  // The boughs near us give a little in the air, each in its own time.
  float sway = textureLod(uMap, vec2(uv.x, 0.66667 + clamp(1.0 - uv.y, 0.006, 0.994) * 0.33333), 0.0).r, own = uv.y * 9.0 + 4.0 * floor(uv.x * 3.0);
  uv += sway * vec2(0.00055 * (sin(s * 17.0 + own) + 0.6 * sin(s * 29.0 + own * 1.7)), 0.0009 * sin(s * 23.0 + own * 1.3 + uv.x * 21.0));
  vec2 at = vec2(uv.x, 1.0 - uv.y), p = at * SIZE;
  vec3 c = light(mix(textureLod(uDusk, at, uNow.y).rgb, textureLod(uNight, at, uNow.y).rgb, uNow.z));
  // The haze over the valley drifts.
  float mist = smoothstep(0.93, 1.0, away) * smoothstep(0.95, 0.62, uv.y) * smoothstep(0.30, 0.55, uv.y);
  c *= 1.0 + 0.36 * mist * (noise(vec2(uv.x * 6.0 + 1.6 * sin(s * 2.0), uv.y * 8.0 + cos(s * 2.0)), 4096.0) + 0.5 * noise(vec2(uv.x * 14.0 - 2.2 * sin(s * 3.0), uv.y * 17.0 + 1.3 * cos(s * 3.0)), 4096.0) - 0.75);
  // The houses, each by its own lamps.
  vec2 l = (p - vec2(${LAMPS[0]}, ${LAMPS[1]})) / vec2(${LAMPS[2]}, ${LAMPS[3]});
  if (inside(l)) {
    float much = 0.0;
    for (int i = 0; i < 4; i++) much += dot(share(i, l), vec3(uHomes[i * 3], uHomes[i * 3 + 1], uHomes[i * 3 + 2]));
    c += light(textureLod(uLamps, l, uNow.y).rgb) * much;
  }
  // The lantern on our own fence, after zero.
  l = (p - vec2(${LANTERN[0]}, ${LANTERN[1]})) / vec2(${LANTERN[2]}, ${LANTERN[3]});
  if (uNow.w > 0.0 && inside(l)) c += light(textureLod(uLantern, l, uNow.y).rgb) * uNow.w * 1.25;
  // What the falling snow gives back of their light.
  vec2 v = (p - vec2(1310, 790)) / vec2(330, 130), h = (p - uCalls.xy) / vec2(1.25, 1.0);
  c += vec3(1.0, 0.46, 0.15) * (0.030 * uCalls.w * exp(-dot(v, v)) + uCalls.z * smoothstep(0.80, 0.92, away) * (0.10 * exp(-dot(h, h) / 5200.0) + 0.05 * exp(-dot(h, h) / 26000.0)));
  if (p.x > 600.0 && p.y > 480.0 && p.y < 860.0) {
    float grey = 0.0;
    grey += smoke(p, vec2(1242, 818), 210.0, 1.0) * uHomes[0]; grey += smoke(p, vec2(1131, 702), 150.0, 5.0) * uHomes[2];
    grey += smoke(p, vec2(1490, 706), 165.0, 9.0) * uHomes[4]; grey += smoke(p, vec2(636, 742), 150.0, 13.0) * uHomes[7];
    c = mix(c, mix(vec3(0.36, 0.38, 0.47), vec3(0.24, 0.25, 0.33), uNow.z), min(0.6, 1.5 * grey));
  }
  c = pow(min(c, 1.0), vec3(1.0 / 2.2));
  // Behind the time the evening is deeper.
  vec2 d = (uv - uTime.xy) / uTime.zw; float deep = exp(-pow(dot(d, d), 1.25));
  c = pow(c, 1.0 + mix(vec3(1.10, 1.00, 0.66), vec3(0.76, 0.70, 0.44), uNow.z) * deep) * (1.0 - mix(0.40, 0.18, uNow.z) * deep);
  ink = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 200.0, 1);
}`;

/** A flake of the falling snow, by its number alone: where it is, how large, and how far out of the lens's reach. */
export const FLAKE_NET = `${HEAD}
uniform vec2 uScreen;
uniform float uSoft; // after zero they are larger and softer
out vec2 vTo;
out vec2 vUv;
flat out vec4 vHow; // how much of it there is, its half width in points, its number, how far it is
flat out vec3 vTint;
float chance(int n, uint salt) { uint h = uint(n) * 374761393u + salt * 668265263u + 1274126177u; h = (h ^ (h >> 13u)) * 1274126177u; return float((h ^ (h >> 16u)) >> 8u) / 16777216.0; }
void main() {
  int n = gl_InstanceID; float a = chance(n, 1u), b = chance(n, 2u), e = chance(n, 3u), g = chance(n, 4u);
  float d = 1.5 * pow(46.0, pow(a, 0.66)), t = uNow.x, wide = d * 1.125;
  // It falls through the picture a whole number of times in a round.
  float falls = max(1.0, floor((0.52 + 0.36 * e) * ${ROUND.toFixed(1)} / (0.6328 * 1.2 * d) + 0.5));
  float down = fract(g + falls * t / ${ROUND.toFixed(1)});
  vec2 uv = vec2(b * 1.16 - 0.08, 1.1 - 1.2 * down);
  float own = e * 40.0;
  uv.x += (0.10 * sin(t * TURN * floor(26.0 + 22.0 * e) + own) + 0.05 * sin(t * TURN * floor(61.0 + 30.0 * g) + own * 2.0) + 0.34 * sin(t * TURN * 9.0 + d * 0.11) + 0.17 * sin(t * TURN * 16.0 + d * 0.2)) / (wide + 1.2);
  float points = uScreen.x / uFrom.z, body = points * (0.0056 + 0.00056 * d) * (0.60 + 0.35 * g + 1.1 * e * e * e) / wide, blur = points * 0.0040 * abs(1.0 / d - 0.030);
  float size = max(0.8, (body + blur) * uSoft);
  float much = pow(body / (body + blur), 0.9) * pow(min(1.0, (body + blur) / 0.8), 1.8) * mix(0.92, 0.62, smoothstep(10.0, 60.0, d));
  // Those before the time are few and dim: its numbers stay the clearest.
  vec2 q = (uv - uTime.xy) / uTime.zw;
  much *= 1.0 - 0.86 * exp(-pow(dot(q, q) * 0.8, 2.0));
  // The lantern's light, on those that fall near it.
  vec2 o = (uv - vec2(0.1995, 0.341)) * vec2(1.7778, 1.0);
  float warm = uNow.w * exp(-dot(o, o) * 44.0) * smoothstep(20.0, 9.0, d);
  vTint = mix(vec3(0.80, 0.84, 0.93), vec3(0.64, 0.71, 0.87), uNow.z) + vec3(0.62, 0.30, 0.02) * warm;
  vTo = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  vec2 to = (uv - uFrom.xy) / uFrom.zw + vTo * (size + 1.0) / uScreen;
  vUv = uFrom.xy + to * uFrom.zw;
  vHow = vec4(much, size + 1.0, own, log2(d) / 7.0);
  gl_Position = much < 0.01 ? vec4(2, 2, 2, 1) : vec4(to * 2.0 - 1.0, 0, 1);
}`;

export const FLAKE_INK = `${HEAD}
in vec2 vTo;
in vec2 vUv;
flat in vec4 vHow;
flat in vec3 vTint;
out vec4 ink;
void main() {
  // Behind a tree or the fence it is not seen.
  float seen = smoothstep(-0.03, 0.03, far(vUv) - vHow.w);
  float r = length(vTo) * vHow.y, turn = atan(vTo.y, vTo.x);
  // Its rim is uneven, as of some crystals that fall together.
  float rim = (vHow.y - 1.0) * (0.93 + 0.045 * sin(turn * 2.0 + vHow.z * 7.0) + 0.035 * sin(turn * 3.0 + vHow.z * 3.0) + 0.03 * sin(turn * 5.0 + vHow.z));
  float a = smoothstep(rim + 0.9, rim * 0.45 - 0.4, r) * vHow.x * seen;
  ink = vec4(min(vTint, 1.0) * a, a);
}`;
