/*
 * Flight to sunrise (alpha.32), drawn from pieces of our Blender render (flight.py and layers.py beside its film): the
 * valley's floor seen from a little above, which comes again after LONG; three spurs of its hills, the range at its end, a
 * bank of cloud, cranes and deodars. In those red is what the sky lights and green what the sun or the moon lights, so
 * they can stand in any hour. Lengths are 100 m; a place on the screen is told from the horizon, one length away.
 */

/** The floor comes again after so much. */
export const LONG = 64;
/** We look this far to the left of where we fly, as an angle; and where the sun comes up, from there to the right. */
export const [YAW, SUN] = [0.15, 0.055];
/** So many things of one kind are drawn at once, at most. */
export const MOST = 14;

const AIR = `#version 300 es
precision highp float;
uniform vec4 uHour; // how far the day has come; the glow's strength; how high the sun stands; how strong the moon is
uniform vec4 uWay; // how high the eye is, along the floor, the height its light has come down to, how far off it is on the floor
uniform vec4 uTime; // where the time stands on the screen: its middle and how far the dusk about it reaches
const vec2 TURN = vec2(${String(Math.cos(YAW))}, ${String(Math.sin(YAW))}), SUN = vec2(${String(Math.sin(SUN))}, ${String(Math.cos(SUN))});
const vec3 MOONLIGHT = vec3(0.075, 0.115, 0.215), SUNLIGHT = vec3(4.30, 2.10, 0.74);
/** Blender's AgX, as the first picture has it: from light to what a screen shows. */
vec3 look(vec3 c) {
  c = mat3(0.5448, 0.1404, 0.0888, 0.3738, 0.7541, 0.1789, 0.0814, 0.1054, 0.7323) * (c * 1.57);
  c = clamp((log2(max(c, 1e-9)) + 12.47393) / 16.5, 0.0, 1.0);
  vec3 q = c * c, s = q * q;
  c = pow(max(15.5 * s * q - 40.14 * s * c + 31.96 * s - 6.868 * q * c + 0.4298 * q + 0.1191 * c - 0.00232, 0.0), vec3(1.4)) * 1.2;
  c = pow(max(mat3(1.1271, -0.14133, -0.14133, -0.11061, 1.15782, -0.11061, -0.01649, -0.01649, 1.25194) * c, 0.0), vec3(2.2));
  return max(1.055 * pow(clamp(mat3(1.6605, -0.1246, -0.0182, -0.5876, 1.1329, -0.1006, -0.0728, -0.0083, 1.1187) * c, 0.0, 1.0), vec3(1.0 / 2.4)) - 0.055, 0.0);
}
/** The clear sky \`up\` over the edge of the land and \`c\` away from the sun's side, by the hour. */
vec3 skyAt(float up, float c) {
  float r = pow(up, 0.6);
  vec3 s = mix(vec3(0.092, 0.095, 0.185), vec3(0.048, 0.072, 0.180), smoothstep(0.13, 0.30, r));
  s = mix(s, vec3(0.016, 0.034, 0.112), smoothstep(0.28, 0.50, r)); s = mix(s, vec3(0.006, 0.013, 0.055), smoothstep(0.48, 0.75, r));
  s *= mix(vec3(0.085, 0.125, 0.19), vec3(1), uHour.x);
  s += exp(-11.0 * up - 5.5 * c) * mix(vec3(0.24, 0.075, 0.085), vec3(0.50, 0.150, 0.070), uHour.y) * uHour.y;
  s += exp(-24.0 * up - 14.0 * c) * vec3(1.05, 0.42, 0.085) * uHour.y * uHour.y;
  return s + exp(-13.0 * sqrt(2.0 * c + 3.2 * up * up)) * vec3(1.7, 0.85, 0.24) * uHour.y * uHour.y;
}
float fromSun(vec2 to) { return 1.0 - dot(normalize(to), SUN); }
/** The air before a place: thick over the river, blue, and burning toward the sun. */
vec3 airy(vec3 c, vec3 at, float less) {
  float far = length(at), z = max(at.z + uWay.x, 0.0), hold = (uWay.x + 0.0137 - z) / 2.6;
  float mean = abs(hold) < 0.01 ? exp(-z / 2.6) : (exp(-z / 2.6) - exp(-(uWay.x + 0.0137) / 2.6)) / hold;
  float much = 1.0 - exp(-far * (mean * 0.012 + 0.0023)), side = fromSun(at.xy);
  vec3 ink = mix(vec3(0.050, 0.082, 0.180) * mix(vec3(0.085, 0.125, 0.19), vec3(1), uHour.x), vec3(0.34, 0.170, 0.165) * uHour.y, exp(-32.0 * side) * uHour.y);
  ink = mix(ink, vec3(0.66, 0.225, 0.070) * uHour.y, exp(-60.0 * side) * clamp((far - 20.0) / 140.0, 0.0, 1.0) * uHour.y);
  return mix(c, ink, much * less);
}
/** The land farthest away: its edge over the horizon. */
float ridge(float x) { return 0.0042 + 0.0022 * sin(31.0 * x + 2.0) + 0.0014 * sin(73.0 * x) + 0.0007 * sin(167.0 * x + 2.0) + 0.0005 * sin(391.0 * x) - 0.0034 * exp(-pow((x - 0.212) / 0.024, 2.0)); }
float dusk(vec2 at) { vec2 d = (at - uTime.xy) / uTime.zw; return exp(-pow(dot(d, d), 1.4)); }
/** 1 up to \`a\`, 0 from \`b\` on. */
float until(float a, float b, float x) { return 1.0 - smoothstep(a, b, x); }
float chance(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
`;

