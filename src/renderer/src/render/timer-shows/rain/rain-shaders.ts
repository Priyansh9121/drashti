import { STRIKES } from './rain-places';

/*
 * Rain on leaves (alpha.32): our Blender render of them, wet, in the grey light and in the sun. The render also told how far
 * each point of a leaf gives way (map.webp) and where drops strike and run (rain-places.ts). LEAF_INK draws the leaves as they
 * tremble, with the water that runs on them; FALL_NET the threads of the rain, and SPLASH_NET what they throw up.
 */
export const ALL_NET = `#version 300 es
out vec2 vUv;
void main() { vUv = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0; gl_Position = vec4(vUv * 2.0 - 1.0, 0, 1); }`;

const HEAD = `#version 300 es
precision highp float;
`;

/** Everything comes round to itself in this many seconds. */
export const ROUND = 24;
/** How often a place is struck in a round, and when: its number and where in its time it begins. */
export const struck = (i: number): readonly [times: number, begins: number] => [
  5 + ((i * 7) % 5),
  (i * 0.618034) % 1,
];
/** So many threads of rain, the first of them near, and so many drops thrown up where one strikes. */
export const THREADS = 150;
export const THROWN = 12;
/** Water that runs on the leaf, and rounds that a strike sends over it, at the most at once. */
export const BEADS = 6;
export const ROUNDS = 6;
/** How fast it falls, in heights of the picture a second. */
const SPEED = 2.9;

const list = (name: string, of: (i: number) => readonly number[]): string =>
  `const vec4 ${name}[${String(STRIKES.length)}] = vec4[](${STRIKES.map(
    (_, i) =>
      `vec4(${of(i)
        .map((v) => v.toFixed(4))
        .join(', ')})`,
  ).join(', ')});`;
const PLACES = `
${list('PLACE', (i) => [...(STRIKES[i]?.slice(0, 2) ?? []), ...struck(i)])}
${list('LIES', (i) => STRIKES[i]?.slice(2, 6) ?? [])}
/** Seconds since that place was struck last, and how long until it is again. */
vec2 since(int i, float now) { float every = ${ROUND.toFixed(1)} / PLACE[i].z, at = fract(now / every + PLACE[i].w) * every; return vec2(at, every - at); }
float hash(float n) { return fract(sin(n * 12.9898) * 43758.5453); }`;

