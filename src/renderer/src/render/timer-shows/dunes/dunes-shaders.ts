/*
 * Desert dunes in the wind (alpha.32): our Blender render of a great dune (dunes.py, layers.py beside its first picture).
 * `day` and `low` are it in the light of a high and of a low sun, `eve` without the sun; `map` says how high the sun must
 * stand to reach a point (red, 15 degrees at most), how far it is outside the dune's outline (green) and what sways (blue); `wind` is noise that goes
 * round: clouds, the hair of blown sand, gusts. The sand is thin sheets that hang on the crest, in the render's own camera.
 */

/** Everything comes round to itself in this many seconds. */
export const ROUND = 1200;
/** How many points tell the crest, how many sheets of sand hang on it and how many steps each is long; how many grains fly. */
export const CREST_POINTS = 72;
export const SHEETS = 5;
export const STEPS = 22;
export const GRAINS = 640;
/** The summit, along the crest, and how fast the wind goes from it, both told in the size of its sand. */
const SUMMIT = '254.0';
const SPEED = '4.5';

export const LAND_INK = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uDay, uLow, uEve, uMap, uWind;
uniform vec4 uFrom; // the part of the picture that is seen: its corner from the left and from below, and its size
uniform vec4 uNow; // seconds, how often the pictures are halved, the sun's height in degrees, how low its light is
uniform vec4 uTime; // where the time stands: its middle, and how far the calm about it reaches
uniform vec3 uLate; // how much of the sun is gone everywhere, how calm it is behind the time, and at the top behind a label
out vec4 ink;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
/** What the map says at one of its points: whether the sun reaches it, how far outside the dune it is, what sways. */
vec3 told(ivec2 i) {
  vec3 m = texelFetch(uMap, clamp(i, ivec2(0), ivec2(959, 539)), 0).rgb; float needs = m.r * 15.0;
  return vec3(smoothstep(needs - 0.45, needs + 0.45, uNow.z), m.gb);
}
void main() {
  vec2 uv = uFrom.xy + vUv * uFrom.zw, at = vec2(uv.x, 1.0 - uv.y); float t = uNow.x;
  // Asked at four points, and only then mixed: so an edge of the shade that is also the crest stays clean.
  vec2 g = at * vec2(960, 540) - 0.5, f = fract(g); ivec2 i = ivec2(floor(g));
  vec3 map = mix(mix(told(i), told(i + ivec2(1, 0)), f.x), mix(told(i + ivec2(0, 1)), told(i + 1), f.x), f.y);
  // The grass trembles.
  at.x += map.b * 0.0011 * (sin(t * 6.2831853 * 1.35 + at.x * 60.0) + 0.6 * sin(t * 6.2831853 * 2.3 + at.y * 90.0));
  vec3 day = textureLod(uDay, at, uNow.y).rgb, low = textureLod(uLow, at, max(0.0, uNow.y - 0.4)).rgb, eve = textureLod(uEve, at, max(0.0, uNow.y - 0.4)).rgb;
  // The shade of a dune that is never seen climbs as the sun goes down.
  float beyond = smoothstep(-0.8, 0.8, (map.g - 0.5) * 32.0 / exp2(uNow.y)), sun = max(map.r, beyond) * (1.0 - uLate.x);
  vec3 c = mix(eve * mix(mix(vec3(1.22, 1.08, 0.94), vec3(1.10, 1.02, 0.90), uNow.w), vec3(1), beyond), mix(day, low, uNow.w), sun);
  // Thin clouds, very slowly.
  if (beyond > 0.0) {
    vec2 way = (uv * 2.0 - 1.0) * vec2(0.6, 0.3375); float up = max(0.0, (way.y - 0.035) / length(vec3(way, 1.0))), far = 1.0 / (up + 0.16);
    vec2 q = vec2(way.x * far * 0.23 - t / 600.0, far * 0.21); float a = textureLod(uWind, q, 0.0).r, b = textureLod(uWind, q * vec2(2.0, 3.0) + 0.37, 0.0).r;
    float veil = smoothstep(0.50, 0.92, a * 0.72 + b * 0.36) * smoothstep(0.02, 0.13, up);
    c = mix(c, mix(vec3(0.80, 0.60, 0.50), vec3(0.86, 0.44, 0.33), uNow.w) * (1.0 - 0.35 * uLate.x), veil * beyond * 0.42);
  }
  vec2 d = (uv - uTime.xy) / uTime.zw; c *= 1.0 - uLate.y * exp(-pow(dot(d, d), 1.4)); c *= 1.0 - uLate.z * smoothstep(0.70, 0.90, vUv.y);
  // A breath of grain, so that no step is seen in the sky.
  ink = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 160.0, 1);
}`;

/** What the wind does at a moment, for the sheets and the grains. */
const WIND = `#version 300 es
precision highp float;
precision highp int;
uniform vec4 uFrom; // the part of the picture that is seen: its corner from the left and from below, and its size
uniform vec4 uNow; // seconds, seconds to zero, the sun's height in degrees, how low its light is
uniform vec4 uTime; // where the time stands: its middle, and how far the calm about it reaches
uniform vec3 uAir; // how much the wind blows, how much of the last gust still flies, the screen's height
uniform float uGusts[11]; // how strong the gust is that comes with each of the last ten numbers; the first is that of zero
uniform vec4 uCrest[${String(CREST_POINTS)}]; // a point of the crest in metres, and how large the sand is there
uniform vec2 uAlong[${String(CREST_POINTS)}]; // how far along it is, and how high the sun must stand to reach it
const float TURN = 6.2831853; const vec2 BLOW = vec2(0.9135, -0.4067);
/** A point in metres, in the render's camera: where it is on the screen. */
vec4 seen(vec3 p) {
  vec3 q = p - vec3(0, 0, 4.6); float away = q.y * 0.99939 - q.z * 0.03498, up = q.y * 0.03498 + q.z * 0.99939;
  vec2 at = 0.5 + 0.5 * vec2(q.x / 0.6, up / 0.3375) / away;
  return vec4(((at - uFrom.xy) / uFrom.zw * 2.0 - 1.0) * away, 0, away);
}
/** The gusts at a place of the crest, so many seconds before zero: that of the last numbers, and that of zero. */
vec2 gusts(float along, float togo) {
  float late = along / ${SUMMIT} * 0.62, g = 0.0, first = ceil(togo + late);
  for (int i = 0; i < 3; i++) {
    float n = first + float(i), x = n - togo - late;
    if (n > 0.5 && n < 10.5) g += uGusts[int(n + 0.5)] * smoothstep(0.0, 0.20, x) * exp(-2.8 * x);
  }
  float x = -togo - late * 0.55;
  return vec2(g, x > 0.0 ? uGusts[0] * smoothstep(0.0, 0.7, x) * exp(-0.9 * max(0.0, x - 0.5)) : 0.0);
}
`;

export const SAND_NET = `${WIND}
out vec4 vOn; // how far from the crest, how far along it, how soon it is gone, how much light
out vec4 vHow; // the gusts there, how much blows besides, how much the time wants it calm
flat out float vSheet;
void main() {
  int column = gl_InstanceID % ${String(CREST_POINTS - 1)}, sheet = gl_InstanceID / ${String(CREST_POINTS - 1)}, i = column + (gl_VertexID & 1);
  vec4 crest = uCrest[i]; vec2 more = uAlong[i]; float k = float(sheet), step_ = float(gl_VertexID >> 1) / ${STEPS.toFixed(1)}, t = uNow.x;
  // Three sheets go down with the slope as a fan. Two stand up from the crest, and a gust lets them rise, most of all at the summit.
  bool stands = sheet > 2; float far = (stands ? 18.0 : 9.0) * step_ * step_ - 0.16, togo = uNow.y + far / (stands ? 2.0 * ${SPEED} : ${SPEED}), peak = exp(-pow((more.x - ${SUMMIT} - 28.0) / 40.0, 2.0)); vec2 g = gusts(more.x, togo);
  float rise = stands ? k * 0.38 - 0.55 : k * 0.12 - 0.26, rim = smoothstep(190.0, 260.0, more.x), gone = stands ? 1.0 / (mix(0.20, 0.85, rim) + g.x * mix(0.8, 6.5, peak) + mix(1.3, 6.5, smoothstep(70.0, 230.0, more.x)) * g.y) : 0.30 - 0.03 * k;
  float roll = 0.05 * sin(TURN * (t * 0.35 - far * 0.16 + more.x * 0.031 + k * 0.17)) + 0.035 * sin(TURN * (t * 0.55 - far * 0.27 - more.x * 0.057 + k * 0.25));
  vec3 p = crest.xyz; p.xy += BLOW * far * crest.w; p.z += crest.w * (0.05 + far * (rise + roll) - (stands ? 0.0 : 0.012 * far * far));
  gl_Position = seen(p); vec2 at = (gl_Position.xy / gl_Position.w * 0.5 + 0.5) * uFrom.zw + uFrom.xy, d = (at - uTime.xy) / uTime.zw;
  // What flies higher is in the sun for longer; what sinks behind the crest comes into the dune's own shade.
  float below = tan(radians(uNow.z)), lit = smoothstep(more.y - 0.9, more.y + 0.9, uNow.z + 0.6 * crest.w * far * max(0.0, rise)) * smoothstep(-below - 0.30, -below + 0.16, rise + roll + 0.16 / (max(far, 0.0) + 0.25));
  float ends = smoothstep(0.0, 14.0, more.x) * smoothstep(409.0, 340.0, more.x), calm = mix(1.0, 0.5, smoothstep(11.5, 9.5, togo)) * mix(1.0, 0.2, smoothstep(3.9, 2.3, togo));
  vOn = vec4(far, more.x, gone, lit); vSheet = k;
  // Beyond the summit we see the sheets from their edge: only what stands is left. Where the crest turns away from us, what stands would be seen from its edge.
  ends *= stands ? 1.0 - 0.94 * exp(-pow((more.x - 244.0) / 24.0, 2.0)) : 1.0 - 0.88 * rim;
  vHow = vec4(g * uAir.y * ends, uAir.x * calm * ends * (stands ? 1.0 + 1.6 * rim : 1.0), 1.0 - 0.80 * exp(-pow(dot(d, d), 1.4)));
}`;

export const SAND_INK = `#version 300 es
precision highp float;
in vec4 vOn, vHow;
flat in float vSheet;
uniform sampler2D uWind;
uniform vec4 uNow;
uniform vec3 uAir;
out vec4 ink;
void main() {
  float far = vOn.x, along = vOn.y, k = vSheet, t = uNow.x; bool stands = k > 2.5;
  // What stands goes twice as fast.
  float way = stands ? 0.5 * far : far;
  // Two hairs of sand at two speeds: where both are, it is seen, and so it changes as it goes.
  float a = texture(uWind, vec2(way * 0.0444 - t * 0.2, along * 0.0117 + k * 0.093), 0.8).g, b = texture(uWind, vec2(way * 0.0667 - t * 0.29, along * 0.0273 + k * 0.153 + 0.5), 0.8).g;
  float cloud = texture(uWind, vec2(way * 0.0133 - t * 0.055, along * 0.0125 + k * 0.05)).b, patch_ = smoothstep(0.36, 0.66, cloud);
  float hair = smoothstep(0.66, 1.42, a + b), there = smoothstep(-0.16, -0.02, far) * exp(-max(far, 0.0) * vOn.z) * (stands ? smoothstep(17.7, 11.0, far) : smoothstep(8.9, 6.0, far));
  float gust = vHow.x * 2.4 + vHow.y * 1.7, body = hair * vHow.z * (0.10 + 1.1 * patch_) + (0.22 + 0.78 * hair) * gust;
  if (stands) {
    float smoke = smoothstep(0.30, 0.74, 0.62 * texture(uWind, vec2(way * 0.0333 - t * 0.15, along * 0.0078 + k * 0.29), 1.0).r + 0.38 * b);
    body = (hair * vHow.z * patch_ + (0.06 + 1.1 * smoke) * gust) * 0.5;
  }
  float much = 1.0 - exp(-2.4 * body * there * vHow.w * (1.0 - 0.15 * k * float(!stands)));
  vec3 gold = mix(vec3(0.93, 0.68, 0.38), vec3(0.98, 0.58, 0.25), uNow.w), dim = mix(vec3(0.36, 0.23, 0.17), vec3(0.23, 0.145, 0.145), uNow.w);
  much *= mix(0.32, 0.85, vOn.w);
  ink = vec4(mix(dim, gold, vOn.w), 1) * much;
}`;

export const GRAIN_NET = `${WIND}
out vec3 vOn; // across it and along it, how bright
float hash(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
void main() {
  // Each flies again and again, from another place every time.
  float id = float(gl_InstanceID), h = hash(id + 0.5), rate = floor(mix(700.0, 1300.0, h)) / ${ROUND.toFixed(1)}, flown = uNow.x * rate + hash(id + 71.3), p = fract(flown), one = id * 1.37 + mod(floor(flown), rate * ${ROUND.toFixed(1)}) * 7.13;
  float life = 1.0 / rate, on = pow(hash(one), 1.25) * 46.0; int i = int(on); vec4 crest = mix(uCrest[i], uCrest[i + 1], fract(on)); vec2 more = mix(uAlong[i], uAlong[i + 1], fract(on));
  float quick = mix(2.2, 5.5, hash(one + 3.1)), leap = mix(-0.03, 0.34, pow(hash(one + 5.7), 1.6)); vec2 g = gusts(more.x, uNow.y + p * life);
  float blows = uAir.x * mix(0.34, 0.05, smoothstep(3.9, 2.3, uNow.y + p * life)) + uAir.y * 1.6 * (g.x + g.y), there = smoothstep(hash(one + 9.2), hash(one + 9.2) + 0.12, blows) * smoothstep(0.0, 0.10, p) * smoothstep(1.0, 0.6, p);
  vec4 ends[2];
  for (int j = 0; j < 2; j++) {
    float s = (p + float(j) * 0.007) * life, far = quick * s; vec3 q = crest.xyz; q.xy += (BLOW + vec2(0.0, 0.16 * (hash(one + 1.9) - 0.5))) * far * crest.w;
    q.z += crest.w * (0.05 + leap * far * (1.0 + 1.3 * g.y) - 0.09 * s * s + 0.04 * sin(TURN * (s * 1.1 + h))); ends[j] = seen(q);
  }
  vec2 a = ends[0].xy / ends[0].w, b = ends[1].xy / ends[1].w, shape = vec2(uFrom.z * 1.7777778 / uFrom.w, 1), way = (b - a) * shape; way = length(way) > 1e-5 ? normalize(way) : vec2(1, 0);
  float wide = max(1.1, mix(1.0, 2.2, hash(one + 4.4)) * min(1.6, 26.0 / ends[0].w) * uAir.z * uFrom.w / 1080.0 / uFrom.w) / uAir.z; vec2 side = vec2(-way.y, way.x) / shape * wide, tip = way / shape * wide;
  vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0, at = mix(a - tip, b + tip, c.y * 0.5 + 0.5) + side * c.x, d = ((a * 0.5 + 0.5) * uFrom.zw + uFrom.xy - uTime.xy) / uTime.zw;
  vOn = vec3(c, there * mix(0.25, 0.95, hash(one + 6.6)) * mix(0.10, 1.0, smoothstep(more.y - 0.9, more.y + 0.9, uNow.z)) * (1.0 - 0.9 * exp(-pow(dot(d, d), 1.4))));
  gl_Position = there > 0.0 && ends[0].w > 5.0 ? vec4(at, 0, 1) : vec4(2, 2, 0, 1);
}`;

export const GRAIN_INK = `#version 300 es
precision highp float;
in vec3 vOn;
uniform vec4 uNow;
out vec4 ink;
void main() {
  float much = (1.0 - vOn.x * vOn.x) * (1.0 - vOn.y * vOn.y) * vOn.z;
  ink = vec4(mix(vec3(1.0, 0.80, 0.50), vec3(1.0, 0.68, 0.32), uNow.w), 1) * much;
}`;
