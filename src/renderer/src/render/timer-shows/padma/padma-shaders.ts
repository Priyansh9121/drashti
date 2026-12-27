/*
 * The lotus at dawn (alpha.32). Its petals are one formula, the very one Blender drew them with (`petal()` in lotus.py, kept
 * with the film's sources), so they truly open; the light on both their sides was worked out by Blender at twelve stages of
 * the opening, for the sky and for the sun, and is mixed here. The pond is Blender's picture, its ripples are drawn live.
 */
/** Each petal: its turn, length, half its width, its foot, when it opens, its lean at foot and tip once open, its own chance. */
// prettier-ignore
export const PETALS = new Float32Array([0.0221, 1.1033, 0.3720, 0.1000, 0.0265, 1.7788, 1.2404, 0.1822, 0.8914, 1.1273, 0.3652, 0.1000, 0.0241, 1.6913, 1.1454, 1.5485, 1.8031, 1.0834, 0.3354, 0.1000, -0.0170, 1.7145, 1.2391, 4.8088, 2.6315, 1.1099, 0.3413, 0.1000, 0.0070, 1.6932, 1.0476, 5.4724, 3.5381, 1.0408, 0.3808, 0.1000, 0.0223, 1.7159, 1.2486, 3.3863, 4.5200, 1.0395, 0.3788, 0.1000, 0.0114, 1.8105, 1.2344, 1.8764, 5.3606, 1.0349, 0.3416, 0.1000, -0.0261, 1.7176, 1.1735, 0.0212, 0.5885, 1.1726, 0.3881, 0.0800, 0.1391, 1.5856, 0.8341, 3.0221, 1.4909, 1.1355, 0.4227, 0.0800, 0.0914, 1.6231, 0.9449, 0.1135, 2.4035, 1.1763, 0.4021, 0.0800, 0.0905, 1.5250, 0.8058, 5.9985, 3.1947, 1.2278, 0.4203, 0.0800, 0.1465, 1.5665, 0.8423, 3.2951, 4.1965, 1.1423, 0.4109, 0.0800, 0.1378, 1.6385, 0.7756, 5.9396, 4.9709, 1.1730, 0.4038, 0.0800, 0.1451, 1.5659, 0.9615, 3.4235, 5.9083, 1.1698, 0.3812, 0.0800, 0.0947, 1.5392, 0.9123, 6.2594, 0.1904, 1.0777, 0.4021, 0.0600, 0.2520, 1.4355, 0.6955, 3.7301, 1.3573, 1.1287, 0.3742, 0.0600, 0.2233, 1.5067, 0.6526, 3.0996, 2.4066, 1.0880, 0.3895, 0.0600, 0.2770, 1.4668, 0.8108, 0.6696, 3.3811, 1.0903, 0.3951, 0.0600, 0.2377, 1.4421, 0.8551, 5.3521, 4.5258, 1.1285, 0.3775, 0.0600, 0.2638, 1.4457, 0.7067, 2.5358, 5.4237, 1.1189, 0.4022, 0.0600, 0.2776, 1.4664, 0.7503, 2.1256, 0.8266, 0.9700, 0.3404, 0.0400, 0.4020, 1.3245, 0.7231, 4.8664, 1.9828, 1.0130, 0.3395, 0.0400, 0.3718, 1.3725, 0.6173, 3.0501, 3.0435, 1.0160, 0.3195, 0.0400, 0.4067, 1.3648, 0.6801, 0.0727, 4.0506, 0.9676, 0.3357, 0.0400, 0.3778, 1.3881, 0.6941, 5.0091, 5.0620, 1.0108, 0.3386, 0.0400, 0.3997, 1.3230, 0.7350, 5.4630, 6.1705, 1.0474, 0.3479, 0.0400, 0.3811, 1.3480, 0.5933, 5.2540, 0.6819, 0.8337, 0.2754, 0.0200, 0.5132, 1.2888, 0.5596, 4.9007, 1.8744, 0.8511, 0.2659, 0.0200, 0.5074, 1.2950, 0.6570, 4.5242, 3.0314, 0.8044, 0.2666, 0.0200, 0.5090, 1.2174, 0.6673, 3.9618, 4.2906, 0.8332, 0.2590, 0.0200, 0.4732, 1.2055, 0.5901, 1.1401, 5.5745, 0.7929, 0.2674, 0.0200, 0.4928, 1.2722, 0.6472, 1.4937]);
export const COUNT = PETALS.length / 8;
/** The grid of a petal: across, along. */
export const ACROSS = 12;
export const ALONG = 24;
/** How much more of the pond the pictures hold than the screen shows. */
const OVER = '1.2';