export const LEAF_INK = `${HEAD}
in vec2 vUv;
uniform sampler2D uMap, uRain, uSun, uHangs;
uniform vec4 uFrom; // the part of the picture that is seen: its corner from the left and from below, and its size
uniform vec4 uNow; // seconds, how much sun, and how many times halved each picture is read
uniform vec2 uGive; // how far the leaf in front gives way, and the two others, in heights of the picture
uniform vec4 uBead[${String(BEADS)}]; // water that runs: where, how large, how much of it is there
uniform vec4 uRound[${String(ROUNDS)}]; // where a drop has struck: where, how far its round has gone, how strong it is
uniform vec4 uLies[${String(ROUNDS)}]; // how the leaf lies there
uniform vec4 uDrop; // the drop at the point: where it hangs, its size, how far it is drawn out
out vec4 ink;
const vec2 WIDE = vec2(1.7777778, 1);
float hash(vec2 p) { p = fract(p * vec2(0.1031, 0.1130)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
vec3 told(vec2 uv) { return textureLod(uMap, vec2(uv.x, 1.0 - uv.y), 0.0).rgb; }
/** Where what is seen there now was in the render: a leaf gives way downwards, and a little to its side. */
vec2 still(vec2 uv) {
  vec2 give = told(uv).rg * uGive;
  return uv + vec2(0.10 * (give.x - give.y), give.x + give.y);
}
vec3 seen(vec2 uv, float soft) {
  vec2 at = vec2(uv.x, 1.0 - uv.y);
  vec3 c = textureLod(uRain, at, max(uNow.z, soft)).rgb;
  return uNow.y > 0.0 ? mix(c, textureLod(uSun, at, max(uNow.w, soft - 0.4)).rgb, uNow.y) : c;
}
/** Water that runs: long the way it goes, clear, a little larger what lies under it, with the light of the others on it. */
vec4 runs(vec2 at, vec4 b) {
  vec2 p = (at - b.xy) * WIDE / b.z;
  // The leaf lies aslant: along its midrib, and across.
  p = vec2(dot(p, vec2(0.79, 0.61)), dot(p, vec2(-0.61, 0.79)));
  p.x *= p.x > 0.0 ? 0.52 : 0.92;
  float turn = atan(p.y, p.x), d = length(p) * (1.0 + 0.07 * sin(turn * 3.0 + b.x * 90.0) + 0.05 * sin(turn * 5.0 + b.y * 70.0));
  if (d > 1.35) return vec4(0);
  vec2 back = vec2(0.79 * p.x - 0.61 * p.y, 0.61 * p.x + 0.79 * p.y);
  vec3 c = seen(b.xy + back * b.z * (0.55 - 0.25 * d * d) / WIDE, 0.6) * mix(1.06, 0.66, smoothstep(0.45, 1.0, d));
  c += vec3(0.10, 0.17, 0.05) * smoothstep(0.25, 0.8, -back.y) * smoothstep(1.0, 0.75, d);
  // The sky lies on it as a bow, high up.
  float bow = smoothstep(0.16, 0.05, abs(length(back - vec2(0.10, -0.30)) - 0.86)) * smoothstep(0.52, 0.18, abs(back.x - 0.02)) * step(0.1, back.y);
  c = mix(c, vec3(0.90, 0.95, 0.93), bow * 0.9);
  return vec4(c, smoothstep(1.0, 0.86, d));
}
void main() {
  vec2 uv = uFrom.xy + vUv * uFrom.zw, at = still(uv);
  float s = uNow.x * 6.2831853 / ${ROUND.toFixed(1)}, glint = 0.0;
  // A strike sends a round over the water that lies on the leaf.
  for (int i = 0; i < ${String(ROUNDS)}; i++) {
    if (uRound[i].w <= 0.0) continue;
    vec2 off = (at - uRound[i].xy) * WIDE;
    vec4 l = uLies[i];
    float det = l.x * l.w - l.z * l.y;
    vec2 p = vec2(off.x * l.w - l.z * off.y, l.x * off.y - off.x * l.y) / det;
    float d = length(p), wave = (d - uRound[i].z) / 0.028, high = exp(-wave * wave) * uRound[i].w;
    vec2 way = p / max(d, 1e-4);
    at -= (l.xy * way.x + l.zw * way.y) * wave * high * 0.020 / WIDE;
    glint += high * (0.16 - 0.34 * way.y);
  }
  vec3 c = seen(at, 0.0) * (1.0 + glint);
  for (int i = 0; i < ${String(BEADS)}; i++) {
    vec4 b = uBead[i];
    if (b.w <= 0.0) continue;
    // It shades the leaf a little below it.
    c *= 1.0 - 0.22 * b.w * smoothstep(1.7, 0.7, length((at - b.xy) * WIDE / b.z - vec2(0.05, -0.35)));
    vec4 w = runs(at, b);
    c = mix(c, w.rgb, w.a * b.w);
  }
  float leaf = told(uv).b;
  if (uNow.y > 0.0) {
    // The forest behind wakes: warm light comes down into it, and gleams between its leaves.
    float high = smoothstep(2.1, 0.2, length((uv - vec2(0.78, 1.15)) * WIDE)), open = 1.0 - leaf;
    c = 1.0 - pow(1.0 - min(c, 0.98), vec3(1.0, 0.95, 0.75) * 0.75 * open * uNow.y * high + 1.0);
    c += (1.0 - c) * vec3(0.62, 0.66, 0.20) * open * uNow.y * high * high * 0.26;
    for (int k = 0; k < 2; k++) {
      vec2 grid = uv * WIDE * (k == 0 ? 6.0 : 9.5) + float(k) * 3.7, cell = floor(grid), off = fract(grid) - 0.5;
      float n = hash(cell + 11.3), big = mix(0.16, 0.34, hash(cell + 5.1));
      float disc = smoothstep(big, big * 0.82, length(off - (vec2(hash(cell + 1.7), hash(cell + 2.9)) - 0.5) * (0.9 - 2.0 * big)));
      c += (1.0 - c) * vec3(0.92, 0.95, 0.46) * disc * step(0.62, n) * open * high * uNow.y * (0.13 + 0.09 * sin(s * 5.0 + n * 40.0));
    }
  }
  if (uDrop.z > 0.0) {
    // The drop itself, as the render has it: only its light, for behind it lies the dark. 128 by 192 of the picture's points.
    vec2 q = (uv - uDrop.xy) * vec2(2560, 1440) / (uDrop.z * vec2(1, uDrop.w));
    vec2 on = vec2(59.7 + q.x, 5.5 - q.y) / vec2(128, 192);
    if (min(on.x, on.y) > 0.0 && max(on.x, on.y) < 1.0) c += (1.0 - c) * textureLod(uHangs, on, 0.0).rgb * mix(vec3(1.15), vec3(1.9, 1.8, 1.2), uNow.y);
  }
  if (uNow.y > 0.0) {
    // The sun's beams through the leaves, from the upper right.
    vec2 from = (uv - vec2(0.80, 1.35)) * WIDE;
    float turn = atan(-from.x, -from.y), beam = noise(vec2(turn * 13.0 + 3.0, 2.0)) * noise(vec2(turn * 29.0 + 0.5 * sin(s * 2.0), 6.0));
    beam *= smoothstep(2.0, 0.5, length(from)) * smoothstep(-0.25, 0.15, turn) * smoothstep(1.35, 0.8, turn);
    c += (1.0 - c) * vec3(1.0, 0.93, 0.66) * beam * 0.62 * uNow.y;
  }
  ink = vec4(c, 1);
}`;

