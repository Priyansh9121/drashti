/*
 * A black hole in a thin disc of glowing gas (alpha.32), as our Blender render of it is made (gas.osl beside its film):
 * light is bent as Schwarzschild's equation says, and gathers the gas on its way through the disc's thickness. What is bent
 * stays the same from picture to picture, so WAY_INK works it out once: where a ray enters and leaves the gas, twice, and
 * the stars and the one fine ring behind. GAS_INK then goes through the gas alone, and FILM_INK is the lens and the film.
 * Lengths are in the hole's own radius.
 */
export const ALL_NET = `#version 300 es
out vec2 vUv;
void main() { vUv = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0; gl_Position = vec4(vUv * 2.0 - 1.0, 0, 1); }`;

const HEAD = `#version 300 es
precision highp float;
precision highp sampler3D;
in vec2 vUv;
const float RIN = 2.5, FROM = 25.0;
float soft(float a, float b, float x) { float t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
/** Half the height of the gas. */
float height(float R) { return max(0.02, 0.31 * soft(RIN * 0.62, RIN * 1.7, R) * pow(max(R, 1.0) / 4.0, -0.55)); }
float chance(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
`;

/** One layer of the noise the gas is made of: it comes round to itself on every side. */
export const NOISE_INK = `${HEAD}
uniform float uLayer;
out vec4 ink;
vec3 lean(vec3 c, float n, float seed) { c = mod(c, n) + seed * 17.0; return vec3(chance(c + 1.7), chance(c + 57.3), chance(c + 113.9)) * 2.0 - 1.0; }
float noise(vec3 p, float n, float seed) {
  p *= n; vec3 i = floor(p), f = p - i, u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float s = 0.0;
  for (int k = 0; k < 8; k++) { vec3 o = vec3(k & 1, (k >> 1) & 1, k >> 2); vec3 w = mix(1.0 - u, u, o); s += w.x * w.y * w.z * dot(lean(i + o, n, seed), f - o); }
  return s * 1.6;
}
void main() {
  vec3 p = vec3(vUv, uLayer);
  float streaks = 0.62 * noise(p, 4.0, 1.0) + 0.496 * noise(p, 8.0, 2.0) + 0.397 * noise(p, 16.0, 3.0);
  float clouds = 0.60 * noise(p, 4.0, 4.0) + 0.36 * noise(p, 8.0, 5.0);
  float threads = 0.216 * (0.42 - 1.7 * abs(noise(p, 4.0, 6.0))) + 0.13 * (0.42 - 1.7 * abs(noise(p, 8.0, 7.0))) + 0.078 * (0.42 - 1.7 * abs(noise(p, 16.0, 8.0)));
  ink = 0.5 + 0.5 * vec4(streaks, clouds, threads * 2.0, noise(p, 4.0, 9.0));
}`;

/** The camera: a little over the plane of the gas, and leaning. */
const SEE = `
uniform vec4 uView; // where the hole stands (from the left, from below), a picture's height as a slope, its aspect
void see(out vec3 p, out vec3 d) {
  const float hi = radians(1.15), roll = radians(-12.0);
  vec3 z = vec3(cos(hi), 0, sin(hi)), x0 = vec3(0, 1, 0), y0 = vec3(-z.z, 0, z.x);
  vec3 x = x0 * cos(roll) + y0 * sin(roll), y = y0 * cos(roll) - x0 * sin(roll);
  p = z * FROM;
  d = normalize(x * (vUv.x - uView.x) * uView.w * uView.z + y * (vUv.y - uView.y) * uView.z - z);
}`;

