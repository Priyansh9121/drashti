/*
 * The drawing of the access page's Earth (alpha.31): one triangle over the whole window and, for every point of it, the
 * line of sight followed to the ground, the clouds, the air and the stars. The pictures of the ground, the towns' lights
 * and the clouds are NASA's (LICENSES/earth/access-page.md), laid round our orbit; everything else is worked out here.
 *
 * The air is the true one three times thicker (seen from so near it would else be a hair): what its molecules, its haze
 * and its ozone take out of the light is what makes the edge saffron, white and blue at dawn, never a painted colour.
 */

export const OVER_ALL = `#version 300 es
void main() {
  vec2 v = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(v * 2.0 - 1.0, 0.0, 1.0);
}`;

/** The air's numbers, shared with world-air.ts, which works out the light that comes through it. */
export const AIR = {
  top: 0.03,
  /** Heights over which the air and the haze thin out. */
  thin: 0.0044,
  haze: 0.0016,
  /** What a straight way down takes of red, green and blue. */
  takes: [0.05, 0.118, 0.29],
  hazeTakes: 0.03,
  ozone: [0.034, 0.024, 0.002],
  ozoneAt: 0.0125,
  ozoneWide: 0.0075,
} as const;

const f = (x: number) => x.toFixed(6);
const v3 = (a: readonly number[], by: number) => `vec3(${a.map((x) => f(x * by)).join(', ')})`;

/** Fine grain that repeats without a seam, drawn once: cloud lumps, folded ground, small clouds, grains. */
export const GRAIN = `#version 300 es
precision highp float;
uniform float size;
out vec4 o;
uint mixed(uvec2 p, uint s) {
  uint h = p.x * 374761393u + p.y * 668265263u + s * 2246822519u;
  h = (h ^ (h >> 13)) * 1274126177u;
  return h ^ (h >> 16);
}
float chance(ivec2 p, int n, uint s) {
  p = ((p % n) + n) % n;
  return float(mixed(uvec2(p), s) & 0xffffffu) / 16777215.0;
}
float wave(vec2 x, int n, uint s) {
  x *= float(n);
  ivec2 i = ivec2(floor(x));
  vec2 k = fract(x);
  float r = 0.0;
  vec2 w = k * k * k * (k * (k * 6.0 - 15.0) + 10.0);
  float g[4];
  for (int c = 0; c < 4; c++) {
    ivec2 q = ivec2(c & 1, c >> 1);
    float a = chance(i + q, n, s) * 6.2831853;
    g[c] = dot(vec2(cos(a), sin(a)), k - vec2(q));
  }
  return mix(mix(g[0], g[1], w.x), mix(g[2], g[3], w.x), w.y) * 1.414;
}
float cells(vec2 x, int n, uint s) {
  x *= float(n);
  ivec2 i = ivec2(floor(x));
  vec2 k = fract(x);
  float d = 1.0;
  for (int b = -1; b <= 1; b++)
    for (int a = -1; a <= 1; a++) {
      ivec2 q = ivec2(a, b);
      vec2 at = vec2(q) + vec2(chance(i + q, n, s), chance(i + q, n, s + 7u)) - k;
      d = min(d, dot(at, at));
    }
  return 1.0 - sqrt(d);
}
void main() {
  vec2 x = gl_FragCoord.xy / size;
  vec2 bend = vec2(wave(x, 5, 91u), wave(x, 5, 92u)) * 0.05;
  float lump = 0.0, fold = 0.0, small = 0.0, a = 0.5, up = 1.0;
  for (int i = 0; i < 6; i++) {
    int n = 6 << i;
    lump += a * (0.55 * cells(x + bend, n, uint(i)) + 0.45 * (0.5 + 0.5 * wave(x + bend, n, uint(i + 20))));
    float r = 1.0 - abs(wave(x + bend * 1.6, n, uint(i + 40)));
    r *= r;
    fold += a * r * up;
    up = clamp(r * 1.5, 0.0, 1.0);
    small += a * (0.5 + 0.5 * wave(x, 12 << i, uint(i + 60)));
    a *= 0.5;
  }
  o = vec4(lump, fold, small, chance(ivec2(gl_FragCoord.xy), int(size), 77u));
}`;

