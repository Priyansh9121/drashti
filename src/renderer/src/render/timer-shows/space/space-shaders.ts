/*
 * The Moon's ground under the flight (alpha.32): a sheet that lies before us, its rows close together near by and far
 * apart at the horizon, laid from the horizon to us, so that what is near stands before what is far. Its light is Blender's
 * (ground.webp: sun, shadows and what the ground throws back), its height a picture too.
 */
export const ROWS = 340;
export const ACROSS = 300;

export const GROUND_NET = `#version 300 es
precision highp float;
uniform sampler2D uHeight;
uniform vec4 uWay;   // along, aside, how high we are, how far we see
uniform vec4 uTurn;  // pitch: sine, cosine; bank: sine, cosine
uniform vec3 uLens;  // focal length in heights, aspect, how far to the side the sheet goes
out vec2 vAt;
out float vFar;
void main() {
  float row = float(gl_InstanceID + (gl_VertexID & 1)) / ${ROWS}.0;
  float side = float(gl_VertexID >> 1) / ${ACROSS}.0 * 2.0 - 1.0;
  float far = uWay.w * pow(uWay.z * 1.3 / uWay.w, row);
  vec2 at = vec2(side * uLens.z * far, far);
  vAt = (at + uWay.yx) * vec2(1.0, -1.0 / 1.5);
  float wide = far * uLens.z * 2.0 / ${ACROSS}.0 * float(textureSize(uHeight, 0).x);
  float up = (textureLod(uHeight, vAt, max(1.1, log2(wide) - 0.5)).r - 0.5) * 0.062;
  // The Moon is round, and small: its horizon is near.
  up -= dot(at, at) / 32.0 + uWay.z;
  vec3 seen = vec3(at.x, up * uTurn.y - at.y * uTurn.x, at.y * uTurn.y + up * uTurn.x);
  seen.xy = vec2(seen.x * uTurn.w - seen.y * uTurn.z, seen.x * uTurn.z + seen.y * uTurn.w);
  vFar = far;
  gl_Position = vec4(2.0 * uLens.x * seen.x / uLens.y, 2.0 * uLens.x * seen.y, 0.0, seen.z);
}`;

export const GROUND_INK = `#version 300 es
precision highp float;
uniform sampler2D uGround;
in vec2 vAt;
in float vFar;
out vec4 ink;
void main() {
  vec3 light = texture(uGround, vAt).rgb;
  // Near by, the same ground stands in the small too: craters in craters, in the same sun.
  float fine = texture(uGround, vAt * 5.0 + vec2(0.31, 0.17), 1.2).g / 0.42;
  float near = 1.0 - smoothstep(0.35, 1.5, vFar);
  light *= mix(1.0, 2.0 * fine / (1.0 + fine), 0.3 * near) * 0.9;
  ink = vec4(light, 1.0);
}`;