export const WAY_INK = `${HEAD}${SEE}
layout(location = 0) out vec4 in1;
layout(location = 1) out vec4 out1;
layout(location = 2) out vec4 in2;
layout(location = 3) out vec4 out2;
layout(location = 4) out vec4 behind;
void main() {
  vec3 p, d;
  see(p, d);
  vec3 q = cross(p, d);
  float hh = dot(q, q), swept = 0.0, gone = 0.0;
  vec3 a[2], b[2];
  a[0] = b[0] = a[1] = b[1] = vec3(0);
  int times = -1;
  bool was = false, past = false;
  for (int i = 0; i < 260; i++) {
    float r = length(p);
    if (r < 1.004) { gone = 1.0; break; }
    if (r > 27.0 && dot(p, d) > 0.0) break;
    float R = length(p.xy), far = abs(p.z) - 2.1 * height(R);
    // Light that went more than once about the hole is not followed into the gas: it is the one fine ring, below.
    bool inside = far < 0.0 && R > RIN * 0.72 && R < 12.0 && swept < 4.3;
    // Where it turns round the hole its way is parted in two, for each part is taken as straight.
    bool round_ = dot(p, d) > 0.0;
    if (inside && was && round_ && !past) was = false;
    past = round_;
    // A way too short to be seen takes no place.
    if (inside && !was && times >= 0 && length(b[times] - a[times]) < (min(length(a[times].xy), length(b[times].xy)) > 8.0 ? 3.0 : 0.2)) times--;
    if (inside && !was) {
      if (times == 1) {
        // There is room for two: a third takes the place of a short one.
        float one = length(b[0] - a[0]), two = length(b[1] - a[1]);
        if (min(one, two) > 1.5) break;
        if (one < two) { a[0] = a[1]; b[0] = b[1]; }
      } else times++;
      a[times] = p;
    }
    if (inside) b[times] = p;
    was = inside;
    float dt = inside ? 0.045 * r : clamp(0.45 * max(far, 0.0) / max(0.05, abs(d.z)), 0.03 * r, 0.16 * r);
    swept += sqrt(hh) * dt / (r * r);
    vec3 m = p + d * dt * 0.5;
    float rm = length(m);
    d -= m * (1.5 * hh / pow(rm, 5.0) * dt);
    p = m + d * dt * 0.5;
  }
  behind = vec4(0, 0, 0, 1);
  if (gone < 0.5) {
    vec3 s = normalize(d);
    for (int l = 0; l < 2; l++) {
      vec3 cell = floor(s * (l == 0 ? 31.0 : 74.0));
      if (chance(cell + float(l) * 31.0) < 0.86) continue;
      vec3 way = normalize(cell + 0.2 + 0.6 * vec3(chance(cell + 3.3), chance(cell + 5.1), chance(cell + 7.7)));
      float off = length(s - way) * 1000.0;
      behind.rgb += mix(vec3(1.0, 0.74, 0.52), vec3(0.66, 0.80, 1.0), chance(cell + 13.0)) * (pow(chance(cell + 9.0), 7.0) * (l == 0 ? 26.0 : 6.0) + 0.1) * exp(-off * off * (l == 0 ? 0.5 : 0.9));
    }
  }
  in1 = vec4(a[0], 1); out1 = vec4(b[0], 1); in2 = vec4(a[1], 1); out2 = vec4(b[1], 1);
}`;

