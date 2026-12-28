/*
 * Popcorn (alpha.32): our Blender render of a kitchen at evening (popcorn.py beside its film), taken apart (layers.py).
 * `room` is the kitchen without those who move, `cast` a sheet with everybody in it, `heap` what lies there at the end. All is
 * told in the points of the room's picture, from its top left corner.
 */

/** The room's picture, and the part of it where the heap lies: from here to its foot. */
export const ROOM = [2240, 1080] as const;
export const HEAP_TOP = 720;
/** What a place in the picture is drawn as. */
export const KIND = { one: 0, bathing: 1, soft: 2, shade: 3, steam: 4, bubble: 5, glow: 6, heap: 7 } as const;
/** Room round one that is out of focus, in points of the sheet: so far its light goes. */
export const SOFT = 16;
/** The pot's front rim, a piece of an oval: its middle, half its width, how deep it hangs. */
export const RIM = [1494, 384, 300, 28] as const;

const NOISE = `
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f *= f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y); }
/** The dusk round the numbers: nothing that goes by behind them is bright. */
float dusk(vec2 p, vec4 at) { vec2 d = (p - at.xy) / at.zw; d *= d; return exp(-dot(d, d) * 1.4); }`;

export const ROOM_INK = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uRoom;
uniform vec4 uSeen; // the part of the picture that is seen: its corner, and its size
uniform vec4 uTime; // where the time stands: its middle, and how far the dusk about it reaches
uniform vec4 uNow; // seconds, how hot it is, how strongly the fire burns, how deep the dusk is
uniform float uHalved; // how often the picture is halved
out vec4 ink;
const vec2 SIZE = vec2(${ROOM.join(', ')});
${NOISE}
void main() {
  vec2 p = uSeen.xy + vec2(vUv.x, 1.0 - vUv.y) * uSeen.zw, q = p; float t = uNow.x;
  // The flames: each stretches and shrinks over its own foot, and none twice the same.
  float fire = smoothstep(1286.0, 1316.0, p.x) * smoothstep(1668.0, 1640.0, p.x) * smoothstep(822.0, 846.0, p.y) * smoothstep(900.0, 884.0, p.y);
  float beat = noise(vec2(p.x * 0.055, t * 5.0)) + 0.6 * noise(vec2(p.x * 0.11 + 40.0, t * 9.0)) - 0.8;
  if (fire > 0.0) { q.y = mix(p.y, 884.0 - (884.0 - p.y) / (1.0 + 0.34 * beat), fire); q.x += fire * 3.0 * (noise(vec2(p.x * 0.05, t * 3.0 + p.y * 0.04)) - 0.5) * (884.0 - p.y) / 40.0; }
  // The wall and the window go on above the picture, and at its sides into the dark.
  float over = smoothstep(0.0, -160.0, p.y);
  vec3 c = textureLod(uRoom, vec2(q.x, max(q.y, 1.0 + 20.0 * over)) / SIZE, uHalved + 4.0 * over).rgb;
  c *= mix(1.0, 0.62, smoothstep(0.0, -800.0, p.y)) * mix(0.10, 1.0, smoothstep(-760.0, 60.0, p.x) * smoothstep(2720.0, 2200.0, p.x));
  // Its light breathes on what is near it; blown out, it goes blue, then dark.
  vec2 d = (p - vec2(1480, 850)) / vec2(420, 170); float near = exp(-dot(d, d));
  c *= 1.0 + near * (0.16 * (noise(vec2(t * 3.1, 7.0)) - 0.5) + 0.10 * uNow.y) * uNow.z;
  if (uNow.z < 1.0) c *= mix(vec3(1), mix(vec3(0.86, 0.84, 0.84), vec3(0.10, 0.11, 0.15), fire), (1.0 - uNow.z) * max(near, fire));
  c *= 1.0 - uNow.w * dusk(p, uTime);
  ink = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 160.0, 1);
}`;

/** One place of the picture, turned about a point: four corners, and what is drawn there. */
export const THINGS_NET = `#version 300 es
precision highp float;
layout(location = 0) in vec4 aPlace; // the point it stands on or turns about, and the cosine and sine of its turn
layout(location = 1) in vec4 aBox; // its corners from there
layout(location = 2) in vec4 aCell; // the same corners in the sheet
layout(location = 3) in vec4 aHow; // its kind, how much of it is there, how light it is, and one number more
uniform vec4 uSeen;
out vec2 vAt, vCell, vIn;
flat out vec4 vHow, vBounds;
void main() {
  vec2 k = vec2(gl_VertexID & 1, gl_VertexID >> 1), from = mix(aBox.xy, aBox.zw, k);
  vAt = aPlace.xy + vec2(from.x * aPlace.z - from.y * aPlace.w, from.x * aPlace.w + from.y * aPlace.z);
  vCell = mix(aCell.xy, aCell.zw, k); vIn = k * 2.0 - 1.0; vHow = aHow; vBounds = aCell;
  vec2 at = (vAt - uSeen.xy) / uSeen.zw * 2.0 - 1.0; gl_Position = vec4(at.x, -at.y, 0, 1);
}`;

export const THINGS_INK = `#version 300 es
precision highp float;
in vec2 vAt, vCell, vIn;
flat in vec4 vHow, vBounds;
uniform sampler2D uCast, uHeap;
uniform vec4 uTime;
uniform vec4 uNow;
uniform vec4 uLid; // the lid's front edge: a point of it and how steeply it rises to the left; how much it hides
uniform float uGrown; // how far the heap has welled up
const float DEEP = ${(ROOM[1] - HEAP_TOP).toFixed(1)};
uniform float uPoints; // how large a point of the picture is on the screen
out vec4 ink;
${NOISE}
/** How far the heap is still below its place at x; as sunkAt has it (popcorn-acts.ts). */
float sunk(float x, float grown) { float late = abs(x - 1300.0) / 2600.0 + 0.10 * sin(x * 0.011) + 0.05 * sin(x * 0.027 + 2.0); float p = clamp(1.6 * grown - 0.6 * late, 0.0, 1.0); return 380.0 * pow(1.0 - p, 2.0); }
void main() {
  int kind = int(vHow.x + 0.5); float there = vHow.y, lit = vHow.z, t = uNow.x; vec4 c;
  if (kind == ${String(KIND.one)} || kind == ${String(KIND.bathing)}) {
    c = texture(uCast, vCell) * there;
    if (kind == ${String(KIND.bathing)}) {
      // In the pot: warm from below, behind its front rim, and under the lid.
      float x = (vAt.x - ${RIM[0].toFixed(1)}) / ${RIM[2].toFixed(1)}, rim = ${RIM[1].toFixed(1)} + ${RIM[3].toFixed(1)} * sqrt(max(0.0, 1.0 - x * x));
      float under = vAt.y - (uLid.y - uLid.z * (uLid.x - vAt.x));
      c *= smoothstep(rim + 1.5, rim - 1.5, vAt.y) * mix(1.0, smoothstep(-2.0, 4.0, under), uLid.w);
      c.rgb *= mix(vec3(1.12, 1.02, 0.90), vec3(0.94, 0.70, 0.48), smoothstep(rim - 80.0, rim, vAt.y)) * mix(1.0, mix(0.74, 1.0, smoothstep(0.0, 70.0, under)), uLid.w);
    }
    c.rgb *= lit * (1.0 - uNow.w * 1.15 * dusk(vAt, uTime));
  } else if (kind == ${String(KIND.soft)}) {
    // So near that it is out of focus: laid down many times about its place.
    vec2 one = 1.0 / vec2(textureSize(uCast, 0)), low = vBounds.xy + ${(SOFT + 3).toFixed(1)} * one, high = vBounds.zw - ${(SOFT + 3).toFixed(1)} * one; c = vec4(0);
    for (int i = 0; i < 8; i++) {
      float a = float(i) * 2.4; vec2 at = vCell + ${(SOFT - 3).toFixed(1)} * sqrt((float(i) + 0.5) / 8.0) * vec2(cos(a), sin(a)) * one;
      vec2 is = step(low, at) * step(at, high); c += 0.125 * textureLod(uCast, at, 2.6) * is.x * is.y;
    }
    c *= there; c.rgb *= lit * (1.0 - uNow.w * 1.15 * dusk(vAt, uTime));
  } else if (kind == ${String(KIND.shade)}) {
    float a = smoothstep(1.0, 0.0, length(vIn)); c = vec4(vec3(0.030, 0.012, 0.005), 1) * a * a * there;
  } else if (kind == ${String(KIND.steam)}) {
    float r = length(vIn); if (r > 1.0) discard;
    float n = noise(vIn * 1.7 + vec2(vHow.w, -t * 0.5)) * 0.65 + noise(vIn * 4.1 + vec2(-vHow.w, -t * 0.8)) * 0.35, a = smoothstep(1.0, 0.1, r) * smoothstep(0.24, 0.80, n) * there;
    c = vec4(vec3(1.0, 0.90, 0.77) * lit, 1) * a; c *= 1.0 - uNow.w * dusk(vAt, uTime);
  } else if (kind == ${String(KIND.bubble)}) {
    // His bubble: a film so thin that it takes colours, the window in it, and its edge of light.
    float r = length(vIn), edge = smoothstep(1.0, 1.0 - 3.0 * uPoints / max(3.0, vHow.w), r); if (r > 1.0) discard;
    vec3 film = 0.5 + 0.5 * cos(6.2832 * (vec3(0.0, 0.33, 0.67) + r * r * 1.3 + 0.25 * vIn.y + 0.05 * sin(t * 1.3)));
    vec2 w = vIn - vec2(0.38, -0.42); float pane = smoothstep(0.24, 0.02, length(vec2(w.x + w.y, (w.x - w.y) * 0.45))) + 0.35 * smoothstep(0.16, 0.0, length(vIn + vec2(0.42, -0.45)));
    vec3 light = mix(vec3(0.80, 0.90, 1.0), film, 0.45); float rim = pow(r, 7.0);
    c = vec4(light * (0.07 + 0.55 * rim) + vec3(1.0, 0.86, 0.66) * 0.85 * pane, 0.05 + 0.32 * rim + 0.6 * pane) * edge * there;
  } else if (kind == ${String(KIND.glow)}) {
    float a = smoothstep(1.0, 0.0, length(vIn)); c = vec4(vec3(1.0, 0.60, 0.24) * a * a * there, 0);
  } else {
    // The heap wells up, by the pot first, and before it, on what still stands there, it is dark.
    vec2 up = vec2(vCell.x, vCell.y - sunk(vAt.x, uGrown) / DEEP); vec4 lies = texture(uHeap, vec2(up.x, max(up.y, 0.0))) * step(0.0, up.y);
    lies.rgb *= vec3(1.0, 0.95, 0.88) * mix(1.0, 0.72, smoothstep(0.55, 1.0, up.y));
    float far = textureLod(uHeap, vec2(up.x + 0.006, max(0.0, up.y + 0.13)), 4.6).a * step(-0.13, up.y) * smoothstep(-0.13, 0.05, up.y) * smoothstep(0.0, 0.22, vCell.y);
    c = lies + vec4(0.02, 0.008, 0.003, 1) * 0.5 * far * (1.0 - lies.a); c *= there;
  }
  ink = c;
}`;