/** Sky and floor, all over the screen. */
export const SKY_INK = `${AIR}
in vec2 vUv;
uniform sampler2D uFloor, uMap, uNoise, uHigh;
uniform vec4 uSeen; // the middle of the view and one length away, in the screen's points; how far it leans
uniform vec4 uMoon; // where the moon is, seconds of all that moves, whether the land is under us (or the sea of cloud)
uniform vec2 uSize;
uniform float uGold; // how near to us the river has the morning on it
out vec4 ink;
vec3 floorAt(vec2 q, vec2 to) {
  float far = uWay.x / max(-q.y, 1e-4); vec2 at = to * far, on = vec2(at.x, at.y + uWay.y); float dist = length(at), side = fromSun(to);
  // Beyond its sides, behind the hills, the floor goes on with the fields nearest to them.
  float x = abs(on.x), over = max(x - 19.9, 0.0); x = over > 0.0 ? 19.9 - abs(mod(over + 9.0, 18.0) - 9.0) : x;
  vec2 uv = vec2(0.5 + x * sign(on.x) / 40.0, on.y / ${LONG.toFixed(1)});
  vec3 land = pow(texture(uFloor, uv).rgb, vec3(2.2)) * 0.42; land = mix(vec3(dot(land, vec3(0.3, 0.6, 0.1))), land, 0.35 + 0.65 * uHour.x); vec2 map = texture(uMap, uv).rg;
  vec4 drift = texture(uNoise, on / 64.0 * vec2(1, 2) + vec2(uMoon.z * 0.0006, 0)), fine = texture(uNoise, on / 16.0 + vec2(-uMoon.z * 0.004, uMoon.z * 0.002));
  vec3 fill = mix(MOONLIGHT * (0.6 + uHour.w), vec3(0.26, 0.29, 0.52), uHour.x) + vec3(0.22, 0.09, 0.06) * uHour.y * exp(-6.0 * side);
  float lit = smoothstep(uWay.w * 0.7, uWay.w * 1.5, dist);
  vec3 c = land * (fill + SUNLIGHT * pow(map.g, 2.2) * 1.7 * lit);
  // The river gives the low sky back, its gold bend after bend; at night the moon lies on it.
  float wet = map.r * step(over, 0.0), slope = -q.y / length(vec2(length(to), q.y));
  vec3 sky = skyAt(slope * 0.42 + 0.05 * (fine.g - 0.5), side) * vec3(1.12, 0.92, 0.66) * 2.5 * mix(0.55, 1.0, smoothstep(uGold * 0.6, uGold * 1.5, dist));
  float near = (q.x - uMoon.x) * 5.0; sky += vec3(0.30, 0.42, 0.62) * uHour.w * (0.28 + 1.5 * exp(-near * near)) * (0.6 + 0.8 * fine.b);
  c = mix(c, sky * (0.13 + 0.87 * pow(1.0 - slope, 5.0)) + vec3(0.020, 0.030, 0.055) * uHour.x, wet);
  c = airy(c, vec3(at, -uWay.x), 1.0 - 0.55 * wet);
  // Mist lies over the fields, thin over the river.
  float mist = smoothstep(0.30, 1.0, drift.r * 0.80 + fine.r * 0.22) * smoothstep(9.0, 34.0, dist) * mix(1.0, 0.35, wet) * until(120.0, 420.0, dist);
  vec3 pale = mix(MOONLIGHT * 0.85, vec3(0.115, 0.125, 0.215), uHour.x) + vec3(0.42, 0.17, 0.10) * uHour.y * exp(-9.0 * side) * (0.4 + lit * uHour.z);
  return mix(c, pale, 0.66 * mist * mist);
}
void main() {
  vec2 p = vUv * uSize, q = (p - uSeen.xy) / uSeen.z; q = vec2(q.x + uSeen.w * q.y, q.y - uSeen.w * q.x);
  vec2 to = vec2(q.x * TURN.x - TURN.y, q.x * TURN.y + TURN.x); float side = fromSun(to), long_ = length(vec3(to, q.y)), up = max(q.y, 0.0) / long_, calm = dusk(p); vec3 c;
  if (q.y > 0.0 || uMoon.w < 0.5) {
    c = skyAt(up, side);
    // Thin cloud, lit from below.
    float much = pow(texture(uHigh, vec2(0.5 + q.x / 3.3 - 0.0002 * uMoon.z, 0.955 - q.y / 0.70 * 0.93)).r, 2.0) * 0.6 * smoothstep(0.0, 0.03, q.y) * (1.0 - 0.8 * calm) * uMoon.w;
    c = mix(c, vec3(0.050, 0.050, 0.105) * mix(0.3, 1.0, uHour.x) + exp(-4.5 * side - 6.0 * up) * vec3(1.25, 0.36, 0.13) * uHour.y, much);
    // Stars, each with its own light.
    float night = 1.0 - 0.85 * uHour.x;
    for (int i = 0; i < 2; i++) {
      float size = i == 0 ? 26.0 : 46.0; vec2 g = q * size + 7.7 * float(i), cell = floor(g); float h = chance(cell + 3.1), big = pow(chance(cell + 8.3), 9.0);
      vec2 d = (g - cell - 0.2 - 0.6 * vec2(h, chance(cell + 5.7))) / size * uSeen.z; float r = (0.50 + 0.65 * big) * max(1.0, uSeen.z / 1440.0);
      c += mix(vec3(0.65, 0.78, 1.0), vec3(1.0, 0.86, 0.68), step(0.3, h)) * exp(-dot(d, d) / (r * r)) * (0.05 + 1.5 * big) * night * smoothstep(0.03, 0.30, up) * (1.0 - 0.7 * calm) * (0.85 + 0.15 * sin(uMoon.z * (0.7 + h) + h * 40.0)) * step(h, 0.42);
    }
    vec2 m = (q - uMoon.xy) / 0.0150; float r = length(m), way = length(q - uMoon.xy);
    float face = 0.70 + 1.1 * texture(uNoise, m * 0.045 + 0.31).r; c += uHour.w * vec3(0.10, 0.15, 0.27) * (0.55 * exp(-way * 9.0) + 0.5 * exp(-way * 34.0));
    c += vec3(1.05, 1.08, 1.12) * face * (0.75 + 0.25 * sqrt(max(0.0, 1.0 - r * r))) * until(0.97, 1.03, r) * uHour.w * uHour.w;
    if (uMoon.w < 0.5) c = mix(c, vec3(0.026, 0.039, 0.078), smoothstep(-0.05, 0.035, -q.y));
    else c = mix(airy(vec3(0), vec3(to * 460.0, -uWay.x), 1.0), c, smoothstep(-0.0006, 0.0006, q.y - ridge(q.x)));
  } else c = floorAt(q, to);
  c *= 1.0 - calm * mix(0.35, 0.70, uHour.x);
  ink = vec4(look(c) + (chance(gl_FragCoord.xy) - 0.5) / 160.0, 1);
}`;

