/*
 * Saturn's rings from close up (alpha.32). Far away they are a plain whose light is a matter of how far each place is from
 * Saturn's axis: fine bands that sweep round to it. Near us the plain comes apart into the pieces it is made of: cards from
 * Blender's ice, each in a cell that is fixed in the rings, laid from far to near.
 */
/** Rows of cells before us, cells to each side, and pieces in a cell. */
export const DEEP = 36;
export const BESIDE = 30;
export const IN_CELL = 3;

const LOOK = `#version 300 es
precision highp float;
uniform vec4 uWay;    // along, aside, how high over the rings, seconds
uniform vec4 uTurn;   // pitch: sine, cosine; focal length in heights; aspect
uniform vec4 uSaturn; // where its axis stands from us, across and before; its half width; and that as we see it
`;

export const PLAIN_NET = `${LOOK}
out vec2 vSeen;
void main() {
  vec2 at = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0;
  vSeen = at * vec2(uTurn.w, 1.0) * 0.5 / uTurn.z;
  gl_Position = vec4(at, 0.0, 1.0);
}`;

export const PLAIN_INK = `${LOOK}
in vec2 vSeen;
out vec4 ink;
float chance(float n) { return fract(sin(n * 91.345) * 47453.5453); }
float wave(float x) { float i = floor(x), f = fract(x); return mix(chance(i), chance(i + 1.0), f * f * (3.0 - 2.0 * f)); }
void main() {
  float down = vSeen.y * uTurn.y + uTurn.x, before = uTurn.y - vSeen.y * uTurn.x;
  float far = uWay.z / max(1e-5, -down);
  vec2 at = vec2(vSeen.x, before) * far;
  float r = length(at - uSaturn.xy), wide = max(fwidth(r), 1e-4), in_ = r / uSaturn.z;
  // Bands from broad to fine; those finer than a point of the picture are left out.
  float light = 0.5, strong = 0.30, often = 0.11;
  for (int i = 0; i < 6; i++) { light += (wave(r * often + float(i) * 37.0) - 0.5) * strong * (1.0 - smoothstep(0.25, 0.8, wide * often)); often *= 2.7; strong *= 0.86; }
  float thick = smoothstep(1.23, 1.27, in_) * mix(0.30, 1.0, smoothstep(1.50, 1.54, in_));
  thick *= 1.0 - 0.96 * smoothstep(1.945, 1.955, in_) * (1.0 - smoothstep(2.02, 2.03, in_));
  thick *= mix(1.0, 0.72, smoothstep(2.02, 2.03, in_)) * (1.0 - smoothstep(2.265, 2.27, in_));
  thick *= step(down, 0.0);
  // What lies behind Saturn is not seen.
  thick *= 1.0 - step(length(uSaturn.xy), length(at)) * step(abs(vSeen.x - uSaturn.x / uSaturn.y), uSaturn.w);
  // Near us it comes apart: between its pieces is the dark of those that lie deeper.
  float whole = smoothstep(9.0, 30.0, far * before);
  vec3 ice = mix(vec3(0.50, 0.40, 0.29), vec3(0.97, 0.90, 0.79), clamp(light, 0.0, 1.0));
  ink = vec4(ice * thick * whole, thick);
}`;

export const PIECE_NET = `${LOOK}
out vec2 vCard;
out vec4 vInk;
uint mixed(uint x) { x ^= x >> 16; x *= 0x7feb352du; x ^= x >> 15; x *= 0x846ca68bu; x ^= x >> 16; return x; }
void main() {
  int row = gl_InstanceID / (${2 * BESIDE + 1} * ${IN_CELL}), rest = gl_InstanceID % (${2 * BESIDE + 1} * ${IN_CELL});
  vec2 cell = floor(uWay.yx) + vec2(float(rest / ${IN_CELL} - ${BESIDE}), float(${DEEP} - 1 - row));
  uvec2 own = uvec2(ivec2(cell) & 255);
  uint seed = mixed(own.x + own.y * 256u + uint(rest % ${IN_CELL}) * 65536u + 7u);
  vec4 h = vec4(uvec4(seed, mixed(seed), mixed(seed + 1u), mixed(seed + 2u)) >> 8) / 16777216.0;
  vec4 k = vec4(uvec4(mixed(seed + 3u), mixed(seed + 4u), mixed(seed + 5u), mixed(seed + 6u)) >> 8) / 16777216.0;
  float size = 0.055 + 0.10 * k.x * k.x + 0.27 * pow(k.x, 14.0);
  float up = (h.z - 0.5) * 0.7 + 0.05 * sin(uWay.w * 0.11 + h.w * 40.0);
  vec3 at = vec3(cell + h.xy - uWay.yx, up - uWay.z);
  // The nearest go by under us, solid to the last.
  at.z -= 1.5 * (1.0 - smoothstep(0.9, 3.4, at.y));
  float lean = (k.y - 0.5) * 0.9 + 0.22 * sin(uWay.w * (0.05 + 0.1 * k.z) + k.w * 40.0);
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  vec3 seen = vec3(at.x, at.z * uTurn.y - at.y * uTurn.x, at.y * uTurn.y + at.z * uTurn.x);
  seen.xy += mat2(cos(lean), sin(lean), -sin(lean), cos(lean)) * corner * size * 1.35;
  float shape = floor(h.w * 16.0);
  vCard = (vec2(mod(shape, 4.0), floor(shape / 4.0)) + vec2(corner.x, -corner.y) * 0.48 + 0.5) / 4.0;
  // The deeper it lies the less light comes to it; far away it melts into the plain, and behind the eye it is let go.
  float shade = mix(0.30, 1.0, smoothstep(-0.35, 0.3, up)) * mix(0.82, 1.08, k.z);
  float there = (1.0 - smoothstep(24.0, 35.0, at.y)) * smoothstep(0.75, 0.95, seen.z);
  vInk = vec4(mix(vec3(1.12, 1.02, 0.90), vec3(1.22, 1.03, 0.80), smoothstep(4.0, 26.0, at.y)) * shade, there);
  gl_Position = there <= 0.0 ? vec4(2.0, 2.0, 0.0, 1.0) : vec4(2.0 * uTurn.z * seen.x / uTurn.w, 2.0 * uTurn.z * seen.y, 0.0, seen.z);
}`;

export const PIECE_INK = `#version 300 es
precision highp float;
uniform sampler2D uIce;
in vec2 vCard;
in vec4 vInk;
out vec4 ink;
void main() {
  vec4 ice = texture(uIce, vCard);
  ink = vec4(ice.rgb * vInk.rgb, ice.a) * vInk.a;
}`;
