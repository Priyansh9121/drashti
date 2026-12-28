import { HIGH, WIDE } from './race-toys';

/*
 * Tortoise and hare (alpha.32): our Blender render of a morning's country path (country.py, animals.py beside its film).
 * LAND_INK draws the country: the wind in its grass, mist in the wood, the light that grows. CAST lays the animals, their
 * shade, dust and paper over it, a small sheet for each, all in one go. Heights are read from the top, in the picture's points.
 */

/** The wind begins anew after this many seconds, which is once in eighteen hours. */
export const ROUND = 65_536;
/** What a sheet of the cast is: a picture of the sheet, the hare asleep or on his ears, a shade, dust, paper, a mote of light, or what stands before the animals. */
export const KIND = {
  picture: 0,
  breath: 1,
  flap: 2,
  shade: 3,
  dust: 4,
  paper: 5,
  mote: 6,
  front: 7,
} as const;
/** How many numbers each sheet is told in. */
export const TOLD = 16;

const NOISE = `
float hash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 43.7); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f *= f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y); }`;
/** The light of the hour, over all alike: cool and low at first, as our render when the time is up, a little gold after. */
const HOUR = `
vec3 hour(vec3 c) { return c * mix(vec3(0.76, 0.83, 0.96), vec3(1), uLight.x) * mix(vec3(1), vec3(1.07, 1.03, 0.95), uLight.y); }`;

/** The country at a place. On a very wide screen it goes on to the left as in a mirror; the tall grass at the fold gives way, or it would stand there twice. */
const LAND = `
const vec2 SIZE = vec2(${String(WIDE)}, ${String(HIGH)});
float fold(vec2 p) { return uView.x < -1.0 ? smoothstep(200.0, 60.0, abs(p.x)) * smoothstep(380.0, 440.0, p.y) : 0.0; }
vec3 land(vec2 p, float halved) {
  vec3 c = textureLod(uLand, p / SIZE, halved).rgb; float over = fold(p);
  return over > 0.0 ? mix(c, textureLod(uLand, (p + vec2(480, 0)) / SIZE, halved).rgb, over) : c;
}`;

