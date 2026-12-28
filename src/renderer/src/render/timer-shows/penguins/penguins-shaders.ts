/*
 * Penguin slide (alpha.32): our Blender render of a slide of ice over an evening sea (slide.py and layers.py beside its
 * film), and the ten who use it, each a picture with clear ground about it. Three programs draw them: the place with its
 * water; every picture, shade, ring and puff of snow, in the order they are given; and drops of water and flakes of snow.
 * All is told in the points of the render, 1920 by 1080, from its top left corner.
 */

/** The pictures one frame can have, and the numbers told of each. */
export const MOST = 150;
export const TOLD = 16;
/** What a picture is: one of them, or something drawn without one. */
export const KIND = { bird: 0, shade: 1, ring: 2, puff: 3, collar: 4 } as const;
/** Drops in one splash, and flakes in the air. */
export const DROPS = 260;
export const FLAKES = 150;

const SEEN = `
uniform vec4 uFrom; // the part that is seen: its corner, and how many points across and down
uniform vec4 uTime; // seconds; how far the evening has come; the front water's height; how it heaves
uniform vec4 uQuiet; // where the numbers stand: the middle, and half the size
float hash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 97.31); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f *= f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y); }
/** The sun goes down as the time goes: its light is less, and redder; the shade is a deeper blue. */
vec3 evening(vec3 c) { float l = dot(c, vec3(0.3, 0.55, 0.15)); return c * mix(vec3(1), mix(vec3(0.78, 0.81, 0.93), vec3(1.0, 0.895, 0.83), smoothstep(0.10, 0.75, l)), uTime.y); }
/** The height of the front water at a place. */
float level(float x) { return uTime.z + 3.0 * sin(x * 0.011 + uTime.x * 1.1) + 1.6 * sin(x * 0.031 - uTime.x * 1.7) + uTime.w * sin(x * 0.0062 - uTime.x * 5.0); }
`;
const HEAD = `#version 300 es
precision highp float;
precision highp int;
${SEEN}`;

export const PLACE_INK = `${HEAD}
in vec2 vUv;
uniform sampler2D uPlace, uWide, uMap;
uniform float uSharp; // how often the place is halved
out vec4 ink;
vec3 place(vec2 p) { return textureLod(uPlace, p / vec2(1920, 1080), uSharp).rgb; }
/** The render, and past its sides the wide one. */
vec3 around(vec2 p) {
  p.y = max(p.y, 2.0); vec3 c = vec3(0);
  float side = min(p.x, 1920.0 - p.x), has = smoothstep(0.0, 70.0, side);
  if (uFrom.z < 1921.0) has = 1.0;
  if (has > 0.0) c = place(p);
  if (has < 1.0) c = mix(textureLod(uWide, vec2((p.x + 64.0) / 3456.0, p.y / 1080.0), 0.0).rgb, c, has);
  return c;
}
void main() {
  vec2 p = uFrom.xy + vec2(vUv.x, 1.0 - vUv.y) * uFrom.zw; float t = uTime.x;
  vec2 is = all(lessThan(abs(p - vec2(960, 540)), vec2(960, 540))) ? textureLod(uMap, p / vec2(1920, 1080), 0.0).rg : vec2(1, step(520.0, p.y));
  float water = is.y * smoothstep(506.0, 540.0, p.y);
  float face = level(p.x), front = smoothstep(face - 1.5, face + 1.5, p.y);
  vec3 c;
  if (water > 0.01 || front > 0.0) {
    // The sea moves: each place shows what is a little beside it, more so near us.
    float near = (p.y - 500.0) / 500.0; vec2 q = vec2(p.x, (p.y - 500.0) * 2.6) / (14.0 + 60.0 * near);
    float n = noise(q + vec2(t * 0.35, -t * 0.55)) + 0.6 * noise(q * 2.1 + vec2(-t * 0.5, t * 0.7)) - 0.8;
    vec2 by = vec2(4.0, 9.0) * near * n;
    if (front > 0.0) {
      // Near us the water stands before the foot of the ice: the render's own sea, laid on from the right.
      vec2 s = p; s.x = 1475.0 + abs(mod(p.x * 0.9, 460.0) - 230.0); s.y = 962.0 + clamp(p.y - face, 0.0, 90.0); vec3 sea = place(s + by) * 0.95;
      float edge = p.y - face; sea += vec3(0.13, 0.14, 0.17) * exp(-pow(edge / 3.0, 2.0)) * smoothstep(0.35, 0.8, noise(vec2(p.x * 0.05 + t, t)));
      c = mix(around(p + by * water), sea, front * smoothstep(1500.0, 1405.0, p.x));
    } else c = around(p + by * water);
    c += vec3(0.95, 0.62, 0.36) * 0.16 * water * smoothstep(0.42, 0.75, n) * smoothstep(1100.0, 2100.0, p.x) * near;
  } else c = around(p);
  if (p.y < 0.0) {
    // The sky goes on over the render: deeper, with the same long clouds and a few stars.
    float up = -p.y; vec3 over = 0.5 * (textureLod(uPlace, vec2(p.x / 1920.0 * 0.7 + 0.05, 0.03), 7.5).rgb + textureLod(uPlace, vec2(0.45, 0.03), 8.0).rgb);
    c = mix(mix(c, over, smoothstep(0.0, 110.0, up)), vec3(0.055, 0.085, 0.19), 1.0 - exp(-up / 700.0));
    c = mix(c, c * 1.5 + 0.02, 0.35 * smoothstep(0.55, 0.9, noise(vec2(p.x * 0.0022 + 3.0, p.y * 0.017)) * 0.7 + 0.3 * noise(vec2(p.x * 0.008, p.y * 0.06))) * smoothstep(0.0, 160.0, up));
    vec2 g = floor(p / 46.0), h = p - (g + 0.2 + 0.6 * vec2(hash(g), hash(g + 7.0))) * 46.0; c += 0.55 * smoothstep(0.82, 1.0, hash(g + 3.0)) * exp(-dot(h, h) / 2.2) * (0.75 + 0.25 * sin(t * 1.3 + hash(g) * 40.0)) * smoothstep(100.0, 700.0, up);
  }
  c = evening(c);
  // The glow over the horizon grows as the light goes.
  c += vec3(0.17, 0.065, 0.015) * uTime.y * exp(-pow((p.y - 455.0) / 95.0, 2.0)) * smoothstep(800.0, 1900.0, p.x) * smoothstep(0.80, 0.99, is.x);
  // Behind the numbers it is a deeper dusk.
  vec2 d = (p - uQuiet.xy) / uQuiet.zw; float dusk = exp(-pow(dot(d, d), 1.4) * 0.8);
  c = mix(c, c * vec3(0.44, 0.48, 0.58), dusk);
  ink = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 170.0, 1);
}`;

