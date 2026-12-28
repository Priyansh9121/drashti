/*
 * A peacock feather in one turning light (alpha.32): our Blender render of it (feather.py beside its film) with the light in
 * four places. `a` is low at its left, `b` and `c` higher, `d` at its right, where all of the eye is lit; `ground` is what
 * lies behind it; `map` says what a point is: how far out along its barb, how high on the shaft that begins, how far from the
 * eye's middle. All are read in the points of the picture of 1920 by 1080, from its top left corner.
 */

/** Everything comes round to itself in this many seconds. */
export const ROUND = 48;
/** So much of the picture, from its left, is in the four that hold the feather. */
export const HELD = 1100;

export const FEATHER_INK = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uA, uB, uC, uD, uGround, uMap;
uniform vec4 uFrom; // the part of the picture that is seen, in its points: its top left corner, and its size
uniform vec4 uNow; // seconds, how often the pictures are halved, where the light is (0 to 2, and to 3 as it goes down), how far the feather is turned
uniform vec4 uWake; // up to which height on the shaft it is awake, before this number's light and after it; the same for its rings, from outside
uniform vec4 uRun; // how far this number's light has run out along the barbs, its strength; zero's light: how far it has run, how far it is gone again
out vec4 ink;
const float TURN = 6.2831853, SEC = TURN / ${ROUND.toFixed(1)};
const vec2 EYE = vec2(592, 492), FOOT = vec2(330, 1560);
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
/** The ground's own point: on a wider or taller screen only its dark middle is drawn out, and what is beside it stays round. */
vec3 ground(vec2 p) {
  float wide = max(uFrom.x + uFrom.z - 1886.0, -260.0), sky = max(0.0, -uFrom.y);
  float x = p.x < ${HELD.toFixed(1)} ? p.x : p.x < 1500.0 + wide ? ${HELD.toFixed(1)} + (p.x - ${HELD.toFixed(1)}) * 400.0 / (400.0 + wide) : p.x - wide;
  float y = p.y < 420.0 - sky ? p.y + sky : p.y > 800.0 ? p.y : 420.0 + (p.y - 420.0 + sky) * 380.0 / (380.0 + sky);
  y = mix(max(p.y, 0.0), y, smoothstep(${HELD.toFixed(1)}, 1500.0, x));
  return textureLod(uGround, vec2(x, y) / vec2(1920, 1080), 0.0).rgb;
}
/** How awake a point is: by its height on the shaft, then by its ring. */
float awake(vec3 m, float high, float ring) { return 0.42 * smoothstep(high + 0.04, high - 0.04, m.g) + 0.43 * smoothstep(ring - 0.02, ring + 0.02, m.b); }
void main() {
  vec2 p = uFrom.xy + vec2(vUv.x, 1.0 - vUv.y) * uFrom.zw;
  float t = uNow.x * SEC, turned = uNow.w;
  vec3 c = ground(p + vec2(6.0 * turned, 0));
  if (p.x < ${HELD.toFixed(1)} + 40.0) {
    vec3 m = textureLod(uMap, p / vec2(${HELD.toFixed(1)}, 1080), 0.0).rgb;
    // It sways about its foot and turns a little about its shaft; its barbs come after, each part in its own time.
    vec2 d = p - FOOT, q = p - 0.0105 * turned * vec2(-d.y, d.x), o = p - EYE;
    q.x += (p.x - 605.0 + (p.y - 440.0) * 0.273) * 0.010 * sin(5.0 * t + 1.1);
    float when = (p.x - p.y) * 0.0042, free = m.r * m.r;
    q += normalize(vec2(-o.y, o.x) + 0.01) * free * (3.4 * sin(8.0 * t - 1.2 - 1.6 * m.r + when) + 1.5 * sin(19.0 * t + when * 2.7 - 2.0 * m.r));
    vec2 uv = q / vec2(${HELD.toFixed(1)}, 1080); float lod = uNow.y;
    vec3 a = textureLod(uA, uv, lod).rgb, b = textureLod(uB, uv, lod).rgb, e = textureLod(uC, uv, lod).rgb, full = textureLod(uD, uv, lod).rgb;
    // Where the light is, as this point sees it: the barbs lean, and a slow sheen wanders over them.
    float sheen = sin(7.0 * t + m.r * 3.4 - m.g * 7.0) * 0.6 + 0.4 * sin(11.0 * t - m.b * 9.0 + when);
    float from = clamp(uNow.z + 0.20 * turned + 0.17 * sheen, 0.0, 2.0);
    vec3 f = from < 1.0 ? mix(a, b, from) : mix(b, e, from - 1.0);
    // Each of the last numbers sends a light out along the barbs, higher every time; what it has passed stays awake.
    float ran = smoothstep(uRun.x + 0.14, uRun.x - 0.14, m.r), was = awake(m, uWake.x, uWake.z), now = awake(m, uWake.y, uWake.w);
    float wake = mix(was, now, ran), band = min((now - was) * 2.4, 1.0) * uRun.y * exp(-pow((m.r - uRun.x) / 0.15, 2.0));
    // Zero's light opens from the eye's middle.
    float open = smoothstep(uRun.z, uRun.z - 0.16, m.b), edge = exp(-pow((m.b - uRun.z + 0.05) / 0.07, 2.0));
    wake = mix(wake, 1.0, open);
    f = mix(f, full, clamp(wake + 0.10 * sheen * wake * (1.0 - open), 0.0, 1.0));
    // Only the feather takes these lights, not the dark behind it. Before the last ten the light has gone down; what is awake has its own.
    float dusk = clamp(uNow.z - 2.0, 0.0, 1.0);
    vec3 low = min(f, c) * smoothstep(0.72, 0.95, m.r); f = mix(f, low, 0.58 * dusk * smoothstep(0.66, 0.0, wake)); float own = smoothstep(0.03, 0.20, length(f - low));
    f = 1.0 - pow(1.0 - min(f, 0.985), vec3(1.0) + own * vec3(1.05, 0.95, 0.75) * (2.3 * band + (0.36 * open + 0.55 * edge) * max(0.0, 1.0 - uRun.w)));
    // At the end the light goes down, the rim last.
    f = mix(f, low, 0.34 * uRun.w * smoothstep(0.0, 0.3, uRun.w * 0.95 - m.b));
    c = mix(f, c, smoothstep(${HELD.toFixed(1)} - 36.0, ${HELD.toFixed(1)} - 4.0, q.x));
    if (p.y < 14.0) c = mix(ground(p), c, smoothstep(0.0, 14.0, p.y));
  }
  // A breath of grain, so that no step is seen in the dark.
  ink = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 130.0, 1);
}`;
