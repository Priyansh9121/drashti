/*
 * The mandir rises (alpha.32): our Blender render of Swaminarayan Akshardham in Robbinsville in layers (mandir.py and
 * layers.py beside its film). `wide` is the sky and the court alone, twice as wide and high as the picture; `dawn` the whole
 * mandir before the sun, see-through where the sky is; `sun` its stone in the first sun; `lamps` what its lamps add to `dawn`;
 * `map` says how high above the sun's edge a point lies (red), and which kalash or pole it is (green: the last second it turns
 * to gold in, and one; blue: how much of it is there). All is told in the points of the picture of 1920 by 1080, y down.
 */

/** Everything comes round to itself in this many seconds. */
export const ROUND = 24;
/** A stone's size, the foot of the lowest course, the middle of the mandir and half of its width. */
export const STONE = { wide: 58, high: 14, foot: 972, middle: 787, half: 680 } as const;
/** How many courses the ends are ahead of the middle, and how many are laid in all. */
export const AHEAD = 6;
export const COURSES = 65;
/** How many flames, kalashes and petals there are. */
export const FLAMES = 62;
export const KALASHES = 13;
export const PETALS = 84;
/** The flags, and how many strips each is woven of. */
export const FLAGS = 10;
export const STRIPS = 18;

const POINT = `const vec2 SIZE = vec2(1920, 1080); const float TURN = 6.2831853;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
/** The lamps are lit from the middle outwards: how far one at x is. */
float lampAt(float x, float lit) { return smoothstep(0.0, 1.0, lit * 2.6 - abs(x - ${STONE.middle.toFixed(1)}) / ${STONE.half.toFixed(1)} * 1.6); }
/** The rows of diyas on the court, which burn from the beginning. */
float court(vec2 p) { return smoothstep(938.0, 962.0, p.y) * max(smoothstep(462.0, 422.0, p.x), smoothstep(1012.0, 1040.0, p.x)); }
/** A flame trembles a little; those near each other do so together. */
float restless(float x, float t) { return 1.0 + 0.045 * sin(TURN * (t * 31.0 / ${ROUND.toFixed(1)} + x * 0.0021)) + 0.035 * sin(TURN * (t * 53.0 / ${ROUND.toFixed(1)} - x * 0.0047)); }`;