export const GAS_INK = `${HEAD}
uniform sampler2D uIn1, uOut1, uIn2, uOut2, uBehind;
uniform sampler3D uNoise;
uniform float uHalf; // every other line, turn about: the even ones or the odd ones
uniform vec4 uNow; // seconds in the gas's round of 24, how bright, a wave of light: how far out, how strong
out vec4 ink;
/** The noise there, from a copy so many times halved: no finer than the picture can show, and quicker to read. */
vec4 at(vec3 p, float halved) { return textureLod(uNoise, p, halved) * 2.0 - 1.0; }
/** One age of the gas: how thick it is, and how hot its clumps are. */
vec2 ageOf(float r, float phi, float z, float h, float turn, float seed, float swell) {
  float a = phi - turn, u = a / 6.2831853;
  vec3 ring = vec3(r * cos(a), r * sin(a), z * 2.6 + seed * 7.0);
  float bend = 0.30 * swell;
  float s = at(vec3((r + bend) * 0.425 + 2.75 * seed, u, z * 1.375), 0.0).r + 0.62 * at(vec3((r + bend) * 3.65 + 2.1 * seed, u * 10.0, z * 6.7), 2.0).r;
  float c = at(ring * 0.375 + vec3(bend, seed * 0.3, 0), 0.0).g + 0.5 * at(ring * 1.7 + vec3(bend, seed * 0.7, 0), 1.0).b;
  float v = abs(z) / (h * (1.0 + 0.85 * swell + 0.9 * c));
  float d = (exp(-1.6 * v * v) - 0.14) * exp(2.9 * (1.75 * s + 1.25 * c) - 0.35) + 2.6 * (c + 0.45 * s - 0.05) * exp(-0.42 * v * v) * soft(0.15, 0.9, v);
  return vec2(max(0.0, d), s * 0.7 + c);
}
/** How the whole layer swells and sinks there: so slowly that once for each way through it is enough. */
float swellOf(vec3 p, float turn, float seed) {
  float R = length(p.xy), a = atan(p.y, p.x) - turn;
  return at(vec3(R * cos(a), R * sin(a), p.z * 2.6 + seed * 7.0) * 0.1375 + seed * 0.37, 0.0).a;
}
float speedAt(float R) { return 21.6 * pow(3.0 / R, 1.5); }
void through(vec3 a, vec3 b, int steps, float die, inout vec3 L, inout float T) {
  float whole = length(b - a);
  if (whole < 0.01) return;
  steps = clamp(int(whole / 0.5), 6, steps);
  vec3 d = (b - a) / whole;
  float dt = whole / float(steps), t1 = uNow.x / 24.0, a1 = fract(t1), a2 = fract(t1 + 0.5), w1 = 1.0 - abs(2.0 * a1 - 1.0);
  vec3 mid = (a + b) / 2.0;
  float Rm = length(mid.xy), swell1 = swellOf(mid, speedAt(Rm) * (a1 - 0.5) + 0.8 * log(Rm), 1.0), swell2 = swellOf(mid, speedAt(Rm) * (a2 - 0.5) + 0.8 * log(Rm), 2.0);
  for (int i = 0; i < steps; i++) {
    vec3 p = a + d * dt * (float(i) + die);
    float R = length(p.xy), h = height(R);
    if (abs(p.z) > 2.6 * h || T < 0.01) continue;
    float phi = atan(p.y, p.x), speed = speedAt(R), shear = 0.8 * log(R);
    vec2 g = w1 * ageOf(R, phi, p.z, h, speed * (a1 - 0.5) + shear, 1.0, swell1) + (1.0 - w1) * ageOf(R, phi, p.z, h, speed * (a2 - 0.5) + shear, 2.0, swell2);
    float hot = g.y, x = RIN / R;
    g.x *= soft(RIN * 0.78, RIN * 1.5, R + 0.25 * hot) * (1.0 - soft(4.55, 13.0, R + 1.3 * hot));
    if (g.x < 0.0005) continue;
    float turn = min(0.60, sqrt(0.5 / max(R - 1.0, 0.5)));
    float shift = sqrt(max(0.03, 1.0 - 1.5 / R)) / (1.0 + turn * dot(vec3(-p.y, p.x, 0) / R, d) * 0.8);
    float heat = pow(x, 0.36) * pow(shift, 0.35) * (1.0 + 0.506 * hot);
    vec3 shine = heat < 0.60 ? mix(vec3(0.50, 0.20, 0.135), vec3(1.0, 0.585, 0.475), soft(0.22, 0.60, heat)) : mix(vec3(1.0, 0.585, 0.475), vec3(1.0, 0.80, 0.745), soft(0.60, 1.0, heat));
    float bright = 6.2 * pow(x, 0.6) * sqrt(shift) * exp(2.3 * hot) * mix(1.0 / 1.9, 1.9, soft(-0.7 * h, 0.8 * h, p.z + 0.5 * h * hot));
    float off = (R - uNow.z) / 1.1;
    bright *= uNow.y + uNow.w * exp(-off * off);
    float tau = g.x * 11.0 * pow(x, 2.7) * dt / (h * 6.0), left = exp(-tau * 1.98);
    // What is thick shows only its near side.
    L += T * shine * bright * (1.0 - left) / 1.98 * 1.1;
    T *= left;
  }
}
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy) * ivec2(1, 2) + ivec2(0, int(uHalf));
  float die = fract(52.9829189 * fract(dot(vec2(at), vec2(0.06711056, 0.00583715))));
  vec3 L = vec3(0);
  float T = 1.0;
  through(texelFetch(uIn1, at, 0).xyz, texelFetch(uOut1, at, 0).xyz, 15, die, L, T);
  through(texelFetch(uIn2, at, 0).xyz, texelFetch(uOut2, at, 0).xyz, 9, die, L, T);
  ink = vec4(min(L + T * texelFetch(uBehind, at, 0).rgb, vec3(60)), T);
}`;

