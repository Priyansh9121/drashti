/*
 * A living reef (alpha.32): our Blender render of it (reef.py), once without its sun and once with the sun even and full,
 * and what each point of it is (map.webp: how far, whether sand or open water, how much it sways). REEF_INK lights it
 * through moving waves: the net of light on the sand and the corals, the surface above, the shafts between. FISH_NET and
 * FISH_INK draw the fish, bent as they swim, in the same light, behind what stands before them.
 * All is told in the points of the picture, 1920 by 1080, from its top left corner, and in metres.
 */
import { ROUND } from './shoal';

const HEAD = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uMap, uWater;
uniform vec4 uFrom; // the part of the picture that is seen: its corner from the left and from below, and its size
uniform vec4 uNow; // seconds, how often the picture is halved, points of the screen for one of the picture, how high the sun is
const float DRIFT = 1.0 / ${ROUND.toFixed(1)}, TURN = 6.2831853 * DRIFT, LENS = 1333.333;
/** The map, one under the other: how far (log2 of the metres in 5.5 parts); sand and open water; and half as large, how far the reef is without its small shapes (in 4 parts) beside what sways. */
float farAt(vec2 p) { return textureLod(uMap, vec2(p.x / 1920.0, clamp(p.y / 2700.0, 0.0005, 0.3995)), 0.0).r; }
float openAt(vec2 p) { return textureLod(uMap, vec2(p.x / 1920.0, 0.4 + clamp(p.y / 2700.0, 0.0005, 0.3995)), 0.0).r; }
float under(vec2 p, float beside) { return textureLod(uMap, vec2(clamp(p.x / 3840.0, 0.001, 0.499) + beside, 0.8 + clamp(p.y / 5400.0, 0.001, 0.199)), 0.0).r; }
/** The way from the eye through a point of the picture, for one metre away from us. */
vec3 way(vec2 p) { float y = (540.0 - p.y) / LENS; return vec3((p.x - 960.0) / LENS, 0.99944 - 0.03331 * y, 0.03331 + 0.99944 * y); }
/** The sun's light that the waves have gathered at a place: thin bright lines that wander, wide calm between. */
float net(vec3 at, float lod) {
  vec2 q = (at.xy + vec2(-0.72, -0.30) * (6.7 - at.z)) / 7.0;
  vec2 slow = textureLod(uWater, q * 0.37 + vec2(1, -1) * uNow.x * DRIFT, max(0.0, lod - 1.4)).gb;
  vec2 bend = (slow - 0.5) * 0.22;
  float a = textureLod(uWater, q + bend + vec2(2, 1) * uNow.x * DRIFT, lod).r;
  float b = textureLod(uWater, mat2(0.8, 0.6, -0.6, 0.8) * q * 1.27 - bend + vec2(-1, 2) * uNow.x * DRIFT, lod + 0.3).r;
  return (0.95 * a * a + 0.62 * b * b + 0.5 * a * b) * mix(0.40, 1.22, smoothstep(0.36, 0.64, slow.y)) / 0.46;
}
`;

export const REEF_INK = `${HEAD}
in vec2 vUv;
uniform sampler2D uShade, uLight;
uniform vec4 uTime; // where the time stands: its middle, and how far the calm about it reaches
uniform vec4 uEnd; // after zero: how far the light has come down, how many bubbles rise; how dark it is behind the time; how far down a label reaches
out vec4 ink;
float hash(vec2 p) { p = fract(p * vec2(0.1031, 0.1130)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
void main() {
  vec2 uv = uFrom.xy + vUv * uFrom.zw, p = vec2(uv.x, 1.0 - uv.y) * vec2(1920, 1080);
  float s = uNow.x * TURN;
  // Fans, soft corals and weed sway in the swell.
  float sway = under(p, 0.5), swell = p.x * 0.004 + p.y * 0.006;
  vec2 q = p + sway * vec2(4.2 * sin(s * 13.0 + swell) + 1.8 * sin(s * 23.0 + swell * 2.7), 1.2 * sin(s * 17.0 + swell * 1.9));
  float d = farAt(q), open = openAt(q), sky = open * smoothstep(646.0, 640.0, q.y);
  vec3 look = way(q); float k;
  if (sky > 0.5) {
    // The surface from below: a mirror of the blue, broken by the sky where a wave is steep.
    float t = 5.0 / max(look.z, 0.02); vec2 at = look.xy * t;
    float lod = log2(57.0 * t * sqrt(1.0 + t * 0.2) / LENS / uNow.z);
    float wide = textureLod(uWater, at * 0.021 + vec2(1, 0) * uNow.x * DRIFT, 1.0).b;
    float a = textureLod(uWater, at * vec2(0.075, 0.115) + 0.10 * wide + vec2(1, 3) * uNow.x * DRIFT, lod).g;
    float b = textureLod(uWater, mat2(0.94, 0.34, -0.34, 0.94) * at * vec2(0.16, 0.25) + 0.16 * a + vec2(-3, 5) * uNow.x * DRIFT, lod + 0.9).g;
    float n = 0.5 + (a - 0.5) * 1.05 + (b - 0.5) * 0.62 + (wide - 0.5) * 0.55;
    k = 0.17 + 1.25 * pow(clamp((n - 0.24) / 0.80, 0.0, 1.2), 1.9);
    k *= mix(0.6, 1.0, uNow.w);
  } else {
    float sand = step(0.5, open) * step(642.0, q.y), t = mix(exp2(under(q, 0.0) * 4.0), 1.36 / max(-look.z, 0.022), sand);
    k = net(vec3(0, -6, 1.35) + look * t, log2(73.0 * t * mix(1.0, sqrt(0.6 * t), sand) / LENS / uNow.z) + 2.0 * (1.0 - sand)) * uNow.w;
    k = k * mix(1.0, 1.12, sand) + 0.06 * uNow.w;
  }
  vec2 at = q / vec2(1920, 1080);
  vec3 shade = textureLod(uShade, at, uNow.y).rgb, light = textureLod(uLight, at, uNow.y).rgb;
  // Twice as bright and more in the brightest lines, but never white.
  vec3 c = shade * shade + (light * light - shade * shade) * (k < 1.0 ? k : 1.0 + 0.9 * (1.0 - exp(1.0 - k)));
  c = mix(c, 0.55 + 0.45 * (1.0 - exp((0.55 - c) / 0.45)), step(0.55, c));
  // Behind the time the blue is deeper, and no shaft is bright.
  vec2 g = (p - uTime.xy) / uTime.zw; float near = exp(-pow(dot(g, g), 1.4));
  // Shafts of light between, from the sun high on the left; after zero one wide one comes down.
  float lean = (p.x + 480.0) / (p.y + 3000.0), beam = textureLod(uWater, vec2(lean * 3.6 + 0.25 * sin(s * 2.0), uNow.x * DRIFT * 2.0), 1.0).b;
  float deep = smoothstep(0.42, 0.72, d) * smoothstep(120.0, 420.0, p.y);
  float shaft = smoothstep(0.36, 0.86, beam) * deep * mix(0.45, 1.0, uNow.w);
  float broad = (lean - 0.392) / 0.075; broad = exp(-broad * broad) * (0.65 + 0.7 * beam) * uEnd.x * mix(0.25, 1.0, smoothstep(0.25, 0.7, d));
  c += (vec3(0.018, 0.17, 0.28) * shaft + vec3(0.09, 0.27, 0.34) * broad) * (1.0 - 0.72 * near);
  c *= 1.0 - uEnd.z * near;
  // And so is the surface behind a label.
  if (uEnd.w > 0.0) { float side = (vUv.x - 0.5) / 0.36, down = (p.y - uEnd.w * 0.4) / (uEnd.w * 0.75); c *= 1.0 - 0.62 * exp(-pow(side * side + down * down, 1.5)); }
  // Early it is cool and dim; the reef wakes as the sun climbs.
  c *= mix(vec3(0.62, 0.80, 0.90), vec3(1), uNow.w);
  // What floats in the water, and after zero bubbles that rise.
  for (int i = 0; i < 3; i++) {
    float f = float(i), wide = 130.0 + 52.0 * f, rows = 5.0 + 2.0 * f; bool bubble = uEnd.y > 0.0 && i > 0;
    if (bubble) { wide = 150.0 - 34.0 * f; rows = 70.0 + 24.0 * f; }
    vec2 e = p / wide + vec2(f * 7.3 + (bubble ? 0.0 : uNow.x * DRIFT * 6.0), uNow.x * DRIFT * rows * (bubble ? 1.0 : -0.4)), cell = floor(e);
    vec2 id = vec2(cell.x, bubble ? mod(cell.y, rows) : cell.y) + f * 31.0; float h = hash(id), h2 = hash(id + 9.1);
    if (bubble) {
      vec2 b = (fract(e) - vec2(0.5 + 0.2 * sin(s * 40.0 + h * 40.0), 0.3 + 0.4 * h2)) * wide; float r = 2.5 + 7.0 * h2 * h2, l = length(b) / r;
      if (l < 1.3) c += vec3(0.30, 0.55, 0.62) * (smoothstep(0.55, 0.98, l) * smoothstep(1.18, 1.0, l) * 0.55 + 0.9 * exp(-dot(b / r + 0.4, b / r + 0.4) * 14.0)) * smoothstep(h * 2.6, h * 2.6 + 0.25, uEnd.y) * (1.0 - 0.9 * near);
    } else {
      vec2 b = (fract(e) - 0.2 - 0.6 * vec2(h, h2)) * wide; float r = 0.8 + 1.0 * h2;
      c += vec3(0.20, 0.34, 0.40) * exp(-dot(b, b) / (r * r)) * (0.35 + 0.65 * h) * (1.0 - near) * mix(0.5, 1.0, uNow.w);
    }
  }
  ink = vec4(sqrt(max(c, 0.0)) + (hash(gl_FragCoord.xy) - 0.5) / 255.0, 1);
}`;

export const FISH_NET = `${HEAD}
layout(location = 0) in vec3 aPoint; // of its shape: along, high, thick, in its own lengths
layout(location = 1) in vec3 aOut; // the way it looks there
layout(location = 2) in vec4 aAt; // where it is: in the picture, metres before us, and its length
layout(location = 3) in vec4 aWay; // the way it swims: to the right, away from us, up; and its beat
layout(location = 4) in vec4 aHow; // how much of it is there, its own chance, and how far its back leans out of the ring
uniform float uKind; // which field of the picture, and how large it lies there
out vec2 vOn;
out vec2 vP;
out vec4 vLit; // the sun on it, the light from above, how much it faces us, how much of it is there
flat out vec3 vFar; // metres before us, the same as the map tells it, its own chance
void main() {
  float laid = uKind == 3.0 ? 0.7 : 1.0;
  // A wave runs down its body, wider toward the tail.
  float along = 0.45 - aPoint.x, wave = aWay.w + 4.4 * along, much = 0.075 * (0.12 + pow(clamp(along, 0.0, 1.2), 1.8));
  float lean = -0.075 * 4.4 * cos(wave) * (0.12 + pow(clamp(along, 0.0, 1.2), 1.8));
  vec3 at = vec3(aPoint.x, aPoint.z + much * sin(wave), aPoint.y), n = normalize(vec3(aOut.x - aOut.y * lean, aOut.y, aOut.z));
  // It holds its back up, and a little toward us: so it is seen from above where it dives, and never on its back.
  vec3 to = normalize(aWay.xyz), aside = normalize(cross(vec3(aHow.z, -0.34, 1), to)), up = cross(to, aside);
  at = to * at.x + aside * at.y + up * at.z; n = to * n.x + aside * n.y + up * n.z;
  vP = aAt.xy + vec2(at.x, -at.z) * aAt.w / aAt.z * LENS;
  vec2 cell = vec2(mod(uKind, 2.0), floor(uKind / 2.0));
  vOn = (cell + vec2((aPoint.x + 0.09) * laid / 1.28 + 0.5, 0.5 - aPoint.y * laid / 0.80)) * vec2(0.5, 0.25);
  vLit = vec4(max(0.0, dot(n, vec3(-0.568, -0.237, 0.788))), 0.5 + 0.5 * n.z, abs(n.y), aHow.x);
  vFar = vec3(aAt.z, log2(max(1.0, aAt.z)) / 5.5, aHow.y);
  vec2 s = (vec2(vP.x / 1920.0, 1.0 - vP.y / 1080.0) - uFrom.xy) / uFrom.zw;
  gl_Position = aHow.x <= 0.0 ? vec4(2, 2, 2, 1) : vec4(s * 2.0 - 1.0, 0, 1);
}`;

export const FISH_INK = `${HEAD}
in vec2 vOn;
in vec2 vP;
in vec4 vLit;
flat in vec3 vFar;
uniform sampler2D uFish;
out vec4 ink;
void main() {
  float there = texture(uFish, vOn + vec2(0, 0.5)).r * vLit.w * smoothstep(0.02, 0.22, vLit.z);
  // A coral that stands before it hides it.
  there *= smoothstep(-0.012, 0.004, farAt(vP) - vFar.y);
  if (there < 0.004) discard;
  vec3 skin = texture(uFish, vOn).rgb, at = vec3(0, -6, 1.35) + way(vP) * vFar.x;
  float sun = net(at, 1.0) * uNow.w;
  skin *= skin;
  vec3 c = skin * (vec3(0.42, 0.52, 0.58) * (0.45 + 0.9 * vLit.y) + vec3(1.0, 0.93, 0.80) * vLit.x * (0.75 + 1.7 * min(sun, 1.1)) * mix(0.5, 1.0, uNow.w));
  // The water takes the red, and lays its blue over what is far.
  c = c * exp(-vFar.x * vec3(0.10, 0.045, 0.03)) + vec3(0.0, 0.075, 0.25) * (1.0 - exp(-vFar.x * 0.045));
  ink = vec4(sqrt(c), 1) * there;
}`;