const SHARED = `#version 300 es
precision highp float;
uniform vec4 uNow;   // how far the flower is open, seconds, the picture's aspect, its size on the screen
uniform vec4 uLight; // the sky's light, the sun's, seconds since zero (none: below 0), the picture's points down
const vec3 EYE = vec3(0.0, -5.9, 2.55);
const float COS = 0.953717, SIN = 0.300706, LENS = 2.888889, SHIFT = 0.11, WIDE = 1.777778;
float soft(float x) { x = clamp(x, 0.0, 1.0); return x * x * (3.0 - 2.0 * x); }
vec3 film(vec3 light) { return pow(1.0 - exp(-light * 4.2), vec3(1.0 / 2.2)); }
vec3 light_(vec3 kept, float scale) { return pow(kept, vec3(2.2)) * scale; }`;

export const PETAL_NET = `${SHARED}
uniform vec4 uPetals[${2 * COUNT}];
uniform float uMirror; // 1 upright, -1 as the water shows it
out vec3 vPlace;       // across and along the petal, both 0 to 1; how high it is
flat out int vTile;
void main() {
  int square = gl_VertexID / 6, corner = gl_VertexID % 6;
  ivec2 at = ivec2(square % ${ACROSS}, square / ${ACROSS}) + ivec2(corner == 1 || corner == 2 || corner == 4 ? 1 : 0, corner == 2 || corner == 4 || corner == 5 ? 1 : 0);
  int petal = gl_InstanceID / 2;
  vec4 p = uPetals[petal * 2], q = uPetals[petal * 2 + 1];
  float u = float(at.x) / ${ACROSS}.0 * 2.0 - 1.0, along = float(at.y) / ${ALONG}.0, v = 1.0 - pow(1.0 - along, 1.7);
  float o = soft((uNow.x - q.x) / 0.44), t0 = mix(0.98, q.y, o), t1 = mix(-1.12, q.z, o), k = t1 - t0, long_ = mix(0.94 + 2.6 * p.w, p.y, o); // shut, each ring lies within the one before
  if (abs(k) < 1e-3) k = 1e-3;
  float t = t0 + k * v, r = p.w + long_ * (cos(t0) - cos(t)) / k, z = -0.02 + 0.065 * o + long_ * (sin(t) - sin(t0)) / k;
  float w = p.z * 1.60 * pow(v + 0.05, 0.62) * pow(max(1.0 - v, 0.0), 0.60) * (1.0 - 0.16 * pow(v, 6.0)) + 0.004;
  float round_ = max(r, 0.06) * 1.03 * (1.0 - o) + (0.62 + 0.25 * v) * o, g = u * w / round_;
  float x = round_ * sin(g), up = round_ * (1.0 - cos(g)) + 0.018 * o * sin(7.0 * v + 2.5 * u + q.w) * u * u - 0.017 * u * (1.0 - o) - 0.006 * float(gl_InstanceID & 1);
  r -= cos(t) * up; z += sin(t) * up;
  z = 0.5 * (z + sqrt(z * z + 0.0016)); // never under the water
  if (at.y == 0) r = x = 0.0; // the feet meet: no hole below
  vec3 place = vec3(r * cos(p.x) - x * sin(p.x), r * sin(p.x) + x * cos(p.x), z);
  vTile = gl_InstanceID;
  vPlace = vec3(0.5 + 0.5 * u, along, z);
  vec3 d = vec3(place.xy, place.z * uMirror) - EYE;
  float far = d.y * COS - d.z * SIN, high = d.y * SIN + d.z * COS;
  gl_Position = vec4(d.x * LENS * WIDE / uNow.z * uNow.w, (high * LENS - far * SHIFT) * WIDE * uNow.w, far * 1.05 - 2.0, far);
}`;

