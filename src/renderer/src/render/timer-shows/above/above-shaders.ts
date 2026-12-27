/*
 * A sea of clouds under any sky (alpha.32): the timers Above the clouds and Two worlds. Nine clouds grown and lit in Blender, by the low sun, by the morning's glow and by
 * the sky, stand in rows from the horizon to our feet; the rows drift slowly towards us.
 * A sky brings two things, SKY for one: `vec3 sky(vec2)`, its light in a direction, and `vec3 shine(vec3, float, float)`, what the three lights make
 * of a cloud. Lengths in kilometres; a direction is
 * told by how far it goes across and up for one step away.
 */
export const [ROWS, IN_ROW] = [44, 27] as const;

const NOW = `
uniform vec4 uNow; // how far the day is (0 to 1), seconds, the picture's aspect, its points down
uniform float uRise; // what rises or comes near
float chance(vec2 p) { vec3 q = fract(p.xyx * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float soft(vec2 p) {
  vec2 i = floor(p), f = p - i;
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(chance(i), chance(i + vec2(1, 0)), f.x), mix(chance(i + vec2(0, 1)), chance(i + vec2(1, 1)), f.x), f.y);
}
/** Thin ice clouds, very high, drawn out by the wind. */
float wisps(vec2 look) {
  vec2 q = vec2(look.x, 1.0) / (look.y + 0.10);
  q = vec2(q.x * 0.9 + q.y * 0.42, q.y * 1.5 - q.x * 0.25);
  float wisp = soft(q * vec2(0.8, 1.6)) * 0.50 + soft(q * vec2(2.1, 6.3) + 7.0) * 0.30 + soft(q * vec2(5.2, 21.0) + 3.0) * 0.20;
  return smoothstep(0.50, 0.86, wisp) * smoothstep(0.03, 0.16, look.y);
}
/** The last stars. */
vec3 stars(vec2 look) {
  vec2 p = look * 60.0, cell = floor(p), d = p - cell - 0.25 - 0.5 * vec2(chance(cell + 71.3), chance(cell + 19.7));
  return vec3(0.8, 0.9, 1.0) * pow(chance(cell), 40.0) * 1.6 * exp(-dot(d, d) * 320.0) * smoothstep(0.08, 0.30, look.y);
}`;

export const ALL_NET = `#version 300 es
out vec2 vUv;
void main() {
  vUv = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0;
  gl_Position = vec4(vUv * 2.0 - 1.0, 0.0, 1.0);
}`;

/** The clouds' sheet: what lay under one another becomes one colour each. */
export const SHEET_INK = `#version 300 es
precision highp float;
uniform sampler2D uSheet;
in vec2 vUv;
out vec4 ink;
float part(float i) { return texture(uSheet, vec2(vUv.x, (vUv.y + i) / 4.0)).r; }
void main() { ink = vec4(part(0.0), part(1.0), part(2.0), part(3.0)); }`;

/** A whole sky: `behind` changes `c`, the sky's light in the direction `look`. */
export const skyInk = (day: string, behind: string) => `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 ink;
uniform sampler2D uMore;
${NOW}${day}
void main() {
  vec2 look = vec2((vUv.x - 0.5) * uNow.z, vUv.y - 0.42) * 0.8;
  vec3 c = sky(look);
  ${behind}
  c = 1.0 - exp(-c * 1.5);
  ink = vec4(pow(c, vec3(1.0 / 2.2)) + (chance(gl_FragCoord.xy) - 0.5) / 255.0, 1.0);
}`;

export const cloudNet = (day: string) => `#version 300 es
precision highp float;
out vec2 vAt;
out float vHigh, vFar, vShade;
flat out vec4 vTile; // where its picture ends, so that no neighbour's is seen
out vec3 vHaze;
${NOW}${day}
const float EYE = 1.75, STEP = 1.0, NEXT = 2.7, PACE = 0.085;
void main() {
  int row = gl_InstanceID / ${String(IN_ROW)}, place = gl_InstanceID - row * ${String(IN_ROW)};
  // From the horizon to us: what is near is laid over what is far.
  float gone = uNow.y * PACE / STEP, ahead = float(${String(ROWS)} - 1 - row);
  vec2 id = vec2(float(place), ahead + floor(gone));
  float z = 1.25 + (ahead + 1.0 - fract(gone)) * STEP;
  float a = chance(id + 3.1), b = chance(id + 17.7), c = chance(id * 1.7 + 41.9), e = chance(id + 88.3);
  float x = (float(place) - ${String((IN_ROW - 1) / 2)}.0 + (a - 0.5) * 0.9 + 0.5 * mod(id.y, 2.0)) * NEXT;
  z += (b - 0.5) * 0.7;
  bool tower = c > 0.962 && abs(x) > 4.8;
  float kind = tower ? floor(e * 2.999) : floor(e * 5.999), size = tower ? 1.0 + 0.55 * b : 0.95 + 0.50 * a;
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  float tall = tower ? 2.5 : 1.75, across = 4.0 * size;
  float foot = -0.30 * size - 0.10 - 0.18 * chance(id + 5.5);
  vHigh = foot + corner.y * tall * size;
  vec2 at = vec2(x + (corner.x - 0.5) * across, vHigh - EYE) / z;
  // On the sheet: two rows of low banks, then the towers.
  vec2 from = tower ? vec2(kind / 3.0, 560.0 / 960.0) : vec2(mod(kind, 3.0) / 3.0, floor(kind / 3.0) * 280.0 / 960.0);
  vec2 part = vec2(1.0 / 3.0, (tower ? 400.0 : 280.0) / 960.0);
  vAt = from + part * vec2(corner.x, 1.0 - corner.y);
  vTile = vec4(from + 0.003, from + part - 0.003);
  vFar = 1.0 - exp(-max(z - 3.0, 0.0) / 15.0);
  vHaze = sky(vec2(clamp(x / z, -1.6, 1.6), 0.002)) * 0.92;
  // Wide, slow waves of light and shade over the sea.
  vShade = 0.72 + 0.28 * sin(x * 0.42 + id.y * 0.31) * sin(id.y * 0.23 - x * 0.17 + 1.0);
  gl_Position = vec4(at.x / 0.8 / uNow.z * 2.0, (at.y / 0.8 + 0.42) * 2.0 - 1.0, 0.0, 1.0);
}`;

export const cloudInk = (day: string) => `#version 300 es
precision highp float;
in vec2 vAt;
in float vHigh, vFar, vShade;
flat in vec4 vTile;
in vec3 vHaze;
out vec4 ink;
uniform sampler2D uClouds;
${NOW}${day}
void main() {
  vec4 t = texture(uClouds, clamp(vAt, vTile.xy, vTile.zw));
  if (t.a < 0.004) discard;
  vec3 lit = pow(t.rgb, vec3(2.2)) * vec3(1.5715, 0.9004, 0.4424);
  // Its neighbours stand in the low light's way: the foot has little of it.
  float high = smoothstep(0.05, 0.85, vHigh);
  vec3 c = shine(lit, high, vShade);
  c = mix(c, vHaze * t.a, vFar);
  // As the sky behind it is laid down: each light through the same curve, so that edges stay clean.
  c = pow(1.0 - exp(-c / max(t.a, 0.02) * 1.5), vec3(1.0 / 2.2));
  ink = vec4(c, 1.0) * t.a;
}`;
