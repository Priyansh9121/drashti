/*
 * The garland with the graphics chip (alpha.32): behind, the hall, which grows warm at zero; before it every flower, petal,
 * column and speck of light as one small picture each (`TOLD` numbers of it), the farthest first. All is told in the points
 * of our render of 2560 by 1440 (layers.py beside its film).
 */

/** Numbers told of each thing, four at a time. */
export const TOLD = 20;
/** What a thing is: a picture, a soft shade, a soft light, a glint. */
export const [PICTURE, DARK, GLOW, GLINT] = [0, 1, 2, 3] as const;

export const HALL_INK = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uHall, uZero;
uniform vec4 uFrom; // the part of the picture that is seen: its corner from the left and from below, and its size
uniform vec4 uNow; // how warm it is, how far the morning has come, and the phases of two slow waves in the beams
uniform vec4 uTime; // where the time stands, and how far the dusk about it reaches
out vec4 ink;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main() {
  vec2 uv = uFrom.xy + vUv * uFrom.zw, at = vec2(uv.x, 1.0 - uv.y), p = at * vec2(2560, 1440);
  vec3 c = mix(texture(uHall, at).rgb * mix(vec3(0.80, 0.86, 0.96), vec3(1), uNow.y), texture(uZero, at).rgb, uNow.x);
  // Dust goes through the beams, which fall from the left.
  float across = dot(p, vec2(0.0052, -0.0039));
  c *= 1.0 + 0.09 * sin(across + uNow.z) + 0.06 * sin(across * 2.3 - uNow.w);
  vec2 d = (p - uTime.xy) / uTime.zw; float dusk = exp(-dot(d, d) * dot(d, d));
  c *= 1.0 - mix(0.40, 0.68, uNow.x) * dusk;
  // A breath of grain, so that no step is seen in the dark.
  ink = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 160.0, 1);
}`;

export const THING_NET = `#version 300 es
layout(location = 0) in vec4 aPlace; // its middle and half its size
layout(location = 1) in vec4 aHow; // its turn, what it is, how strong, how far it has gone over from its first picture to its second
layout(location = 2) in vec4 aFirst; // each picture's middle and half its size
layout(location = 3) in vec4 aSecond;
layout(location = 4) in vec4 aMore; // of a picture: how much of the others' shade is on it; else its colour
uniform vec4 uView; // from the render's points to the screen: how large, and where
out vec2 vOn;
flat out vec4 vHow, vFirst, vSecond, vMore;
void main() {
  vOn = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  float s = sin(aHow.x), k = cos(aHow.x); vec2 l = vOn * aPlace.zw, p = aPlace.xy + vec2(k * l.x - s * l.y, s * l.x + k * l.y);
  gl_Position = vec4(p * uView.xy + uView.zw, 0, 1);
  vHow = aHow; vFirst = aFirst; vSecond = aSecond; vMore = aMore;
}`;

export const THING_INK = `#version 300 es
precision highp float;
in vec2 vOn;
flat in vec4 vHow, vFirst, vSecond, vMore;
uniform sampler2D uThings, uShade;
uniform vec4 uSheet; // how large the sheet is, how much of it has a shade, how often it is halved
uniform vec3 uLight;
out vec4 ink;
vec4 seen(vec2 p, float shade) {
  vec4 c = textureLod(uThings, p / uSheet.xy, uSheet.w);
  if (shade > 0.0) c.rgb *= pow(vec3(mix(1.0, textureLod(uShade, p / uSheet.xz, 0.0).r, shade)), vec3(0.86, 1.02, 1.14)); // light that came through petals is warm
  return c;
}
void main() {
  float a = vHow.z, d = 1.0 - min(1.0, length(vOn));
  if (vHow.y < 0.5) {
    vec4 c = vHow.w > 0.0 ? mix(seen(vFirst.xy + vOn * vFirst.zw, vMore.x), seen(vSecond.xy + vOn * vSecond.zw, vMore.x), vHow.w) : seen(vFirst.xy + vOn * vFirst.zw, vMore.x);
    ink = vec4(min(c.rgb * uLight, c.a), c.a) * a;
  } else if (vHow.y < 1.5) ink = vec4(0, 0, 0, a * d * d * (3.0 - 2.0 * d));
  else if (vHow.y < 2.5) ink = vec4(vMore.rgb * a * d * d, 0);
  else { vec2 q = abs(vOn); ink = vec4(vMore.rgb * a * (d * d * d + 0.06 * d * (1.0 / (0.05 + 9.0 * q.x) + 1.0 / (0.05 + 9.0 * q.y) - 0.2)), 0); }
}`;