export const PETAL_INK = `${SHARED}
uniform sampler2D uSky, uSun;
uniform float uMirror;
in vec3 vPlace;
flat in int vTile;
out vec4 ink;
vec2 tile(vec2 grid) { return (vec2(vTile % 9, vTile / 9) + 0.5 / vec2(48.0, 96.0) + vPlace.xy * (1.0 - vec2(1.0) / vec2(48.0, 96.0))) / grid; }
void main() {
  if (uMirror < 0.0 && vPlace.z < 0.0) discard;
  float stage = clamp(uNow.x, 0.0, 1.0) * 11.0, first = min(floor(stage), 10.0);
  vec2 at = tile(vec2(9.0, 7.0));
  vec3 a = textureLod(uSky, (at + vec2(mod(first, 4.0), floor(first / 4.0))) / vec2(4.0, 3.0), 0.0).rgb;
  float next = first + 1.0;
  vec3 b = textureLod(uSky, (at + vec2(mod(next, 4.0), floor(next / 4.0))) / vec2(4.0, 3.0), 0.0).rgb;
  vec3 c = light_(mix(a, b, stage - first), 0.1332) * vec3(1.10, 1.02, 0.92) * uLight.x + light_(textureLod(uSun, at, 0.0).rgb, 1.3389) * uLight.y;
  // Veins: fine lines from the foot, closing in on the tip.
  float u = (vPlace.x - 0.5) * 2.0, line = abs(fract(u * 7.5 + 0.10 * sin(vPlace.y * 13.0 + float(vTile)) + 0.22 * sin(u * 9.0 + float(vTile) * 2.0)) - 0.5) * 2.0;
  float fine = fwidth(u * 7.5);
  float vein = (1.0 - smoothstep(0.10, 0.34 + fine, line)) * (1.0 - smoothstep(0.25, 0.7, fine)) * smoothstep(0.02, 0.2, vPlace.y) * (1.0 - 0.6 * smoothstep(0.75, 1.0, vPlace.y));
  c *= 1.0 - vec3(0.05, 0.10, 0.08) * vein;
  ink = uMirror < 0.0 ? vec4(sqrt(min(c, 1.0)), 1.0) : vec4(film(c), 1.0);
}`;

export const HEART_NET = `${SHARED}
out vec2 vAt;
void main() {
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  vAt = corner;
  float grown = mix(0.55, 1.0, soft((uNow.x - 0.45) / 0.5));
  vec2 seen = vec2(mix(856.0, 1072.0, 0.5 + (corner.x - 0.5) * grown) / 960.0 - 1.0, 1.0 - (912.0 - 200.0 * corner.y * grown) / 540.0) * uNow.w;
  float far = 5.9 * COS + 2.25 * SIN;
  gl_Position = vec4(seen.x * WIDE / uNow.z, seen.y, (far * 1.05 - 2.0) / far, 1.0);
}`;

export const HEART_INK = `${SHARED}
uniform sampler2D uHeart;
in vec2 vAt;
out vec4 ink;
void main() {
  vec2 at = vec2(vAt.x, (1.0 - vAt.y) * 0.5);
  vec4 a = texture(uHeart, at), b = texture(uHeart, at + vec2(0.0, 0.5));
  if (a.a < 0.4) discard;
  ink = vec4(film(light_(a.rgb / a.a, 0.1233) * uLight.x + light_(b.rgb / max(b.a, 0.01), 1.3635) * uLight.y), 1.0);
}`;

export const POND_NET = `${SHARED}
out vec2 vAt;
void main() {
  vAt = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0;
  gl_Position = vec4(vAt * 2.0 - 1.0, 0.0, 1.0);
}`;

