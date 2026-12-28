/*
 * A night forest and its fireflies (alpha.32): our Blender render of it, once by the moon alone and once with all the
 * flies' light, and where that light comes from (map.webp). FOREST_INK lights it as the flies glow now, and moves the brook
 * and the leaves; FLY_NET draws the flies, and once more, upside down and broken by the waves, in the brook.
 */
import { ROUND } from './flies';

const HEAD = `#version 300 es
precision highp float;
precision highp int;
`;

/** The map: eight pictures beside and under one another. How far a point is: log2 of its metres in 6.6 parts. */
const MAP = `
uniform sampler2D uMap;
float part(int n, vec2 uv) {
  vec2 at = clamp(vec2(uv.x, 1.0 - uv.y), 0.002, 0.998);
  return textureLod(uMap, (at + vec2(n % 2, n / 2)) * vec2(0.5, 0.25), 0.0).r;
}
const float TURN = 6.2831853 / ${ROUND.toFixed(1)};
float hash(vec2 p) { p = fract(p * vec2(0.1031, 0.1130)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
/** How the brook's water leans: small waves that come towards us, finer the farther they are. */
vec2 waves(vec2 uv, float s) {
  float near = clamp((0.34 - uv.y) / 0.34, 0.05, 1.0);
  vec2 p = vec2((uv.x - 0.52) / near, 1.0 / near) * vec2(26.0, 9.0);
  float t = s * TURN;
  return vec2(
    cos(p.x * 1.3 + p.y * 0.7 + t * 31.0 + noise(p) * 5.0) + 0.6 * cos(p.x * 2.7 - p.y + t * 47.0),
    cos(p.y * 1.9 + t * 40.0 + noise(p * 0.7) * 6.0) + 0.6 * cos(p.y * 3.1 + p.x + t * 59.0)
  );
}
`;

export const FOREST_INK = `${HEAD}
in vec2 vUv;
uniform sampler2D uNight, uLit;
uniform vec4 uFrom; // the part of the picture that is seen: its corner from the left and from below, and its size
uniform vec4 uNow; // seconds, how many times halved the pictures are read, how much the moon shines out, how dark it is behind the time
uniform vec4 uTime; // there: its middle and how far the dark reaches
uniform float uLight[7]; // how much light the flies give, place by place
out vec4 ink;
${MAP}
void main() {
  vec2 uv = uFrom.xy + vUv * uFrom.zw;
  float s = uNow.x * TURN, kind = part(7, uv), far = part(6, uv);
  float brook = smoothstep(0.62, 0.88, kind), leaf = smoothstep(0.12, 0.3, kind) * (1.0 - smoothstep(0.45, 0.62, kind));
  // Leaves sway, each bough in its own time.
  float bough = noise(uv * vec2(16, 9)) * 9.0;
  vec2 to = vec2(sin(s * 11.0 + bough) + 0.5 * sin(s * 19.0 + bough * 2.3), 0.6 * sin(s * 14.0 + bough * 1.4)) * 0.0011 * leaf * (1.0 - far);
  if (brook > 0.0) to += waves(uv, uNow.x) * vec2(0.0016, 0.0034) * brook * smoothstep(0.36, 0.10, uv.y);
  vec2 at = vec2(uv.x + to.x, 1.0 - uv.y - to.y);
  vec3 night = pow(textureLod(uNight, at, uNow.y).rgb, vec3(2.2)), lit = pow(textureLod(uLit, at, uNow.y).rgb, vec3(2.2));
  float light = 0.0, rest = 1.0;
  for (int i = 0; i < 6; i++) { float one = part(i, uv + to); light += one * uLight[i]; rest -= one; }
  light += max(0.0, rest) * uLight[6];
  vec3 c = max(vec3(0), night + (lit - night) * light);
  // The mist drifts through the glade.
  float mist = smoothstep(0.62, 0.95, far) * (1.0 - brook);
  c *= 1.0 + mist * 0.34 * (noise(vec2(uv.x * 7.0 + 1.2 * sin(s), uv.y * 5.0 - 1.4 * cos(s))) + 0.6 * noise(vec2(uv.x * 15.0 - 2.0 * sin(s * 2.0), uv.y * 11.0 + cos(s))) - 0.8);
  vec2 moon = (uv - vec2(0.542, 0.773)) * vec2(1.7778, 1);
  c += vec3(0.34, 0.45, 0.66) * uNow.z * (0.34 * exp(-dot(moon, moon) * 34.0) + 0.15 * exp(-dot(moon, moon) * 5.0)) * mix(1.0, 0.45, smoothstep(0.75, 0.4, far));
  c = pow(c, vec3(1.0 / 2.2));
  vec2 t = (uv - uTime.xy) / uTime.zw;
  c *= 1.0 - uNow.w * exp(-dot(t, t) * 1.3);
  ink = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 255.0, 1);
}`;