/** The rain: threads of light as long as they fall in a moment. Those that strike a leaf first; some near, the others far, behind the leaves. */
export const FALL_NET = `${HEAD}
uniform vec4 uFrom, uNow;
out vec2 vAcross;
out vec3 vKind; // how strong it is, whether it is far, and nothing
out vec2 vAt;
${PLACES}
void main() {
  int i = gl_VertexID / 6, k = gl_VertexID % 6;
  vec2 q = vec2(k == 1 || k == 2 || k == 4 ? 1 : 0, k == 2 || k == 4 || k == 5 ? 1 : 0);
  float n = float(i), long_ = 0.20 + 0.14 * hash(n * 5.1), thin, y, x;
  if (i < ${String(STRIKES.length)}) {
    vec2 t = since(i, uNow.x);
    // It comes down on its place in the moment it strikes.
    y = PLACE[i].y + ${SPEED.toFixed(2)} * t.y;
    x = PLACE[i].x + 0.0395 * (y - PLACE[i].y);
    thin = 0.0021;
    vKind = vec3(0.46 * step(t.y, 0.5), 0, 0);
  } else {
    float far = step(0.24, hash(n * 2.7)), speed = ${SPEED.toFixed(2)} * mix(1.0, 0.62, far), times = floor(mix(13.0, 21.0, hash(n * 3.3)));
    float turn = uNow.x / ${ROUND.toFixed(1)} * times + hash(n * 7.1), age = fract(turn) * ${ROUND.toFixed(1)} / times;
    float where = hash(n * 9.7 + 3.1 * mod(floor(turn), times));
    y = 1.25 - speed * age;
    x = -0.05 + 1.15 * where + 0.0395 * y;
    thin = mix(0.0022, mix(0.0028, 0.0070, hash(n * 4.9)), far);
    long_ *= mix(1.0, 1.3, far);
    vKind = vec3(mix(0.38, mix(0.27, 0.13, hash(n * 4.9)), far), far, 0);
  }
  vec2 at = vec2(x + (q.x - 0.5) * 2.0 * thin * 0.5625 + 0.0395 * q.y * long_, y + q.y * long_);
  vAcross = q * 2.0 - 1.0;
  vAt = at;
  gl_Position = vec4((at - uFrom.xy) / uFrom.zw * 2.0 - 1.0, 0, 1);
}`;
export const FALL_INK = `${HEAD}
uniform sampler2D uMap;
uniform float uRains;
in vec2 vAcross, vAt;
in vec3 vKind;
out vec4 ink;
void main() {
  float a = vKind.x * uRains * (1.0 - vAcross.x * vAcross.x) * smoothstep(1.0, 0.2, abs(vAcross.y));
  // What falls far away falls behind the leaves.
  a *= 1.0 - vKind.y * smoothstep(0.3, 0.7, textureLod(uMap, vec2(vAt.x, 1.0 - vAt.y), 0.0).b);
  ink = vec4(vec3(0.80, 0.91, 0.94) * a, a);
}`;

/** What a drop throws up where it strikes: small water, up from the leaf and down again. */
export const SPLASH_NET = `${HEAD}
uniform vec4 uFrom, uNow;
uniform float uHigh, uRains;
out float vSeen;
${PLACES}
void main() {
  int i = gl_VertexID / ${String(THROWN)};
  float n = float(gl_VertexID) + 1.0, k = floor(uNow.x * PLACE[i].z / ${ROUND.toFixed(1)} + PLACE[i].w), seed = n * 3.7 + mod(k, PLACE[i].z) * 17.0;
  float age = since(i, uNow.x).x, turn = hash(seed) * 6.2831853, fast = 0.10 + 0.32 * hash(seed + 1.7);
  vec2 side = LIES[i].xy * cos(turn) + LIES[i].zw * sin(turn);
  vec2 at = PLACE[i].xy + (side * fast * 1.9 * age + vec2(0, (0.16 + 0.36 * hash(seed + 4.1)) * age - 1.15 * age * age)) / vec2(1.7777778, 1);
  float lives = 0.26 + 0.20 * hash(seed + 6.3);
  vSeen = smoothstep(lives, lives * 0.55, age) * uRains;
  gl_Position = vec4((at - uFrom.xy) / uFrom.zw * 2.0 - 1.0, 0, 1);
  gl_PointSize = vSeen > 0.0 ? max(1.5, uHigh / 1080.0 / uFrom.w * mix(3.4, 11.0, hash(seed + 8.9) * hash(seed + 9.9))) : 0.0;
}`;
export const SPLASH_INK = `${HEAD}
uniform vec4 uNow;
in float vSeen;
out vec4 ink;
void main() {
  // A round of water: clear in the middle, its rim dark, a light on it.
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float d = length(p), a = vSeen * smoothstep(1.0, 0.8, d), light = smoothstep(0.55, 0.1, length(p - vec2(-0.25, -0.35)));
  ink = vec4(mix(vec3(0.20, 0.34, 0.14), vec3(0.95, 1.0, 0.95), light) * a, a * mix(0.45, 1.0, max(light, smoothstep(0.5, 0.9, d))));
}`;
