/*
 * A black hole in a disc of torn, glowing gas (alpha.32): our Blender render of it, whose gas flows. Light is bent as
 * Schwarzschild's equation says; MAP_INK follows each ray once and finds which gas is seen in each point of the picture,
 * FLOW_INK how that gas goes over the picture as it turns about the hole, and PATH_INK where it was and will be. Those
 * three are drawn once. FILM_INK then only moves the picture along those ways: as sharp as the render, and a light work.
 * Lengths are in the hole's own radius; the render is gas.osl beside its film.
 */
export const ALL_NET = `#version 300 es
out vec2 vUv;
void main() { vUv = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0; gl_Position = vec4(vUv * 2.0 - 1.0, 0, 1); }`;

const HEAD = `#version 300 es
precision highp float;
in vec2 vUv;
`;

/** Where the hole stands in the picture, from the left and from below. */
export const HOLE_AT = [0.62, 0.4031] as const;
/** The picture is so much higher than a 16:9 screen shows of it: gas flows in from below. */
export const TALL = 1.1144;
/** Seconds in which a piece of the picture goes its way, before another piece has taken its place. */
export const WAY = 3;

/**
 * The gas seen in a point: how far out it is, and where on its round. The last number says which: 1 the near gas, 0.75
 * the far gas, whose light comes to us over the hole or under it, 0.5 the thick edge of the near gas, 0 none.
 */
export const MAP_INK = `${HEAD}
uniform float uWide; // the picture's width for its height
out vec4 ink;
/** How far out the gas can be seen there: less far in front, where its thin rim lets the far gas through. */
float rim(vec2 way) { return mix(12.3, 10.2, smoothstep(0.2, 0.8, way.x)); }
float soft(float a, float b, float x) { float t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
void main() {
  const float FROM = 40.0, hi = radians(3.0), roll = radians(-12.0), SLOPE = 0.24598;
  vec3 z = vec3(cos(hi), 0, sin(hi)), x0 = vec3(0, 1, 0), y0 = vec3(-z.z, 0, z.x);
  vec3 x = x0 * cos(roll) + y0 * sin(roll), y = y0 * cos(roll) - x0 * sin(roll);
  vec3 p = z * FROM, d = normalize((x * (vUv.x - ${String(HOLE_AT[0])}) * uWide + y * (vUv.y - ${String(HOLE_AT[1])})) * SLOPE - z), q = cross(p, d);
  float hh = dot(q, q), swept = 0.0;
  ink = vec4(0);
  for (int i = 0; i < 700; i++) {
    float r = length(p), R = length(p.xy);
    if (r < 1.004 || swept > 4.3 || (r > 41.0 && dot(p, d) > 0.0)) return;
    // Light that has gone through the edge of the near gas shows that, and not what lies behind it.
    if (ink.w == 0.0 && R > 2.4 && R < rim(p.xy / R) && dot(p, d) < 0.0 && abs(p.z) < 0.2 * soft(1.55, 4.25, R)) ink = vec4(R, p.xy / R, 0.5);
    float dt = clamp(0.4 * abs(p.z) / max(0.05, abs(d.z)), 0.004 * r, 0.04 * r);
    swept += sqrt(hh) * dt / (r * r);
    vec3 was = p, m = p + d * dt * 0.5;
    float rm = length(m);
    d -= m * (1.5 * hh / pow(rm, 5.0) * dt);
    p = m + d * dt * 0.5;
    if (was.z * p.z > 0.0) continue;
    vec2 hit = mix(was.xy, p.xy, was.z / (was.z - p.z));
    R = length(hit);
    bool near = dot(p, d) < 0.0;
    if (near && ink.w == 0.0 && R > 2.2 && R < 2.4) ink = vec4(2.4, hit / R, 0.5);
    if (R < (near ? 2.4 : 1.9) || R > rim(hit / R) || (!near && ink.w > 0.0)) continue;
    ink = vec4(R, hit / R, near ? 1.0 : 0.75);
    return;
  }
}`;

/** How that gas goes over the picture in a second, from what is seen beside each point. */
export const FLOW_INK = `${HEAD}
uniform sampler2D uMap;
out vec4 ink;
vec3 beside(ivec2 at, ivec2 step, vec4 c) {
  vec4 n = texelFetch(uMap, clamp(at + step, ivec2(0), textureSize(uMap, 0) - 1), 0);
  float turn = atan(c.y * n.z - c.z * n.y, dot(c.yz, n.yz));
  return n.w != c.w || abs(n.x - c.x) > 1.5 || abs(turn) > 0.5 ? vec3(0) : vec3(n.x - c.x, turn, 1);
}
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy);
  vec4 c = texelFetch(uMap, at, 0);
  ink = vec4(0, 0, c.x, min(c.w, 0.5));
  if (c.w < 0.6) return;
  vec3 e = beside(at, ivec2(1, 0), c), w = beside(at, ivec2(-1, 0), c), n = beside(at, ivec2(0, 1), c), s = beside(at, ivec2(0, -1), c);
  vec2 across = (e.xy - w.xy) / max(1.0, e.z + w.z), up = (n.xy - s.xy) / max(1.0, n.z + s.z);
  float det = across.x * up.y - up.x * across.y;
  if (abs(det) < 1e-7) return;
  // The step over the picture that keeps the gas as far out as it is and takes it on its round.
  vec2 go = vec2(-up.x, across.x) / det * 0.36 * pow(3.0 / c.x, 1.5) / vec2(textureSize(uMap, 0));
  ink = vec4(go * min(1.0, 0.12 / max(length(go), 1e-6)), c.x, c.w);
}`;

