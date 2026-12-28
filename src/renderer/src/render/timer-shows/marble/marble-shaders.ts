/*
 * Marble carving growing stone by stone (alpha.32): our Blender render of a gateway (marble.py beside its film), taken apart.
 * `whole` is it, finished; `fresh` is every stone as it is lit just after it has come, before the ones above it give shade;
 * `site` is the place without it; `map` says which stone is where: its number as red, whether that is its front as green.
 * All are read in the points of the picture of 2560 by 1440, from its top left corner.
 */

/** Everything comes round to itself in this many seconds. */
export const ROUND = 24;
/** How many stones are on their way or being carved at once, at most. */
export const MOST = 12;

export const MARBLE_INK = `#version 300 es
precision highp float;
precision highp int;
in vec2 vUv;
uniform sampler2D uWhole, uFresh, uSite, uMap;
uniform vec4 uFrom; // the part of the picture that is seen: its corner from the left and from below, and its size
uniform vec4 uNow; // seconds, how often the pictures are halved, how many stones stand, how much of the gateway that is
uniform vec4 uEnd; // the flare, how far its light has run, how many petals fall, how far the morning has come
uniform vec4 uTime; // where the time stands, and how far the dusk about it reaches
uniform int uMany; // how many stones are on their way or being carved
uniform vec4 uBox[${String(MOST)}]; // a stone's place: its middle and half its size
uniform vec4 uWay[${String(MOST)}]; // how far it is from there, along the wall, and before it in metres; how much of it is there
uniform vec4 uCut[${String(MOST)}]; // its number, how far its carving has come, seconds since it came down
out vec4 ink;
const vec2 SIZE = vec2(2560, 1440), EYE = vec2(1147.6, 899.9); // the point that everything runs to, straight away from us
const float AWAY = 11.42, THICK = 0.42, METRE = 238.0, FRONT_STONES = 254.0, LAND = 1135.0, TURN = 6.2831853;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f *= f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y); }
vec2 mapAt(ivec2 i) {
  if (i.x < 0 || i.y < 0 || i.x > 1919 || i.y > 1079) return vec2(0);
  vec2 m = texelFetch(uMap, i, 0).rg; return vec2(floor(m.r * 255.0 + 0.5), step(0.5, m.g));
}
/** What is at a point: a stone's number, and whether it is its front. */
vec2 stoneAt(vec2 p) { return mapAt(ivec2(floor(p * 0.75))); }
bool stands(vec2 p) { vec2 s = stoneAt(p); return s.x > 0.5 && s.y > 0.5 && s.x <= uNow.z; }
/** How much of a stone is at a point, soft at its edge. */
float cover(vec2 p, float n) {
  vec2 g = p * 0.75 - 0.5, f = fract(g); ivec2 i = ivec2(floor(g));
  vec4 is = vec4(mapAt(i).x == n, mapAt(i + ivec2(1, 0)).x == n, mapAt(i + ivec2(0, 1)).x == n, mapAt(i + ivec2(1, 1)).x == n);
  return mix(mix(is.x, is.y, f.x), mix(is.z, is.w, f.x), f.y);
}
vec3 whole(vec2 p) { return textureLod(uWhole, p / SIZE, uNow.y).rgb; }
vec3 fresh(vec2 p) { return textureLod(uFresh, p / SIZE, uNow.y).rgb; }
/** The place behind: its sky is all one, and goes on above the picture. */
vec3 site(vec2 p) { return textureLod(uSite, p / SIZE, max(max(0.0, uNow.y - 0.6), 3.0 * smoothstep(780.0, 560.0, p.y))).rgb; }
/** A stone's thickness, by the way that side looks: up to the sky, left to the sun, or away from both. */
vec3 side(vec2 q, float n, float deep, bool set) {
  float up = 0.0, left = 0.0;
  for (int i = 1; i <= 6; i++) {
    vec2 above = q - vec2(0, 4 * i), before = q - vec2(4 * i, 0);
    up += 0.1667 * float(set ? !stands(above) : stoneAt(above).x != n); left += 0.1667 * float(set ? !stands(before) : stoneAt(before).x != n);
  }
  vec3 c = mix(mix(vec3(0.36, 0.35, 0.43), vec3(0.88, 0.77, 0.66), left), vec3(0.72, 0.66, 0.66), up);
  return c * (0.93 + 0.14 * noise(q * 0.12 + deep * 40.0)) * (1.0 - 0.35 * deep / THICK);
}
/** A stone as it was brought: hewn even, the marks of the chisel on it, its edges a little worn. */
vec3 rough(vec2 q, vec4 box, float n) {
  float vein = noise(q * 0.011 + n * 7.0) + 0.5 * noise(q * 0.03 + n * 3.0), line = exp(-pow((vein - 0.76) / 0.030, 2.0));
  float marks = noise(vec2(q.x * 0.55 + q.y * 0.32, (q.y - q.x * 0.5) * 0.05)) - 0.5;
  vec3 c = mix(textureLod(uFresh, mix(box.xy, q, 0.6) / SIZE, 5.0).rgb, vec3(0.83, 0.77, 0.72), 0.6) * (0.97 + 0.12 * marks + 0.05 * noise(q * 0.3)) * (1.0 - 0.16 * line);
  float lit = cover(q - vec2(5, 5), n), dark = cover(q + vec2(5, 5), n);
  return c * (1.0 + 0.16 * (1.0 - lit) - 0.30 * (1.0 - dark));
}
void main() {
  vec2 uv = uFrom.xy + vUv * uFrom.zw, p = vec2(uv.x, 1.0 - uv.y) * SIZE;
  float t = uNow.x, count = uNow.z;
  float n = stoneAt(p).x; vec3 c;
  bool wall = false, open = n < 0.5;
  if (n < 0.5) {
    // Sky and floor. The floor is given its shade and its reflection as the gateway grows; at a stone's edge the picture has both.
    float grow = p.y > LAND ? uNow.w : 0.0;
    if (p.y < LAND) for (int i = 0; i < 4; i++) { float m = stoneAt(p + vec2(i < 2 ? 2 : -2, (i & 1) * 4 - 2)).x; if (m > 0.5 && m <= count) grow = 1.0; }
    c = mix(p.y < LAND ? site(p) : fresh(p), whole(p), grow);
  } else if (n == FRONT_STONES) c = whole(p);
  else if (n <= count) {
    c = mix(fresh(p), whole(p), mix(smoothstep(9.0, 26.0, count - n), 1.0, uEnd.x > 0.0 ? smoothstep(0.0, 500.0, uEnd.y) : 0.0)); wall = true;
  } else {
    c = site(p); open = true;
    for (int j = 1; j <= 14; j++) {
      float deep = THICK * float(j) / 14.0; vec2 q = EYE + (p - EYE) * (AWAY + deep) / AWAY;
      if (stands(q)) { c = side(q, stoneAt(q).x, deep, true); open = false; break; }
    }
  }
  // Behind the time the sky is deeper.
  if (open && p.y < LAND) { vec2 d = (p - uTime.xy) / uTime.zw; float dusk = exp(-pow(dot(d, d), 1.3)); c = pow(c, 1.0 + vec3(0.55, 0.75, 0.55) * dusk) * (1.0 - 0.25 * dusk); }
  // The morning comes with the time that goes.
  vec3 light = mix(vec3(0.60, 0.68, 0.90), vec3(1), uEnd.w);
  // The stones that have just come are carved, from above; those on their way give shade, and it runs to them as they come.
  for (int i = 0; i < uMany; i++) {
    vec4 box = uBox[i], way = uWay[i]; float m = uCut[i].x;
    if (way.z > 0.004) {
      // Its shade falls from the low sun on the left: far from it at first, and softer.
      vec2 q = p - way.xy - vec2(3.2, 1.37) * METRE * 0.6 * way.z; float soft = 3.0 + 16.0 * way.z;
      if (wall && all(lessThan(abs(q - box.xy), box.zw + soft))) {
        float shade = 0.0; for (int k = 0; k < 8; k++) { float a = TURN * float(k) / 8.0; shade += 0.125 * cover(q + soft * (k % 2 == 0 ? 1.0 : 0.5) * vec2(cos(a), sin(a)), m); }
        c *= mix(vec3(1), vec3(0.45, 0.50, 0.64), shade * way.w * mix(1.0, 0.5, smoothstep(0.1, 0.9, way.z)));
      }
    } else if (n == m) {
      float cut = uCut[i].y, down = (p.y - box.y + box.w) / (2.0 * box.w), edge = cut * 1.35 - 0.12 - down - 0.16 * (noise(p * 0.045) - 0.5);
      if (edge < 0.05) c = mix(rough(p, box, m), c, smoothstep(0.0, 0.05, edge)); c += vec3(0.55, 0.36, 0.12) * exp(-edge * edge / 0.0012) * step(0.001, cut) * smoothstep(1.0, 0.85, cut);
    }
  }
  for (int i = 0; i < uMany; i++) {
    vec4 box = uBox[i], way = uWay[i], cut = uCut[i];
    if (way.z > 0.004) {
      vec2 q = EYE + (p - EYE) * (AWAY - way.z) / AWAY - way.xy, far = EYE + (p - EYE) * (AWAY - way.z + THICK) / AWAY - way.xy;
      if (any(greaterThan(max(min(q, far) - box.xy, box.xy - max(q, far)), box.zw + 2.0))) continue;
      float has = cover(q, cut.x);
      if (has < 0.99) for (int j = 1; j <= 8; j++) {
        vec2 at = mix(q, far, float(j) / 8.0);
        if (stoneAt(at) == vec2(cut.x, 1)) { c = mix(c, side(at, cut.x, THICK * float(j) / 8.0, false), way.w); break; }
      }
      if (has > 0.0) c = mix(c, rough(q, box, cut.x), has * way.w);
    } else if (cut.z < 1.6) {
      // Dust where it came down, and chips that fall from under the chisel.
      vec2 d = p - vec2(box.x, box.y + box.w); float a = cut.z, wide = box.z * (0.8 + 0.5 * a);
      if (abs(d.x) < wide + 90.0 && d.y > -110.0 && d.y < 60.0) {
        float puff = exp(-pow(d.x / wide, 4.0)) * exp(-pow((d.y + 10.0 + 14.0 * a) / (14.0 + 34.0 * a), 2.0)) * noise(d * 0.03 + vec2(0, a * 2.0) + cut.x);
        c = mix(c, vec3(0.90, 0.80, 0.70), 0.32 * puff * smoothstep(0.0, 0.08, a) * smoothstep(1.6, 0.2, a));
      }
    }
  }
  c *= light;
  // Petals: a few on the wind, and many at zero.
  for (int i = 0; i < 3; i++) if (uEnd.z > 0.0) {
    float k = float(i), size = 210.0 - 48.0 * k, rows = 12.0 + 4.0 * k; vec2 q = p / size + vec2(k * 7.3, -t * rows / ${ROUND.toFixed(1)});
    vec2 cell = floor(q), id = vec2(cell.x, mod(cell.y, rows)) + k * 31.0; float h = hash(id);
    if (h < uEnd.z) {
      float h2 = hash(id + 9.1), a = TURN * (t * floor(3.0 + 5.0 * h2) / ${ROUND.toFixed(1)} + h2);
      vec2 g = (fract(q) - vec2(0.5 + 0.22 * sin(a), 0.3 + 0.4 * h2)) * size; float r = a * 0.7 + h * 40.0;
      g = mat2(cos(r), -sin(r), sin(r), cos(r)) * g; float turned = 0.35 + 0.65 * abs(sin(a * 2.0 + h * 9.0)), tall = 21.0 - 4.0 * k;
      g /= vec2(tall * 0.62 * turned * (1.0 - 0.38 * g.y / tall), tall); float d = length(g);
      vec3 tint = mix(vec3(0.98, 0.52, 0.06), h2 < 0.35 ? vec3(0.80, 0.10, 0.12) : vec3(1.0, 0.72, 0.16), hash(id + 3.7));
      c = mix(c, tint * (0.50 + 0.42 * turned + 0.22 * g.y - 0.20 * exp(-g.x * g.x / 0.02)) * mix(vec3(0.75), vec3(1), uEnd.w), smoothstep(1.0, 0.82, d) * smoothstep(h, h + 0.03, uEnd.z));
    }
  }
  // At zero the sun reaches it: a light runs out from the arch's last stone, and the whole of it is gold for a moment.
  if (uEnd.x > 0.0) {
    float d = length(p - vec2(1275.0, 500.0)), ring = exp(-pow((d - uEnd.y) / 150.0, 2.0)), has = n > 0.5 ? 1.0 : 0.35;
    c = 1.0 - pow(1.0 - min(c, 0.985), 1.0 + vec3(0.95, 0.66, 0.34) * uEnd.x * has * (smoothstep(uEnd.y + 60.0, uEnd.y - 260.0, d) * 0.65 + ring));
  }
  // A breath of grain, so that no step is seen in the sky.
  ink = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 160.0, 1);
}`;
