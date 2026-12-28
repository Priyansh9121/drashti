/*
 * The worlds of the journey (alpha.32), all in one pass: two of our Blender renders at once, the world we are in and the
 * next, which comes as a drop of water with that world in it (worlds.py beside its film). Lengths are in heights of the
 * picture, its middle at 0, up positive. All that moves comes in as numbers (drops-way.ts).
 */

/** The worlds, by the number that the drawing knows them by. */
export const WORLDS = ['dew', 'sea', 'valley', 'ringed', 'globe', 'spiral', 'dawn'] as const;
export type World = (typeof WORLDS)[number];

/** Everything comes round to itself in this many seconds. */
export const ROUND = 60;
/** Four numbers each: what `uSay` holds. */
export const SAYS = 9;
/** Where the picture of the dawn begins: above it there is only the night. */
const DAWN = '0.5';

export const DROPS_INK = `#version 300 es
precision highp float;
precision highp int;
in vec2 vUv;
uniform sampler2D uFrom, uTo, uNear; // the two worlds; how near each point is, for those that have it, under one another
uniform vec4 uSay[${String(SAYS)}];
#define VIEW uSay[0] // how much of the picture is seen, across and up, and the middle of that
#define DROP uSay[1] // the drop: its middle, its radius, how much of it is there
#define HOW uSay[2] // how small the world in it is, its rim, how far it bends what is behind it; how far the sun has risen
#define TIME uSay[7] // where the time stands, and how far the dusk about it reaches
#define NOW uSay[8] // seconds, a pixel, how deep that dusk is, the light of it all
out vec4 ink;
const float TURN = 6.2831853;
/** The Earth's edge, as a circle: in the picture of the globe, and in that of the dawn. */
const vec3 GLOBE = vec3(0.4789, -1.4320, 1.8115), DAWN = vec3(0.0014, -2.7050, 2.6314);
const vec2 SUN = vec2(0.33, -0.0945);
float hash(vec2 p) { vec3 q = fract(p.xyx * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
/** Its place on the sheet: 1 to 3, and never in its neighbour's. */
float nearAt(float world, vec2 q) {
  vec2 u = clamp(vec2(q.x / 1.77778 + 0.5, 0.5 - q.y), 0.004, 0.996); return textureLod(uNear, vec2(u.x, (u.y + world - 1.0) / 3.0), 0.0).r;
}
/** A turn about \`core\` of what lies in a disc seen aslant, less the farther out. */
vec2 swirl(vec2 q, vec2 core, float much, float reach) {
  const mat2 LEAN = mat2(0.9135, -0.4067, 0.4067, 0.9135); vec2 d = LEAN * (q - core) * vec2(1.0, 1.75); float r = length(d) / reach;
  if (r >= 1.0) return q;
  float a = much * (1.0 - r * r) * (1.0 - r * r), c = cos(a), s = sin(a);
  return core + (mat2(c, s, -s, c) * d * vec2(1.0, 0.5714)) * LEAN;
}
/** Stars, each a point about a pixel wide; a few of them breathe. */
vec3 stars(vec2 p, float many, float grain) {
  vec2 g = p * many, i = floor(g); float a = hash(i + 7.3), b = hash(i + 41.9), k = hash(i * 1.3 + 90.1); vec2 d = (g - i - 0.15 - 0.7 * vec2(a, b)) / many;
  float size = max(grain * 0.75, 0.0006) * (1.0 + 0.8 * k * k), light = pow(k, 9.0) * (0.85 + 0.15 * sin(TURN * (NOW.x * floor(6.0 + 20.0 * a) / ${ROUND.toFixed(1)} + b)));
  return mix(vec3(0.72, 0.84, 1.0), vec3(1.0, 0.86, 0.68), b) * light * exp(-dot(d, d) / (size * size));
}
/**
 * A world at a point of the picture. \`pose\`: how it is held (its size, its place) and how far we have come among what is
 * near in it; \`more\`: its number, how far it has turned, its light. \`shrunk\`: how much smaller it is seen than it is.
 */
vec3 world(sampler2D pic, vec4 pose, vec4 more, vec2 p, float shrunk) {
  float kind = floor(more.x + 0.5), here = 0.0; vec2 q = p * pose.x + pose.yz;
  if (kind == 0.0) {
    // The web hangs in a breath of wind; the galaxy in its great drop turns.
    q += vec2(0.0016 * sin(TURN * (NOW.x * 0.18333 + q.x * 0.35 + q.y * 0.5)), 0.0011 * sin(TURN * (NOW.x * 0.23333 + q.x * 0.8)));
    q = swirl(q, vec2(0.4333, -0.031), more.y, 0.24);
  } else if (kind == 5.0) q = swirl(q, vec2(0.307, -0.050), more.y, 0.62);
  else if (kind < 3.0) {
    // What is near goes by quicker: looked for twice, from where it was.
    vec2 way = (q - vec2(0.16, -0.06)) * pose.w; here = nearAt(kind, q - way * nearAt(kind, q)); q -= way * here;
  } else if (kind == 3.0) here = nearAt(kind, q);
  vec2 u = vec2(q.x / 1.77778 + 0.5, 0.5 - q.y); if (kind == 6.0) u.y = max((u.y - ${DAWN}) / (1.0 - ${DAWN}), 0.004);
  float grain = NOW.y * pose.x * shrunk, tall = float(textureSize(pic, 0).y) * (kind == 6.0 ? 2.0 : 1.0);
  vec3 c = textureLod(pic, u, max(0.0, log2(grain * tall))).rgb;
  float light = dot(c, vec3(0.3, 0.6, 0.1));
  if (kind == 0.0) {
    // The brightest dew glints, now here and now there.
    c += vec3(1.0, 0.78, 0.5) * 0.16 * smoothstep(0.80, 0.97, light) * max(0.0, sin(TURN * (NOW.x * 0.2 + q.x * 3.7 + q.y * 5.3)));
  } else if (kind >= 3.0) {
    float ground = here;
    if (kind == 4.0) ground = step(length(q - GLOBE.xy), GLOBE.z + 0.012);
    if (kind == 6.0) ground = step(length(q - DAWN.xy), DAWN.z + 0.018);
    if (kind == 5.0) ground = smoothstep(0.24, 0.55, light);
    vec2 far = p * mix(1.0, pose.x, 0.35) + kind * 3.7; if (ground < 1.0) c += (stars(far, 15.0, grain) + 0.6 * stars(far + 5.1, 34.0, grain)) * (1.0 - ground);
    if (kind == 6.0) {
      // The sun comes up over the Earth's edge, and the thin air there takes its light.
      float rise = HOW.w, edge = length(q - DAWN.xy) - DAWN.z, side = abs(q.x - SUN.x); vec2 d = q - SUN - vec2(0.0, 0.034 * rise - 0.018);
      float open = smoothstep(-0.0012, 0.0024, edge), far_ = length(d), high = max(edge, 0.0);
      c = c * (0.75 + 0.25 * rise + 0.7 * rise * exp(-side * 3.0)) + open * vec3(0.022, 0.042, 0.112) * (0.42 + 0.58 * exp(-high * 3.2));
      c += rise * vec3(1.0, 0.55, 0.20) * exp(-abs(edge - 0.003) * 80.0) * (0.75 * exp(-side * 2.6) + 0.12);
      c += rise * open * exp(-side * 1.5) * (vec3(0.62, 0.40, 0.24) * exp(-high * 21.0) + vec3(0.08, 0.17, 0.42) * exp(-high * 7.5)) * 0.62;
      c += rise * vec3(1.0, 0.70, 0.38) * (0.85 * exp(-far_ * 15.0) + 0.26 * exp(-far_ * 4.2)) * mix(0.35, 1.0, open);
      c += rise * open * vec3(1.5, 1.35, 1.0) * exp(-far_ * far_ * 1900.0) + rise * vec3(1.0, 0.66, 0.34) * exp(-abs(d.y) * 120.0 - side * 5.5) * 0.35;
    }
  }
  return c * more.z;
}
void main() {
  vec2 p = (vUv - 0.5) * VIEW.xy + VIEW.zw, away = p - DROP.xy; float far = length(away), r = far / max(DROP.z, 1e-4), thin = NOW.y / max(DROP.z, 1e-4);
  float in_ = DROP.w * smoothstep(1.0 + thin, 1.0 - thin, r); vec3 c = vec3(0.0);
  if (in_ < 1.0) {
    // Behind the drop the world bends, and it stands in a little shade.
    vec2 q = p; if (DROP.w > 0.0) q -= away / max(far, 1e-4) * HOW.z * DROP.w * exp(-max(r - 1.0, 0.0) * 3.0);
    c = world(uFrom, uSay[3], uSay[4], q, 1.0); if (DROP.w > 0.0) c *= 1.0 - 0.34 * DROP.w * HOW.y * exp(-max(r - 1.0, 0.0) * 7.0);
  }
  if (in_ > 0.0) {
    // A ball of water: the whole world small in it, drawn together at the rim.
    float small = HOW.x, much = 1.0 + small * (0.50 / DROP.z - 1.0), bent = 1.0 + 0.55 * small * r * r * r * r; vec2 at = away * much * bent + mix(DROP.xy, vec2(0.30, -0.03), small);
    vec3 w = world(uTo, uSay[5], uSay[6], at, much * bent);
    if (HOW.y > 0.0) {
      vec2 n = away / max(far, 1e-4); float rim = HOW.y, sun = dot(n, vec2(0.80, 0.60)), low = -sun;
      // Its rim is dark; the sun behind it lies along one side, and gathers softly at the other.
      w *= 1.0 - 0.78 * rim * smoothstep(0.78, 0.985, r); w += rim * vec3(0.12, 0.20, 0.38) * smoothstep(0.50, 0.96, r) * smoothstep(-0.2, 1.0, low) * 0.9;
      float line = (r - 0.950) / 0.024; w += rim * vec3(1.0, 0.84, 0.62) * exp(-line * line) * pow(max(sun, 0.0), 4.0) * 1.15;
      line = (r - 0.985) / max(0.012, thin * 1.8); w += rim * vec3(0.80, 0.84, 0.95) * exp(-line * line) * (0.24 + 0.24 * low * low);
    }
    c = mix(c, w, in_);
  }
  // About the time it is dusk: what is bright there gives way most.
  if (NOW.z > 0.0) {
    vec2 d = (p - TIME.xy) / TIME.zw; float dusk = NOW.z * exp(-pow(dot(d, d), 1.35)), light = dot(c, vec3(0.3, 0.6, 0.1));
    c *= mix(vec3(1.0), vec3(0.80, 0.85, 0.98) / (1.0 + 2.9 * light), dusk);
  }
  vec2 v = vUv - 0.5; c *= NOW.w * (1.0 - 0.42 * dot(v, v));
  // A breath of grain, so that no step is seen in a sky.
  ink = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 160.0, 1.0);
}`;