/** The same, smooth. The near gas flows to its very edge; the far gas comes to rest where the near gas hides it, so that nothing
 * tears. Drawn twice: the second time over what the edges were given the first. */
export const smoothInk = (from: 'uRough' | 'uOnce') => `${HEAD}
uniform sampler2D ${from};
out vec4 ink;
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy), last = textureSize(${from}, 0) - 1;
  vec4 c = texelFetch(${from}, at, 0);
  bool far = c.w > 0.6 && c.w < 0.9;
  int step = c.w == 0.5 ? 3 : far ? 2 : 1;
  vec3 sum = vec3(0);
  float of = 0.0, all = 0.0, round_ = 0.0, some = 0.0;
  for (int y = -6; y <= 6; y++) for (int x = -6; x <= 6; x++) {
    vec4 f = texelFetch(${from}, clamp(at + ivec2(x, y) * step, ivec2(0), last), 0);
    float near = exp(-float(x * x + y * y) / 14.0), same = near * float(far ? f.w > 0.6 && f.w < 0.9 : f.w ${from === 'uRough' ? '> 0.9' : '== 0.5 || f.w > 0.9'});
    sum.xy += f.xy * same;
    of += same;
    all += near;
    if (f.w > 0.0) { round_ += f.z * near; some += near; }
  }
  vec2 go = of > 0.0 ? sum.xy / of : vec2(0);
  if (far) go *= smoothstep(0.55, 1.0, of / all);
  if (c.w == 0.0) go = vec2(0);
  ${from === 'uRough' ? 'ink = vec4(go, c.zw);' : 'ink = vec4(go, round_ / max(some, 1e-4), some / all);'}
}`;

/** Where the gas of each point was half a way and a quarter of a way ago, and where it will be. */
export const PATH_INK = `${HEAD}
uniform sampler2D uFlow;
layout(location = 0) out vec4 before;
layout(location = 1) out vec4 after;
vec4 along(float way) {
  vec2 p = vUv, first = textureLod(uFlow, vUv, 0.0).xy, half_ = vec2(0);
  for (int i = 0; i < 16; i++) {
    vec4 f = textureLod(uFlow, p, 0.0);
    // It never goes over into gas that flows another way, nor out of the picture.
    vec2 edge = smoothstep(vec2(0), vec2(0.03), min(p, 1.0 - p));
    p += f.xy * edge.x * edge.y * smoothstep(0.0, 0.5, dot(f.xy, first) / max(dot(first, first), 1e-12)) * way / 32.0;
    if (i == 7) half_ = p - vUv;
  }
  return vec4(p - vUv, half_);
}
void main() { before = along(-${WAY.toFixed(1)}); after = along(${WAY.toFixed(1)}); }`;

export const FILM_INK = `${HEAD}
uniform sampler2D uStill, uFlow, uBefore, uAfter;
uniform vec4 uFrom; // the part of the picture that is seen: its corner from the left and from below, and its size
uniform vec4 uNow; // seconds, a wave of light: how far out it is and how strong, and how many times halved the picture is read
out vec4 ink;
/** The picture there, with its gas moved on by a part of its way: -0.5 to 0.5. */
vec3 moved(vec2 uv, vec4 was, vec4 will, float part) {
  // What is here now was there then.
  vec4 w = part > 0.0 ? was : will;
  float t = abs(part) * 2.0;
  vec2 from = uv + t * (4.0 * w.zw - w.xy) + t * t * (2.0 * w.xy - 4.0 * w.zw);
  return textureLod(uStill, vec2(from.x, 1.0 - from.y), uNow.w).rgb;
}
void main() {
  vec2 uv = uFrom.xy + vUv * uFrom.zw;
  float R = textureLod(uFlow, uv, 0.0).z;
  vec4 was = textureLod(uBefore, uv, 0.0), will = textureLod(uAfter, uv, 0.0);
  // Two pieces of the way, one in the middle of it as the other begins anew, unseen; not everywhere at the same time.
  float a = fract(uNow.x / ${WAY.toFixed(1)} + 0.4 * uv.x), b = fract(a + 0.5), wa = 1.0 - abs(2.0 * a - 1.0);
  wa = wa * wa * (3.0 - 2.0 * wa);
  vec3 c = moved(uv, was, will, a - 0.5) * wa + moved(uv, was, will, b - 0.5) * (1.0 - wa);
  float off = (R - uNow.y) / 1.3;
  c = 1.0 - pow(1.0 - min(c, 0.98), vec3(1.0 + uNow.z * exp(-off * off) * textureLod(uFlow, uv, 0.0).w));
  ink = vec4(c, 1);
}`;