export const CREW_NET = `${HEAD}
uniform sampler2D uSheet;
layout(location = 0) in vec4 aAt; // where its feet are, how far it is turned, what it is
layout(location = 1) in vec4 aPart; // its place in the sheet
layout(location = 2) in vec4 aFoot; // its feet in that, and how large one of its pixels is, across and up
layout(location = 3) in vec4 aHow; // how far away, the water it stands in, how much of it is there, how far over its feet it turns
out vec2 vSheet, vAt; out vec4 vHow; flat out float vKind;
void main() {
  vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1), v = q * aPart.zw - aFoot.xy;
  v.y += aHow.w; v *= aFoot.zw; float s = sin(aAt.z), c = cos(aAt.z);
  vec2 p = aAt.xy + vec2(c * v.x - s * v.y, s * v.x + c * v.y) - vec2(0, aHow.w * aFoot.w);
  vAt = p; vKind = aAt.w; vHow = aHow; vSheet = aAt.w < 0.5 ? (aPart.xy + q * aPart.zw) / vec2(textureSize(uSheet, 0)) : q * 2.0 - 1.0;
  vec2 u = (p - uFrom.xy) / uFrom.zw; gl_Position = vec4(u.x * 2.0 - 1.0, 1.0 - u.y * 2.0, 0, 1);
}`;

