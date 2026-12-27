/*
 * Diyas on a river at dawn (alpha.32). The water mirrors the sky in its ripples; every bowl is a card with one of Blender's
 * bowls, and where its flame would be seen in the water is worked out from the very same ripples. Lengths in metres.
 */
/** Rows of cells before us, cells to each side, and how wide a cell is. */
export const DEEP = 32;
export const BESIDE = 34;

const SHARED = `#version 300 es
precision highp float;
uniform vec4 uNow; // how far the morning is (0 to 1, more once the sun is up), seconds, the picture's aspect, its points down
const float EYE = 0.6, LENS = 1.15, HORIZON = 0.5, CELL = 0.8;
const vec2 FLOW = vec2(-0.045, -0.03);
float chance(vec2 p) { vec3 q = fract(p.xyx * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(chance(i), chance(i + vec2(1, 0)), f.x), mix(chance(i + vec2(0, 1)), chance(i + vec2(1, 1)), f.x), f.y);
}
/** How far down the light of a flame reaches, at such a distance. */
float foot(float far) { return -0.15 - 0.12 * min(far, 5.0) - 0.03 * far; }
/** How such a ground rises, across and away. */
vec2 rising(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  float a = chance(i), b = chance(i + vec2(1, 0)), c = chance(i + vec2(0, 1)), k = a - b - c + chance(i + vec2(1, 1));
  return 6.0 * f * (1.0 - f) * vec2(b - a + k * u.y, c - a + k * u.x);
}
/** How the water leans at a place: long swells and small ripples, those too small to be seen from so far left out. */
vec2 lean(vec2 p, float far) {
  vec2 s = vec2(0.0);
  float much = 0.021, often = 2.1, t = uNow.y;
  for (int i = 0; i < 5; i++) {
    vec2 way = vec2(cos(float(i) * 2.4 + 0.5), sin(float(i) * 2.4 + 0.5));
    float left = 1.0 - smoothstep(0.25, 1.1, often * far * far / (uNow.w * 0.5));
    if (left <= 0.0) break;
    s += much * left * rising(p * often + way * t * (0.42 + 0.12 * float(i)));
    much *= 0.82; often *= 1.9;
  }
  return s;
}`;

export const RIVER_NET = `${SHARED}
out vec2 vAt;
void main() {
  vec2 at = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0;
  vAt = vec2((at.x - 0.5) * uNow.z, HORIZON - 1.0 + at.y) / LENS;
  gl_Position = vec4(at * 2.0 - 1.0, 0.0, 1.0);
}`;