export const WORLD = (fine: boolean): string => `#version 300 es
precision highp float;
precision highp sampler2D;
${fine ? '#define FINE' : ''}
uniform sampler2D ground, lights, weather, grain, through;
uniform vec2 size;
uniform vec3 camera;              // height over the ground, lens, how wide one point is seen
uniform mat3 eye;
uniform vec3 sun, glare;
uniform vec4 turn;                // ground, clouds, sky, weather
uniform vec4 light;               // exposure, stars, the air's own light, night's
uniform vec4 ring;                // where on the edge (-1 to 1), how strong
uniform vec4 flash[2];            // lightning: where on the ground, how strong, how wide
uniform vec4 meteor;              // from, to on the picture
uniform vec2 falling;             // how far it has come, how bright
uniform vec3 arrival;             // the sun's place on the picture, how far its light has filled it
uniform vec2 lean;
out vec4 o;

const float PI = 3.14159265;
const float TOP = ${f(1 + AIR.top)};
const vec3 AIR_TAKES = ${v3(AIR.takes, 1 / AIR.thin)};
const float HAZE_TAKES = ${f(AIR.hazeTakes / AIR.haze)};
const vec3 OZONE_TAKES = ${v3(AIR.ozone, 1 / (AIR.ozoneWide * 1.7724539))};
const float CLOUD = 0.0052;

float sq(float x) { return x * x; }
float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float still(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }

/** How the light of the sun has come through the air to a height, by how high the sun stands there. */
vec3 sunAt(float up, float tall) {
  float r = 1.0 + max(tall, 0.0);
  float edge = -sqrt(max(0.0, 1.0 - 1.0 / (r * r)));
  float x = (up - edge) / (1.0 - edge);
  vec3 t = texture(through, vec2(sqrt(max(x, 0.0)), clamp(tall / ${f(AIR.top)}, 0.0, 1.0) * 0.96875 + 0.015625)).rgb;
  return t * t * smoothstep(-0.012, 0.012, up - edge);
}
float airAt(float tall) { return exp(-max(tall, 0.0) * ${f(1 / AIR.thin)}); }
float hazeAt(float tall) { return exp(-max(tall, 0.0) * ${f(1 / AIR.haze)}); }
float ozoneAt(float tall) { return exp(-sq((tall - ${f(AIR.ozoneAt)}) * ${f(1 / AIR.ozoneWide)})); }

/** Where a line of sight meets a ball round the Earth's middle; nothing: y < x. */
vec2 meets(vec3 from, vec3 way, float r) {
  float b = dot(from, way), c = dot(from, from) - r * r, d = b * b - c;
  if (d < 0.0) return vec2(1.0, -1.0);
  d = sqrt(d);
  return vec2(-b - d, -b + d);
}
/** Along our way and to its left, in radians. */
vec2 placeOf(vec3 n) { return vec2(atan(n.z, n.y), asin(clamp(n.x, -1.0, 1.0))); }
/** On the pictures, whose north is their first line. */
vec2 onMap(vec2 at, float turned) { return vec2(at.x / (2.0 * PI) + turned, 0.5 - at.y / (0.5 * PI)); }

vec2 drift(vec2 m) {
  float t = turn.w * 0.0011;
  vec2 g = texture(grain, m * vec2(3.0, 0.75) + vec2(t, -t * 0.6)).xz - vec2(0.62, 0.5);
  return g * vec2(0.0045, 0.018);
}
/** How thick the clouds stand there: over 0.1 they are seen, at 1 nothing is seen through them. */
float cloudAt(vec2 m, vec2 by) {
  // Its own threads and lumps, finer than any picture of the whole Earth, eat into its thin parts.
  vec3 g = texture(grain, m * vec2(96.0, 24.0) + by * 9.0).xyz;
  vec2 bend = (g.zx - vec2(0.5, 0.62)) * vec2(0.0016, 0.0064);
  float c = texture(weather, m + by * 0.6 + bend).r;
  float eats = (0.72 - g.x) * 1.1 + (0.5 - g.z) * 0.8;
#ifdef FINE
  vec3 g2 = texture(grain, vec2(m.x, m.y + 0.31) * vec2(372.0, 93.0) + bend * 40.0).xyz;
  eats += (0.60 - g2.x) * 0.9 + (0.5 - g2.z) * 0.4;
#endif
  return c * 1.10 - eats * (0.05 + 0.95 * c * (1.0 - 0.75 * c));
}
float seenAs(float body) { return smoothstep(0.10, 1.0, body); }

vec3 stars(vec3 way, float dim) {
  vec2 at = vec2(atan(way.z, way.y), asin(clamp(way.x, -1.0, 1.0)));
  vec3 sum = vec3(0.0);
  float px = camera.z;
  // The galaxy's band, aslant over the upper sky: light of stars too far to tell apart, warm at its heart, and thin
  // lanes of dark dust before it.
  vec2 g = vec2(at.x - turn.z * 0.5, at.y);
  vec2 along = mat2(0.80, -0.60, 0.60, 0.80) * (g - vec2(1.93, 0.16));
  vec2 p = along + (texture(grain, along * vec2(0.7, 1.1) + 0.13).xz - vec2(0.62, 0.5)) * 0.075;
  float puffs = texture(grain, p * vec2(0.55, 1.1)).x * 0.5 + texture(grain, p * vec2(1.7, 2.9) + 0.3).x * 0.3 + texture(grain, p * vec2(4.6, 6.7) + 0.7).z * 0.2;
  float lanes = texture(grain, p * vec2(1.1, 2.0) + 0.5).y * 0.42 + texture(grain, p * vec2(3.7, 5.0) + 0.9).y * 0.33 + texture(grain, p * vec2(9.0, 11.0)).z * 0.25;
  float band = exp(-sq(p.y / 0.125)), heart = exp(-sq(p.y / 0.050));
  float dust = smoothstep(0.34, 0.80, lanes + 0.17 * exp(-sq((p.y - 0.012 - 0.018 * sin(along.x * 7.0)) / 0.024))) * exp(-sq(p.y / 0.085));
  float milk = band * (0.34 + 0.85 * smoothstep(0.34, 0.86, puffs));
  vec3 pale = mix(vec3(0.026, 0.044, 0.092), vec3(0.142, 0.118, 0.098), heart * (0.30 + 0.70 * exp(-sq((along.x + 0.12) / 0.30))));
  // Its light is stars, not mist: a fine sand of them, each hardly more than a point.
  float sand = texture(grain, g / (camera.z * 1500.0)).w;
  sum += milk * pale * mix(vec3(1.0), vec3(0.20, 0.23, 0.34), dust) * (0.70 + 5.5 * pow(sand, 14.0));
#ifdef FINE
  const int LAYERS = 5;
#else
  const int LAYERS = 4;
#endif
  // A star is as wide as a dot or two of the picture: where the dots are larger it gives less light for each, so the
  // sky is as calm drawn small, or on a screen of one dot a point, as on the finest.
  float less = sq(min(1.0, size.y / 1280.0));
  for (int i = 0; i < LAYERS; i++) {
    float k = float(i);
    float cells = 9.0 * pow(2.15, k);
    vec2 x = vec2(at.x - turn.z * (0.5 + 0.05 * (3.0 - k)), at.y) * cells + 17.3 * k + lean * (3.0 - k) * cells;
    vec2 cell = floor(x);
    float a = hash(cell + 3.1 * k), b = hash(cell.yx + 41.7 + k), c = hash(cell + 97.3 - k);
    if (c > 0.60 + 0.4 * band * (1.0 - 0.8 * dust) * step(1.5, k)) continue;
    vec2 d = (fract(x) - vec2(0.2 + 0.6 * a, 0.2 + 0.6 * b)) / (cells * px);
    // Few are bright, many are faint.
    float flux = 1.15 * pow(0.36, k) * pow(0.10 + 0.90 * hash(cell * 1.7 + 5.0), -1.05);
    float r = 0.60 + 0.34 * min(flux, 2.2);
    float s = flux * (exp(-dot(d, d) / (r * r)) + 0.020 * min(flux, 1.4) * exp(-length(d) / 3.0));
    sum += less * s * mix(mix(vec3(1.0, 0.72, 0.46), vec3(0.66, 0.80, 1.0), smoothstep(0.2, 0.7, fract(b * 17.0))), vec3(1.0), 0.15);
  }
  return sum * dim * (0.60 + 0.75 * dim);
}

/** Cook and Torrance's shine, as wide as the wind makes the sea. */
float shine(float nh, float rough) {
  float a = rough * rough, d = nh * nh * (a * a - 1.0) + 1.0;
  return a * a / (PI * d * d);
}

/** The film's own answer to light (Hill's fit of the ACES curve). */
vec3 film(vec3 c) {
  c = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777) * c;
  vec3 a = c * (c + 0.0245786) - 0.000090537, b = c * (0.983729 * c + 0.4329510) + 0.238081;
  c = a / b;
  return clamp(mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602) * c, 0.0, 1.0);
}

void main() {
  vec2 view = (gl_FragCoord.xy * 2.0 - size) / size.y;
  vec3 way = normalize(eye * vec3(view * camera.y, 1.0));
  vec3 from = vec3(0.0, 1.0 + camera.x, 0.0);
  vec2 hitGround = meets(from, way, 1.0), hitAir = meets(from, way, TOP);
  bool onGround = hitGround.x > 0.0 && hitGround.y > hitGround.x;
  // How near the line of sight comes to the ground, and where: the pictures' place there too, so their edge is smooth.
  float nearest = -dot(from, way);
  vec3 low = from + way * nearest;
  float tallest = length(low) - 1.0;
  // The air's own lights begin over one dot of the picture, not between two: else the night's edge is a stair.
  float past = onGround ? 0.0 : clamp(tallest / (camera.z * nearest), 0.0, 1.0);
  vec3 place = onGround ? from + way * hitGround.x : normalize(low);

  const float SUN = 11.0;
  vec3 seen = vec3(0.0), behind = vec3(0.0);
  float jitter = still(gl_FragCoord.xy);

  // ---- the air between us and what is behind it ----
  vec3 clear = vec3(1.0);
  float toSun = dot(way, sun);
  if (hitAir.y > hitAir.x) {
    float start = max(hitAir.x, 0.0), end = onGround ? hitGround.x : hitAir.y;
#ifdef FINE
    const int STEPS = 18;
#else
    const int STEPS = 9;
#endif
    float far = end - start;
    vec3 molecules = vec3(0.0), hazes = vec3(0.0), all = vec3(0.0), taken = vec3(0.0);
    float last = 0.0;
    for (int i = 0; i < STEPS; i++) {
      float x = (float(i) + 0.35 + 0.3 * jitter) / float(STEPS);
      float edge1 = float(i + 1) / float(STEPS);
      // Closer steps where the air is thick: at the ground, or in the middle of a way that passes it by.
      float s0, s1;
      if (onGround) { s0 = 1.0 - sq(1.0 - x); s1 = 1.0 - sq(1.0 - edge1); }
      else { float q = x * 2.0 - 1.0, w = edge1 * 2.0 - 1.0; s0 = 0.5 + 0.5 * q * mix(abs(q), 1.0, 0.35); s1 = 0.5 + 0.5 * w * mix(abs(w), 1.0, 0.35); }
      vec3 p = from + way * (start + far * s0);
      float dt = far * (s1 - last);
      last = s1;
      float r = length(p), tall = r - 1.0;
      float da = airAt(tall), dh = hazeAt(tall), dz = ozoneAt(tall);
      vec3 step1 = (AIR_TAKES * da + HAZE_TAKES * 1.1 * dh + OZONE_TAKES * dz) * dt;
      vec3 pass = exp(-(taken + step1 * 0.5));
      taken += step1;
      float up = dot(p, sun) / r;
      vec3 s = sunAt(up, tall) * pass * dt;
      molecules += s * da;
      hazes += s * dh;
      // Light that has been turned more than once: soft, blue, and a little past the sunset.
      all += pass * dt * da * smoothstep(-0.16, 0.35, up) * vec3(0.55, 0.75, 1.0);
    }
    clear = exp(-taken);
    float g = 0.76, m = 1.0 + toSun * toSun;
    float phaseAir = 0.0596831 * m;
    float phaseHaze = 0.1193662 * (1.0 - g * g) * m / ((2.0 + g * g) * pow(1.0 + g * g - 2.0 * g * toSun, 1.5));
    seen += SUN * (molecules * AIR_TAKES * phaseAir + hazes * HAZE_TAKES * phaseHaze + all * AIR_TAKES * 0.016);
  }
  // Over the ground, away from a low sun, it would be a grey fog: there the land's own warm light is what is seen.
  seen *= light.z * (onGround ? mix(mix(0.26, 0.60, smoothstep(0.05, 0.75, sun.y)), 0.78, smoothstep(-0.15, 0.45, toSun)) : 1.0);

  // ---- the ground and its clouds ----
  float night = light.w;
  if (onGround) {
    vec3 n = place;
    vec2 at = placeOf(n);
    vec2 m = onMap(at, turn.x);
    float cv = cos(at.y);
    vec3 alongWay = vec3(0.0, -sin(at.x), cos(at.x)), leftWay = vec3(cv, -n.x * cos(at.x), -n.x * sin(at.x));
    vec2 sunSide = vec2(dot(sun, alongWay), dot(sun, leftWay));
    float up = dot(n, sun);
    vec2 perRadian = vec2(1.0 / (2.0 * PI * cv), -2.0 / PI);

    vec3 c = texture(ground, m).rgb;
    float sea = smoothstep(0.45, 0.85, (c.b - c.r) / (c.b + 0.002)) * smoothstep(0.12, 0.05, c.r);
    vec3 grit = texture(grain, m * vec2(36.0, 9.0)).xyz;
#ifdef FINE
    vec3 grit2 = texture(grain, m * vec2(148.0, 37.0) + 0.21).xyz;
#else
    vec3 grit2 = vec3(0.62, 0.42, 0.5);
#endif
    // The ground's folds, out of the picture's own light and shade: at a low sun they throw it back.
    vec2 texel = vec2(1.0 / 5120.0, 1.0 / 1280.0) * 1.2;
    float l0 = sqrt(dot(c, vec3(0.333)));
    float lx = sqrt(dot(texture(ground, m + vec2(texel.x, 0.0)).rgb, vec3(0.333))), ly = sqrt(dot(texture(ground, m - vec2(0.0, texel.y)).rgb, vec3(0.333)));
    vec2 rise = vec2(lx - l0, ly - l0) * 4.2 * (1.0 - sea);
    float rough = smoothstep(0.12, 0.6, length(rise));
#ifdef FINE
    vec2 e = vec2(1.5 / 1024.0, 0.0);
    float f0 = grit.y;
    vec2 folds = vec2(texture(grain, m * vec2(36.0, 9.0) + e.xy).y - f0, -(texture(grain, m * vec2(36.0, 9.0) + e.yx).y - f0));
    rise += folds * (0.20 + 2.6 * rough) * (1.0 - sea) * 2.0;
#endif
    vec3 slope = normalize(n - alongWay * rise.x - leftWay * rise.y);
    #ifdef FINE
    vec3 grit3 = texture(grain, m.yx * vec2(151.0, 604.0)).xyz;
    c *= mix(1.0, 1.0 + 0.40 * (grit.z - 0.5) + 0.18 * (grit2.y - 0.42) + 0.55 * (grit2.z - 0.5) + 0.60 * (grit3.x - 0.62), 1.0 - sea);
#else
    c *= mix(1.0, 0.75 + 0.6 * grit.y, 1.0 - sea);
#endif
    // The red deserts of the picture lean to pink: brought back to ochre.
    vec3 earth = vec3(c.r, max(c.g, c.r * 0.56), min(c.b, max(c.g, c.r * 0.56) * 0.62));
    c = mix(earth * vec3(1.56, 1.50, 1.34), c, sea);

    c *= 1.0 + sea * (0.9 * (texture(grain, m * vec2(9.0, 2.25) + 0.63).x - 0.62) + 0.5 * (grit.z - 0.5));

    vec3 day = sunAt(up, 0.0);
    float late = smoothstep(0.50, 0.04, up) * (1.0 - sea);
    day *= mix(vec3(1.0), vec3(1.70, 1.22, 0.62), late);
    // The clouds stand over the ground: where the sun's way passes one, its shadow falls, long in the morning.
    vec3 overhead = from + way * meets(from, way, 1.0 + CLOUD).x;
    vec2 cm = onMap(placeOf(normalize(overhead)), turn.y);
    vec2 by = drift(cm);
    float body = cloudAt(cm, by), cloud = seenAs(body);
    vec2 thrown = sunSide * perRadian * (CLOUD * 0.9 / max(up, 0.085));
    vec2 below = onMap(at, turn.y);
    float shade = up > -0.03 ? seenAs(cloudAt(below + thrown, by)) : 0.0;
    float open = 1.0 - 0.86 * shade;

    float lit = max(dot(slope, sun), 0.0) * smoothstep(-0.02, 0.06, up);
    vec3 fill = vec3(0.10, 0.17, 0.30) * smoothstep(-0.12, 0.4, up);
    vec3 look = c * (day * lit * open * 1.25 + fill * mix(vec3(0.55), vec3(0.62, 0.42, 0.20), late)) * SUN / PI;

    // The sea: dark by itself, and the sun's own road on it.
    vec3 h = normalize(sun - way);
    vec3 waves = normalize(n + (alongWay * (grit.z - 0.5) + leftWay * (grit.x - 0.62)) * 0.06 + (alongWay * (grit2.x - 0.62) + leftWay * (grit2.z - 0.5)) * 0.08);
    float nv = max(dot(n, -way), 0.02);
    float mirror = 0.02 + 0.98 * pow(1.0 - max(dot(h, -way), 0.0), 5.0);
    float road = shine(max(dot(waves, h), 0.0), 0.33) * mirror / (4.0 * max(nv, 0.12));
    road /= 1.0 + 0.9 * road;
    look += sea * day * open * SUN * road * smoothstep(-0.01, 0.05, up) * 1.15;
    look += sea * fill * pow(1.0 - nv, 4.0) * 0.35;

    // The towns at night, lit one after another.
    float lamps = texture(lights, m).r;
    float glow = textureLod(lights, m, 4.5).r;
    float on = smoothstep(0.03, -0.10, up + (hash(floor(m * vec2(720.0, 180.0))) - 0.5) * 0.07);
    float grain1 = 0.25 + 1.5 * texture(grain, m * vec2(592.0, 148.0)).x * grit2.z * 2.0;
    vec3 ember = mix(vec3(1.0, 0.36, 0.085), vec3(1.0, 0.74, 0.42), smoothstep(0.1, 0.95, lamps));
    vec3 towns = ember * (sq(lamps) * lamps * 2.3 * grain1 + sq(lamps) * 0.32 + lamps * 0.03) + vec3(1.0, 0.46, 0.16) * glow * 0.20;
#ifdef FINE
    // Near us a town is many lamps, not one patch of light: points as close as the picture says it is bright there.
    vec2 street = m * vec2(9600.0, 2400.0), px1 = fwidth(street);
    float near = smoothstep(0.75, 0.30, max(px1.x, px1.y));
    if (near > 0.0) {
      vec3 points = vec3(0.0);
      for (int k = 0; k < 2; k++) {
        vec2 x = street * (k == 0 ? 1.0 : 0.43) + float(k) * 7.7, cell = floor(x);
        float one = hash(cell), two = hash(cell.yx + 19.0);
        vec2 d = fract(x) - vec2(0.28 + 0.44 * one, 0.28 + 0.44 * two);
        float lit1 = step(1.0 - 1.15 * lamps, hash(cell + 53.0));
        points += lit1 * exp(-dot(d, d) / 0.030) * (0.5 + 3.4 * sq(sq(two))) * mix(vec3(1.0, 0.56, 0.20), vec3(1.0, 0.86, 0.62), one);
      }
      towns = mix(towns, towns * 0.42 + points * (0.35 + 1.5 * lamps), near);
    }
#endif
    look += towns * on * night * (1.0 - 0.93 * cloud);
    // The moon's faint light, so the land and the clouds are there in the dark.
    float moon = max(dot(slope, normalize(vec3(0.5, 0.8, -0.35))), 0.0);
    vec3 dark = vec3(0.0320, 0.0960, 0.2900) * night;
    look += (0.022 + mix(vec3(dot(c, vec3(0.3, 0.5, 0.2))), c, 0.22) * (1.0 - 0.6 * sea)) * dark * moon * 1.9;
    look += sea * dark * vec3(0.10, 0.17, 0.26) * (0.35 + 1.6 * pow(max(dot(waves, normalize(normalize(vec3(0.35, 0.75, 0.55)) - way)), 0.0), 14.0));

    // ---- the clouds ----
    float upC = up;
    vec2 to = sunSide * perRadian;
    float s1 = cloudAt(cm + to * 0.0045, by), s2 = cloudAt(cm + to * 0.0150, by);
    // At a low sun they stand in gold, long after the ground under them is dark.
    vec3 dayC = sunAt(upC + 0.030, CLOUD) * mix(vec3(1.0), vec3(1.55, 0.86, 0.36), smoothstep(0.42, 0.02, upC));
    // Their sides to the sun are bright, those behind a higher one dark, the more the lower it stands.
    float self = exp(-(max(s1 - body, -0.25) * 1.9 + max(s2 - body, -0.15) * 1.3) * mix(1.0, 2.0, smoothstep(0.6, 0.0, upC)));
    self *= mix(1.0, 0.80, seenAs(s2));
    float edgeOn = smoothstep(-0.05, 0.10, upC);
    vec3 white = dayC * (0.10 + 0.82 * min(self, 1.35)) * edgeOn * (0.45 + 0.55 * max(upC, 0.0)) + fill * 0.75;
    vec3 fluff = white * 0.80 * SUN / PI;
    fluff += dark * vec3(1.25, 1.05, 0.90) * (0.30 + 1.0 * min(self, 1.3)) * 1.35;
    fluff += vec3(1.0, 0.42, 0.14) * sq(glow) * on * night * 0.5;
    for (int i = 0; i < 2; i++) {
      vec2 d = (m - flash[i].xy) * vec2(4.0, 1.0);
      d.x -= 4.0 * floor(d.x / 4.0 + 0.5);
      float q = dot(d, d) / sq(flash[i].w);
      fluff += vec3(0.62, 0.74, 1.0) * flash[i].z * (exp(-q * 3.0) * (0.35 + max(s1, 0.0)) + 0.22 * exp(-q * 0.4));
    }
    look = mix(look, fluff, 0.96 * (1.0 - exp(-cloud * 1.7)) / (1.0 - exp(-1.7)));
    behind = look;
  } else {
    // ---- the sky ----
    behind += stars(way, light.y);
    float a = acos(clamp(toSun, -1.0, 1.0));
    behind += (glare.r > 0.0 ? 1.0 : 0.0) * vec3(1.0, 0.96, 0.9) * 260.0 * smoothstep(0.0100, 0.0048, a);
    // The lit air's faint shine into the dark over it.
    float lit = smoothstep(-0.34, 0.22, dot(normalize(low), sun)) * light.z / light.x;
    // White over the gold at its foot, then blue, deeper and deeper: never the pink of blue laid over red.
    vec3 foot = mix(mix(vec3(0.66, 0.36, 0.08), vec3(0.62, 0.50, 0.30), clamp(lit * 1.4, 0.0, 1.0)), vec3(0.10, 0.25, 0.62), smoothstep(0.004, 0.024, tallest));
    seen += past * lit * (foot * 0.62 * exp(-tallest / 0.026) + vec3(0.026, 0.085, 0.280) * 0.62 * exp(-tallest / 0.085) * smoothstep(0.0, 0.020, tallest) + vec3(0.005, 0.020, 0.080) * exp(-tallest / 0.30));
    // Before the sun: its warmth over the edge, where it will come.
    float coming = smoothstep(-0.30, 0.0, sun.y + sqrt(1.0 - 1.0 / sq(1.0 + camera.x))) * light.y;
    behind += coming / light.x * (vec3(1.0, 0.66, 0.30) * 0.60 * exp(-a / 0.080) + vec3(1.0, 0.66, 0.34) * 0.10 * exp(-a / 0.20)) * exp(-tallest / 0.16);
  }
  seen += behind * clear;

  // The air's own thin light at night, over the edge.
  float line = onGround ? 0.0 : exp(-sq((tallest - 0.0195) / 0.0021)) * 0.75;
  vec3 edgeN = normalize(low);
  float dusk = smoothstep(-0.04, -0.36, dot(edgeN, sun));
  seen += vec3(0.036, 0.034, 0.018) * line * dusk * night * light.z;
  // And the blue the moon leaves in it: the edge is never lost.
  seen += past * vec3(0.007, 0.028, 0.074) * (exp(-tallest / 0.022) + 0.35 * exp(-tallest / 0.09)) * night * light.z;

  // The ring that runs along the edge while Drashti asks.
  if (ring.y > 0.0) {
    float where = dot(edgeN, vec3(1.0, 0.0, 0.0));
    float d = where - ring.x;
    float head = exp(-sq(d / 0.02)), tail = exp(min(d * ring.z, 0.0) * 5.5) * step(d * ring.z, 0.0);
    float thin = onGround ? smoothstep(0.10, 0.0, -dot(place, way)) * 0.2 : exp(-sq((tallest - 0.004) / 0.0055));
    // Laid over the edge, not added to it: gold is as plain on the white of day as in the night.
    float run = clamp(ring.y * thin * (head * 1.2 + tail * 0.9), 0.0, 1.0);
    seen = mix(seen, mix(vec3(1.0, 0.50, 0.10), vec3(1.0, 0.78, 0.42), head) * (1.2 + 1.6 * head) / light.x, run * 0.94);
  }

  // The sun's glare: in the eye, over everything, only as much of it as comes past the edge.
  float a = acos(clamp(toSun, -1.0, 1.0));
  vec3 sx = cross(sun, eye[1]);
  float turnA = atan(dot(way, normalize(sx)), dot(way, normalize(cross(sx, sun))));
  float spikes = pow(abs(cos(turnA * 3.0 + 0.35)), 160.0) * (0.6 + 0.4 * cos(turnA * 2.0)) + 0.22 * pow(abs(cos(turnA * 8.0 + 1.1)), 30.0);
  float halo = 0.230 / (1.0 + sq(a / 0.0125)) + 0.012 * exp(-a / 0.040);
  seen += glare * (halo + spikes * 0.010 * exp(-a / 0.045)) * mix(vec3(1.0, 0.93, 0.80), vec3(1.0, 0.58, 0.20), smoothstep(0.015, 0.085, a));
  seen += glare * (vec3(1.0, 0.54, 0.17) * 0.0080 * exp(-a / 0.100) + vec3(0.12, 0.36, 1.0) * 0.0018 * exp(-a / 0.45) * smoothstep(0.10, 0.45, a));

  // A shooting star.
  if (falling.y > 0.0) {
    vec2 q = view, d = meteor.zw - meteor.xy;
    float l = length(d), s = dot(q - meteor.xy, d) / (l * l), head = falling.x;
    float off = length(q - meteor.xy - d * clamp(s, 0.0, head));
    float trail = smoothstep(head - 0.55, head, s) * step(s, head + 0.002);
    float w = 1.6 / size.y * (0.7 + trail);
    seen += vec3(1.0, 0.93, 0.80) * falling.y * exp(-sq(off / w)) * (trail * trail + 1.2 * exp(-sq((s - head) * l / 0.006)));
  }

  // The arrival, in light: a flood of gold out of the sun, white at its heart, amber where it ends in the night. It lies
  // over the sky more than over the ground, so the Earth's edge is seen to the end.
  float full = arrival.z, off = length(view - arrival.xy);
  if (full > 0.0) {
    float grow = 0.10 + 0.90 * full, come = smoothstep(0.0, 0.55, full), on = onGround ? 0.30 : 1.0;
    vec3 gold = vec3(1.0, 0.76, 0.44) * 2.6 * exp(-sq(off / (0.44 * grow))) + vec3(1.0, 0.52, 0.15) * 1.10 * exp(-sq(off / (1.10 * grow))) + vec3(1.0, 0.45, 0.14) * 0.34 * exp(-sq(off / (2.0 * grow)));
    vec3 sunlit = vec3(1.0, 0.90, 0.72) * 14.0 * exp(-sq(off / (0.030 + 0.110 * full))) * smoothstep(0.0, 0.08, full);
    seen = seen * (1.0 - 0.65 * on * come * (1.0 - exp(-gold.r * 0.9))) + (gold * come + sunlit) * on / light.x;
  }

  // Gold, white, blue: the light over the edge is never rose, and the last light on the land never a dull red.
  seen.g = max(seen.g, max(0.95 * min(seen.r, seen.b), 0.42 * seen.r));
  float reds = max(seen.r - seen.g, 0.0);
  seen.b = mix(seen.b, min(seen.b, max(seen.g - 0.5 * reds, 0.2 * seen.g)), smoothstep(0.0, 0.12, reds / (seen.r + 0.0001)) * (onGround ? 1.0 : exp(-sq(tallest / 0.05))));

  seen *= light.x;

  vec3 c = film(seen);
  c = mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0031308)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  // Never the whole white: nobody who sat before a dark page is dazzled.
  c *= mix(vec3(1.0), vec3(0.95, 0.86, 0.70), smoothstep(0.15, 0.85, full));
  // A grain of half a step, or the dark sky would stand in bands.
  float r1 = hash(gl_FragCoord.xy + 0.5), r2 = hash(gl_FragCoord.yx + 71.3);
  o = vec4(c + (r1 + r2 - 1.0) / 255.0, 1.0);
}`;
