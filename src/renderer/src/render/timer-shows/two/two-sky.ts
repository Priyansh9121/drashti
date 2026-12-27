import { skyInk } from '../above/above-shaders';

/*
 * The sky of Two worlds (alpha.32): another Earth hangs over the sea of clouds, so near that the lights of India's towns are
 * seen. It comes nearer; morning goes over it; where the two airs all but touch, the clouds begin to glow.
 */
export const DAY = `
const vec2 WORLD = vec2(0.27, 0.0);
/** Far, just before the zero, and after it. */
vec3 three(vec3 a, vec3 b, vec3 c) { return uNow.x < 0.84 ? mix(a, b, uNow.x / 0.84) : mix(b, c, (uNow.x - 0.84) / 0.16); }
float round_() { return mix(0.335, 0.420, uRise); }
/** The middle of the other world: its lowest edge comes down to the clouds. */
vec2 middle() { return vec2(WORLD.x, mix(0.070, -0.012, uRise) + round_()); }
vec3 sky(vec2 d) {
  float up = max(d.y, 0.0), beside = d.x - WORLD.x;
  vec3 low = three(vec3(0.150, 0.070, 0.070), vec3(0.62, 0.215, 0.085), vec3(1.35, 0.76, 0.460)) * (0.36 + 0.64 * exp(-beside * beside * 2.6));
  vec3 mid = three(vec3(0.026, 0.026, 0.060), vec3(0.105, 0.052, 0.075), vec3(0.30, 0.19, 0.20));
  vec3 top = three(vec3(0.0050, 0.0085, 0.028), vec3(0.0100, 0.0135, 0.042), vec3(0.030, 0.052, 0.130));
  vec3 c = mix(low, mid, smoothstep(0.0, 0.14, up));
  c = mix(c, top, smoothstep(0.08, 0.40, up));
  // Where the two airs come together, wide in the haze.
  return c + vec3(0.95, 0.36, 0.115) * smoothstep(0.3, 1.0, uRise) * (0.4 + 0.6 * uNow.x) * exp(-beside * beside * 7.0 - up * 24.0);
}
vec3 shine(vec3 lit, float high, float shade) {
  vec3 c = lit.r * three(vec3(0.10, 0.085, 0.10), vec3(0.95, 0.40, 0.17), vec3(2.30, 1.15, 0.50)) * high * shade;
  c += lit.g * three(vec3(0.060, 0.034, 0.045), vec3(0.42, 0.155, 0.080), vec3(0.80, 0.40, 0.21)) * (0.25 + 0.75 * high) * shade;
  // From above, the light of the other world: its day is white and blue.
  c += lit.b * three(vec3(0.044, 0.074, 0.165), vec3(0.140, 0.190, 0.350), vec3(0.26, 0.29, 0.42)) * (0.40 + 0.60 * high);
  return c;
}`;

export const SKY = skyInk(
  DAY,
  `vec2 p = (look - middle()) / round_();
  float r = length(p), edge = 1.5 / (uNow.w / 0.8 * round_());
  if (look.y > 0.0) {
    float before = 1.0 - smoothstep(1.0 - edge, 1.0 + edge, r);
    c += stars(look) * (1.0 - before) * (1.0 - smoothstep(0.3, 1.0, uNow.x));
    // The air in front of it takes the blue first, and the more the lower one looks.
    vec3 seen = exp(-vec3(0.014, 0.027, 0.052) / (look.y + 0.045));
    if (r < 1.0 + edge) {
      vec2 at = vec2(0.5 + p.x * 0.4835, 0.5 - p.y * 0.4835);
      // How far the morning has gone over it: from the right, and at last as the picture of the day has it.
      vec3 n = vec3(p, sqrt(max(0.0, 1.0 - r * r)));
      float hour = mix(2.27, 1.54, smoothstep(0.0, 0.84, uNow.x)), day = dot(n, vec3(0.970 * sin(hour), -0.191 - 0.597 * cos(hour), -0.149 + 0.765 * cos(hour)));
      float light = mix(smoothstep(-0.10, 0.12, day), 1.0, smoothstep(0.55, 0.84, uNow.x));
      vec3 dark = texture(uMore, vec2(at.x, at.y * 0.5)).rgb, lit = texture(uMore, vec2(at.x, at.y * 0.5 + 0.5)).rgb;
      vec3 e = pow(mix(dark, lit * mix(vec3(1.0, 0.62, 0.45), vec3(1.0), smoothstep(-0.05, 0.25, day + smoothstep(0.55, 0.84, uNow.x))), light), vec3(2.2));
      e = -log(1.0 - min(e, vec3(0.985))) / 1.5;
      // The lamps of its towns are small and strong.
      e += (1.0 - light) * vec3(1.5, 0.95, 0.52) * smoothstep(0.30, 0.95, dark.r) * 1.6;
      c = c * mix(1.0, 0.75, before) + e * seen * 1.10 * before;
    }
    // Its own air, a thin blue line on the side of its day.
    c += vec3(0.16, 0.34, 0.80) * seen * exp(-abs(r - 1.004) * 95.0) * smoothstep(-0.5, 0.9, p.x) * mix(0.35, 0.9, uNow.x);
    c = mix(c, three(vec3(0.040, 0.032, 0.050), vec3(0.42, 0.165, 0.105), vec3(0.95, 0.60, 0.42)), wisps(look) * 0.42);
  } else {
    vec3 deep = three(vec3(0.018, 0.016, 0.028), vec3(0.105, 0.052, 0.048), vec3(0.240, 0.150, 0.125));
    c = mix(deep, sky(vec2(look.x, 0.0)), exp(look.y * 26.0));
  }
  // Where the two airs touch, close to the clouds.
  float beside = look.x - WORLD.x;
  c += vec3(2.4, 1.0, 0.36) * smoothstep(0.4, 1.0, uRise) * (0.3 + 0.7 * uNow.x) * exp(-beside * beside * 60.0 - abs(look.y) * 60.0);`,
);
