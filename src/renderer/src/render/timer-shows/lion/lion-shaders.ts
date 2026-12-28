/*
 * The sleepy lion (alpha.32): our Blender render of him (layers.py beside his film) taken apart. `far` is the whole plain
 * without him, `near` the ground he lies on, sharp; `parts` holds him, cut out: body, head, ears, paws, his eyes and mouths,
 * and him on his back. Everything is told in the points of the first picture, 1920 by 1080, from its top left corner; the
 * plain goes on beyond it to all sides.
 */

/** What a part is, and so how it bends. */
export const KIND = { still: 0, body: 1, head: 2, jaw: 3, over: 4, shade: 5, bubble: 6 } as const;
/** What flies: how many of each, and which it is. */
export const FLY = { leaves: 0, dust: 1, drops: 2, seeds: 3 } as const;
/** Cells of the net that a part is laid on, across and up. */
export const NET = [24, 16] as const;

const POINTS = `#version 300 es
precision highp float;
precision highp int;
uniform vec4 uFrom; // the part of the picture that is seen: its top left corner and its size
vec4 seenAt(vec2 p) { vec2 q = (p - uFrom.xy) / uFrom.zw; return vec4(q.x * 2.0 - 1.0, 1.0 - q.y * 2.0, 0, 1); }
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
`;