/** How large a fly's quad is, in sizes of its body: its glow in the mist reaches so far. */
export const FLY_NET = `${HEAD}
layout(location = 0) in vec4 aAt; // its place in the picture, and that of its mirror image
layout(location = 1) in vec4 aHow; // metres before us, metres large, how much it glows, its number
uniform vec4 uFrom;
uniform vec4 uNow; // seconds, whether the mirror images are drawn, the screen's size
uniform vec4 uTime;
out vec2 vTo;
out vec2 vUv;
flat out vec4 vHow; // its glow, its body's size and its quad's half size, in points of the screen, and its number
flat out vec2 vFar;
${MAP}
void main() {
  bool mirror = uNow.y > 0.5;
  vec2 uv = mirror ? aAt.zw : aAt.xy;
  float d = aHow.x, points = uNow.z / uFrom.z; // points of the screen across the whole picture
  // What the camera's lens makes of it: as large as it is, and soft when it is not where the lens is set to.
  float soft = 0.00156 * abs(d - 7.5) / d;
  float body = max(1.25, points * (0.9 * aHow.y / d + soft * 0.62));
  float weak = pow(max(1.25, points * 0.9 * aHow.y / d) / body, 0.7);
  vec2 half_ = mirror ? vec2(body * 2.2 + points * 0.006, points * 0.030 / (0.25 + 0.12 * d) + body * 2.0) : vec2(body * 4.5 + points * 0.024);
  vTo = (vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0) * half_;
  vec2 at = (uv - uFrom.xy) / uFrom.zw + vTo / uNow.zw;
  vUv = uFrom.xy + at * uFrom.zw;
  // Those before the time are dim: its numbers stay the clearest.
  vec2 t = (uv - uTime.xy) / uTime.zw;
  float glow = aHow.z * weak * (mirror ? 0.8 : 1.0 - 0.72 * exp(-pow(dot(t, t) * 1.5, 2.0)));
  vHow = vec4(glow, body, half_.x, aHow.w);
  vFar = vec2(log2(d) / 6.6, half_.y);
  gl_Position = glow < 0.004 ? vec4(2, 2, 2, 1) : vec4(at * 2.0 - 1.0, 0, 1);
}`;

export const FLY_INK = `${HEAD}
in vec2 vTo;
in vec2 vUv;
flat in vec4 vHow;
flat in vec2 vFar;
uniform vec4 uNow;
out vec4 ink;
${MAP}
void main() {
  if (uNow.y > 0.5) {
    // In the brook: a trail of light, broken by the waves.
    float brook = smoothstep(0.6, 0.9, part(7, vUv));
    if (brook == 0.0) discard;
    float t = uNow.x * TURN;
    vec2 p = (vTo + vec2(waves(vUv, uNow.x).x * vHow.z * 0.16, 0)) / vec2(vHow.z * 0.6, vFar.y * 0.6);
    vec2 g = vUv * vec2(210.0, 330.0) / clamp((0.36 - vUv.y) / 0.34, 0.3, 1.0);
    float dash = 0.55 * noise(g + 1.6 * vec2(cos(t * 23.0), sin(t * 23.0))) + 0.45 * noise(g * 1.7 + 1.6 * vec2(sin(t * 31.0), cos(t * 31.0)));
    float middle = exp(-dot(p, p) * 1.7);
    dash = smoothstep(0.50, 0.64, dash + 0.30 * (middle - 0.45));
    ink = vec4(mix(vec3(1.0, 0.55, 0.10), vec3(1.0, 0.86, 0.52), middle * middle) * dash * sqrt(middle) * vHow.x * brook, 1);
    return;
  }
  // A trunk or a leaf before it hides it; its light in the mist is still seen beside it.
  float seen = smoothstep(-0.012, 0.004, part(6, vUv) - vFar.x);
  float r = length(vTo), body = exp(-pow(r / (vHow.y * 1.05), 4.0));
  float edge = max(0.0, 1.0 - r / vHow.z);
  float ring = edge * edge * (0.62 * exp(-r / (vHow.y * 1.9)) + 0.36 * exp(-r * 4.2 / vHow.z));
  vec3 c = vec3(1.0, 0.90, 0.66) * body * sqrt(vHow.x) * seen + vec3(1.0, 0.60, 0.13) * ring * vHow.x * mix(0.25, 1.0, seen);
  ink = vec4(min(c, 1.0), 1);
}`;
