/*
 * The black hole's three drawings (alpha.32). PATHS follows the ray of every pixel back round the hole, bent as
 * Schwarzschild's equations say (its radius is 1 here), and writes down where it met the disc of gas, up to three times,
 * and where in the sky it came from: once for a size, for the camera stands still. SEEN lays the gas on those places as it
 * is at the moment; SHOWN adds the glow round what is bright. CLOUDS makes the gas's own pattern, closed round the disc.
 */
const HEAD = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 vAt;
const float PI = 3.14159265;`;

export const HOLE_NET = `#version 300 es
out vec2 vAt;
void main() {
  vec2 at = vec2(gl_VertexID == 1 ? 2. : 0., gl_VertexID == 2 ? 2. : 0.);
  vAt = at * 2. - 1.;
  gl_Position = vec4(vAt, 0., 1.);
}`;

export const PATHS = `${HEAD}
layout(location = 0) out vec4 one;
layout(location = 1) out vec4 two;
layout(location = 2) out vec4 three;
layout(location = 3) out vec4 sky;
uniform vec4 uPart; // the part of the view this drawing holds: its middle and its half size
const float FAR = 25., HIGH = .1117, LEAN = -.192, WIDE = .43;
void main() {
  vec2 at = uPart.xy + vAt * uPart.zw;
  at = mat2(cos(LEAN), sin(LEAN), -sin(LEAN), cos(LEAN)) * at;
  vec3 p = vec3(0., sin(HIGH), -cos(HIGH)) * FAR, f = -p / FAR, r = normalize(cross(vec3(0., 1., 0.), f));
  vec3 v = normalize(f + WIDE * (at.x * r + at.y * cross(f, r))), h = cross(p, v);
  float pull = -1.5 * dot(h, h);
  // Where it met nothing the last number is far below zero: a point between one that did and one that did not shows no gas.
  const vec4 NONE = vec4(0., 0., 0., -90.);
  vec4 met[3] = vec4[3](NONE, NONE, NONE);
  int n = 0;
  sky = vec4(0.);
  for (int i = 0; i < 520; i++) {
    float far = length(p), dt = clamp(.040 * far * min(1., .25 + abs(far - 1.45)), .005, .9);
    vec3 m = v + p * pull / pow(far, 5.) * dt * .5, q = p + m * dt;
    far = length(q);
    v = m + q * pull / pow(far, 5.) * dt * .5;
    if (p.y * q.y < 0. && n < 3) {
      vec3 on = mix(p, q, p.y / (p.y - q.y));
      float away = length(on.xz);
      vec3 way = normalize(m);
      float along = dot(way.xz, vec2(-on.z, on.x)) / away, quick = min(.62, sqrt(.5 / max(away - 1., .6)));
      // How much its own speed towards us, and the pull it climbs out of, lift or dim its light. Every meeting counts, on
      // the gas or not: else the second of one point would stand beside the first of the next.
      met[n++] = vec4(on.xz, sqrt(max(0., 1. - 1.5 / away)) / (1. + quick * along * .8), abs(way.y));
    }
    p = q;
    if (far < 1.01) break;
    if (far > 40. && dot(p, v) > 0.) { sky = vec4(normalize(v), 1.); break; }
  }
  one = met[0]; two = met[1]; three = met[2];
}`;

export const CLOUDS = `${HEAD}
out vec4 color;
float dot_(vec2 at, vec2 round_) { at = vec2(mod(at.x, round_.x), at.y); return fract(sin(dot(at, vec2(127.1, 311.7)) + round_.y) * 43758.5453); }
float cloud(vec2 at, vec2 many, float seed) {
  float sum = 0., strong = .5;
  for (int i = 0; i < 5; i++) {
    vec2 p = at * many, cell = floor(p), in_ = fract(p), s = in_ * in_ * (3. - 2. * in_), round_ = vec2(many.x, seed);
    sum += strong * mix(mix(dot_(cell, round_), dot_(cell + vec2(1., 0.), round_), s.x), mix(dot_(cell + vec2(0., 1.), round_), dot_(cell + 1., round_), s.x), s.y);
    many *= 2.; seed += 17.; strong *= .56;
  }
  return clamp((sum - .54) * 2.4 + .5, 0., 1.);
}
void main() {
  vec2 at = vAt * .5 + .5;
  color = vec4(cloud(at, vec2(4., 5.), 1.), cloud(at, vec2(9., 34.), 40.), cloud(at, vec2(3., 62.), 80.), 1.);
}`;

export const SEEN = `${HEAD}
out vec4 color;
uniform sampler2D uOne, uTwo, uThree, uSky, uNearOne, uNearTwo, uNearThree, uNearSky, uClouds;
uniform vec4 uView; // its middle and its half size, as uPart
uniform vec4 uFar, uNear;
uniform vec4 uGas;  // the age of the gas, how bright, where the wave is, how strong
vec3 heat(float t) {
  vec3 c = mix(vec3(.05, .006, .001), vec3(.42, .075, .010), clamp(t / .18, 0., 1.));
  c = mix(c, vec3(.95, .30, .055), clamp((t - .18) / .20, 0., 1.));
  c = mix(c, vec3(1., .56, .19), clamp((t - .38) / .22, 0., 1.));
  c = mix(c, vec3(1., .80, .50), clamp((t - .60) / .22, 0., 1.));
  return mix(c, vec3(1., .95, .86), clamp((t - .82) / .33, 0., 1.));
}
vec3 star(vec3 way) {
  // The sky's cells, clear of its two poles; and the numbers of no cell are small, for a small one is not by chance.
  vec2 at = vec2(atan(way.x, way.z), way.y) * 46., cell = floor(at) + 377.;
  vec3 some = fract(sin(vec3(dot(cell, vec2(12.99, 78.23)), dot(cell, vec2(39.35, 11.14)), dot(cell, vec2(73.16, 52.24)))) * 43758.5453);
  float here = step(.93, some.z), strong = pow(fract(some.z * 91.7), 6.) * 2.4 + .12;
  float wide = length(fract(at) - .25 - some.xy * .5);
  return mix(vec3(1., .80, .60), vec3(.72, .84, 1.), fract(some.x * 57.)) * here * strong * (1. - smoothstep(.02, .12, wide));
}
void main() {
  vec2 at = uView.xy + vAt * uView.zw, far = (at - uFar.xy) / uFar.zw * .5 + .5, close = (at - uNear.xy) / uNear.zw;
  float near = uNear.z > 0. ? 1. - smoothstep(.94, .99, max(abs(close.x), abs(close.y))) : 0.;
  close = close * .5 + .5;
  vec4 met[3], sky;
  if (near > .5) { met = vec4[3](texture(uNearOne, close), texture(uNearTwo, close), texture(uNearThree, close)); sky = texture(uNearSky, close); }
  else { met = vec4[3](texture(uOne, far), texture(uTwo, far), texture(uThree, far)); sky = texture(uSky, far); }
  vec3 sum = vec3(0.);
  float through = 1.;
  for (int i = 0; i < 3; i++) {
    float r = length(met[i].xy);
    if (met[i].w < 0. || r < 2.7 || r > 16.5) continue;
    float turn = atan(met[i].y, met[i].x) / (2. * PI), x = (r - 3.) / 12.5, pace = .514 * pow(3. / r, 1.5) * 12. / (2. * PI), gas = 0.;
    // Two ages of the same gas, one fading as the other comes: no beginning and no end.
    for (float half_ = 0.; half_ < .9; half_ += .5) {
      float age = fract(uGas.x + half_) - .5, there = turn - pace * age + half_ * .74;
      vec3 broad = textureLod(uClouds, vec2(there + .31, x), 0.).xyz - .5;
      vec3 fine = textureLod(uClouds, vec2(there, x + .05 * broad.x), 0.).xyz - .5;
      gas += (1. - abs(age * 2.)) * dot(fine, vec3(3.0, 2.6, 1.7));
    }
    float thick = exp(.80 * gas - .35) * smoothstep(2.8, 3.5, r) * (1. - smoothstep(6.5, 15.5, r + 1.6 * gas));
    float warm = pow(3. / r, .75), wave = uGas.w * exp(-pow((r - uGas.z) / 1.3, 2.));
    vec3 shine = heat(clamp(.96 * warm * pow(met[i].z, 1.1) + .05 * gas + .25 * wave, 0., 1.15)) * thick * pow(warm, 1.7) * pow(met[i].z, 2.2) * 1.85 * (uGas.y + 2. * wave);
    float body = 1. - exp(-thick * 1.5 / (met[i].w + .12));
    sum += shine * through * body;
    through *= 1. - body * .92;
  }
  if (sky.w > .5) sum += star(normalize(sky.xyz)) * through;
  color = vec4(min(sum, vec3(24.)), 1.);
}`;

export const SHOWN = `${HEAD}
out vec4 color;
uniform sampler2D uSeen;
uniform vec4 uQuiet;   // the ground of the numbers: its middle and half size, in the picture's own measure
uniform float uStill, uSize;
vec3 soft(vec2 at, float lod) {
  vec2 px = exp2(lod) / vec2(textureSize(uSeen, 0));
  vec3 sum = textureLod(uSeen, at, lod).rgb * 2.;
  for (int i = 0; i < 4; i++) { float a = float(i) * PI / 2. + .7; sum += textureLod(uSeen, at + vec2(cos(a), sin(a)) * px * .9, lod).rgb; }
  return sum / 6.;
}
void main() {
  vec2 at = vAt * .5 + .5;
  float base = log2(uSize / 1080.);
  vec3 c = texture(uSeen, at).rgb + .10 * soft(at, 2.6 + base) + .055 * soft(at, 4.6 + base) * vec3(1., .78, .58) + .022 * soft(at, 6.6 + base) * vec3(1., .58, .32);
  vec2 off = (vAt - uQuiet.xy) / uQuiet.zw;
  c *= 1. - uStill * (1. - smoothstep(.35, 1.25, length(off)));
  c = clamp(c * (2.51 * c + .03) / (c * (2.43 * c + .59) + .14), 0., 1.);
  float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5;
  color = vec4(pow(c, vec3(1. / 2.2)) + grain / 255., 1.);
}`;