/** Things that stand upright: each a part of one of the pictures. */
export const THING_NET = `#version 300 es
precision highp float;
uniform vec4 uPlace[${String(MOST)}]; // from where to where across, from where to where up
uniform vec4 uPart[${String(MOST)}]; // the same in its picture
uniform vec4 uMore[${String(MOST)}]; // how far away it stands (0: told on the view itself), how much of it is there, a crane's next stroke and how much of that
uniform vec4 uSeen, uWay;
uniform vec2 uSize;
out vec2 vAt, vAlso; out vec3 vPlace; out float vThere, vAlsoMuch;
void main() {
  vec4 place = uPlace[gl_InstanceID], part_ = uPart[gl_InstanceID], more = uMore[gl_InstanceID]; vec2 k = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  vec2 at = mix(place.xz, place.yw, k); vAt = mix(part_.xz, part_.yw, k); vAlso = (vec2(mod(more.z, 6.0), floor(more.z / 6.0)) + vec2(k.x, 1.0 - k.y)) / vec2(6, 4); vThere = more.y; vAlsoMuch = more.w;
  vPlace = vec3(at.x, more.x, at.y - uWay.x);
  vec3 q = more.x > 0.0 ? vec3(at.x * ${String(Math.cos(YAW))} + more.x * ${String(Math.sin(YAW))}, vPlace.z, -at.x * ${String(Math.sin(YAW))} + more.x * ${String(Math.cos(YAW))}) : vec3(at, 1);
  q.xy = vec2(q.x - uSeen.w * q.y, q.y + uSeen.w * q.x);
  gl_Position = vec4((uSeen.xy * q.z + q.xy * uSeen.z) / uSize * 2.0 - q.z, 0, q.z);
}`;
export const THING_INK = `${AIR}
in vec2 vAt, vAlso; in vec3 vPlace; in float vThere, vAlsoMuch;
uniform sampler2D uPicture;
uniform vec4 uKind; // the most light in red and in green, whether it stands in the land's air, whether its picture tells how far it is
uniform vec2 uFold; // where a picture turns back into itself: from, how wide
uniform vec3 uShade, uLit;
out vec4 ink;
void main() {
  vec2 at = vAt; if (uFold.y > 0.0 && at.x > uFold.x + uFold.y) at.x = uFold.x + abs(mod(at.x - uFold.x - uFold.y, 2.0 * uFold.y) - uFold.y);
  vec4 t = textureGrad(uPicture, at, dFdx(vAt), dFdy(vAt)); if (vAlsoMuch > 0.0) t = mix(t, texture(uPicture, vAlso), vAlsoMuch);
  float a = t.a * vThere; if (a < 0.004) discard;
  vec3 e = t.rgb / t.a;
  // Where the picture turns back, one side is not seen to be the other's glass: there the hill is one shade.
  if (uFold.y > 0.0 && vAt.x > 0.72) { vec4 even = textureLod(uPicture, vec2(at.x, at.y + 0.02), 5.0); e = mix(e, even.rgb / max(even.a, 0.05), 0.85 * smoothstep(0.72, 0.90, vAt.x)); }
  vec2 light = pow(e.rg, vec2(2.2)) * uKind.xy; vec3 place = vPlace;
  if (uKind.w > 0.5) place *= (100.0 + 420.0 * e.b) / length(vPlace);
  float z = place.z + uWay.x, lit = uKind.z > 0.5 ? smoothstep(uWay.z - 1.0, uWay.z + 2.5, z) : 1.0;
  if (uKind.z < 0.0) light = light * light * vec2(1.6, 1.15);
  vec3 c = light.r * uShade + light.g * uLit * lit;
  if (uKind.z > 0.5) { c = airy(c, place, 1.0); if (uKind.w < 0.5) a *= smoothstep(-0.3, 1.8, z); }
  else if (uKind.z < 0.0) c = mix(c, vec3(0.026, 0.039, 0.078), 1.0 - exp(-place.y * place.y / 5200.0));
  ink = vec4(look(c) * a, a);
}`;