export const CREW_INK = `${HEAD}
in vec2 vSheet, vAt; in vec4 vHow; flat in float vKind;
uniform sampler2D uSheet, uMap, uPlace;
out vec4 ink;
float mapped(vec2 p) { return textureLod(uMap, p / vec2(1920, 1080), 0.0).r; }
void main() {
  float a = vHow.z, t = uTime.x; int kind = int(vKind + 0.5); vec4 c = vec4(0); vec2 q = vSheet;
  if (kind == ${String(KIND.bird)}) {
    c = texture(uSheet, q);
    // What stands nearer to us hides it: the slide's rim, a heap of snow.
    if (vHow.x > 0.0) c *= smoothstep(-0.035, -0.012, mapped(vAt) - (vHow.x - 4.5) / 4.5);
    if (vHow.y > 0.0) {
      float down = vAt.y - vHow.y - 2.0 * sin(vAt.x * 0.09 + t * 2.0);
      c.rgb *= mix(1.0, 0.55, smoothstep(-16.0, 0.0, down)); c *= 1.0 - smoothstep(-1.0, 1.2, down);
    }
    c.rgb = evening(c.rgb);
  } else if (kind == ${String(KIND.shade)}) {
    // The shade right under someone, blue as the evening is.
    float r = dot(q, q); c = vec4(vec3(0.045, 0.075, 0.17), 1) * exp(-r * 2.6) * (1.0 - smoothstep(0.7, 1.0, r));
    if (vHow.x > 0.0) c *= smoothstep(-0.05, -0.02, mapped(vAt) - (vHow.x - 4.5) / 4.5);
  } else if (kind == ${String(KIND.ring)}) {
    // Rings running out: each lifts the light on one side and takes it on the other.
    float r = length(q), w = vHow.y, band = exp(-pow((r - 0.86) / 0.07, 2.0)) + 0.6 * exp(-pow((r - 0.62) / 0.06, 2.0)) + 0.35 * exp(-pow((r - 0.40) / 0.05, 2.0));
    float lit = 0.5 + 0.5 * sin(atan(q.y, q.x) * 3.0 + w * 9.0) * 0.5; vec3 pale = evening(vec3(0.74, 0.74, 0.86)) * lit; c = vec4(pale, 0.75) * band * 0.62 * (1.0 - smoothstep(0.9, 1.0, r));
  } else if (kind == ${String(KIND.puff)}) {
    float r = length(q), n = noise(q * 2.4 + vHow.y * 17.0) * 0.6 + noise(q * 5.5 - vHow.y * 31.0) * 0.4; float has = smoothstep(1.0, 0.25, r + 0.5 * (n - 0.5)) * 0.8;
    c = vec4(evening(mix(vec3(0.56, 0.60, 0.76), vec3(0.98, 0.86, 0.78), smoothstep(-0.7, 0.7, q.x - 0.6 * q.y + n - 0.5))) * has, has);
  } else {
    // The water that closes round one who swims.
    float r = length(q), n = noise(vAt * vec2(0.045, 0.11) + vec2(t * 0.9, -t * 0.6)), foam = exp(-pow((r - 0.66 - 0.22 * n) / 0.07, 2.0)) * smoothstep(-0.3, 0.35, q.y) * smoothstep(0.25, 0.75, noise(vAt * 0.06 - t * 0.7));
    float under = (1.0 - smoothstep(0.62, 0.95, r)) * smoothstep(-0.05, 0.12, q.y); vec2 s = vec2(1475.0 + abs(mod(vAt.x * 0.9, 460.0) - 230.0), 985.0 + 50.0 * q.y) + 7.0 * (n - 0.5);
    c = vec4(evening(textureLod(uPlace, s / vec2(1920, 1080), 0.0).rgb * (0.70 + 0.35 * smoothstep(0.1, 0.7, q.y))), 1) * under; vec3 pale = evening(vec3(0.62, 0.65, 0.78)); c = c * (1.0 - foam * 0.42) + vec4(pale, 1) * foam * 0.42;
  }
  ink = c * a;
}`;