export const LAND_INK = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uLand;
uniform vec4 uView; // the part of the picture that is seen: its left, its top, its size
uniform vec4 uNow; // seconds, how often the picture is halved, how deep the dusk behind the time is
uniform vec4 uTime; // where the time stands and how far the dusk reaches
uniform vec2 uLight; // how far the morning is, and the gladness after zero
out vec4 ink;
${NOISE}${HOUR}${LAND}
void main() {
  vec2 p = uView.xy + vec2(vUv.x, 1.0 - vUv.y) * uView.zw, q = p;
  float t = uNow.x, over = smoothstep(60.0, -160.0, p.y);
  // Above its picture the wood goes on, darker and softer.
  if (q.y < 0.0) q.y = 250.0 - abs(mod(-q.y, 500.0) - 250.0);
  // The wind: gusts that run over the meadow. What is grass is told by its colour.
  vec3 near = textureLod(uLand, q / SIZE, uNow.y + 2.5).rgb;
  float grass = smoothstep(0.22, 0.50, (near.g - near.b) / max(near.g, 0.02)) * smoothstep(0.03, -0.03, near.r - near.g * 1.18) * smoothstep(1000.0, 930.0, q.y);
  if (grass > 0.01) {
    float gust = noise(vec2(p.x * 0.0045 - t * 0.5, p.y * 0.004)), quick = noise(vec2(p.x * 0.021 - t * 1.25, p.y * 0.013 + 7.0));
    q.x += grass * ((gust - 0.45) * 9.0 + (quick - 0.5) * 5.0) * mix(0.45, 1.0, smoothstep(300.0, 800.0, p.y));
  }
  vec3 c = land(q, uNow.y + 5.0 * over);
  // The meadow beside the picture is its own in a mirror, but for his breakfast.
  if (q.x < -900.0) { vec2 o = abs(q + vec2(1030, -970)); float m = smoothstep(130.0, 95.0, o.x) * smoothstep(52.0, 40.0, o.y); if (m > 0.0) c = mix(c, textureLod(uLand, (q + vec2(300, 4)) / SIZE, uNow.y).rgb, m); }
  // Mist drifts before the trees.
  float mist = noise(vec2(p.x * 0.0026 + t * 0.0625, p.y * 0.006)) * 0.65 + noise(vec2(p.x * 0.007 - t * 0.09375, p.y * 0.014 + 3.0)) * 0.35;
  c = mix(c, vec3(0.40, 0.41, 0.40), 0.30 * smoothstep(0.42, 0.85, mist) * smoothstep(-40.0, 260.0, p.y) * smoothstep(470.0, 330.0, p.y));
  c *= 1.0 - 0.55 * over;
  // The sun behind the trees at the right breathes with the mist.
  vec2 d = (p - vec2(1800, 250)) / vec2(420, 330); c += vec3(0.115, 0.080, 0.046) * exp(-dot(d, d)) * (0.45 + 0.35 * mist + 0.5 * uLight.y);
  d = (p - uTime.xy) / uTime.zw; float dusk = uNow.z * exp(-pow(dot(d, d), 1.4));
  c = pow(c, vec3(1.0 + 0.55 * dusk)) * (1.0 - 0.38 * dusk);
  // The corners are a little darker.
  d = vUv - 0.5; c *= 1.0 - 0.55 * dot(d, d) * smoothstep(0.1, 0.6, dot(d, d));
  ink = vec4(hour(c) + (hash(gl_FragCoord.xy) - 0.5) / 160.0, 1);
}`;

export const CAST_NET = `#version 300 es
layout(location = 0) in vec4 aPlace; // where its corner is, and from there to the next one
layout(location = 1) in vec4 aDown; // from its corner down; how much of it is there; its kind
layout(location = 2) in vec4 aSheet; // its place on the sheet
layout(location = 3) in vec4 aOwn; // what its kind asks for
uniform vec4 uView;
out vec2 vUv;
out vec2 vOwn;
out vec2 vAt;
flat out vec4 vTold;
flat out vec2 vKind;
void main() {
  vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1); vAt = aPlace.xy + q.x * aPlace.zw + q.y * aDown.xy;
  vOwn = q; vUv = mix(aSheet.xy, aSheet.zw, q); vTold = aOwn; vKind = aDown.zw;
  vec2 p = (vAt - uView.xy) / uView.zw; gl_Position = vec4(p.x * 2.0 - 1.0, 1.0 - 2.0 * p.y, 0, 1);
}`;

export const CAST_INK = `#version 300 es
precision highp float;
in vec2 vUv;
in vec2 vOwn;
in vec2 vAt;
flat in vec4 vTold;
flat in vec2 vKind;
uniform sampler2D uCast, uLand, uFront;
uniform vec2 uLight;
uniform float uHalved;
uniform vec4 uView;
out vec4 ink;
${NOISE}${HOUR}${LAND}
void main() {
  int kind = int(vKind.y + 0.5); vec2 uv = vUv;
  // Asleep his belly rises; on his ears they beat.
  if (kind == ${String(KIND.breath)}) { vec2 d = (vOwn - vec2(0.50, 0.62)) / vec2(0.17, 0.30); uv.y += vTold.x * exp(-dot(d, d)); }
  if (kind == ${String(KIND.flap)}) { float far = max(0.0, abs(vOwn.x - 0.49) - 0.09); uv.y += vTold.x * far * smoothstep(0.24, 0.12, vOwn.y); }
  vec4 c = texture(uCast, uv);
  if (kind <= ${String(KIND.flap)}) c.rgb = hour(c.rgb);
  else if (kind == ${String(KIND.shade)}) c = vec4(vec3(0.055, 0.045, 0.060) * c.a, c.a);
  else if (kind == ${String(KIND.dust)}) {
    vec2 d = vOwn * 2.0 - 1.0; float r = length(d), n = noise(d * 2.3 + vTold.xy) * 0.65 + noise(d * 5.1 - vTold.yx) * 0.35;
    float a = smoothstep(1.0, 0.15, r + 0.75 * (n - 0.5)) * smoothstep(1.0, 0.85, r); c = vec4(hour(mix(vec3(0.50, 0.39, 0.29), vec3(0.93, 0.77, 0.58), smoothstep(-0.7, 0.8, d.x * 0.7 - d.y * 0.6 + n - 0.4))) * a, a);
  } else if (kind == ${String(KIND.paper)}) c = vec4(vTold.rgb, 1);
  else if (kind == ${String(KIND.mote)}) { vec2 d = vOwn * 2.0 - 1.0; float a = pow(max(0.0, 1.0 - dot(d, d)), 2.0); c = vec4(vec3(1.0, 0.86, 0.58) * a, 0); }
  else if (kind == ${String(KIND.front)}) {
    // Between the blades of the near grass there is the road: only what is green of it stands before them.
    vec3 near = land(vAt, uHalved);
    float a = smoothstep(0.15, 0.85, mix(texture(uFront, uv).r, texture(uFront, uv + vec2(0.25, 0)).r, fold(vAt))) * max(smoothstep(1500.0, 1560.0, vAt.x), smoothstep(0.30, 0.52, (near.g - near.b) / max(near.g, 0.02))); c = vec4(hour(near) * a, a);
  }
  ink = c * vKind.x;
}`;
