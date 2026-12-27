/*
 * Sunrise over the Himalaya (alpha.32). The mountains are pictures: how the sky lights them, how the sun does, at which height
 * of the sun its light first comes to each place, and how far away it is. From these the light is laid on them for any
 * height of the sun, and its edge creeps down the faces by itself. The clouds are heaps over a plain, looked for along each ray.
 */
/** Our eye and the lens that made the pictures: heights in km, the horizon in heights of the picture from its top. */
export const EYE = 5.35;
export const LENS = 1.15;
export const HORIZON = 0.6;
/** The mountains' picture begins this far down, and nothing is farther than this many km when we move. */
export const FROM = 300 / 1080;

export const HIMALAYA_NET = `#version 300 es
uniform vec4 uFit; // how much of the picture is seen, across and down, and where that begins
out vec2 vAt;
void main() {
  vec2 at = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0;
  vAt = uFit.zw + vec2(at.x, 1.0 - at.y) * uFit.xy;
  gl_Position = vec4(at * 2.0 - 1.0, 0.0, 1.0);
}`;

export const HIMALAYA_INK = `#version 300 es
precision highp float;
uniform sampler2D uLight, uWay, uHeap;
uniform vec4 uNow; // the sun's height in degrees, seconds, how far we have moved aside in km
in vec2 vAt;
out vec4 ink;
const vec2 SUN = vec2(-0.865, -0.503);
const float FLOOR = 4.36, DEEP = 0.62;
float chance(vec2 p) { vec3 q = fract(p.xyx * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
/** How high the clouds stand here, 0 to 1: two sheets that go their own ways, as fine as can be seen from so far. */
float heap(vec2 p, float fine) {
  float t = uNow.y;
  return 0.66 * textureLod(uHeap, p / 9.0 + t * vec2(0.00060, 0.00018), fine).r + 0.34 * textureLod(uHeap, mat2(0.8, 0.6, -0.6, 0.8) * p / 3.7 + t * vec2(0.0011, -0.0005), fine + 1.3).r;
}
vec3 between(vec3 a, vec3 b, vec3 c, float x) { return x < 0.0 ? mix(a, b, max(x + 1.0, 0.0)) : mix(b, c, min(x, 1.0)); }
void main() {
  float sun = uNow.x, day = clamp((sun - 4.0) / 6.0, -1.0, 1.0);
  vec3 rays = between(vec3(2.10, 0.42, 0.26), vec3(2.70, 0.98, 0.38), vec3(2.75, 1.68, 0.90), day);
  vec3 air = between(vec3(0.030, 0.050, 0.110), vec3(0.075, 0.110, 0.205), vec3(0.150, 0.205, 0.330), day);
  float up = (${HORIZON} - vAt.y) / ${LENS}, side = (vAt.x - 0.5) * 16.0 / 9.0 / ${LENS};

  // The sky away from the sun: the Earth's own shadow low down, a rose belt over it that sinks as the sun climbs, deep blue above.
  vec3 low = between(vec3(0.050, 0.072, 0.135), vec3(0.200, 0.180, 0.225), vec3(0.330, 0.400, 0.540), day);
  vec3 top = between(vec3(0.0035, 0.0085, 0.030), vec3(0.008, 0.021, 0.068), vec3(0.012, 0.042, 0.145), day);
  vec3 sky = mix(low, top, smoothstep(-0.03, 0.36, up));
  float belt = exp(-pow((up - 0.17 + 0.012 * sun) / 0.075, 2.0));
  sky += vec3(0.150, 0.052, 0.060) * belt * (1.0 - smoothstep(3.0, 9.0, sun)) * smoothstep(-2.5, 0.5, sun);
  vec2 dot_ = floor(vAt * vec2(480.0, 270.0)), in_ = fract(vAt * vec2(480.0, 270.0)) - 0.5;
  float star = chance(dot_);
  sky += vec3(0.8, 0.9, 1.0) * smoothstep(0.9965, 1.0, star) * (1.0 - smoothstep(0.0, 0.32, length(in_ - 0.3 * vec2(chance(dot_ + 7.0), chance(dot_ + 13.0)) + 0.15))) * smoothstep(0.05, 0.3, up) * 0.5 * (1.0 - smoothstep(-0.8, 2.6, sun));

  // The mountains, moved a little against each other as we drift.
  vec2 at = vec2(vAt.x, (vAt.y - ${FROM}) / ${1 - FROM});
  float near = 0.0;
  for (int i = 0; i < 2; i++) near = texture(uWay, vec2(at.x + ${LENS} * 0.5625 * uNow.z * max(near, 0.24) / 3.0, 0.5 + clamp(at.y, 0.002, 0.998) * 0.5)).r;
  at.x += ${LENS} * 0.5625 * uNow.z * max(near, 0.24) / 3.0;
  float inside = step(0.0, at.y);
  at.y = clamp(at.y, 0.002, 0.998);
  vec4 bySky = texture(uLight, vec2(at.x, at.y * 0.5)) * inside;
  vec4 bySun = texture(uLight, vec2(at.x, 0.5 + at.y * 0.5)) * inside;
  float first = texture(uWay, vec2(at.x, at.y * 0.5)).r;
  first = first * first * 27.0 - 1.0;
  float lit = smoothstep(-0.30, 0.50, sun - first);
  float far = 3.0 / max(near, 0.12);
  vec3 ground = pow(bySky.rgb, vec3(2.2)) * air * 1.25 + pow(bySun.rgb, vec3(2.2)) * rays * lit;
  ground = mix(ground, low * bySky.a, 1.0 - exp(-max(far - 3.0, 0.0) / 42.0));
  vec3 seen = sky * (1.0 - bySky.a) + ground;

  // Snow blown off the highest summit.
  vec2 off = vAt - vec2(0.8125, 0.312);
  float blown = exp(-off.x * 11.0) * smoothstep(0.0, 0.012, off.x) * exp(-pow((off.y + 0.10 * off.x) / (0.006 + 0.16 * off.x), 2.0));
  blown *= smoothstep(0.25, 0.8, texture(uHeap, vec2(off.x * 2.2 - uNow.y * 0.035, off.y * 7.0 + 0.3)).r) * (1.0 - 0.75 * bySky.a);
  seen = mix(seen, air * 1.1 + rays * 0.42 * smoothstep(-0.2, 0.9, sun), clamp(blown * 0.75, 0.0, 1.0));

  // The sea of clouds.
  if (up < -0.012) {
    float a = (${EYE} - FLOOR - 0.5 * DEEP) / -up, deep = DEEP / -up, clear = 1.0, hit = 0.0;
    float fine = max(0.0, log2(a / (21.0 * sqrt(-up))));
    // What is gathered on the way down through them: they have no hard edge.
    for (int i = 0; i < 20; i++) {
      float down = (float(i) + 0.5) / 20.0, t = a + deep * down;
      float thick = clamp((heap(vec2(side * t + uNow.z, t), fine) - 1.0 + down) * 6.0, 0.0, 1.0), here = clear * (1.0 - exp(-3.0 * thick * thick));
      hit += here * t;
      clear -= here;
    }
    hit = min(hit + clear * (a + deep), 60.0);
    vec2 p = vec2(side * hit + uNow.z, hit);
    float here = heap(p, fine), to = heap(p + SUN * 0.22, fine), far_ = heap(p + SUN * 0.8, fine);
    float turned = clamp(0.42 + (here - to) * 2.6 + (here - far_) * 0.7, 0.0, 1.0);
    float bright = smoothstep(-0.5, 1.1, sun - 5.5 + 2.4 * (here - 0.5));
    vec3 cloud = air * (0.30 + 0.95 * here + 0.55 * (turned - 0.42)) + rays * 0.50 * turned * bright;
    cloud = mix(cloud, low, 1.0 - exp(-hit / 38.0));
    // They cover the slopes under their own height, and those behind them, softly.
    float over = FLOOR + DEEP * (heap(vec2(side * far + uNow.z, far), fine) - 0.5) - ${EYE} - up * far;
    seen = mix(seen, cloud, max(smoothstep(-0.09, 0.17, over), smoothstep(0.6, 3.0, far - hit)) * smoothstep(0.012, 0.03, -up));
  }
  seen = 1.0 - exp(-seen * 1.75);
  ink = vec4(pow(seen, vec3(1.0 / 2.2)) + (chance(gl_FragCoord.xy) - 0.5) / 255.0, 1.0);
}`;