export const MANDIR_INK = `#version 300 es
precision highp float;
precision highp int;
in vec2 vUv;
uniform sampler2D uWide, uDawn, uSun, uLamps, uMap;
uniform vec4 uView; // the part of the picture that is seen: its upper left corner and its size
uniform vec4 uNow; // seconds, how often the pictures are halved, how far it is built, how long a stone is on its way
uniform vec4 uLight; // how far the dawn has come, how far the lamps are lit, how strong they are, how far down the sun is
uniform vec4 uTime; // where the time stands: its middle, and how far the dusk about it reaches
uniform vec2 uGold[12]; // each kalash with its pole, by the map's number: how much of it is there, how far it is gold
out vec4 ink;
${POINT}
/** When the stone at a course and a place across is laid, 0 to 1: each course from its ends to the middle, its stones by chance. */
float laid(float row, float x) {
  float line = hash(vec2(row, 3.0)) * ${STONE.wide.toFixed(1)}, n = floor((x + line) / ${STONE.wide.toFixed(1)}), middle = (n + 0.5) * ${STONE.wide.toFixed(1)} - line;
  return (row + ${AHEAD.toFixed(1)} * (1.0 - min(1.0, abs(middle - ${STONE.middle.toFixed(1)}) / ${STONE.half.toFixed(1)})) + 0.95 * hash(vec2(n, row))) / ${COURSES.toFixed(1)};
}
float rowOf(float y) { return floor((${STONE.foot.toFixed(1)} - y) / ${STONE.high.toFixed(1)}); }
vec2 onMap(vec2 p) { return (p - vec2(120, 60)) / vec2(1350, 926); }
bool within(vec2 v) { return all(greaterThan(v, vec2(0))) && all(lessThan(v, vec2(1))); }
vec2 finial(vec2 v) { return uGold[int(texelFetch(uMap, ivec2(v * vec2(675, 463)), 0).g * 15.94 + 0.5)]; }
vec4 dawn(vec2 p) { return textureLod(uDawn, p / SIZE, uNow.y); }
void main() {
  vec2 p = uView.xy + vec2(vUv.x, 1.0 - vUv.y) * uView.zw;
  float t = uNow.x, built = uNow.z, fall = uNow.w, morning = uLight.x;
  // The night goes as the time does.
  vec3 night = mix(vec3(0.52, 0.58, 0.80), vec3(1), morning);
  vec3 sky = textureLod(uWide, (p + vec2(960, 1080)) / (2.0 * SIZE), max(0.0, uNow.y - 1.0)).rgb * night;
  // Where the view goes on beside the picture, that melts into the wide one.
  vec2 out_ = clamp(vec2(-uView.x, uView.x + uView.z - 1920.0), 0.01, 90.0);
  float seen = smoothstep(0.0, out_.x, p.x) * smoothstep(1920.0, 1920.0 - out_.y, p.x) * step(0.0, p.y);
  // A few stars, until the dawn.
  if (morning < 0.75 && p.y < 520.0) {
    vec2 g = p / 46.0, cell = floor(g); float h = hash(cell + 40.0);
    if (h < 0.17) {
      vec2 at = 0.2 + 0.6 * vec2(hash(cell + 7.0), hash(cell + 19.0)); float r = length((fract(g) - at) * 46.0) * SIZE.x / max(uView.z, 1.0);
      sky += vec3(0.75, 0.85, 1.0) * exp(-r * r / 1.3) * (0.18 + 3.2 * h) * (0.8 + 0.2 * sin(TURN * (t * floor(3.0 + 12.0 * h * 6.0) / ${ROUND.toFixed(1)} + h * 60.0))) * smoothstep(0.75, 0.15, morning) * smoothstep(520.0, 120.0, p.y);
    }
  }
  // Behind the time the sky is deeper.
  vec2 d = (p - uTime.xy) / uTime.zw; float dusk = exp(-pow(dot(d, d), 1.4));
  sky *= 1.0 - vec3(0.42, 0.40, 0.30) * dusk;
  vec4 c = vec4(0); float whole = 1.0; vec2 q = p;
  if (seen > 0.0) {
    float own = laid(rowOf(p.y), p.x), fresh = 0.0, low = 0.0;
    // The court is there from the beginning.
    if (p.y > ${STONE.foot.toFixed(1)}) whole = 1.0;
    else if (own <= built) fresh = exp(-(built - own) / fall * 1.6);
    else {
      whole = 0.0;
      // What comes down here lies higher, and belongs to one of the next courses below.
      if (own - fall - 8.0 / ${COURSES.toFixed(1)} < built) for (int j = 0; j < 7; j++) {
        float row = rowOf(p.y) - float(j), to = laid(row, p.x) - built;
        if (to <= 0.0) break;
        if (to >= fall) continue;
        float left = to / fall; vec2 at = p + vec2(0, 84.0 * left * left);
        if (rowOf(at.y) == row) { q = at; whole = smoothstep(1.0, 0.72, left); low = 1.0; fresh = 1.0; break; }
      }
    }
    // A kalash and its pole are set in their place as one, not course by course.
    vec2 on = onMap(p); vec3 m = within(on) ? textureLod(uMap, on, 0.0).rgb : vec3(0);
    if (m.b > 0.02 && own > built) { float set = finial(on).x; if (set > 0.0) { q = p; low = fresh = 0.0; } whole = mix(q == p ? 0.0 : whole, set, m.b); }
    if (whole > 0.0) {
      c = dawn(q);
      vec3 stone = c.rgb * night; float lit = 0.0;
      if (q != p) { on = onMap(q); m = within(on) ? textureLod(uMap, on, 0.0).rgb : vec3(0); whole *= 1.0 - m.b; m.b = 0.0; }
      if (within(on)) {
        vec3 gold = textureLod(uSun, on, uNow.y).rgb;
        lit = smoothstep(-9.0, 9.0, m.r * 120.0 - 20.0 - uLight.w);
        stone = mix(stone, gold, lit);
        if (m.b > 0.02) {
          // Dark metal until its second.
          float grey = dot(c.rgb, vec3(0.35, 0.5, 0.15));
          stone = mix(stone, mix(vec3(0.50, 0.52, 0.62) * grey * night, gold * mix(vec3(1.10, 0.90, 0.62), vec3(1), lit), max(finial(on).y, lit)), m.b); fresh *= 1.0 - m.b;
        }
      }
      // A stone that has just come is freshly cut, and paler; one on its way is dark on its underside.
      stone *= 1.0 + 0.55 * fresh; stone *= 1.0 - 0.5 * low * smoothstep(0.78, 1.0, 1.0 - fract((${STONE.foot.toFixed(1)} - q.y) / ${STONE.high.toFixed(1)}));
      c.rgb = stone;
      vec2 by = (q - vec2(60, 590)) / vec2(1420, 490);
      if (all(greaterThan(by, vec2(0))) && all(lessThan(by, vec2(1)))) c.rgb += textureLod(uLamps, by, uNow.y).rgb * mix(lampAt(q.x, uLight.y), 1.0, court(q)) * uLight.z * restless(q.x, t) * (1.0 - 0.6 * lit);
    }
  }
  whole *= seen;
  vec3 all_ = sky * (1.0 - c.a * whole) + c.rgb * whole;
  // A breath of grain, so that no step is seen in the sky.
  ink = vec4(all_ + (hash(gl_FragCoord.xy) - 0.5) / 160.0, 1);
}`;

