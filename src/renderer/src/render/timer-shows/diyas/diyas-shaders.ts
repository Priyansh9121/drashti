/*
 * The thousand diyas (alpha.32): our Blender render of an old stone kund (diyas.py beside its film), once at dusk with none
 * of its steps' lamps lit and once by night with all of them. The map says when each point gets its light: `KUND_INK` lights
 * it as far as the lamps burn now. `FLAME_NET` places every flame, and the sparks that go from one to the next, up to the
 * number, and into the sky. Places are told in parts of the picture, from its lower left corner; its sky goes on above it.
 */

/** Everything comes round to itself in this many seconds. */
export const ROUND = 24;

const HEAD = `#version 300 es
precision highp float;
precision highp int;
const float TURN = 6.2831853 / ${ROUND.toFixed(1)};
uniform vec4 uFrom; // the part of the picture that is seen: its corner from the left and from below, and its size
uniform vec4 uNow; // seconds, how many of the lamps burn, how long the lighting of all takes in ms, how far all have risen
uniform vec4 uSwell; // the light that goes up the steps with a last number: where it is, how strong, how far aside it reaches, what of it has come to the number
uniform vec4 uTime; // where the time stands: its middle, and half its size
float hash(vec2 p) { p = fract(p * vec2(0.1031, 0.1130)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
/** How strong the swell is at a point that is lit as the lamp \`when\`. */
float swell(float when, float x) { float d = (uSwell.x - when) / 0.17; return exp(-d * d) * uSwell.y * smoothstep(uSwell.z, uSwell.z - 0.16, abs(x - 0.5)); }
`;

export const KUND_INK = `${HEAD}
in vec2 vUv;
uniform sampler2D uDusk, uLit, uMap;
uniform vec4 uHow; // how often the pictures are halved, how near zero it is, how dark it is behind the time
out vec4 ink;
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f *= f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y); }
/** One of the map's three pictures, one under another. */
float part(float n, vec2 at) { return textureLod(uMap, vec2(at.x, (clamp(at.y, 0.003, 0.997) + n) / 3.0), 0.0).r; }
void main() {
  vec2 uv = uFrom.xy + vUv * uFrom.zw; float s = uNow.x * TURN, above = max(0.0, uv.y - 1.0);
  // Over the picture its own sky goes on, softer the higher.
  vec2 at = vec2(uv.x, above > 0.0 ? 0.09 * (1.0 - exp(-above / 0.09)) : 1.0 - uv.y);
  float water = part(2.0, at), halved = max(uHow.x, min(6.5, above * 30.0));
  if (water > 0.01) {
    // Still water breathes: long low waves, finer the farther they are.
    float near = clamp((0.235 - uv.y) / 0.235, 0.06, 1.0); vec2 p = vec2((uv.x - 0.5) / near, 1.0 / near) * vec2(9.0, 5.0);
    at += water * near * vec2(0.0013 * sin(p.y * 2.3 + p.x * 0.6 + s * 11.0) + 0.0005 * sin(p.y * 4.1 - p.x * 1.7 - s * 17.0), 0.0032 * sin(p.y * 1.7 + p.x * 0.9 + s * 9.0));
  }
  vec3 dusk = pow(textureLod(uDusk, at, halved).rgb, vec3(2.2)), lit = pow(textureLod(uLit, at, halved).rgb, vec3(2.2));
  float when = part(0.0, at), over = part(1.0, at) / 3.0 * (1.0 - 0.45 * water), burn = min(1.0, uNow.y);
  float has = smoothstep(max(-0.02, when - 1.75 * over - 0.012), min(1.0, when + 1.75 * over + 0.012), burn);
  // What no lamp lights yet falls into the night; the sky goes there by its own picture.
  float night = smoothstep(0.0, 1.0, burn), stone = 1.0 - smoothstep(0.235, 0.275, over) * smoothstep(0.60, 0.56, 1.0 - uv.y);
  vec3 c = mix(dusk * mix(vec3(1), vec3(0.30, 0.36, 0.52), night * stone), lit, has);
  // Glints come and go on the water.
  if (water > 0.01) c *= 1.0 + water * has * 0.75 * (noise(vec2(uv.x * 46.0 + 2.0 * sin(s * 5.0), uv.y * 90.0 + 2.0 * cos(s * 7.0))) + noise(vec2(uv.x * 95.0 - 2.0 * cos(s * 6.0), uv.y * 60.0 + 2.0 * sin(s * 8.0))) - 0.95);
  // The swell, and at zero all of them at once.
  float more = stone * (1.7 * swell(when, uv.x) + 0.42 * uNow.w * mix(0.55, 1.0, uv.y));
  c = 1.0 - pow(1.0 - min(c, 0.985), 1.0 + vec3(1.0, 0.86, 0.60) * more);
  // Warm haze over the last step, drifting; the swell's light goes through it to the number and gathers there.
  float high = uv.y - 0.55, drift = 0.55 + 0.9 * noise(vec2(uv.x * 5.0 + 1.3 * sin(s), uv.y * 7.0 - 1.1 * cos(s)));
  float haze = smoothstep(-0.03, 0.03, high) * exp(-max(high, 0.0) * 9.0) * drift;
  vec2 t = (uv - uTime.xy) / uTime.zw; float d = dot(t, t), wide = (uv.x - uTime.x) / uTime.z;
  float stream = smoothstep(-0.02, 0.10, high) * smoothstep(uTime.y + uTime.w, uTime.y - 0.6 * uTime.w, uv.y) * exp(-wide * wide * 1.3) * drift;
  c *= exp(-0.5 * above) * (1.0 - uHow.z * exp(-pow(d * 0.55, 1.6)));
  float gold = min(0.85, exp(-d * 0.95) * (0.30 * uHow.y + 0.44 * uSwell.w) + stream * 0.55 * uSwell.w);
  c = c * mix(vec3(1), vec3(0.95, 0.42, 0.10), gold) + vec3(0.200, 0.072, 0.010) * gold;
  c += vec3(1.0, 0.40, 0.10) * haze * (0.018 * night + 0.05 * uNow.w + 0.06 * uSwell.w);
  // A breath of grain, so that no step is seen in the sky.
  ink = vec4(pow(c, vec3(1.0 / 2.2)) + (hash(gl_FragCoord.xy) - 0.5) / 200.0, 1);
}`;