export const POND_INK = `${SHARED}
uniform sampler2D uWaterSky, uWaterSun, uPads, uFlower, uMirrored;
in vec2 vAt;
out vec4 ink;
float chance(vec2 p) { vec3 q = fract(p.xyx * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 noise(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  float a = chance(i), b = chance(i + vec2(1, 0)), c = chance(i + vec2(0, 1)), k = a - b - c + chance(i + vec2(1, 1));
  return vec3(a + (b - a) * u.x + (c - a) * u.y + k * u.x * u.y, 6.0 * f * (1.0 - f) * vec2(b - a + k * u.y, c - a + k * u.x));
}
/** A ring running out over the water. */
vec2 ring(vec2 p, vec2 from, float age, float strong) {
  if (age <= 0.0) return vec2(0.0);
  float r = length(p - from), front = r - age * 0.62;
  return (p - from) / max(r, 0.05) * strong * sin(front * 21.0) * exp(-front * front * 9.0) * exp(-age * 0.55) * smoothstep(0.0, 0.5, age);
}
void main() {
  vec2 seen = vec2((vAt.x * 2.0 - 1.0) * uNow.z / WIDE, vAt.y * 2.0 - 1.0) / uNow.w;
  // Where this point of the picture lies on the water.
  vec2 ray = vec2(seen.x, seen.y / WIDE + SHIFT) / LENS;
  float down = max(SIN - ray.y * COS, 0.02), far = EYE.z / down;
  vec2 on = vec2(ray.x * far, EYE.y + far * (COS + ray.y * SIN));
  float t = uNow.y;
  vec2 lean = 0.0035 * noise(on * 1.3 + vec2(t * 0.16, -t * 0.10)).yz + 0.0022 * noise(on * vec2(3.1, 4.3) + vec2(-t * 0.22, t * 0.25)).yz;
  for (int i = 0; i < 3; i++) {
    // Now and then something small touches the water.
    float n = t / 9.0 + float(i) / 3.0, which = floor(n) + float(i) * 57.0;
    lean += ring(on, vec2(mix(-3.0, 3.0, chance(vec2(which, 3.0))), mix(-1.6, 2.6, chance(vec2(which, 9.0)))), fract(n) * 9.0, 0.012);
  }
  lean += ring(on, vec2(0.0), uLight.z, 0.055) + ring(on, vec2(0.0), uLight.z - 0.55, 0.035);
  vec2 bent = seen + lean * vec2(2.0, -3.4) * 1.9;
  vec2 pic = vec2(0.5 + bent.x / ${OVER} * 0.5, 0.5 - bent.y / ${OVER} * 0.5);
  vec3 c = light_(texture(uWaterSky, pic).rgb, 0.3565) * uLight.x * 0.62 + light_(texture(uWaterSun, pic).rgb, 0.1063) * uLight.y * 1.3;
  vec4 flower = texture(uMirrored, vec2(0.5 + bent.x * uNow.w * WIDE / uNow.z * 0.5, 0.5 + bent.y * uNow.w * 0.5));
  float less = 0.05 + 0.95 * pow(1.0 - down / sqrt(1.0 + dot(ray, ray)), 5.0);
  c = c * (1.0 - flower.a) + flower.rgb * flower.rgb * less * 1.5;
  // Mist over the far water, drifting.
  float mist = smoothstep(0.1, 1.1, seen.y) * (0.35 + 0.65 * noise(vec2(on.x * 0.35 - t * 0.05, on.y * 0.16 + t * 0.02)).x);
  c += (vec3(0.020, 0.026, 0.046) * uLight.x + vec3(0.050, 0.026, 0.011) * uLight.y) * mist;
  // The pads.
  vec2 by = vec2(0.5 + seen.x / ${OVER} * 0.5, ((0.5 - seen.y / ${OVER} * 0.5) * 900.0 - 272.0) / 576.0);
  if (by.y > 0.001 && by.y < 0.999) {
    by.y *= 0.5;
    vec4 a = texture(uPads, by), b = texture(uPads, by + vec2(0.0, 0.5));
    float away = 1.0 - 0.45 * mist;
    c = c * (1.0 - a.a) + (light_(a.rgb / max(a.a, 0.01), 0.0736) * vec3(1.25, 1.06, 0.82) * uLight.x + light_(min(b.rgb / max(b.a, 0.01), 1.0), 1.8712) * uLight.y * 0.42) * a.a * away;
  }
  // The first sun lies over everything from the right.
  float warm = uLight.y * exp(-dot(seen - vec2(1.5, 1.25), seen - vec2(1.5, 1.25)) * 0.42);
  c = c * (1.0 - 0.18 * warm) + vec3(0.115, 0.058, 0.022) * warm;
  vec3 shown = film(c);
  vec4 top = texture(uFlower, vAt);
  shown = shown * (1.0 - top.a) + top.rgb;
  ink = vec4(shown + (chance(gl_FragCoord.xy) - 0.5) / 255.0, 1.0);
}`;