export const BIT_NET = `#version 300 es
precision highp float;
uniform vec4 uView;
uniform vec4 uNow; // seconds, how far the lamps are lit, how strong they are, seconds since zero
uniform vec4 uAir; // the petals: none above this height, nor right of the second above the third; how much of them is seen
uniform vec4 uFlame[${String(FLAMES)}]; // where a flame stands, how high it is
uniform vec4 uKalash[${String(KALASHES)}]; // where a kalash is, its size, how much it gleams
out vec2 vAt;
flat out vec4 vOwn;
${POINT}
void main() {
  vec2 at = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0, p = vec2(0); float t = uNow.x;
  int n = gl_InstanceID; vAt = at; vOwn = vec4(0);
  if (n < ${String(FLAMES)}) {
    vec4 f = uFlame[n]; float on = mix(lampAt(f.x, uNow.y), 1.0, court(f.xy + vec2(0, 20))) * smoothstep(0.0, 0.05, uNow.z);
    p = f.xy + vec2(0, -0.45 * f.z) + at * f.z * 2.6; vOwn = vec4(0, on, float(n) * 7.31, restless(f.x, t) * uNow.z);
    if (on <= 0.0) p = vec2(-9999);
  } else if (n < ${String(FLAMES + KALASHES)}) {
    vec4 k = uKalash[n - ${String(FLAMES)}]; p = k.xy + at * k.z * 5.0; vOwn = vec4(1, k.w, 0, 0);
    if (k.w <= 0.0) p = vec2(-9999);
  } else {
    // A petal turns on its slow way down, and lies on the steps or on the court.
    vec2 id = vec2(n, 5.0); float a = hash(id), b = hash(id + 3.0), e = hash(id + 8.0), g = hash(id + 13.0);
    float q = clamp((uNow.w - 0.5 * a) / (1.6 + 0.9 * b), 0.0, 1.0);
    bool steps = n % 3 != 0; float foot = steps ? mix(846.0, 962.0, e) : mix(975.0, 1064.0, e), size = mix(3.4, 7.2, (foot - 846.0) / 218.0) * 1.05;
    float reach = steps ? mix(118.0, 228.0, (foot - 846.0) / 116.0) : 860.0;
    vec2 lies = vec2((steps ? 745.0 : 800.0) + (2.0 * g - 1.0) * reach, foot);
    float turned = q * (5.0 + 5.0 * a) + a * TURN, blown = (1.0 - q) * 560.0 * hash(id + 21.0), top = max(uAir.x, lies.x > uAir.y ? uAir.z : -1000.0) + 260.0 * b;
    p = vec2(lies.x - blown + (1.0 - q) * 70.0 * sin(q * 7.0 + a * 20.0), mix(top, foot, q));
    vec2 s = at * size * vec2(1.35, 1.0) * vec2(1, mix(0.45 + 0.55 * abs(sin(turned * 1.3)), 0.42, smoothstep(0.96, 1.0, q)));
    vAt *= 1.3; p += 1.3 * mat2(cos(turned), sin(turned), -sin(turned), cos(turned)) * s;
    vOwn = vec4(2, uAir.w * smoothstep(0.0, 0.16, q), e, 0.62 + 0.38 * abs(sin(turned)));
    if (q <= 0.0) p = vec2(-9999);
  }
  vec2 v = (p - uView.xy) / uView.zw * 2.0 - 1.0; gl_Position = vec4(v.x, -v.y, 0, 1);
}`;