export const FLAME_NET = `${HEAD}
layout(location = 0) in vec4 aLamp; // its wick from the left and from below, how tall its flame is, when it is lit: below 0 for one that always burns
layout(location = 1) in vec4 aFrom; // the same of the lamp that lights it, and chance
uniform vec4 uScreen; // its size in points, what is drawn: 0 flames, 1 sparks that become stars, 2 sparks to the number; and the time since zero in ms, or how near it is
out vec2 vTo;
flat out vec4 vHow; // what it is, how strong, how it leans, points for its height
const float GROW = 700.0, FLIGHT = 900.0, RISEN = 0.62;
void main() {
  float s = uNow.x * TURN, own = aFrom.w, other = fract(own * 57.31), third = fract(own * 913.7), kind = uScreen.z, strong = 1.0, lean = 0.0;
  vec2 foot = aLamp.xy, points = uScreen.xy / uFrom.zw; float tall = aLamp.z, near = step(aLamp.w, -0.5);
  vec4 box = vec4(-1.15, -0.75, 1.15, 2.05);
  if (kind < 0.5) {
    float age = near > 0.5 ? 1e6 : (uNow.y - aLamp.w) * uNow.z;
    if (age > 0.0) {
      // It catches, stands up a little too far, and burns; none of them flickers, each sways in its own time.
      float come = min(1.0, age / GROW), up = uNow.w * RISEN + 0.45 * swell(max(aLamp.w, 0.0), foot.x) * (1.0 - near);
      tall *= (1.0 + 0.5 * sin(come * 3.14159) - pow(1.0 - come, 3.0)) * (1.0 + up) * (1.0 + 0.05 * sin(s * floor(14.0 + 12.0 * own) + other * 40.0) + 0.03 * sin(s * floor(31.0 + 15.0 * other) + own * 40.0));
      lean = (0.075 * sin(s * floor(6.0 + 7.0 * other) + own * 50.0) + 0.045 * sin(s * floor(17.0 + 9.0 * own) + other * 50.0)) * (1.0 - 0.4 * uNow.w);
      strong = 1.0 + 0.5 * up; if (come < 1.0) kind = 0.25 * (1.0 - come);
    } else if (age > -FLIGHT) {
      // A spark on its way to it.
      float way = 1.0 + age / FLIGHT, q = way * way * (3.0 - 2.0 * way); vec2 from = aFrom.xy + vec2(0, 0.7 * aFrom.z);
      foot = mix(from, foot, q) + vec2(0, sin(q * 3.14159) * (0.4 * tall + 0.12 * length((foot - from) * vec2(1.78, 1)))); strong = smoothstep(0.0, 0.12, way); kind = 1.0;
    } else strong = 0.0;
  } else if (kind < 1.5) {
    // At zero one leaves a flame, goes up and stays as a star, over the trees and the roofs.
    float go = clamp((uScreen.w - 120.0 - 900.0 * other) / 2100.0, 0.0, 1.0), q = 1.0 - pow(1.0 - go, 3.0), across = fract(own * 7.77 + third);
    vec2 to = vec2(uFrom.x + uFrom.z * (0.02 + 0.96 * across), mix(0.665, uFrom.y + 0.985 * uFrom.w, third)); float aside = abs(to.x - 0.5);
    if (to.y < mix(0.67, 0.895, smoothstep(0.17, 0.24, aside))) to.x = 0.315 + 0.40 * across;
    foot = mix(foot + vec2(0, tall), to, q) + vec2(sin(q * 6.0 + own * 30.0) * (1.0 - q) * 0.012, 0);
    vec2 t = (foot - uTime.xy) / uTime.zw; float size = 1.0 + 1.7 * other * other;
    strong = smoothstep(0.0, 0.10, go) * (0.70 + 0.22 * sin(s * floor(9.0 + 14.0 * own) + own * 40.0)) * (1.0 - 0.85 * smoothstep(1.5, 0.8, length(t))) * mix(1.0, 0.30 + 0.60 * other * other, q);
    tall = mix(0.018, 0.0065 * size, q);
  } else {
    // In the last ten seconds light goes up from the lamps to the number, and is gone before it.
    float rounds = floor(8.0 + 6.0 * other), age = fract(uNow.x * rounds / ${ROUND.toFixed(1)} + own * 13.0), q = pow(age, 1.5), turn = (own * 2.0 - 1.0) * 1.25;
    vec2 to = uTime.xy + vec2(sin(turn) * 1.1 * uTime.z, -cos(turn) * 1.12 * uTime.w);
    foot = mix(foot + vec2(0, tall), to, q) + vec2(sin(age * 5.0 + own * 40.0) * 0.006 * (1.0 - q), 0);
    strong = 0.85 * sin(age * 3.14159) * smoothstep(0.96, 0.80, age) * uScreen.w; tall = 0.0075 + 0.006 * third;
  }
  // No flame stands in the picture without its lamp.
  if (near > 0.5 && uScreen.z < 0.5) strong *= smoothstep(-0.01, 0.005, foot.y - uFrom.y);
  float px = max(tall * points.y, kind < 0.9 ? 3.0 : 5.0); vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1); vTo = mix(box.xy, box.zw, corner);
  if (kind > 0.9) vTo = (corner * 2.0 - 1.0) * 1.2;
  vHow = vec4(kind, strong, lean, px); vec2 on = (foot - uFrom.xy) / uFrom.zw + vTo * px / uScreen.xy;
  gl_Position = strong < 0.004 || aLamp.z * uNow.z < 0.0 ? vec4(2, 2, 2, 1) : vec4(on * 2.0 - 1.0, 0, 1);
}`;