export const RIVER_INK = `${SHARED}
in vec2 vAt;
out vec4 ink;
const vec2 SUN = vec2(0.36, 0.0);
float trees(float x, float often) { return 0.55 * noise(vec2(x * often, 3.0)) + 0.3 * noise(vec2(x * often * 3.1, 7.0)) + 0.15 * noise(vec2(x * often * 9.0, 11.0)); }
/** The sky in a direction, with the sun and the misty banks. */
vec3 sky(vec2 d, float soft) {
  float q = min(uNow.x, 1.0), up = max(d.y, 0.0), rise = clamp(uNow.x - 1.0, 0.0, 1.0);
  float warm = exp(-pow((d.x - SUN.x) * 1.15, 2.0));
  vec3 low = mix(vec3(0.050, 0.034, 0.062), mix(vec3(0.34, 0.15, 0.13), vec3(1.05, 0.40, 0.12), warm), q * (0.30 + 0.70 * warm) + 0.2 * rise);
  vec3 middle = mix(vec3(0.013, 0.015, 0.045), vec3(0.120, 0.078, 0.125) + vec3(0.12, 0.05, 0.0) * warm, q);
  vec3 top = mix(vec3(0.0025, 0.0045, 0.018), vec3(0.012, 0.022, 0.070), q);
  vec3 c = mix(low, middle, smoothstep(0.0, 0.13, up));
  c = mix(c, top, smoothstep(0.08, 0.42, up));
  float sun = length(d - vec2(SUN.x, mix(-0.034, 0.052, rise)));
  c += vec3(1.0, 0.42, 0.12) * (0.55 * exp(-sun * 9.0) + 0.5 * exp(-sun * 28.0)) * (0.35 * q + rise);
  c = mix(c, vec3(5.0, 2.7, 0.95), (1.0 - smoothstep(0.030 - soft, 0.030 + soft, sun)) * step(0.001, rise));
  // Two banks, the far one nearly gone in the mist.
  float far = 0.010 + 0.026 * trees(d.x + 4.0, 5.0);
  c = mix(c, mix(vec3(0.006, 0.008, 0.016), low, 0.52), 1.0 - smoothstep(far - soft, far + soft, d.y));
  float near = -0.010 + 0.135 * trees(d.x - 7.0, 3.4) * smoothstep(0.34, 0.95, abs(d.x + 0.06));
  c = mix(c, mix(vec3(0.004, 0.006, 0.012), low, 0.17), 1.0 - smoothstep(near - soft, near + soft, d.y));
  float mist = exp(-pow((d.y - 0.004) / 0.017, 2.0)) * (0.45 + 0.55 * noise(vec2(d.x * 5.0 + uNow.y * 0.02, d.y * 30.0)));
  return mix(c, low * 1.05 + 0.012, 0.55 * mist);
}
void main() {
  vec3 c;
  if (vAt.y >= 0.0) {
    c = sky(vAt, 0.0011);
    vec2 cell = floor(vAt * 300.0);
    float star = chance(cell);
    c += vec3(0.8, 0.9, 1.0) * smoothstep(0.9965, 1.0, star) * (1.0 - smoothstep(0.0, 0.35, length(fract(vAt * 300.0) - 0.5))) * smoothstep(0.12, 0.3, vAt.y) * 0.45 * (1.0 - smoothstep(0.1, 0.7, uNow.x));
  } else {
    float far = EYE / max(-vAt.y, 0.002);
    vec2 s = lean(vec2(vAt.x * far, far) + FLOW * uNow.y, far);
    float flat_ = -vAt.y / sqrt(1.0 + dot(vAt, vAt));
    float mirror = 0.03 + 0.97 * pow(1.0 - clamp(flat_ + s.y * 0.6, 0.0, 1.0), 5.0);
    vec2 to = vec2(vAt.x + s.x * 2.4, abs(-vAt.y - s.y * 2.0));
    c = sky(to, 0.004 + 0.02 * abs(vAt.y)) * mirror + vec3(0.0016, 0.0042, 0.0075) * (0.6 + uNow.x);
    // The sun's path: broken by ripples too small to be told apart.
    float path = exp(-pow((vAt.x - SUN.x) / (0.030 - 0.22 * vAt.y), 2.0)) * smoothstep(-0.44, -0.02, vAt.y);
    c += vec3(1.0, 0.46, 0.14) * path * clamp(uNow.x - 1.0, 0.0, 1.0) * smoothstep(0.35, 0.85, noise(vec2(vAt.x * far * 7.0, far * 9.0 - uNow.y * 1.3)) + 14.0 * s.y) * 0.9;
  }
  c = 1.0 - exp(-c * 1.5);
  ink = vec4(pow(c, vec3(1.0 / 2.2)) + (chance(gl_FragCoord.xy) - 0.5) / 255.0, 1.0);
}`;

export const BOWL_NET = `${SHARED}
out vec2 vPlace;            // on the card, in metres from the bowl's foot
flat out vec3 vBowl;        // where the bowl stands across, how far, how strong it is
flat out vec4 vOwn;         // its picture across and down, its flame's flicker, which way round
uint mixed(uint x) { x ^= x >> 16; x *= 0x7feb352du; x ^= x >> 15; x *= 0x846ca68bu; x ^= x >> 16; return x; }
void main() {
  int row = gl_InstanceID / ${2 * BESIDE + 1}, column = gl_InstanceID % ${2 * BESIDE + 1};
  vec2 origin = FLOW * uNow.y / CELL;
  vec2 cell = floor(origin) + vec2(float(column - ${BESIDE}), float(${DEEP} - 1 - row));
  uvec2 own = uvec2(ivec2(cell) & 255);
  uint seed = mixed(own.x + own.y * 256u + 11u);
  vec4 h = vec4(uvec4(seed, mixed(seed), mixed(seed + 1u), mixed(seed + 2u)) >> 8) / 16777216.0;
  vec2 at = (cell + 0.12 + 0.76 * h.xy - origin) * CELL;
  float there = smoothstep(0.0, 0.05, mix(0.30, 0.66, min(uNow.x, 1.0)) - h.z) * smoothstep(1.02, 1.3, at.y) * (1.0 - smoothstep(20.0, 25.0, at.y));
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  // Up to where its glow ends, down to where its light on the water does.
  vPlace = vec2((corner.x - 0.5) * 0.64, mix(foot(at.y), 0.30, corner.y));
  float t = uNow.y * (5.0 + 3.0 * h.w) + h.x * 90.0;
  vBowl = vec3(at, there);
  vOwn = vec4(floor(h.w * 2.0), floor(fract(h.w * 2.0) * 2.0), 1.0 + 0.07 * sin(t) + 0.05 * sin(t * 2.3 + 1.0), h.y > 0.5 ? 1.0 : -1.0);
  vec2 seen = vec2(at.x + vPlace.x, vPlace.y - EYE) / at.y;
  gl_Position = there <= 0.0 ? vec4(2.0, 2.0, 0.0, 1.0) : vec4(seen.x * LENS / uNow.z * 2.0, (seen.y * LENS - HORIZON + 0.5) * 2.0, 0.0, 1.0);
}`;