const BOTH = `
uniform sampler2D uEven, uOdd;
/** The two halves of the lines together; the steps through the gas begin at another depth in each point, four show none of it. */
vec4 both(vec2 uv, float far) {
  vec2 one = far / vec2(textureSize(uEven, 0)) * vec2(1, 0.5), half_ = vec2(0, 0.25 / float(textureSize(uEven, 0).y));
  return (texture(uEven, uv + half_ + one) + texture(uEven, uv + half_ - one) + texture(uOdd, uv - half_ + vec2(one.x, -one.y)) + texture(uOdd, uv - half_ + vec2(-one.x, one.y))) / 4.0;
}`;

/** The light at half its size, for the glow. */
export const GLOW_INK = `${HEAD}${BOTH}
out vec4 ink;
void main() { ink = both(vUv, 0.5); }`;

export const FILM_INK = `${HEAD}${SEE}${BOTH}
uniform sampler2D uLight;
uniform float uTall; // the light's own lines
out vec4 ink;
/** A copy of the light at a small size, laid over the large one without its squares showing. */
vec3 wide(float level) {
  vec2 size = vec2(textureSize(uLight, int(level))), p = vUv * size - 0.5, i = floor(p), f = p - i;
  vec2 w0 = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0, w1 = (4.0 - 6.0 * f * f + 3.0 * f * f * f) / 6.0, w3 = f * f * f / 6.0, w2 = 1.0 - w0 - w1 - w3;
  vec2 g0 = w0 + w1, g1 = w2 + w3, h0 = (i - 0.5 + w1 / g0) / size, h1 = (i + 1.5 + w3 / g1) / size;
  return g0.y * (g0.x * textureLod(uLight, h0, level).rgb + g1.x * textureLod(uLight, vec2(h1.x, h0.y), level).rgb) + g1.y * (g0.x * textureLod(uLight, vec2(h0.x, h1.y), level).rgb + g1.x * textureLod(uLight, h1, level).rgb);
}
void main() {
  float up = max(0.0, log2(uTall / 540.0));
  vec4 l = both(vUv, 0.7);
  // The light that went once more about the hole: one fine ring, as sharp as the picture.
  vec3 p, d;
  see(p, d);
  float near = (length(cross(p, d)) - 2.598 * sqrt(1.0 - 1.0 / FROM)) / (uView.z * 0.030);
  vec3 c = l.rgb + l.a * vec3(1.0, 0.88, 0.84) * 30.0 * exp(-near * near);
  vec3 g = min(wide(0.0 + up), 14.0) * 0.060 * vec3(1, 0.92, 0.86) + wide(2.0 + up) * 0.070 * vec3(1, 0.80, 0.66) + wide(4.0 + up) * 0.072 * vec3(1, 0.62, 0.44) + wide(5.0 + up) * 0.075 * vec3(1, 0.50, 0.33) + wide(6.0 + up) * 0.060 * vec3(1, 0.46, 0.32);
  c = (c + 5.0 * g) * 0.066;
  c = max(vec3(0), vec3(dot(c, vec3(0.86, 0.10, 0.04)), dot(c, vec3(0.06, 0.84, 0.10)), dot(c, vec3(0.05, 0.10, 0.85))) - 0.0025);
  c *= pow(max(dot(c, vec3(0.30, 0.59, 0.11)), 1e-5) / 0.35, 0.65);
  c = pow(1.0 - exp(-c), vec3(1.0 / 2.2)) * vec3(0.965, 0.875, 0.845);
  ink = vec4(c + (chance(vec3(gl_FragCoord.xy, 1.0)) - 0.5) / 180.0, 1);
}`;