/** The lamps of the villages, each a point of light. */
export const LAMP_NET = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aLamp;
uniform vec4 uSeen, uWay, uLamps; // of the lamps: how strong, from how far on they are out, seconds
uniform vec2 uSize;
out float vStrong;
void main() {
  float round_ = float(gl_InstanceID) * ${LONG.toFixed(1)}, far = mod(aLamp.y - uWay.y, ${LONG.toFixed(1)}) + round_ + 6.0, own = fract(aLamp.x * 7.31 + aLamp.y * 3.7);
  // The six nearest lengths belong to the next round.
  vec3 q = vec3(aLamp.x * ${String(Math.cos(YAW))} + far * ${String(Math.sin(YAW))}, 0.06 - uWay.x, -aLamp.x * ${String(Math.sin(YAW))} + far * ${String(Math.cos(YAW))}); q.xy = vec2(q.x - uSeen.w * q.y, q.y + uSeen.w * q.x);
  gl_Position = vec4((uSeen.xy * q.z + q.xy * uSeen.z) / uSize * 2.0 - q.z, 0, q.z);
  float wide = uSeen.z / 1440.0; gl_PointSize = clamp(uSeen.z * 0.42 / q.z, 7.0 * wide, 30.0 * wide);
  vStrong = uLamps.x * (0.45 + 0.75 * own) * (0.92 + 0.08 * sin(uLamps.z * (1.0 + 2.0 * own) + own * 50.0)) * (1.0 - smoothstep(uLamps.y * 0.8, uLamps.y * 1.25, far)) * exp(-far * 0.0045) * smoothstep(6.0, 12.0, far);
}`;
export const LAMP_INK = `#version 300 es
precision highp float;
in float vStrong; out vec4 ink;
void main() { float d = length(gl_PointCoord - 0.5) * 2.0, core = exp(-d * d * 26.0), glow = pow(max(0.0, 1.0 - d), 2.5); ink = vec4((vec3(1.0, 0.80, 0.46) * core + vec3(0.85, 0.40, 0.12) * 0.42 * glow) * vStrong, 0); }`;

/** Over everything: the cloud we go down through, and the sun's light in the air. */
export const VEIL_INK = `${AIR}
in vec2 vUv;
uniform sampler2D uNoise;
uniform vec4 uSeen, uVeil; // of the veil: how thick, how far we have gone down in it, the sun's flare, seconds
uniform vec2 uSize;
out vec4 ink;
void main() {
  vec2 p = vUv * uSize, q = (p - uSeen.xy) / uSeen.z;
  float a = 0.0; vec3 c = vec3(0);
  if (uVeil.x > 0.0) {
    // Slow and wide, with finer shreds that go by faster.
    float n = textureLod(uNoise, vec2(q.x * 0.17 + uVeil.w * 0.002, q.y * 0.26 - uVeil.y * 0.4), 3.0).r * 0.72 + textureLod(uNoise, vec2(q.x * 0.33 - uVeil.w * 0.004, q.y * 0.55 - uVeil.y), 1.5).g * 0.28;
    a = smoothstep(1.0 - 1.45 * uVeil.x, 1.7 - 1.75 * uVeil.x, n * 0.7 + 0.15);
    c = look(mix(vec3(0.012, 0.018, 0.036), vec3(0.066, 0.090, 0.150), n) * (1.0 - 0.6 * dusk(p)));
  }
  vec2 s = q - vec2(${String(Math.tan(YAW + SUN))}, -0.0008 + 0.0235 * uVeil.z); float d = length(s), glow = uHour.y * uHour.y * (0.13 * exp(-d * 9.0) + 0.22 * exp(-d * 30.0)) + uVeil.z * (0.20 * exp(-d * 4.0) + 0.25 * exp(-d * 22.0));
  glow = min(glow, 0.75) * (1.0 - a) * (1.0 - 0.7 * dusk(p));
  // The sun itself, from behind the edge of the land.
  float disc = until(0.0108, 0.0118, d) * smoothstep(-0.0006, 0.0006, q.y - ridge(q.x)) * smoothstep(0.93, 1.0, uHour.y) * (1.0 - a);
  vec4 over = vec4(c * a + mix(vec3(1.0, 0.70, 0.44), vec3(1.0, 0.92, 0.74), exp(-d * 22.0)) * glow, a + glow);
  ink = mix(over, vec4(1.0, 0.96, 0.84, 1), disc); ink.rgb += (chance(gl_FragCoord.xy) - 0.5) / 200.0 * step(0.001, ink.a);
}`;
