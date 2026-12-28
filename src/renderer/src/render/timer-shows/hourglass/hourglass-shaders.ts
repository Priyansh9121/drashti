/*
 * Golden sand in an hourglass (alpha.32): our Blender render of it in layers (sand.py beside its film). The glass empty; the
 * sand at seven levels, every grain in the same place at each, so that between two of them it is the two laid on one another;
 * a strip of falling grains; the post before the glass. All are read in the points of the picture of 2560 by 1440, from its
 * top left corner.
 */

/** Everything comes round to itself in this many seconds. */
export const ROUND = 24;

/** One of the eight parts of the sand's picture: the lower bulb at its seven levels, then the upper one, full. */
export const PART = { w: 512, h: 432, left: 1520, below: 720, above: 320 } as const;

/** How many strips of falling grains go by in a second, and how they draw out as they fall. */
const FALL = { rate: 3.5, k: 0.129, from: 18 } as const;

export const HOURGLASS_INK = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uRoom, uSand, uRun, uPost;
uniform vec4 uFrom; // the part of the picture that is seen: its corner from the left and from below, and its size
uniform vec4 uNow; // seconds, seconds of the running sand, how often the room's picture is halved, the light that goes down it
uniform vec4 uEnd; // seconds since the last grain left the neck (below zero: it runs), where the very last one is, the flare, where the time stands
uniform vec4 uFoot[3]; // the lower heap now, at the level before and at the one after: its peak, its rim's middle, half width and depth
uniform vec4 uTop; // the rim above: its middle, half width, depth; and which level comes before
uniform float uPart; // how far from that level to the next
out vec4 ink;
const float MID = 1770.6, NECK = 719.0, TURN = 6.2831853;
float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec4 part(float n, vec2 p, float top) {
  vec2 size = vec2(${String(PART.w)}, ${String(PART.h)}), q = p - vec2(${String(PART.left)}, top);
  float edge = 0.6 * exp2(uNow.z) + 0.5;
  if (q.x < 0.0 || q.y < 0.0 || q.x > size.x || q.y > size.y) return vec4(0);
  return textureLod(uSand, (clamp(q, vec2(edge), size - edge) + vec2(mod(n, 4.0), floor(n / 4.0)) * size) / (size * vec2(4, 2)), uNow.z);
}
vec4 below(float n, vec2 p) { return part(min(n, 6.0), p, ${String(PART.below)}.0); }
/** The front of a rim, as it is seen. */
float rim(vec4 r, float dx, float lean) { return r.y + lean * dx + r.w * sqrt(max(0.0, 1.0 - dx * dx / (r.z * r.z))); }
/** Grains that catch the light, each for a moment. */
float glint(vec2 p, float t) {
  vec2 cell = floor(p / 5.0); float h = hash2(cell); vec2 q = fract(p / 5.0) - 0.5;
  return step(0.965, h) * pow(max(0.0, sin(TURN * (t * floor(3.0 + 9.0 * fract(h * 91.0)) / ${ROUND.toFixed(1)} + h * 57.0))), 18.0) * smoothstep(0.5, 0.1, length(q));
}
void main() {
  vec2 uv = uFrom.xy + vUv * uFrom.zw, p = vec2(uv.x, 1.0 - uv.y) * vec2(2560, 1440);
  float t = uNow.x, run = uNow.y, one = uFrom.z * 2560.0 / float(textureSize(uRoom, 0).x);
  // The clouds go by, a little: only the sky moves.
  float sky = smoothstep(1450.0, 1150.0, p.x) * smoothstep(760.0, 520.0, p.y);
  vec3 room = textureLod(uRoom, vec2(p.x + 14.0 * sky * sin(TURN * t / ${ROUND.toFixed(1)}), p.y) / vec2(2560, 1440), uNow.z).rgb, c = room;
  // How much of what is seen here takes light: sand and the two plates all of it, glass a little.
  float dx = p.x - MID, plate = smoothstep(296.0, 226.0, p.y) + smoothstep(1130.0, 1165.0, p.y), gold = plate;
  if (abs(dx) < 256.0 && p.y > 320.0 && p.y < 1152.0) {
    vec4 s = vec4(0);
    if (p.y < 752.0 && uTop.y > 1.0) {
      // Above: it goes down towards the neck, faster the nearer; grain by grain it is less at its top.
      float flow = smoothstep(590.0, NECK, p.y), a = fract(run * 1.5), b = fract(a + 0.5);
      vec2 way = vec2(dx * 0.012, -1.0) * 30.0 * flow;
      s = mix(part(7.0, p + way * a, ${String(PART.above)}.0), part(7.0, p + way * b, ${String(PART.above)}.0), abs(2.0 * a - 1.0));
      float line = p.y - rim(vec4(0, uTop.xyz), dx, -0.008) + (dot(s.rgb, vec3(0.5)) - 0.4) * 11.0;
      s *= smoothstep(-1.0, 1.0, line);
      s.rgb *= 1.0 + 0.30 * exp(-max(line, 0.0) / 7.0);
      s.rgb += vec3(1, 0.86, 0.5) * glint(p, t) * s.a;
    } else if (p.y >= 752.0) {
      // Below: against the glass the grains stand still and more come over them; the heap's own go outwards as it grows.
      vec4 now = uFoot[0]; float u = dx / now.z, v = (p.y - now.x) / (now.y + now.w - now.x), k = uTop.w;
      vec2 q1 = vec2(MID + u * uFoot[1].z, mix(uFoot[1].x, uFoot[1].y + uFoot[1].w, v)), q2 = vec2(MID + u * uFoot[2].z, mix(uFoot[2].x, uFoot[2].y + uFoot[2].w, v));
      vec4 heap = mix(below(k, q1), below(k + 1.0, q2), uPart), wall = mix(below(k + 1.0, p), below(k + 2.0, p), uPart);
      float under = smoothstep(-3.0, 3.0, p.y - rim(now, dx, 0.022));
      s = mix(heap, wall, under);
      s.rgb += vec3(1, 0.86, 0.5) * mix(glint(q1, t), glint(p, t), under) * s.a;
    }
    c = c * (1.0 - s.a) + s.rgb;
    gold = max(gold, s.a);
    // The stream: it draws out as it falls, for it falls faster and faster.
    float deep = p.y - NECK + 6.0, floor_ = uFoot[0].x + 5.0;
    if (deep > 0.0 && p.y < floor_ && abs(dx) < 46.0) {
      float root = sqrt(deep + ${FALL.from.toFixed(1)}), wide = 59.0 * mix(0.42, 1.10, smoothstep(0.0, 190.0, deep));
      float x = dx / wide + 0.5, y = root * ${String(FALL.k)} - run * ${String(FALL.rate)}, blur = 0.012 + 0.0009 * deep / 2.0;
      vec4 fall = vec4(0);
      if (x > 0.0 && x < 1.0) for (int i = 0; i < 4; i++) fall += 0.25 * textureLod(uRun, vec2(x, y + blur * (float(i) - 1.5) * 0.5), 0.0);
      // Once the last grain is out of the neck, the end of the stream falls too.
      fall *= uEnd.x < 0.0 ? 1.0 : smoothstep(-0.6, 0.0, root - 4.6 - ${(FALL.rate / FALL.k).toFixed(2)} * uEnd.x);
      c = c * (1.0 - fall.a) + fall.rgb * 1.08;
    }
    // Where it lands, grains leap.
    vec2 land = vec2(dx, p.y - uFoot[0].x);
    float lands = uEnd.x < 0.0 ? 1.0 : smoothstep(0.62, 0.34, uEnd.x);
    if (lands > 0.0 && abs(land.x) < 60.0 && land.y > -44.0 && land.y < 40.0) for (int i = 0; i < 14; i++) {
      float n = float(i), at = run * 2.0 + n / 14.0, k = fract(at), h = hash(mod(floor(at), 48.0) * 14.0 + n), side = h * 2.0 - 1.0;
      vec2 g = vec2(side * 52.0 * k, -(30.0 + 62.0 * fract(h * 37.0)) * k + 88.0 * k * k);
      float r = 1.5 + 1.3 * fract(h * 71.0);
      c = mix(c, mix(vec3(0.72, 0.42, 0.13), vec3(1.0, 0.80, 0.42), fract(h * 13.0)), lands * smoothstep(1.0, 0.0, k * 1.1 - 0.1) * smoothstep(r + 0.7 * one, r - 0.7 * one, length(land - g)));
    }
    // The very last grain, slowly, with the light in it.
    if (uEnd.y > 0.0) {
      vec2 g = vec2(dx, p.y - uEnd.y); float d = length(g * vec2(1, g.y < 0.0 ? 0.45 : 1.0));
      c = mix(c, vec3(1.0, 0.88, 0.56), smoothstep(5.0 + one, 4.0 - one, length(g)));
      c += vec3(1.0, 0.62, 0.22) * (0.55 * exp(-d / 7.0) + 0.16 * exp(-d / 26.0));
    }
  }
  // Glass, wood and brass take the light that goes down with each of the last numbers, and the sky beside them does not.
  float band = (p.y - uNow.w) / 90.0, body = smoothstep(350.0, 210.0, abs(dx)) * smoothstep(1330.0, 1270.0, p.y);
  float off = abs(p.y - NECK), late = max(0.0, off - 300.0) / 111.0;
  float edge = off > 250.0 ? 240.0 - 100.0 * late * late : 240.0 * sin(1.5707963 * off / 250.0) - 25.0 * (1.0 - off / 250.0);
  edge = mix(max(edge, 0.0), 310.0, plate);
  float shape = 0.65 * exp(-band * band) * smoothstep(edge + 2.0, edge - 24.0, abs(dx)) * smoothstep(1300.0, 1260.0, p.y) * smoothstep(155.0, 200.0, p.y);
  c += c * shape * mix(0.3, 1.0, gold);
  if (abs(dx) < 256.0 && p.y > 320.0 && p.y < 1152.0) c = mix(c, room * (1.0 + shape), textureLod(uPost, (p - vec2(${String(PART.left)}, 320)) / vec2(512, 832), 0.0).r);
  // Dusk is deeper where the time stands, and on from there to the left: its colours are richer, not only darker.
  vec2 dusk = vec2(max(p.x - uEnd.w, 0.0) / (760.0 * uFrom.z), (p.y - 560.0) / 520.0);
  float deeper = exp(-pow(dot(dusk, dusk), 1.4));
  c = pow(c, 1.0 + vec3(0.95, 1.30, 1.10) * deeper) * (1.0 - 0.22 * deeper);
  // At zero the low sun comes through once more, and all the gold with it.
  float low = exp(-length((p - vec2(1330, 640)) / vec2(900, 330)) * 1.3);
  c = 1.0 - pow(1.0 - min(c, 0.985), vec3(1.0, 0.86, 0.66) * uEnd.z * (1.9 * low + 0.9 * body * smoothstep(0.25, 0.8, dot(c, vec3(0.4, 0.4, 0.2)))) + 1.0);
  ink = vec4(c, 1);
}`;
