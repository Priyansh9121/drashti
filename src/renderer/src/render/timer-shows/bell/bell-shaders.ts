/*
 * A mandir's brass bell and a diya's flame (alpha.32): our Blender render of them in layers (bell.py beside its film). The
 * bell hangs by itself over the room and is turned about its chain; the flame's light alone lies over the diya, and bends as
 * fire does; at zero the lamps behind wake from the middle outwards. All are read in parts of the picture of 2560 by 1440.
 */
export const ALL_NET = `#version 300 es
out vec2 vUv;
void main() { vUv = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0; gl_Position = vec4(vUv * 2.0 - 1.0, 0, 1); }`;

/** Everything comes round to itself in this many seconds. */
export const ROUND = 24;

export const BELL_INK = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uRoom, uMore, uFlame, uBell;
uniform vec4 uFrom; // the part of the picture that is seen: its corner from the left and from below, and its size
uniform vec4 uNow; // seconds, how far the bell is turned, how far the lamps have woken, how often the room's picture is halved
out vec4 ink;
const vec2 WIDE = vec2(1.7777778, 1);
float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
/** Smooth chance over time that comes round to itself: n values in a round. */
float chance(float n, float seed) { float t = uNow.x / ${ROUND.toFixed(1)} * n, i = floor(t), f = t - i; f = f * f * (3.0 - 2.0 * f); return mix(hash(mod(i, n) + seed), hash(mod(i + 1.0, n) + seed), f) * 2.0 - 1.0; }
vec2 at(vec2 uv) { return vec2(uv.x, 1.0 - uv.y); }
void main() {
  vec2 uv = uFrom.xy + vUv * uFrom.zw;
  // Fire: its strength trembles a little, and its light on the brass with it.
  float strong = 1.0 + 0.05 * chance(96.0, 3.0) + 0.04 * chance(210.0, 9.0);
  vec3 c = textureLod(uRoom, at(uv), uNow.w).rgb, more = textureLod(uMore, at(uv), 0.0).rgb;
  float far = length((uv - vec2(0.52, 0.30)) * WIDE);
  c = mix(c, max(c, more), smoothstep(0.0, 0.35, uNow.z * 1.75 - far));
  c *= mix(1.0, strong, 0.6 * smoothstep(0.9, 0.1, length((uv - vec2(0.48, 0.20)) * WIDE)));
  // The bell, turned about the top of its chain.
  vec2 p = (uv - vec2(0.69489, 1.32257)) * WIDE;
  float s = sin(uNow.y), k = cos(uNow.y);
  vec2 b = vec2(0.69489, 1.32257) + vec2(k * p.x + s * p.y, k * p.y - s * p.x) / WIDE;
  vec2 on = (at(b) * vec2(2560, 1440) - vec2(1300, 0)) / vec2(1000, 1100);
  if (on.x > 0.0 && on.x < 1.0 && on.y < 1.0) {
    vec4 bell = textureLod(uBell, vec2(on.x, max(on.y, 0.002)), uNow.w);
    // The nearer the flame, the more its light is felt; and the lamps' at zero, from below.
    vec3 lit = bell.rgb * mix(1.0, strong, smoothstep(0.75, 0.15, length((b - vec2(0.48, 0.30)) * WIDE)));
    lit = 1.0 - pow(1.0 - min(lit, 0.98), vec3(1.0, 0.86, 0.62) * uNow.z * (0.20 + 0.50 * smoothstep(0.75, 0.30, b.y)) + 1.0);
    c = c * (1.0 - bell.a) + lit;
  }
  // The flame: held at its wick, freer the higher it is; it leans, draws itself out and falls back.
  vec2 q = (at(uv) * vec2(2560, 1440) - vec2(927, 600)) / vec2(600, 640);
  float high = clamp((0.80 - q.y) / 0.56, 0.0, 1.35), free = high * high;
  float lean = 0.050 * chance(36.0, 5.0) + 0.030 * chance(84.0, 2.0), wave = 0.012 * sin(high * 7.0 - uNow.x * 6.2831853 * 78.0 / ${ROUND.toFixed(1)}) * high;
  q.x -= (lean + 0.5 * uNow.y * 0.4) * free + wave;
  q.y = 0.80 - (0.80 - q.y) / (1.0 + step(q.y, 0.80) * (0.07 * chance(54.0, 7.0) + 0.05 * chance(130.0, 1.0)));
  if (min(q.x, q.y) > 0.0 && max(q.x, q.y) < 1.0) {
    // Warm, and with a body: what burns far behind is not seen through it.
    vec3 f = textureLod(uFlame, q, 0.0).rgb * vec3(1.12, 0.98, 0.80) * strong;
    c *= 1.0 - 0.96 * smoothstep(0.2, 0.6, f.g);
    c += (1.0 - 0.6 * c) * f;
  }
  ink = vec4(c, 1);
}`;
