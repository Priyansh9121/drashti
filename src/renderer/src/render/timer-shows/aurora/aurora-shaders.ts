/*
 * Northern lights over snow (alpha.32). Three steps for a picture. First where the curtains stand, as on a map: folded sheets
 * 100 km up and higher, by the direction they are seen in (across) and how far off they are (along, as a logarithm). Then
 * every look at the sky goes through that map from the height where the lights begin to where they end, over the round Earth.
 * Last the land, which Blender lit once for each part of the sky, gets the colours the lights have just now. Lengths of the
 * sky in hundreds of kilometres; a direction is told by how far it goes across and up for one step away.
 */
const CHANCE = `float chance(vec2 p) { vec3 q = fract(p.xyx * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }`;

export const AURORA_ALL = `#version 300 es
out vec2 vUv;
void main() {
  vUv = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0;
  gl_Position = vec4(vUv * 2.0 - 1.0, 0.0, 1.0);
}`;

export const AURORA_MAP = `#version 300 es
precision highp float;
uniform vec4 uNow; // how far the night is (0 to 1), seconds, the picture's aspect, its points down
in vec2 vUv;
out vec4 ink;
${CHANCE}
float soft(vec2 p) {
  vec2 i = floor(p), f = p - i;
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(chance(i), chance(i + vec2(1, 0)), f.x), mix(chance(i + vec2(0, 1)), chance(i + vec2(1, 1)), f.x), f.y);
}
vec2 push(vec2 p) { return vec2(soft(p), soft(p + vec2(37.2, 11.8))) * 2.0 - 1.0; }
void main() {
  float t = uNow.y, wild = uNow.x;
  float off = exp2(vUv.y * 4.3);
  vec2 p = vec2((vUv.x - 0.5) * uNow.z, 1.0) * off, q = p;
  // The sheets are pushed about by slow and then by quicker eddies: that folds them.
  q += (0.25 + 1.15 * wild) * push(p * 0.34 + vec2(t * 0.022, -t * 0.031));
  q += (0.05 + 0.50 * wild * wild) * push(q * 0.92 + vec2(-t * 0.066, t * 0.052));
  q += 0.10 * wild * push(q * 2.9 + vec2(t * 0.17, t * 0.11));
  float light = 0.0, tall = 0.0, fierce = 0.0;
  for (int i = 0; i < 4; i++) {
    float n = float(i), at = i == 0 ? 5.0 : i == 1 ? 3.3 : i == 2 ? 2.1 : 7.4;
    float there = i == 0 ? 1.0 : i == 1 ? smoothstep(0.12, 0.55, wild) : i == 2 ? smoothstep(0.45, 0.95, wild) : 0.6;
    float d = (q.y - at - 0.05 * q.x * (n - 1.0)) / sqrt(at / 3.5);
    // Sharp on our side, a veil behind.
    float sheet = d < 0.0 ? exp(-d * d / 0.0081) : 0.92 * exp(-d / 0.10) + 0.08 * exp(-d / 0.36);
    // Higher up, where a look goes through in longer steps, the same light lies wider.
    float wide = 0.40 * (d < 0.0 ? exp(-d * d / 0.050) : exp(-d / 0.26));
    float along = q.x + n * 17.3;
    // To the sides a look crosses many of the finest rays: they melt into each other there.
    float fine = 1.0 - smoothstep(0.12, 0.62, abs(vUv.x - 0.5) * uNow.z);
    float rays = mix(0.42, 1.0, soft(vec2(along * 2.3 + t * 0.20, n)));
    rays *= mix(0.75, mix(0.50, 1.0, soft(vec2(along * 7.5 - t * 0.37, n + 5.0))), 0.45 + 0.55 * fine);
    rays *= mix(0.86, mix(0.80, 1.0, soft(vec2(along * 21.0 + t * 0.9, n + 9.0))), fine);
    float patch_ = 0.12 + 1.08 * smoothstep(0.22, 0.78, soft(vec2(along * 0.38 - t * 0.045, n * 3.0 + t * 0.021)));
    float much = sheet * rays * patch_ * there;
    light += much;
    tall += wide * rays * rays * 1.5 * patch_ * there;
    fierce += much * smoothstep(0.35, 1.0, rays * patch_);
  }
  ink = vec4(sqrt(min(vec3(light / 2.0, tall / 0.8, fierce / 2.0), 1.0)), 1.0);
}`;