export const FLAME_INK = `#version 300 es
precision highp float;
in vec2 vTo;
flat in vec4 vHow;
out vec4 ink;
void main() {
  float strong = vHow.y;
  if (vHow.x > 0.9) {
    // A spark: a small hot heart and its light.
    float r = length(vTo), edge = max(0.0, 1.0 - r / 1.2), heart = exp(-r * r * 38.0);
    vec3 c = min(vec3(1), (vec3(1.0, 0.86, 0.58) * heart + vec3(1.0, 0.52, 0.14) * edge * edge * 0.42 * exp(-r * 2.2)) * strong); ink = vec4(c, c.g); return;
  }
  // A flame on its wick: thin and blue at its foot, gold in its heart, orange at its edge and point.
  float v = vTo.y + 0.10, h = clamp(v, 0.0, 1.0), x = vTo.x - vHow.z * pow(h, 1.6), small = clamp(9.0 / vHow.w, 0.0, 1.0);
  float wide = 0.150 * mix(1.0, 1.3, small) * pow(sin(3.14159 * pow(h, 0.62)), 0.92) * (1.0 - 0.30 * h) + 0.004, soft_ = 1.3 / vHow.w;
  float d = abs(x) / (wide + soft_ * 0.5), body = 1.0 - smoothstep(0.62 - 3.0 * soft_, 1.0 + 2.0 * soft_, d); body *= smoothstep(-soft_, soft_ + 0.02, v) * smoothstep(1.0 + soft_, 0.93 - soft_, v);
  float heart = 1.0 - min(1.0, d * d);
  vec3 c = mix(vec3(1.0, 0.47, 0.09), vec3(1.0, 0.92, 0.62), smoothstep(0.0, 0.85, heart * smoothstep(1.02, 0.45, h)));
  c = mix(vec3(0.20, 0.17, 0.42), c, smoothstep(0.02, 0.24, h));
  body *= mix(smoothstep(-0.02, 0.36, h) * 0.86 + 0.10, 1.0, 0.7 * small) * min(1.0, 0.97 * strong);
  float r = length((vTo - vec2(0, 0.42)) * vec2(1.0, 0.75)), edge = max(0.0, 1.0 - r / 1.12);
  vec3 glow = vec3(1.0, 0.45, 0.10) * edge * edge * (0.55 * exp(-r * 3.0) + 0.05) * mix(0.55, 1.0, small) * strong * strong;
  glow += vec3(1.0, 0.60, 0.20) * vHow.x * 2.0 * edge * edge; glow = min(glow, 0.9) * (1.0 - body);
  ink = vec4(c * body + glow, body + 0.5 * glow.g * (1.0 - body));
}`;
