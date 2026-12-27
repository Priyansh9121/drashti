/*
 * The sea at sunset (alpha.32). The clouds are Blender's: volumes lit by a white sun at three heights and by the sky alone,
 * with how much they cover; here they get the colours of the moment. The sea is lifted by four long swells; a real wind sea's
 * slopes (sea.py, kept with the film's sources) lie over it at three sizes, each with the speed of its waves, and mirror that
 * sky. Lengths in metres; a direction is told by how far it goes across and up for one step away.
 */
export const SUNSET_NET = `#version 300 es
precision highp float;
uniform vec4 uNow; // how far the evening is (0 to 1), seconds, the picture's aspect, its points down
out vec2 vAt;
void main() {
  vec2 at = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0;
  vAt = vec2((at.x - 0.5) * uNow.z, at.y - 0.4) * 0.728;
  gl_Position = vec4(at * 2.0 - 1.0, 0.0, 1.0);
}`;

export const SUNSET_INK = `#version 300 es
precision highp float;
precision highp sampler2DArray;
uniform vec4 uNow;
uniform vec2 uSun; // how high the sun stands, how much of the evening star is there
uniform sampler2DArray uSky; // the clouds in three lights and the sky's own, and how much they cover
uniform sampler2D uSlopes;
in vec2 vAt;
out vec4 ink;
const float EYE = 2.3, ACROSS = -0.36, MOST = 0.38;
float chance(vec2 p) { vec3 q = fract(p.xyx * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 three(vec3 a, vec3 b, vec3 c) { return uNow.x < 0.6 ? mix(a, b, uNow.x / 0.6) : mix(b, c, (uNow.x - 0.6) / 0.4); }
vec3 sunlight() { return three(vec3(1.25, 0.72, 0.34), vec3(1.35, 0.47, 0.15), vec3(1.30, 0.25, 0.075)); }
float sheet(vec2 at, float row, float soft) { return textureLod(uSky, vec3(at, row), soft).r; }
/** The sky in a direction; soft: how much it is blurred. */
vec3 sky(vec2 d, float soft) {
  float up = max(d.y, 0.0), beside = d.x - ACROSS, near = exp(-beside * beside * 2.6);
  vec3 low = three(vec3(0.95, 0.55, 0.25), vec3(1.05, 0.38, 0.115), vec3(0.98, 0.225, 0.065)) * (0.38 + 0.62 * near);
  vec3 mid = three(vec3(0.42, 0.335, 0.33), vec3(0.40, 0.215, 0.23), vec3(0.285, 0.115, 0.165));
  vec3 top = three(vec3(0.060, 0.115, 0.270), vec3(0.036, 0.066, 0.185), vec3(0.016, 0.026, 0.094));
  vec3 c = mix(low, mid, smoothstep(0.0, 0.17, up));
  c = mix(c, top, smoothstep(0.08, 0.42, up));
  float r = length(vec2(beside, d.y - uSun.x));
  c += sunlight() * (0.62 * exp(-r * 6.5) + 0.8 * exp(-r * 24.0));
  vec2 at = vec2(0.5 + d.x / 1.4, 1.0 - up / 0.4375);
  float cover = sheet(at, 4.0, soft);
  vec2 lit = uNow.x < 0.6 ? vec2(sheet(at, 0.0, soft), sheet(at, 1.0, soft)) : vec2(sheet(at, 1.0, soft), sheet(at, 2.0, soft));
  lit = pow(lit, vec2(2.2)) * (uNow.x < 0.6 ? vec2(0.9918, 1.1923) : vec2(1.1923, 1.0673));
  float light = mix(lit.x, lit.y, uNow.x < 0.6 ? uNow.x / 0.6 : (uNow.x - 0.6) / 0.4);
  // What the clouds send us; how much of the sky behind they hide is told by itself.
  vec3 cloud = sunlight() * light * mix(0.45, 1.15, light) * (1.5 + 1.0 * near) + three(vec3(0.17, 0.20, 0.30), vec3(0.095, 0.100, 0.180), vec3(0.050, 0.046, 0.105)) * pow(sheet(at, 3.0, soft), 2.2) * 0.8785;
  // The far ones drown in the evening's haze.
  float haze = 1.0 - smoothstep(0.036, 0.15, up), there = 1.0 - haze * haze;
  return c * (1.0 - cover * there) + mix(cloud, low * 0.8 * cover, haze) * there;
}
/** Four long swells: how high the water stands, and how it leans. */
vec3 swell(vec2 p) {
  vec3 s = vec3(0.0);
  vec4 k = vec4(0.150, 0.245, 0.410, 0.660), much = vec4(0.30, 0.17, 0.085, 0.045), way = vec4(0.12, -0.34, 0.48, -0.16);
  for (int i = 0; i < 4; i++) {
    vec2 w = vec2(sin(way[i]), cos(way[i])) * k[i];
    float a = dot(p, w) + sqrt(9.81 * k[i]) * uNow.y + float(i) * 2.1;
    s += vec3(sin(a), cos(a) * w) * much[i];
  }
  return s;
}
/** The wind's slopes at one size, and how much of them is too fine to be told apart from here. */
vec3 wind(vec2 p, float size, float turn, float speed, float seen) {
  float c = cos(turn), s = sin(turn);
  vec2 q = vec2(c * p.x + s * p.y, -s * p.x + c * p.y);
  float level = max(log2(seen * 512.0 / size) + 0.8, 0.0);
  vec2 lean = (textureLod(uSlopes, (q + vec2(0.0, speed * uNow.y)) / size, level).rg - 0.5) * 2.0 * MOST;
  return vec3(c * lean.x - s * lean.y, s * lean.x + c * lean.y, smoothstep(0.5, 6.5, level));
}
void main() {
  vec3 c;
  vec3 sun = sunlight();
  if (vAt.y >= 0.0) {
    c = sky(vAt, 0.0);
    // The sun's disc, a little flat as it nears the sea; clouds dim it.
    vec2 s = (vAt - vec2(ACROSS, uSun.x)) * vec2(1.0, 1.0 + 0.10 * (1.0 - smoothstep(0.0, 0.08, uSun.x)));
    float r = length(s) / 0.0165, edge = 1.5 / (uNow.w * 0.0165 / 0.728);
    c = mix(c, three(vec3(6.0, 2.7, 1.45), vec3(5.5, 1.5, 0.46), vec3(4.0, 0.80, 0.20)) * (1.0 - 0.35 * r * r), (1.0 - smoothstep(1.0 - edge, 1.0 + edge, r)) * (1.0 - 0.55 * sheet(vec2(0.5 + vAt.x / 1.4, 1.0 - vAt.y / 0.4375), 4.0, 1.0)));
    vec2 star = vAt - vec2(0.30, 0.300);
    c += vec3(1.0, 0.95, 0.85) * uSun.y * (exp(-dot(star, star) * 900000.0) * 2.2 + exp(-length(star) * 260.0) * 0.16) * (0.9 + 0.1 * sin(uNow.y * 2.1));
  } else {
    // Where this look meets the lifted water.
    vec2 ray = vec2(vAt.x, 1.0);
    float far = EYE / -vAt.y;
    float calm = 1.0 - smoothstep(120.0, 420.0, far);
    // The first place where the look is no longer above it, between the highest crest and the lowest trough.
    float most = 0.6 * calm, step_ = 2.0 * most / -vAt.y / 12.0, over = most;
    if (calm > 0.0) {
      far = max((EYE - most) / -vAt.y, 1.2);
      for (int i = 0; i < 13; i++) {
        float now = EYE + vAt.y * far - swell(ray * far).x * calm;
        if (now <= 0.0) {
          far -= step_ * now / min(now - over, -1e-4);
          break;
        }
        over = now;
        far += step_;
      }
    }
    vec3 s = swell(ray * far) * calm;
    vec2 p = ray * far;
    // How much sea one point of the picture holds, away from us; across it is far less.
    float seen = sqrt(far * far / EYE * far) * 0.728 / uNow.w;
    vec3 a = wind(p, 32.0, 0.0, 2.6, seen), b = wind(p, 11.7, 0.7, 1.55, seen), d = wind(p, 4.3, -0.5, 0.95, seen);
    vec2 lean = s.yz + a.xy * 0.95 + b.xy * 0.70 + d.xy * 0.50;
    float rough = 0.0024 + 0.0090 * (0.90 * a.z + 0.49 * b.z + 0.25 * d.z) + 0.0045 * (1.0 - calm);
    vec3 look = normalize(vec3(vAt, 1.0)), up = normalize(vec3(-lean.x, 1.0, -lean.y));
    float turned = -dot(look, up), facing = max(turned, 0.05), spread = sqrt(rough);
    float mirror = 0.02 + 0.98 * pow(1.0 - facing, 5.0 * exp(-2.7 * spread)) / (1.0 + 22.7 * rough * spread);
    mirror *= smoothstep(-0.10, 0.12, turned); // seen edge-on or from behind, a face shows nothing bright
    vec3 to = reflect(look, up);
    // A face turned from the sky shows other waves: darker.
    float open = smoothstep(-0.30, 0.03, to.y);
    to.y = max(to.y, 0.0) + spread * 1.1;
    vec2 dir = to.xy / max(to.z, 0.25);
    c = sky(vec2(vAt.x + (dir.x - vAt.x) * 0.8, dir.y), log2(spread * 900.0)) * mirror * mix(0.30, 1.0, open);
    // The water's own dark blue, and the light that comes through the thin crests.
    vec3 deep = three(vec3(0.010, 0.036, 0.052), vec3(0.008, 0.023, 0.040), vec3(0.005, 0.011, 0.026));
    c += (deep + vec3(0.020, 0.040, 0.030) * sun * smoothstep(0.05, 0.75, s.x + 2.2 * max(lean.y, 0.0)) * exp(-far * 0.035)) * (1.0 - mirror);
    // The sun's path: every little face of the water that is turned just so.
    vec3 light = normalize(vec3(ACROSS, max(uSun.x, 0.004), 1.0)), half_ = light - look;
    vec2 want = -half_.xz / half_.y, off = want - lean;
    float there = exp(-dot(off * vec2(1.0, 0.8), off * vec2(1.0, 0.8)) / (2.0 * rough)) / (6.2832 * rough);
    float cosine = max(dot(light, normalize(half_)), 0.0);
    float glint = there * (0.02 + 0.98 * pow(1.0 - cosine, 5.0)) / (4.0 * max(-look.y, 0.02) + 0.35);
    c += sun * min(glint * 0.30, 7.0) * smoothstep(-0.018, 0.016, uSun.x);
    // Haze where sea and sky meet.
    c = mix(c, sky(vec2(vAt.x, 0.004), 2.0), 0.85 * smoothstep(0.010, 0.0, -vAt.y));
  }
  c = 1.0 - exp(-c * 1.55);
  ink = vec4(pow(c, vec3(1.0 / 2.2)) + (chance(gl_FragCoord.xy) - 0.5) / 255.0, 1.0);
}`;
