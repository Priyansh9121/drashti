/*
 * Grand watch (alpha.32): our Blender render of a fine watch's open works (layers.py beside its film), taken apart. `whole`
 * is all of it at zero; `under` the plate, with nothing that moves and nothing over it; `lit` how the light lies on each
 * wheel, rendered as a plain disc; `mask` what lies over the wheels, the hands and the balance, and round them the light of
 * the thread; `parts` the wheels' outlines, as distances; `around` more of the place. A wheel is cut out of its own
 * light: it turns under the eye of the render, tooth in tooth, and the light on it stands still.
 */

/** Whether a wheel's outline is the first, second … in `parts`, how many times it comes round in a turn, how far it reaches. */
const TILES = `const vec4 TILE[4] = vec4[4](vec4(2, 300, 280, 5.62), vec4(306, 232, 146, 2.92), vec4(542, 276, 218, 4.35), vec4(822, 168, 134, 1.80));
const float SHARES[4] = float[4](6.0, 4.0, 5.0, 5.0);`;

export const WATCH_INK = `#version 300 es
precision highp float;
precision highp int;
in vec2 vUv;
uniform sampler2D uWhole, uUnder, uLit, uMask, uParts, uAround;
uniform vec4 uFrom; // the part of the picture that is seen: its corner from the left and from above, and its size
uniform vec4 uNow; // how often the whole is halved, pixels across, the balance's swing, and how far it swings while one looks
uniform vec4 uWheel[6]; // a wheel's middle, how far it has turned, which outline it has
uniform vec4 uHands; // where the hands point: across and up, the minutes' and the seconds'
uniform vec3 uFace[4]; // the light on the two faces of each
uniform vec4 uLight; // how much of the thread is lit, how warm the last minute is, the light of a step, how far that has run
uniform vec4 uEnd; // the light that runs round the rim at zero: where, how strong; what stays of it; how the lamp wanders
out vec4 ink;
// The eye of the render: where it is, which way it looks, how wide, and how far away all is sharp.
const vec3 EYE = vec3(-1.574394, -28.191233, 37.350880), AHEAD = vec3(0.033641, 0.641907, -0.766044), RIGHT = vec3(0.998630, -0.052336, 0.0), UP = vec3(0.040092, 0.764995, 0.642788);
const vec2 WIDE = vec2(0.620690, 0.349138), BALANCE = vec2(-0.6, -5.5);
const float SHARP = 41.614, LENS = 0.3625, TURN = 6.2831853;
${TILES}
vec3 look;
/** Where the look goes through the height z; where a place of the works is seen in the picture. */
vec2 at(float z) { return EYE.xy + look.xy * (z - EYE.z) / look.z; }
vec2 seen(vec3 p) { vec3 d = p - EYE; float far = dot(d, AHEAD); return vec2(0.5 + dot(d, RIGHT) / far / WIDE.x, 0.5 - dot(d, UP) / far / WIDE.y); }
/** How soft an edge is there: the lens, and a pixel's own size. */
float soft(vec2 p, float z) { float far = dot(vec3(p, z) - EYE, AHEAD); return 0.72 * LENS * abs(far - SHARP) / SHARP + 0.75 * WIDE.x * uFrom.z / uNow.y * far; }
/** A wheel's outline at a place about its middle: how far inside the metal, and which way the nearest edge looks. */
vec3 outline(vec2 q, float turned, int kind) {
  vec4 t = TILE[kind]; float r = length(q); if (r > t.w) return vec3(-0.3, q / r);
  float share = fract((atan(q.y, q.x) - turned) / TURN * SHARES[kind]);
  vec3 m = textureLod(uParts, vec2((t.x + share * t.y) / 992.0, r / t.w * t.z / 280.0), 0.0).rgb * 2.008 - 1.004;
  vec2 out_ = q / r; return vec3(m.x * 0.3, m.y * out_ + m.z * vec2(-out_.y, out_.x));
}
/** A hand: how far inside it, on which face, how far out. */
vec3 hand(vec2 to, float z, vec3 size) {
  vec2 side = vec2(-to.y, to.x); float s = 0.0, f = 0.0, wide = 0.0, high = 0.10;
  for (int i = 0; i < 3; i++) {
    vec2 p = at(z + high); s = dot(p, side); f = dot(p, to);
    float full = f < size.z ? mix(0.25, 1.0, (f + 2.0) / (size.z + 2.0)) : mix(1.0, 0.03, clamp((f - size.z) / (size.x - size.z), 0.0, 1.0));
    wide = size.y * full; high = mix(high, 0.26 * max(full, 0.2) * clamp(1.0 - abs(s) / max(wide, 0.08), 0.0, 1.0), 0.7);
  }
  return vec3(min(min(wide - abs(s), size.x - f), f), s, f);
}
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
/** How much of a slot, half as wide as h, is seen from x while all of it goes by d to either side. */
float gone(float x, float h, float d) { return smoothstep(-d, d, x + h) - smoothstep(-d, d, x - h); }
vec3 around(vec2 uv) {
  vec2 p = uv.y < 0.0 ? vec2(uv.x * 692.0, 540.5 + (uv.y + 0.62) / 0.62 * 222.0) : vec2(uv.x < 0.0 ? (uv.x + 0.36) / 0.36 * 345.5 : 346.5 + (uv.x - 1.0) / 0.36 * 345.5, min(uv.y * 540.0, 539.5));
  return textureLod(uAround, p / vec2(692, 763), 0.0).rgb;
}
void main() {
  vec2 uv = uFrom.xy + vec2(vUv.x, 1.0 - vUv.y) * uFrom.zw; vec3 c;
  look = AHEAD + RIGHT * (uv.x - 0.5) * WIDE.x + UP * (0.5 - uv.y) * WIDE.y;
  vec2 beyond = max(-uv, uv - 1.0); float out_ = max(beyond.x, beyond.y);
  if (out_ > 0.0) c = around(uv) * mix(1.0, 0.7, smoothstep(0.0, 0.36, -uv.x));
  else {
    // Towards a border that is seen the picture grows as soft as what goes on there.
    float edge = max(uFrom.z > 1.0 ? beyond.x : -1.0, uFrom.y < 0.0 ? -uv.y : -1.0), lod = max(uNow.x, 1.2 * smoothstep(-0.03, 0.0, edge));
    vec4 over = vec4(textureLod(uMask, uv, 0.0).rgb, 0); vec3 whole = textureLod(uWhole, uv, lod).rgb;
    vec2 p0 = at(0.0), pb = at(2.9) - BALANCE; float rb = length(pb), inside = smoothstep(2.75, 2.65, rb), outside = smoothstep(11.65, 11.75, length(at(2.0)));
    float thread = over.b * outside;
    // The hands of the whole picture stand at twelve: there the ring comes from the picture without them.
    vec2 top = abs(uv - vec2(0.486, 0.05)) - vec2(0.045, 0.10); float ring = over.r * (1.0 - smoothstep(0.012, 0.0, max(top.x, top.y)));
    c = mix(textureLod(uUnder, uv, max(0.0, uNow.x - 1.0)).rgb, whole, ring);
    // The wheels: their shade on the plate, their thickness, their faces.
    if (over.r < 0.995) for (int i = 0; i < 6; i++) {
      vec4 w = uWheel[i]; int kind = int(w.w); vec2 z = kind == 3 ? vec2(1.39, 1.15) : vec2(1.29, 0.95); float far = TILE[kind].w;
      vec2 a = at(z.x) - w.xy, b = at(z.y) - w.xy, s = p0 + (z.y - 0.1) * (vec2(-25, 17) - p0) / 25.0 - w.xy; float open = 1.0 - over.r;
      if (dot(s, s) < far * far) c *= 1.0 - vec3(0.58, 0.62, 0.68) * open * smoothstep(0.0, 0.28, c.g) * smoothstep(-0.20, 0.16, outline(s, w.z, kind).x);
      if (min(dot(a, a), dot(b, b)) > far * far) continue;
      float blur = soft(a + w.xy, z.x); vec3 m = outline(a, w.z, kind); float face = smoothstep(-blur, blur, m.x), r = length(a), rim = far - (kind == 3 ? 0.25 : 0.42);
      vec3 lit = textureLod(uLit, seen(vec3(w.xy + a * min(1.0, rim / r), z.x)), max(0.0, uNow.x - 0.6)).rgb;
      float bright = dot(lit, vec3(0.3, 0.5, 0.2)); vec3 metal = kind == 0 ? vec3(0.98, 0.62, 0.22) : kind == 2 ? vec3(0.95, 0.50, 0.28) : vec3(0.80, 0.79, 0.78);
      if (face < 0.99) {
        // Down along its side, to where the look meets it.
        float was = m.x, wall = 0.0, deep = 1.0; vec2 way = vec2(0);
        for (int k = 1; k < 6; k++) {
          vec3 n = outline(mix(a, b, float(k) / 5.0), w.z, kind); wall = max(wall, smoothstep(-0.04 - blur, 0.01 + blur, n.x));
          way += n.yz * smoothstep(0.10, 0.0, abs(n.x)) * (1.0 - smoothstep(0.0, 0.05, was));
          if (deep == 1.0 && n.x > 0.0) deep = (float(k) - 1.0 + clamp(-was / max(n.x - was, 1e-4), 0.0, 1.0)) / 5.0;
          was = max(was, n.x);
        }
        way = normalize(way + 1e-4); float front = max(0.0, dot(way, vec2(-0.12, -0.99))), left = max(0.0, dot(way, vec2(-0.85, -0.53)));
        c = mix(c, metal * (0.06 + 0.46 * pow(front, 6.0) + 0.26 * pow(left, 5.0)) * (0.70 + 0.8 * bright) * mix(vec3(1.25), vec3(0.62, 0.42, 0.28), deep), wall * open);
      }
      // Its edge is broken, and the break catches the lamp.
      float broken = smoothstep(0.085, 0.03, m.x) * smoothstep(-0.02, 0.03, m.x); lit *= 1.0 + broken * (0.55 * pow(max(0.0, dot(m.yz, vec2(-0.80, -0.60))), 4.0) - 0.25 * max(0.0, dot(m.yz, vec2(0.7, 0.7))));
      c = mix(c, lit * (1.0 + 0.30 * uLight.z), face * open);
    }
    // The balance: its spring breathes, its arms swing under it, its screws beside its rim.
    float swing = uNow.z, fast = uNow.w;
    if (rb < 3.9) {
      float x = rb / 2.65; vec2 breath = seen(vec3(BALANCE + pb * (1.0 + 0.045 * swing * x * (1.0 - x)), 2.9)) - seen(vec3(BALANCE + pb, 2.9));
      c = mix(c, textureLod(uWhole, uv + breath, lod).rgb, inside * (1.0 - over.g));
      vec2 q = at(2.71) - BALANCE, d = at(2.35) - BALANCE; float r = length(q), e = length(d), a = soft(q + BALANCE, 2.71);
      float turned = mod(atan(q.y, q.x) - swing, TURN / 3.0), below = mod(atan(d.y, d.x) - swing, TURN / 3.0); turned -= step(TURN / 6.0, turned) * TURN / 3.0; below -= step(TURN / 6.0, below) * TURN / 3.0;
      float half_ = 0.18 * mix(1.0, 0.8, r / 2.65), wire = smoothstep(0.05, 0.16, c.b - c.r), veil = mix(0.42 - 0.30 * wire, 1.0, smoothstep(2.32, 2.45, r));
      float arm = gone(turned, half_ / r, max(fast, a / r)) * smoothstep(2.85, 2.6, r), low = gone(below, half_ / e, max(fast, a / e)) * smoothstep(2.85, 2.6, e);
      vec3 gold = textureLod(uLit, uv, max(0.0, uNow.x - 0.6)).rgb * mix(0.30, 0.95, smoothstep(0.7, 2.6, r));
      c = mix(c, vec3(0.30, 0.16, 0.05), low * veil * (1.0 - over.g)); c = mix(c, gold, arm * veil * (1.0 - over.g));
      q = at(2.70) - BALANCE; r = length(q); float turn = atan(q.y, q.x) - swing, one = TURN / 18.0, n = floor(turn / one + 0.5), off = turn - n * one;
      float thick = r > 3.32 ? 0.056 : 0.026, screw = (mod(n, 6.0) == 0.0 ? 0.0 : 1.0) * gone(off, thick, max(fast, a / r)) * smoothstep(3.58 + a, 3.50 - a, r) * step(3.0, r);
      // Each is round: the lamp draws a line along it.
      float lean = -(0.8 * -sin(turn + swing) - 0.35 * cos(turn + swing)), side = off / thick - 0.45 * lean, shine = 0.16 + 0.95 * exp(-side * side / 0.10) + 0.22 * smoothstep(0.75, 1.0, side * sign(-lean));
      c = mix(c, vec3(0.92, 0.62, 0.27) * mix(shine * mix(0.7, 1.1, smoothstep(3.45, 3.32, r)), 0.6, clamp(fast / 0.08, 0.0, 1.0)), 0.9 * screw * (1.0 - over.r));
    }
    // The hands, and their shade.
    float seenHand = (1.0 - over.g) * mix(1.0, 0.3, inside);
    if (seenHand > 0.004) for (int i = 0; i < 2; i++) {
      vec2 to = i == 0 ? uHands.xy : uHands.zw; float z = i == 0 ? 2.06 : 2.36; vec3 size = i == 0 ? vec3(11.7, 0.46, 7.4) : vec3(12.9, 0.27, 8.2);
      vec2 g = at(1.7), s = g + (z - 1.7) * (vec2(-25, 17) - g) / 24.0; float f = dot(s, to), w = size.y * (f < size.z ? 1.0 : (size.x - f) / (size.x - size.z));
      c *= 1.0 - 0.42 * seenHand * smoothstep(-0.16, 0.16, w - abs(dot(s, vec2(-to.y, to.x)))) * smoothstep(-2.0, -1.0, f);
      vec3 h = hand(to, z, size); float a = soft(at(z), z);
      c = mix(c, mix(uFace[2 * i + 1], uFace[2 * i], smoothstep(-0.5 * a, 0.5 * a, h.y)) * mix(0.62, 1.05, smoothstep(4.5, 9.0, h.z)), smoothstep(-a, a, h.x) * seenHand);
    }
    // Behind the time the bridge is darker.
    vec2 mid = (uv - vec2(0.4885, 0.446)) / vec2(0.30, 0.18); c *= 1.0 - 0.52 * over.g * exp(-pow(dot(mid, mid), 1.6));
    // The light of each step: the rubies are lit from inside, and it runs along the polished edge of the great bridge.
    float red = smoothstep(0.10, 0.45, c.r - 1.9 * max(c.g, c.b)) * over.r, lamp = uLight.z;
    c += red * lamp * vec3(0.42, 0.05, 0.03); vec2 j = at(4.1) - BALANCE; c += vec3(0.50, 0.05, 0.02) * lamp * exp(-dot(j, j) / 0.9) * 0.45;
    vec2 g = at(3.3); float along = g.x - g.y * 0.2 - mix(-13.0, 14.0, uLight.w); c += c * over.g * lamp * 0.75 * exp(-along * along / 9.0) * smoothstep(0.22, 0.6, max(c.r, c.b));
    // The thread of light round the ring, as far as the time is over.
    vec2 t = at(2.0); float on = fract(atan(t.x, t.y) / TURN), much = mix(0.010, 0.0012, smoothstep(0.1, 0.5, thread)), lead = (uLight.x - on) * 84.9;
    float lit = uLight.x >= 1.0 ? 1.0 : smoothstep(-much, much, uLight.x - on) * mix(smoothstep(0.0, 2.0 * much, on), 1.0, smoothstep(0.96, 1.0, uLight.x)) * step(0.0001, uLight.x);
    c += (1.0 - 0.5 * c) * mix(vec3(0.95, 0.59, 0.27), vec3(1.0, 0.76, 0.48), smoothstep(0.1, 0.6, thread)) * thread * lit * (1.0 + 0.12 * uLight.y);
    if (uLight.x > 0.0 && uLight.x < 1.0) { float tip = abs(length(t) - 13.52); c += vec3(1.0, 0.66, 0.30) * exp(-(lead * lead + tip * tip) / 0.16) * (0.35 + 0.35 * lamp + 0.1 * uLight.y); }
  }
  // At zero a light runs once round the gold rim, and a little of it stays.
  vec2 rim = at(2.7); float r = length(rim), on = fract(atan(rim.x, rim.y) / TURN), gold = smoothstep(13.3, 13.9, r) * smoothstep(0.12, -0.25, r - 15.70 + 0.75 * rim.y / r), behind = uEnd.x - on; behind += behind < -0.5 ? 1.0 : 0.0;
  float glow = uEnd.y * (behind > 0.0 ? exp(-behind / 0.10) : exp(-behind * behind / 0.00025)); vec2 head = rim - 14.8 * vec2(sin(uEnd.x * TURN), cos(uEnd.x * TURN));
  float near = uEnd.y * exp(-dot(head, head) / 7.0);
  c = 1.0 - pow(1.0 - min(c, 0.985), 1.0 + vec3(1.0, 0.76, 0.42) * (gold * (1.5 * glow + 0.22 * uLight.y + 0.35 * uEnd.z) + 0.9 * near));
  // The lamp wanders a little, as if the watch were turned in the hand.
  vec2 way = (uv - vec2(0.30 + 0.35 * uEnd.w, 0.35)) * vec2(1.6, 1.0); c *= 0.97 + 0.13 * exp(-dot(way, way) / 0.10);
  ink = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 160.0, 1);
}`;