/** The sky's lights as they are seen, a little smaller than the picture; stored as the root of a quarter of the light. */
export const AURORA_LOOK = `#version 300 es
precision highp float;
uniform vec4 uNow;
uniform sampler2D uMap;
in vec2 vUv;
out vec4 ink;
${CHANCE}
void main() {
  vec2 look = vec2((vUv.x - 0.5) * uNow.z, vUv.y - 0.28);
  float up = max(look.y, 0.0) / sqrt(1.0 + look.y * look.y), b = 63.7 * up;
  vec3 c = vec3(0.0);
  float was = 0.92, part = 0.15 + 0.7 * chance(gl_FragCoord.xy); // where in each step: steps leave no rings
  float aside = 1.8 * smoothstep(0.15, 0.65, abs(look.x)); // to the sides a look crosses the rays: softer
  for (int i = 1; i <= 46; i++) {
    float s = float(i) / 46.0, h = 0.92 + 2.3 * pow(s, 1.8), high = mix(was, h, part), thick = h - was;
    was = h;
    float off = sqrt(b * b + 127.4 * high + high * high) - b;
    // The rays follow the Earth's field: they lean, and meet far above us.
    vec2 p = vec2(look.x, 1.0) * off - vec2(0.10, -0.16) * (high - 1.0);
    vec3 m = textureLod(uMap, vec2(0.5 + p.x / p.y / uNow.z, log2(max(p.y, 1.0)) / 4.3), aside + smoothstep(1.0, 1.25, high)).rgb;
    m *= m * vec3(2.0, 0.8, 2.0);
    float much = mix(m.r, m.g, smoothstep(1.00, 1.18, high));
    float green = smoothstep(0.97, 1.09, high) * exp(-max(high - 1.09, 0.0) / 0.40);
    float hem = exp(-(high - 0.985) * (high - 0.985) / 0.0016);
    float blue = smoothstep(1.05, 1.5, high) * exp(-max(high - 1.4, 0.0) / 0.50);
    float red = smoothstep(1.5, 2.2, high) * exp(-max(high - 2.2, 0.0) / 0.6);
    c += thick * (much * (vec3(0.05, 1.00, 0.30) * green + vec3(0.085, 0.045, 0.23) * blue + vec3(0.15, 0.01, 0.06) * red) + m.b * vec3(1.10, 0.16, 0.52) * hem * 2.2 * uNow.x);
  }
  // Low down we look through more of it, and through more air.
  c *= 8.5 / pow(up + 0.10, 0.7) * exp(-0.035 / (up + 0.035)) * (0.24 + 0.30 * uNow.x + 0.92 * uNow.x * uNow.x);
  ink = vec4(sqrt(min(c / 4.0, 1.0)), 1.0);
}`;

export const AURORA_FRAME = `#version 300 es
precision highp float;
uniform vec4 uNow;
uniform sampler2D uLook;
out vec2 vUv;
flat out vec3 vLeft, vMiddle, vRight; // the lights' mean colour in the three parts of the sky
vec3 mean(float x) { vec3 c = textureLod(uLook, vec2(x, 0.75), 8.0).rgb; return c * c * 4.0; }
void main() {
  vUv = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0;
  vLeft = mean(0.167);
  vMiddle = mean(0.5);
  vRight = mean(0.833);
  gl_Position = vec4(vUv * 2.0 - 1.0, 0.0, 1.0);
}`;