export const DROPS_NET = `${HEAD}
uniform vec4 uSplash; // where it is, how high it goes, seconds since; no height at all: these are flakes
uniform vec2 uSalt; // which splash it is, and how strong
out vec2 vIn; out vec4 vHas; flat out float vKind;
float some(float n, float k) { return hash(vec2(n * 1.37 + k * 17.3, uSalt.x * 3.1 + k * 5.7 + 0.5)); }
void main() {
  float n = float(gl_InstanceID); vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0, p, size; float turn = 0.0; vIn = q; vHas = vec4(0); vKind = 0.0;
  if (uSplash.z <= 0.0) {
    // A flake: how near it is says how large, how fast and how soft.
    float near = some(n, 1.0), wind = uTime.x * (9.0 + 26.0 * near), fall = uTime.x * (24.0 + 62.0 * near); near *= near;
    vec2 room = uFrom.zw + 60.0; p = uFrom.xy - 30.0 + mod(vec2(some(n, 2.0) * room.x - wind + 16.0 * sin(uTime.x * 0.6 + n), some(n, 3.0) * room.y + fall), room);
    float r = (1.5 + 5.5 * near * near) * max(1.0, uFrom.w / 1500.0); size = vec2(r); vec2 d = (p - uQuiet.xy) / (uQuiet.zw * 1.05); vec2 e = min(p - uFrom.xy, uFrom.xy + uFrom.zw - p);
    vHas = vec4(evening(vec3(0.86, 0.80, 0.84)), mix(0.75, 0.30, near) * smoothstep(0.7, 1.4, dot(d, d)) * smoothstep(0.0, 40.0, min(e.x, e.y)) * uSalt.y); vKind = 3.0;
  } else {
    float high = uSplash.z, a = uSplash.w, life = sqrt(high / 420.0); a /= life; // a higher one lasts longer
    if (n < 34.0) {
      // Spray, fine as mist.
      float r = some(n, 1.0), side = some(n, 2.0) * 2.0 - 1.0; float s = high * (0.10 + 0.16 * r) * (0.5 + a); size = vec2(s); p = uSplash.xy + vec2(side * high * (0.18 + 0.42 * a), -high * (0.05 + 0.75 * some(n, 3.0) * max(0.0, 3.6 * a * (1.12 - a)) * (1.0 - 0.6 * abs(side)))); vKind = 2.0;
      vHas = vec4(r, some(n, 4.0), a, uSalt.y * 0.30 * smoothstep(0.02, 0.2, a) * smoothstep(1.35, 0.5, a));
    } else {
      // Drops, thrown up and out; long as they fly, round as they turn.
      float side = some(n, 1.0) * 2.0 - 1.0, v = 0.55 + 0.75 * some(n, 2.0) * (1.0 - 0.45 * abs(side)), late = 0.10 * some(n, 3.0), b = max(0.0, a - late) * (1.0 + 0.25 * some(n, 4.0));
      vec2 way = vec2(side * high * 0.62, -4.0 * high * v * (1.0 - 2.0 * b)); p = uSplash.xy + vec2(side * high * (0.14 + 0.62 * b), -4.0 * high * v * b * (1.0 - b) + (some(n, 5.0) - 0.5) * high * 0.10);
      float r = (high * (0.0030 + 0.0075 * pow(some(n, 6.0), 4.0)) + 1.0) * (1.1 - 0.4 * b); turn = atan(way.y, way.x); size = vec2(r * (1.0 + 2.2 * min(1.0, length(way) / (3.0 * high))), r); vKind = 0.0;
      vHas = vec4(some(n, 7.0), some(n, 8.0), 0, uSalt.y * step(0.001, b) * smoothstep(1.04, 0.93, b) * 0.95);
    }
  }
  float s = sin(turn), c = cos(turn); vec2 o = q * size; p += vec2(c * o.x - s * o.y, s * o.x + c * o.y);
  vec2 u = (p - uFrom.xy) / uFrom.zw; gl_Position = vHas.w <= 0.002 ? vec4(2, 2, 2, 1) : vec4(u.x * 2.0 - 1.0, 1.0 - u.y * 2.0, 0, 1);
}`;

export const DROPS_INK = `${HEAD}
in vec2 vIn; in vec4 vHas; flat in float vKind;
uniform vec2 uSalt;
out vec4 ink;
void main() {
  vec2 q = vIn; float r = length(q), a = vHas.w; vec3 c;
  if (vKind > 2.5) { c = vHas.rgb; a *= smoothstep(1.0, 0.15, r); }
  else if (vKind > 1.5) { float n = noise(q * 1.8 + vHas.xy * 40.0 + vec2(0, vHas.z * 2.0)) * 0.6 + noise(q * 4.6 + vHas.yx * 70.0) * 0.4; a *= smoothstep(1.0, 0.1, r + 0.55 * (n - 0.5)) * (0.45 + n); c = evening(mix(vec3(0.60, 0.66, 0.82), vec3(1.0, 0.85, 0.74), smoothstep(-0.6, 0.8, q.x - q.y * 0.4))); }
  else { a *= smoothstep(1.0, 0.70, r); float lit = smoothstep(0.9, -0.2, length(q - vec2(0.25, -0.2))); c = evening(mix(vec3(0.34, 0.46, 0.60), mix(vec3(0.90, 0.92, 1.0), vec3(1.0, 0.86, 0.70), vHas.x), 0.35 + 0.65 * lit)); }
  ink = vec4(c, 1) * a;
}`;
