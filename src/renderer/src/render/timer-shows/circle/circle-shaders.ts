/*
 * Circle of light (alpha.32): our Blender render of a lake between hills (ring.py beside its film). `night` is the place in
 * the last of the night and `day` in the first of the morning, both without the ring, the stars and the sun; `light` is what
 * the whole ring's light adds, and `share` from which part of the ring it comes: right, foot, left; `map` says where the sky
 * is, what sways and how much, and where open water is. The ring, the sun, the stars and what the water mirrors of them are
 * drawn here. All is told in the points of the picture of 1920 by 1080, from its top left corner.
 */

/** Everything comes round to itself in this many seconds. */
export const ROUND = 60;

export const CIRCLE_INK = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uNight, uDay, uLight, uShare, uMap;
uniform vec4 uFrom; // the part of the picture that is seen: its corner from the left and from below, and its size
uniform vec4 uNow; // seconds, how often the pictures are halved, how far the morning has come, how light it grows for words
uniform vec4 uRing; // the ring: its middle, its radius, how much of it there is
uniform vec4 uGone; // how far round its light has come, how far that closes, how bright its front is, how many stars are out
uniform vec4 uRun; // the light that runs round at the end: where, how strong; seconds since ten, how strong the points rest
uniform vec4 uSun; // the sun: how high its middle, how much of it is over the hills, how strong; one point of the screen
uniform vec4 uParts; // how much of the ring's light the place gets from its right, its foot and its left; seconds since a number came
uniform vec2 uCalm; // how large the sun is; how calm it is behind words
out vec4 ink;
const vec2 SIZE = vec2(1920, 1080);
const float TURN = 6.2831853, ROUND = ${ROUND.toFixed(1)}, FAR = 789.5; // the last: how high the far edge of the water is
float sq(float v) { return v * v; }
/** smoothstep, which may go down too: from b back to a. */
float ease(float a, float b, float v) { v = clamp((v - a) / (b - a), 0.0, 1.0); return v * v * (3.0 - 2.0 * v); }
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
/** Smooth chance that comes round to itself, so many cells across and up. */
float noise(vec2 p, vec2 cells) {
  vec2 i = floor(p), f = p - i, j = mod(i + 1.0, cells); i = mod(i, cells); f *= f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(vec2(j.x, i.y)), f.x), mix(hash(vec2(i.x, j.y)), hash(j), f.x), f.y);
}
/** The place at a point; over the picture its sky goes on, even. */
vec3 place(vec2 p, float halved) {
  vec2 uv = p / SIZE; halved = max(halved, 6.0 * ease(110.0, 0.0, p.y));
  return mix(textureLod(uNight, uv, halved).rgb, textureLod(uDay, uv, halved).rgb, uNow.z);
}
/** Light laid on: it never grows past white. */
vec3 lay(vec3 c, vec3 l) { return 1.0 - (1.0 - min(c, 0.995)) * exp(-l); }
/** The ring's light at a point; its threads only where it is seen itself: in the water it is so many points softer. */
vec3 ring(vec2 p, float soft) {
  vec2 d = p - uRing.xy; float off = length(d) - uRing.z, away = abs(off);
  if (away > 420.0) return vec3(0);
  float u = fract(atan(d.x, -d.y) / TURN + 1.0), t = uNow.x / ROUND, gone = uGone.x, size = uRing.z / 416.0;
  // It begins as nothing at the top, until it closes; its front is no point, but thins out over a long way.
  float begins = mix(ease(0.0, 0.17, u), 1.0, uGone.y), left = gone + 0.075 * uGone.y - u;
  float body = begins * ease(-0.004, 0.062, left), air = begins * ease(-0.045, 0.085, left);
  float fresh = uGone.z * exp(-max(left - 0.045, 0.0) / 0.075) * ease(-0.02, 0.055, left);
  float run = fract(uRun.x - u), runs = uRun.y * 1.7 * exp(-run / 0.085) * ease(0.0, 0.06, run);
  float bright = 0.72 + 0.55 * fresh + 1.9 * runs;
  // Its heart is thicker here and thinner there, and that flows on too.
  float wide = (2.7 + 0.8 * sin(TURN * (3.0 * u - 2.0 * t)) + 0.5 * sin(TURN * (7.0 * u - 3.0 * t) + 1.0) + 1.3 * fresh) * size * (0.35 + 0.65 * body);
  float thin = max(wide, 0.8 * uSun.w) + soft;
  vec3 l = vec3(5.2, 3.5, 1.75) * body * exp(-sq(off / thin)) * wide / thin * (1.0 + soft * 0.12) * bright;
  if (soft == 0.0) {
    if (away < 30.0) {
      // Fine threads that wind round it and flow on; at its front some of them reach further than others.
      float fine = max(0.75, 0.62 * uSun.w), sum = 0.0;
      for (int i = 0; i < 6; i++) {
        float k = float(i), a = TURN * ((2.0 + k) * u - (1.0 + mod(k * 2.0, 5.0)) * t) + k * 2.4;
        float way = (3.4 + 1.25 * k) * size * (sin(a) + 0.4 * sin(TURN * ((5.0 + 2.0 * k) * u - (2.0 + k) * t) + k * 1.3)) * (1.0 - 0.6 * ease(0.03, 0.0, left));
        float reach = begins * ease(-0.005, 0.05, left + 0.055 * hash(vec2(k, 3.0)) - 0.012);
        sum += exp(-sq((off - way) / fine)) * reach * (0.55 + 0.45 * sin(TURN * (4.0 * u - 3.0 * t) + k * 1.7)) * (0.75 / fine);
      }
      l += vec3(1.3, 0.72, 0.25) * sum * (0.62 + 0.6 * fresh + 0.7 * runs);
      // The hoop itself, fine gold, and its ten beads.
      float hoop = exp(-sq(off / max(1.0, 0.7 * uSun.w)));
      l += vec3(0.62, 0.36, 0.12) * hoop * (1.0 - body);
    }
    // The nearest of its ten beads: it lights up with its number, soft, and keeps some of it.
    float bead = mod(floor(u * 10.0 + 0.5), 10.0), a = TURN * bead / 10.0, age = uRun.z - bead;
    float far = length(d - uRing.z * vec2(sin(a), -cos(a))) / size;
    if (far < 120.0) {
      l += vec3(1.1, 0.68, 0.26) * exp(-sq(far / max(3.6, 0.9 * uSun.w)));
      if (age > 0.0) {
        float on = ease(0.0, 0.42, age) * uRun.w * (1.0 + 0.55 * exp(-age / 0.55));
        l += on * (vec3(2.3, 1.7, 0.95) * exp(-sq(far / 10.0)) + vec3(1.0, 0.56, 0.20) * exp(-far / 20.0) * ease(120.0, 60.0, far));
      }
    }
  }
  // Its light in the air.
  l += vec3(1.0, 0.52, 0.17) * air * (0.62 + 0.42 * fresh + 1.7 * runs) * (0.62 * exp(-away / (11.0 * size)) + 0.20 * exp(-away / (52.0 * size)) * ease(420.0, 220.0, away));
  return l * uRing.w;
}
void main() {
  float SUN = uCalm.x; vec2 uv = uFrom.xy + vUv * uFrom.zw, at = vec2(uv.x, 1.0 - uv.y) * SIZE, p = at;
  float t = uNow.x / ROUND, day = uNow.z;
  // What stands at the shore sways, its tops the most.
  float sways = texture(uMap, at / SIZE).g;
  p.x += sways * 5.0 * (sin(TURN * (9.0 * t) + at.x * 0.012) + 0.6 * sin(TURN * (14.0 * t) + at.x * 0.03 + at.y * 0.01));
  vec3 map = texture(uMap, p / SIZE).rgb;
  // The water: rows of small waves, wider the nearer they are.
  float deep = max(p.y - FAR, 1.0), slope = 0.0; vec2 seen = p;
  if (map.b > 0.01) {
    float row = log(deep) * 21.0, side = (p.x - 960.0) / deep * 3.2 + 64.0;
    slope = noise(vec2(side, row - 64.0 * t), vec2(128, 64)) + noise(vec2(side * 1.7 + 9.0, row * 1.6 + 64.0 * t), vec2(256, 64)) - 1.0;
    // With each of the last numbers a soft ripple goes out from the ring's foot.
    vec2 w = (p - vec2(uRing.x, uRing.y + uRing.z)) * vec2(1.0, 4.0); float out_ = length(w) - 60.0 - 330.0 * uParts.w;
    slope += 0.8 * sin(out_ * 0.11) * exp(-sq(out_ / 60.0)) * exp(-uParts.w * 1.6) * ease(0.0, 0.2, uParts.w);
    seen += map.b * slope * deep * vec2(0.006, 0.014);
  }
  vec3 c = place(seen, uNow.y);
  // The mist drifts over the far water and before the woods.
  float lies = exp(-sq((p.y - 800.0) / 62.0)) * (1.0 - sways), drift = 0.5;
  if (lies > 0.02) {
    drift = 0.62 * noise(vec2(p.x / 210.0 + 8.0 * t, p.y / 46.0 + 4.0 * t), vec2(8, 4)) + 0.38 * noise(vec2(p.x / 90.0 + 16.0 * t, p.y / 24.0 - 8.0 * t), vec2(16, 8));
    c = mix(c, place(p + vec2(0, 14), 5.0) * 1.10, lies * ease(0.36, 0.80, drift) * 0.75);
  }
  // Behind the time the evening of the sky stays, all across.
  float dusk = day * map.r * (0.35 * ease(760.0, 560.0, p.y) + 0.65 * exp(-sq((p.y - 480.0) / 170.0))) * (1.0 - uCalm.y);
  c = pow(max(c, 0.0), vec3(1.0 + 0.30 * dusk)) * (1.0 - 0.27 * dusk);
  // The stars, out one by one.
  if (map.r > 0.5 && uGone.w > 0.0 && p.y < 700.0) {
    vec2 q = p / 40.0, cell = floor(q); float h = hash(cell + 3.1), h2 = hash(cell + 17.7);
    vec2 s = (q - cell - 0.2 - 0.6 * vec2(h2, hash(cell + 41.0))) * 40.0; float much = pow(h2, 5.0), r = max(1.0 + 0.9 * much, 0.62 * uSun.w);
    float is = ease(h, h + 0.02, uGone.w * 0.72) * (1.0 - ease(330.0, 690.0, p.y));
    c = lay(c, mix(vec3(0.62, 0.78, 1.1), vec3(1.1, 0.86, 0.60), step(0.72, hash(cell + 8.0))) * is * (0.35 + 1.7 * much) * pow((1.0 + 0.9 * much) / r, 1.6) * exp(-dot(s, s) / (r * r)) * (0.8 + 0.2 * sin(TURN * (floor(8.0 + 22.0 * h) * t + h2))));
  }
  // Behind words it is calm, and deeper blue.
  vec2 mid = (vUv - 0.5) * vec2(2.0, 4.0);
  c *= 1.0 - vec3(0.62, 0.55, 0.38) * uCalm.y * exp(-sq(sq(mid.x)) - mid.y * mid.y);
  // The sun behind the hills, its light in the air before them, its way on the water.
  if (uSun.y * uSun.z > 0.0) {
    vec2 d = p - vec2(960.0, uSun.x); float far = length(d), over = ease(0.35, 0.65, map.r);
    c = lay(c, uSun.z * uSun.y * (vec3(0.85, 0.36, 0.08) * exp(-max(far - SUN, 0.0) / 24.0) + vec3(0.62, 0.28, 0.07) * exp(-max(far - SUN, 0.0) / 80.0) + vec3(0.26, 0.12, 0.04) * exp(-max(far - SUN, 0.0) / 210.0)) * mix(0.55, 1.0, over));
    float veil = 1.2 * uSun.w + SUN * 0.9 * max(1.0 - uSun.z, 0.0);
    vec3 disc = mix(vec3(1.0, 0.76, 0.38), vec3(1.0, 0.955, 0.78), ease(-SUN * 1.1, SUN * 0.5, -d.y + (uSun.y - 0.5) * 70.0));
    c = mix(c, disc, ease(SUN + veil, SUN - veil, far) * over * min(uSun.z * uSun.z, 1.0));
    if (map.b > 0.01) {
      float low = p.y - (2.0 * FAR - uSun.x), tall = 62.0 + 0.42 * deep, wide = 20.0 + 0.24 * deep;
      float row = (low + slope * (20.0 + 0.55 * deep)) / tall, side = (p.x - 960.0 + slope * 0.16 * deep) / wide;
      c = lay(c, vec3(2.5, 1.55, 0.72) * uSun.z * uSun.y * map.b * exp(-row * row - side * side) * ease(-0.5, 0.75, slope + 0.25));
    }
  }
  // The ring's light on the place, from as far as it has come.
  vec3 from = texture(uShare, p / SIZE).rgb; float gets = dot(from, uParts.xyz) / max(from.r + from.g + from.b, 0.05);
  c = 1.0 - (1.0 - c) * pow(1.0 - min(textureLod(uLight, p / SIZE, 5.0 * ease(110.0, 0.0, p.y)).rgb, 0.98), vec3(gets * mix(1.0, 0.5, day) * uRing.w * mix(1.0, 0.72 + 0.56 * drift, lies)));
  // The ring, and the water's picture of it, drawn out and broken by the waves.
  float foot = uRing.y + uRing.z;
  if (map.b > 0.01 && p.y > foot - 6.0) {
    vec2 q = vec2(p.x + slope * 0.03 * deep, 2.0 * foot - p.y + slope * 0.13 * deep); float soft = 1.5 + 0.026 * (p.y - foot);
    c = lay(c, 0.60 * map.b * ease(foot - 6.0, foot + 5.0, p.y) * (0.10 + 1.25 * ease(-0.45, 0.45, slope)) * (ring(q, soft) + 0.6 * ring(q + vec2(0.0, 0.10 * deep), soft)));
  }
  c = lay(c, ring(at, 0.0));
  // Under words the whole morning grows light.
  c = 1.0 - pow(1.0 - min(c, 0.995), vec3(1.0 + 0.45 * uNow.w));
  ink = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 170.0, 1);
}`;