export const AURORA_INK = `#version 300 es
precision highp float;
precision highp sampler2DArray;
uniform vec4 uNow;
uniform sampler2D uLook;
uniform sampler2DArray uLand; // lit from the left, the middle, the right, from overhead, by the windows; and what is land
in vec2 vUv;
flat in vec3 vLeft, vMiddle, vRight;
out vec4 ink;
${CHANCE}
float soft(vec2 p) {
  vec2 i = floor(p), f = p - i;
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(chance(i), chance(i + vec2(1, 0)), f.x), mix(chance(i + vec2(0, 1)), chance(i + vec2(1, 1)), f.x), f.y);
}
/** Stars of one size: one in a cell at most, few of them bright. */
vec3 stars(vec2 p, float cells, float bright) {
  vec2 q = p * cells, cell = floor(q), at = q - cell;
  float a = chance(cell), b = chance(cell + 71.3), c = chance(cell + 19.7);
  vec2 d = at - 0.25 - 0.5 * vec2(b, c);
  float wide = max(0.034, 0.95 * cells / uNow.w);
  float much = pow(a, 60.0) * bright * (0.88 + 0.12 * sin(uNow.y * (1.2 + 1.8 * b) + c * 40.0));
  return mix(vec3(1.0, 0.80, 0.62), vec3(0.70, 0.83, 1.0), smoothstep(0.1, 0.7, c)) * much * exp(-dot(d, d) / (wide * wide));
}
void main() {
  vec2 look = vec2((vUv.x - 0.5) * uNow.z, vUv.y - 0.28);
  float up = max(look.y, 0.0);
  vec3 lights = texture(uLook, vUv).rgb;
  lights *= lights * 4.0;
  vec3 all = (vLeft + vMiddle + vRight) / 3.0;
  vec3 c = mix(vec3(0.016, 0.034, 0.060), vec3(0.0045, 0.0085, 0.026), smoothstep(0.0, 0.42, up));
  c += (stars(look, 30.0, 6.0) + stars(look + 3.7, 95.0, 1.8)) * smoothstep(0.02, 0.22, up);
  c += lights;
  // The land.
  vec2 at = vec2(0.5 + look.x / 1.7778, 1.0 - vUv.y / 0.69444);
  if (at.y > 0.0) {
    float land = texture(uLand, vec3(at, 5.0)).r;
    vec3 side = pow(vec3(texture(uLand, vec3(at, 0.0)).r, texture(uLand, vec3(at, 1.0)).r, texture(uLand, vec3(at, 2.0)).r), vec3(2.2)) * vec3(0.96, 0.95, 0.96);
    vec2 rest = pow(vec2(texture(uLand, vec3(at, 3.0)).r, texture(uLand, vec3(at, 4.0)).r), vec2(2.2)) * vec2(0.54, 1.0);
    side *= 0.45 + 0.75 * side; // the night's shadows
    vec3 lit = 0.40 * (side.x * vLeft + side.y * vMiddle + side.z * vRight) + rest.x * (vec3(0.022, 0.040, 0.085) + 0.13 * all);
    // Grains of snow that catch the light, near by.
    if (look.y < -0.03) {
      vec2 g = vec2(look.x / -look.y, 1.0 / -look.y) * 46.0, cell = floor(g);
      vec2 d = (g - cell - 0.5) * vec2(1.0, 1.0);
      float a = chance(cell + 5.0), when = 0.5 + 0.5 * sin(uNow.y * 0.9 + a * 900.0);
      lit += (all * 1.8 + 0.05) * smoothstep(0.985, 1.0, a) * when * when * exp(-dot(d, d) * 14.0) * smoothstep(-0.03, -0.10, look.y) * side.y;
    }
    // The windows: a stove and a lamp, hardly unsteady.
    float stove = 0.94 + 0.06 * soft(vec2(uNow.y * 1.3, 2.0));
    lit += rest.y * vec3(2.6, 1.02, 0.25) * stove;
    c = mix(c, lit, land);
  }
  // The stove's smoke goes straight up in the still cold, then leans.
  vec2 s = look - vec2(0.2155, 0.070);
  if (s.y > 0.0 && s.y < 0.34) {
    float lean = 0.30 * s.y * s.y + 0.012 * (soft(vec2(s.y * 18.0 - uNow.y * 0.30, 3.0)) - 0.5) * smoothstep(0.0, 0.08, s.y);
    float wide = 0.0042 + 0.075 * s.y, x = (s.x - lean) / wide;
    float puff = soft(vec2(x * 1.6 + 7.0, s.y * 34.0 - uNow.y * 0.42)) * 0.6 + soft(vec2(x * 3.4, s.y * 80.0 - uNow.y * 0.62)) * 0.4;
    float smoke = exp(-x * x * 1.3) * smoothstep(0.12, 0.75, puff) * 0.62 * smoothstep(0.0, 0.010, s.y) * (1.0 - smoothstep(0.06, 0.34, s.y));
    c = mix(c, vec3(0.020, 0.032, 0.055) + 0.34 * all + vec3(0.09, 0.034, 0.010) * exp(-s.y * 40.0), smoke);
  }
  c = 1.0 - exp(-c * 1.65);
  c = max(mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, 1.16), 0.0) * (0.86 + 0.14 * c); // clear, cold air
  ink = vec4(pow(c, vec3(1.0 / 2.2)) + (chance(gl_FragCoord.xy) - 0.5) / 255.0, 1.0);
}`;