export const BIT_INK = `#version 300 es
precision highp float;
in vec2 vAt;
flat in vec4 vOwn;
uniform vec4 uNow;
out vec4 ink;
void main() {
  if (vOwn.x < 0.5) {
    // A flame: pale at its heart, orange at its rim, and its glow in the air.
    vec2 p = vAt * 2.6; p.y = -p.y; float t = uNow.x * 0.2617994, up = clamp((p.y + 0.5) / 1.0, 0.0, 1.0);
    p.x += up * up * (0.10 * sin(t * 26.0 + vOwn.z) + 0.06 * sin(t * 47.0 + vOwn.z * 1.7));
    float wide = 0.92 * pow(up, 0.55) * pow(1.0 - up, 1.25) + 0.001, soft = max(fwidth(p.x) * 0.9, 0.05);
    float body = smoothstep(wide + soft, wide - soft, abs(p.x)) * smoothstep(-0.5 - soft, -0.5 + soft, p.y) * smoothstep(0.5 + soft, 0.5 - soft, p.y);
    float heart = smoothstep(1.0, 0.2, length(vec2(p.x / 0.20, (p.y + 0.20) / 0.30)));
    float r = length(vAt), halo = pow(max(0.0, 1.0 - r), 2.6);
    vec3 c = mix(vec3(1.0, 0.56, 0.14), vec3(1.0, 0.90, 0.62), heart) * body + vec3(1.0, 0.46, 0.12) * halo * 0.42 * (1.0 - body);
    ink = vec4(c, body * 0.9) * vOwn.y * vOwn.w;
  } else if (vOwn.x < 1.5) {
    // The light of a kalash as it turns to gold: a glow, and a fine star.
    vec2 a = abs(vAt); float r = length(vAt), edge = pow(max(0.0, 1.0 - r), 2.0);
    float star = exp(-a.y * 46.0) * exp(-a.x * 4.5) + exp(-a.x * 46.0) * exp(-a.y * 4.5);
    ink = vec4((vec3(1.0, 0.70, 0.30) * edge * 0.55 + vec3(1.0, 0.92, 0.70) * star * smoothstep(1.0, 0.6, r)) * vOwn.y, 0);
  } else {
    float d = length(vec2(vAt.x, vAt.y * (1.0 + 0.35 * vAt.x))), e = vOwn.z;
    vec3 c = e < 0.4 ? vec3(0.98, 0.50, 0.07) : e < 0.72 ? vec3(1.0, 0.70, 0.14) : e < 0.88 ? vec3(0.96, 0.88, 0.76) : vec3(0.78, 0.13, 0.10);
    float s = max(0.08, fwidth(d) * 0.8), a = smoothstep(1.0 + s, 1.0 - s, d) * vOwn.y; ink = vec4(c * vOwn.w * (0.80 + 0.2 * vAt.x), 1) * a;
  }
}`;

export const FLAG_NET = `#version 300 es
precision highp float;
uniform vec4 uView;
uniform vec4 uNow;
uniform vec4 uPole[${String(FLAGS)}]; // where the pole is, its top and its foot, how high the cloth is
uniform float uUp[${String(FLAGS)}]; // how far the flag is up
out vec2 vUv;
flat out float vShown;
out float vFold;
void main() {
  float u = float(gl_VertexID >> 1) / ${STRIPS.toFixed(1)}, v = float(gl_VertexID & 1) * 1.16 - 0.08, up = uUp[gl_InstanceID], own = float(gl_InstanceID) * 1.9;
  vec4 pole = uPole[gl_InstanceID]; float tall = pole.w, open = smoothstep(0.0, 1.0, up * 1.6 - 0.5), wind = uNow.x * 0.2617994 * 18.0;
  float far = tall * 1.72 * mix(0.35, 1.0, open), rise = 1.0 - pow(1.0 - up, 3.0);
  float y = mix(pole.z - tall * 1.2, pole.y + tall * 0.72, rise);
  // It hangs a little, and the wind runs along it.
  float wave = sin(u * 7.0 - wind + own), sway = sin(uNow.x * 0.2617994 * 4.0 + own);
  vec2 p = vec2(pole.x + 1.2 + far * u * (0.95 + 0.03 * sway), y + tall * v + far * (0.15 * pow(u, 1.5) + u * (0.075 * wave + 0.03 * sway)));
  vUv = vec2(u, v); vFold = cos(u * 7.0 - wind + own) * (0.35 + 0.65 * u); vShown = smoothstep(0.0, 0.04, up);
  if (up <= 0.0) p = vec2(-9999);
  vec2 at = (p - uView.xy) / uView.zw * 2.0 - 1.0; gl_Position = vec4(at.x, -at.y, 0, 1);
}`;

export const FLAG_INK = `#version 300 es
precision highp float;
in vec2 vUv;
flat in float vShown;
in float vFold;
uniform vec4 uNow; // seconds; how bright the morning is on the cloth
out vec4 ink;
float strip(float x, float a, float b, float s) { return smoothstep(a - s, a + s, x) * smoothstep(b + s, b - s, x); }
void main() {
  float u = vUv.x, v = vUv.y, s = max(fwidth(v), 0.004) * 0.7, w = max(fwidth(u), 0.004) * 0.7;
  float end = 1.0 - 0.26 * (1.0 - abs(2.0 * v - 1.0));
  float a = strip(v, 0.0, 1.0, s) * smoothstep(end + w, end - w, u) * vShown;
  float red = max(max(strip(v, -0.2, 0.17, s), strip(v, 0.83, 1.2, s)), strip(v, 0.40, 0.60, s) * max(strip(u, -0.2, 0.24, w), strip(u, 0.52, 0.80, w)));
  vec3 c = mix(vec3(0.97, 0.93, 0.87), vec3(0.76, 0.10, 0.11), red);
  c *= mix(vec3(0.62, 0.62, 0.72), vec3(1.0, 0.94, 0.84), uNow.y) * (0.83 + 0.25 * vFold);
  ink = vec4(c, 1) * a;
}`;