export const PLACE_INK = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uFar, uNear;
uniform vec4 uFrom;
uniform vec4 uNow; // seconds, his great breath (less than 0: out), the warm light after zero, whether words stand at the top
uniform vec4 uTime; // where the time stands, and how far the dusk about it reaches
out vec4 ink;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f *= f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y); }
void main() {
  vec2 p = uFrom.xy + vec2(vUv.x, 1.0 - vUv.y) * uFrom.zw;
  float t = uNow.x;
  // The grass at both sides sways, and bends away from him when he roars.
  float side = p.x < 960.0 ? -1.0 : 1.0, grass = smoothstep(430.0, 620.0, abs(p.x - 910.0)) * smoothstep(600.0, 760.0, p.y) * smoothstep(1330.0, 1000.0, p.y);
  float gust = 0.6 + 0.4 * sin(t * 0.37 + p.x * 0.002);
  p.x -= grass * (2.6 * gust * sin(t * 1.25 + p.x * 0.006 + p.y * 0.004) + 1.1 * sin(t * 2.9 + p.x * 0.021) - side * 17.0 * uNow.y);
  // Above the picture its sky goes on, folded there and back.
  vec2 far = p; if (p.y < -560.0) far.y = -560.0 + 620.0 - abs(mod(-560.0 - p.y, 1240.0) - 620.0);
  vec3 c = texture(uFar, (far + vec2(840, 560)) / vec2(3600, 1960)).rgb;
  vec2 e = smoothstep(vec2(0), vec2(90, 70), min(p - vec2(0, 600), vec2(1920, 1080) - p));
  if (e.x * e.y > 0.0) c = mix(c, texture(uNear, (p - vec2(0, 600)) / vec2(1920, 480)).rgb, e.x * e.y);
  // The clouds go over slowly, and behind the time the sky is deeper.
  float sky = smoothstep(400.0, 120.0, p.y);
  c *= 1.0 + sky * 0.30 * (noise(vec2(p.x * 0.0021 - t * 0.021, p.y * 0.0056 + t * 0.004)) - 0.5);
  vec2 d = (p - uTime.xy) / uTime.zw; float dusk = exp(-pow(dot(d, d), 1.6));
  c = pow(c, 1.0 + vec3(0.42, 0.48, 0.40) * dusk) * (1.0 - 0.26 * dusk);
  c *= 1.0 - 0.52 * uNow.w * smoothstep(0.36, 0.10, 1.0 - vUv.y);
  // After zero the last sun comes warmer over the plain.
  float low = exp(-pow((p.y - 500.0) / 270.0, 2.0));
  c = 1.0 - pow(1.0 - min(c, 0.99), 1.0 + vec3(0.62, 0.36, 0.10) * uNow.z * (0.35 + low));
  ink = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 170.0, 1);
}`;

export const PART_NET = `${POINTS}
uniform vec4 uSheet, uPlace; // where it is on the sheet, and in the picture
uniform vec3 uAcross, uDown; // how it is turned and moved
uniform vec4 uBend; // body: breath, seconds, the tail; head: the mane's size and turn, seconds; on his back: breath, seconds
uniform vec4 uShow; // how much of it is there, how far it has come up from its foot, how long the jaw is, how soft its sides are
uniform int uKind;
out vec2 vAt, vSheet;
void main() {
  int cell = gl_VertexID / 6, k = gl_VertexID % 6; vec2 net = vec2(${NET.join(', ')});
  vec2 corner = vec2(k == 1 || k == 3 || k == 4, k == 2 || k == 4 || k == 5);
  vAt = (vec2(cell % ${String(NET[0])}, cell / ${String(NET[0])}) + corner) / net; vSheet = uSheet.xy + vAt * uSheet.zw;
  vec2 p = uPlace.xy + vAt * uPlace.zw;
  if (uKind == ${String(KIND.body)}) {
    // His back goes up and down; his side fills.
    float t = uBend.y, x = (p.x - 1290.0) / 215.0, back = exp(-x * x) * smoothstep(955.0, 640.0, p.y), chest = exp(-pow((p.x - 700.0) / 330.0, 2.0)) * smoothstep(945.0, 520.0, p.y);
    p += uBend.x * (back * vec2(6.0 * x, -13.0) + chest * vec2(0, -5));
    p += smoothstep(480.0, 330.0, p.x) * smoothstep(945.0, 800.0, p.y) * 2.5 * vec2(sin(t * 1.3 + p.y * 0.02), 0.4 * cos(t * 1.1));
    vec2 d = (p - vec2(1575, 888)) / vec2(95, 62); p += uBend.z * exp(-dot(d, d)) * vec2(7, -9);
  } else if (uKind == ${String(KIND.head)} || uKind == ${String(KIND.jaw)}) {
    if (uKind == ${String(KIND.jaw)} && p.y > 852.0) p.y = 852.0 + (p.y - 852.0) * uShow.z;
    vec2 d = p - vec2(735, 725); float away = length(d), hair = smoothstep(200.0, 345.0, away), a = uBend.y * hair, t = uBend.z;
    d = mat2(cos(a), sin(a), -sin(a), cos(a)) * d * mix(1.0, uBend.x, hair);
    p = vec2(735, 725) + d + hair * vec2(2.4 * sin(t * 1.3 + p.y * 0.019), 1.6 * cos(t * 1.07 + p.x * 0.016));
  } else if (uKind == ${String(KIND.over)}) {
    float t = uBend.y, x = (p.x - 1190.0) / 190.0, belly = exp(-x * x) * smoothstep(930.0, 560.0, p.y) * smoothstep(420.0, 600.0, p.y), feet = smoothstep(640.0, 430.0, p.y);
    p += uBend.x * vec2(5.0 * x, -9.0) * belly + feet * vec2(7.5 * sin(t * 1.43 + p.x * 0.0075), 3.5 * cos(t * 1.43 + p.x * 0.0075));
  }
  gl_Position = seenAt(vec2(dot(uAcross, vec3(p, 1)), dot(uDown, vec3(p, 1))));
}`;

export const PART_INK = `#version 300 es
precision highp float;
precision highp int;
in vec2 vAt, vSheet;
uniform sampler2D uParts;
uniform vec4 uShow;
uniform vec4 uBend;
uniform int uKind;
out vec4 ink;
void main() {
  if (uKind == ${String(KIND.shade)}) {
    vec2 q = vAt * 2.0 - 1.0; float a = max(0.0, 1.0 - dot(q, q)); a *= a * (3.0 - 2.0 * a) * uShow.x; ink = vec4(vec3(0.050, 0.022, 0.008) * a, a); return;
  }
  if (uKind == ${String(KIND.bubble)}) {
    // A skin of soap: clear in its middle, coloured towards its rim; the low sun on it, and once more, bent, on its far side.
    vec2 q = vAt * 2.0 - 1.0; float r = length(q), t = uBend.y, rim = pow(r, 5.0);
    float thick = q.y * 1.6 + 0.5 * sin(q.x * 3.0 + t * 0.7) + 0.35 * sin(q.y * 7.0 - t * 0.5 + q.x * 2.0) + r * 1.8;
    vec3 tint = 0.5 + 0.5 * cos(6.2832 * (thick * 0.42 + vec3(0.02, 0.32, 0.58))), film = mix(vec3(0.92, 0.88, 0.80), tint, 0.36);
    vec2 s = q - vec2(-0.56, -0.46); s = vec2(s.x * 0.64 + s.y * 0.77, -s.x * 0.77 + s.y * 0.64) / vec2(0.075, 0.150); float sun = smoothstep(1.25, 0.55, length(s));
    vec2 b = q - vec2(0.53, 0.60); b = vec2(b.x * 0.70 + b.y * 0.71, -b.x * 0.71 + b.y * 0.70) / vec2(0.060, 0.20); float back = smoothstep(1.3, 0.3, length(b));
    float edge = smoothstep(1.0, 0.975, r) * uShow.x, a = 0.045 + 0.20 * rim + 0.22 * smoothstep(0.93, 0.985, r);
    ink = vec4((film * (0.035 + 0.50 * rim) + vec3(1.0, 0.93, 0.80) * 0.92 * sun + vec3(1.0, 0.72, 0.38) * 0.50 * back) * edge, min(1.0, a + 0.9 * sun + 0.3 * back) * edge); return;
  }
  float a = uShow.x * smoothstep(0.0, 0.17, uShow.y * 1.18 - (1.0 - vAt.y));
  if (uShow.w != 0.0) a *= smoothstep(0.0, abs(uShow.w), uShow.w > 0.0 ? vAt.x : 1.0 - vAt.x);
  ink = texture(uParts, vSheet) * a;
}`;

export const FLY_NET = `${POINTS}
uniform vec4 uWhen; // milliseconds since it began, seconds, how wide the picture is about him, how calm it stays behind words
uniform vec4 uWhere; // where it comes from, and how large
uniform int uKind;
out vec2 vAt;
flat out vec4 vInk;
flat out int vShape;
const float TURN = 6.2831853;
float settle(float p) { return 1.0 - pow(1.0 - clamp(p, 0.0, 1.0), 3.0); }
void main() {
  float i = float(gl_InstanceID), past = uWhen.x, t = uWhen.y, seen = 1.0, turn = 0.0;
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0, p = uWhere.xy, size = vec2(10);
  #define chance(n) hash(vec2(i + 0.5, n))
  vShape = uKind; vInk = vec4(1);
  if (uKind == ${String(FLY.leaves)}) {
    // Drawn in to him with his breath, blown out by his roar, then coming down slowly.
    float a = chance(1.0) * TURN, wide = uWhen.z;
    if (past < 900.0) {
      float q = clamp((past - 80.0 - 380.0 * chance(3.0)) / (820.0 - 380.0 * chance(3.0)), 0.0, 1.0), far = mix(wide * (0.7 + 0.5 * chance(4.0)), 120.0, pow(q, 2.2)), way = a + 1.6 * q;
      p += vec2(cos(way) * far, -40.0 - abs(sin(way)) * far * 0.62); seen = i > 30.0 ? 0.0 : smoothstep(0.0, 0.3, q) * (1.0 - smoothstep(0.80, 1.0, q));
    } else {
      float fly = settle((past - 900.0) / (800.0 + 700.0 * chance(5.0))), fall = max(0.0, past - 1250.0) / 1000.0;
      p += vec2(cos(a) * (180.0 + chance(2.0) * wide) * fly + 40.0 * sin(past / 420.0 + i) * smoothstep(900.0, 2400.0, past), -(0.12 + 0.88 * chance(6.0)) * 0.62 * wide * fly + 78.0 * fall * (0.5 + chance(7.0)));
      seen = smoothstep(900.0, 970.0, past);
      // Once he beams at us, nothing hangs before his face.
      seen *= 1.0 - smoothstep(1500.0, 2300.0, past) * smoothstep(250.0, 170.0, length(p - vec2(735, 735)));
    }
    seen *= mix(1.0, 0.25, uWhen.w);
    float spin = past / (260.0 + 300.0 * chance(8.0)) + 7.0 * chance(9.0), flat_ = cos(spin); turn = spin * 0.7;
    if (gl_InstanceID % 3 == 0) {
      vShape = 10; size = vec2(17.0 * (0.25 + 0.75 * abs(flat_)), 40.0) * (0.75 + 0.5 * chance(10.0));
      vInk = vec4(mix(mix(vec3(0.46, 0.20, 0.035), vec3(0.62, 0.36, 0.06), chance(11.0)), vec3(0.30, 0.27, 0.07), step(0.72, chance(12.0))) * (0.86 + 0.26 * flat_), 1);
    } else {
      size = vec2(8.5, 12.0 * (0.25 + 0.75 * abs(cos(spin * 1.3)))); float c = chance(13.0);
      vInk = vec4((c < 0.3 ? vec3(0.93, 0.62, 0.12) : c < 0.55 ? vec3(0.88, 0.36, 0.07) : c < 0.8 ? vec3(0.90, 0.80, 0.60) : vec3(0.07, 0.33, 0.44)) * (0.72 + 0.28 * cos(spin * 1.3)), 1);
    }
  } else if (uKind == ${String(FLY.dust)}) {
    // Dust and straw, as he rolls over.
    float late = 60.0 * chance(4.0), q = clamp((past - late) / 1500.0, 0.0, 1.0), go = settle(q * 1.25), a = chance(1.0);
    if (gl_InstanceID < 26) {
      vShape = 12; float x = mix(-1.0, 1.0, (i + chance(2.0)) / 26.0);
      p += vec2(x * 560.0 + x * 150.0 * go, 60.0 - (60.0 + 330.0 * sqrt(1.0 - 0.8 * x * x) * chance(5.0)) * (0.55 + 0.45 * go)); size = vec2(105.0 + 95.0 * chance(6.0)) * (0.55 + 0.75 * go);
      seen = 0.68 * smoothstep(0.0, 0.07, q) * pow(1.0 - q, 1.7); vInk = vec4(mix(vec3(0.62, 0.42, 0.22), vec3(0.74, 0.53, 0.30), chance(7.0)), chance(8.0) * 40.0); turn = a * TURN;
    } else {
      vShape = 11; float x = a * 2.0 - 1.0; p += vec2(x * (420.0 + 330.0 * go), 90.0 - (190.0 + 330.0 * chance(5.0)) * 4.0 * q * (1.0 - q) * 0.9 * (1.0 - 0.4 * abs(x)));
      size = vec2(2.6, 13.0 + 24.0 * chance(6.0)); turn = a * 9.0 + q * (chance(9.0) - 0.5) * 14.0; seen = smoothstep(0.0, 0.05, q) * smoothstep(1.0, 0.75, q); vInk = vec4(mix(vec3(0.62, 0.40, 0.12), vec3(0.82, 0.62, 0.30), chance(3.0)), 1);
    }
  } else if (uKind == ${String(FLY.drops)}) {
    // What is left of the bubble.
    float a = i / 14.0 * TURN + 0.2, q = past / 280.0; p += vec2(cos(a), sin(a)) * uWhere.z * (0.92 + 0.75 * settle(q)) + vec2(0, 90.0 * q * q);
    size = vec2(9.5 * (1.3 - q) * (0.7 + 0.6 * chance(5.0))); seen = 0.9 * (1.0 - q); vShape = 13; vInk = vec4(0.88, 0.84, 0.76, 1);
  } else {
    // Seeds that float in the last light.
    float far = chance(1.0), x = fract(chance(2.0) + t * (0.004 + 0.006 * far)); p = vec2(mix(-840.0, 2760.0, x) + 26.0 * sin(t * 0.5 + i), 1010.0 - 420.0 * chance(3.0) + 22.0 * sin(t * (0.3 + 0.3 * far) + i * 2.1));
    size = vec2(3.0 + 3.5 * far * far); seen = 0.75 * smoothstep(0.0, 0.06, x) * smoothstep(1.0, 0.94, x) * (0.55 + 0.45 * sin(t * 0.9 + i * 1.7)); vShape = 14; vInk = vec4(1.0, 0.76, 0.42, 1);
  }
  vAt = corner;
  vec2 q = corner * size; p += vec2(q.x * cos(turn) - q.y * sin(turn), q.x * sin(turn) + q.y * cos(turn));
  gl_Position = seen <= 0.0 ? vec4(2, 2, 0, 1) : seenAt(p);
  if (vShape != 12) vInk.a = seen; else { vInk.a = floor(vInk.a) + clamp(seen, 0.0, 0.999); }
}`;

export const FLY_INK = `#version 300 es
precision highp float;
precision highp int;
in vec2 vAt;
flat in vec4 vInk;
flat in int vShape;
out vec4 ink;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f *= f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y); }
void main() {
  vec3 c = vInk.rgb; float a = vInk.a, r = length(vAt);
  if (vShape == 10) {
    float wide = pow(max(0.0, 1.0 - vAt.y * vAt.y), 0.8) * (0.85 - 0.25 * vAt.y); a *= smoothstep(wide, wide - 0.14, abs(vAt.x));
    c *= 1.0 - 0.35 * smoothstep(0.10, 0.02, abs(vAt.x)) + 0.14 * sin(vAt.y * 22.0 - abs(vAt.x) * 9.0) + 0.18 * vAt.x;
  } else if (vShape == 11) { a *= smoothstep(1.0, 0.3, abs(vAt.x)) * smoothstep(1.0, 0.7, abs(vAt.y)); c *= 0.8 + 0.3 * vAt.x; }
  else if (vShape == 12) {
    float own = floor(a); a = fract(a); vec2 q = vAt * 2.0 + own; float lump = 0.62 * noise(q * 1.3) + 0.38 * noise(q * 3.1); a *= smoothstep(1.0, 0.15, r + 0.55 * (lump - 0.4)); c *= 0.80 + 0.45 * lump - 0.18 * vAt.y;
  } else if (vShape == 13) { a *= smoothstep(1.0, 0.7, r) * (0.35 + 0.65 * smoothstep(0.2, 0.9, r) + 0.6 * smoothstep(0.35, 0.0, length(vAt + 0.35))); a = min(a, 1.0); }
  else if (vShape == 14) a *= smoothstep(1.0, 0.0, r);
  ink = vec4(c * a, a);
}`;