export const BOWL_INK = `${SHARED}
uniform sampler2D uBowls;
in vec2 vPlace;
flat in vec3 vBowl;
flat in vec4 vOwn;
out vec4 ink;
const float WIDE = 0.27, FOOT = 0.115; // a card of the picture, and how much of it stands under the water's line
vec4 bowl(vec2 at) {
  vec2 p = vec2(at.x * vOwn.w / WIDE + 0.5, 1.0 - (at.y / (WIDE * 0.390625) + FOOT));
  if (p.x < 0.01 || p.x > 0.99 || p.y < 0.01 || p.y > 0.99) return vec4(0.0);
  return texture(uBowls, (vOwn.xy + p) * 0.5);
}
void main() {
  float far = vBowl.y, flame = 0.052, q = min(uNow.x, 1.0);
  vec2 seen = vec2(vBowl.x + vPlace.x, vPlace.y - EYE) / far;
  // The glow round the flame.
  float r = length((vPlace - vec2(0.004 * vOwn.w, flame)) * vec2(1.0, 0.85));
  vec3 lit = vec3(1.0, 0.44, 0.13) * (0.34 * exp(-r * r * 520.0) + 0.13 * exp(-r * 21.0)) * vOwn.z;
  vec4 c = vec4(0.0);
  if (vPlace.y < 0.0) {
    // On the water before it: this place, how the water leans here, and how it would have to lean to show us the flame.
    float d = EYE / -seen.y;
    vec2 at = vec2(seen.x * d, d), s = lean(at + FLOW * uNow.y, d);
    vec3 eye = normalize(vec3(-at, EYE)), to = normalize(vec3(vBowl.x - at.x, far - at.y, flame));
    vec3 half_ = eye + to;
    vec2 off = s + half_.xy / half_.z;
    float rough = 0.0028 + 0.0006 * far;
    float glint = exp(-dot(off * vec2(1.0, 0.55), off * vec2(1.0, 0.55)) / rough);
    lit = lit * 0.35 + vec3(1.0, 0.42, 0.11) * glint * 0.95 / (1.0 + pow(far / 3.4, 1.9)) * vOwn.z * (1.0 - smoothstep(0.12, 0.32, abs(vPlace.x))) * smoothstep(foot(far), foot(far) * 0.45, vPlace.y);
    vec4 under = bowl(vec2(vPlace.x + s.x * 0.35, -vPlace.y * 1.02 + s.y * 0.30 * clamp(-vPlace.y * 9.0, 0.0, 1.0)));
    c = under * 0.42;
  }
  vec4 b = bowl(vPlace);
  c = b + c * (1.0 - b.a);
  // Far away a bowl is a point of light.
  float close_ = 1.0 - smoothstep(6.0, 15.0, far);
  c *= mix(0.12, 1.0, close_);
  lit += vec3(1.0, 0.62, 0.26) * exp(-r * r * 9000.0 / (1.0 + far * 0.5)) * (1.0 - close_) * 0.9;
  float edge = (1.0 - smoothstep(0.22, 0.32, abs(vPlace.x))) * (1.0 - smoothstep(0.20, 0.30, vPlace.y));
  ink = vec4(c.rgb * (0.92 + 0.12 * vOwn.z) + lit * edge * (1.0 - 0.25 * q), c.a) * vBowl.z;
}`;
