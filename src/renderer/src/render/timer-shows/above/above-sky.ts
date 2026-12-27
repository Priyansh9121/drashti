import { skyInk } from './above-shaders';

/* The sky of Above the clouds (alpha.32): before dawn, the last stars; then its low light, and the sun itself. */
export const DAY = `
const float SUN = 0.40;
/** Before dawn, just before the sun, and with it. */
vec3 three(vec3 a, vec3 b, vec3 c) { return uNow.x < 0.84 ? mix(a, b, uNow.x / 0.84) : mix(b, c, (uNow.x - 0.84) / 0.16); }
vec3 sky(vec2 d) {
  float beside = d.x - SUN, near = exp(-beside * beside * 2.2), up = max(d.y, 0.0);
  vec3 low = three(vec3(0.120, 0.062, 0.095), vec3(0.86, 0.33, 0.150), vec3(1.40, 0.82, 0.480)) * (0.34 + 0.66 * near);
  vec3 mid = three(vec3(0.034, 0.036, 0.095), vec3(0.330, 0.180, 0.235), vec3(0.52, 0.39, 0.42));
  vec3 top = three(vec3(0.0065, 0.0130, 0.047), vec3(0.030, 0.062, 0.185), vec3(0.052, 0.115, 0.310));
  vec3 c = mix(low, mid, smoothstep(0.0, 0.17, up));
  c = mix(c, top, smoothstep(0.09, 0.46, up));
  float r = length(vec2(beside, (d.y - uRise) * 1.25));
  return c + three(vec3(0.05, 0.022, 0.02), vec3(0.95, 0.36, 0.12), vec3(1.5, 0.80, 0.33)) * (0.45 * exp(-r * 5.5) + 0.55 * exp(-r * 20.0));
}
vec3 shine(vec3 lit, float high, float shade) {
  vec3 c = lit.r * three(vec3(0.0), vec3(0.20, 0.060, 0.030), vec3(2.10, 0.98, 0.36)) * high * shade;
  c += lit.g * three(vec3(0.040, 0.022, 0.040), vec3(0.66, 0.245, 0.170), vec3(0.78, 0.38, 0.22)) * (0.25 + 0.75 * high) * shade;
  c += lit.b * three(vec3(0.022, 0.036, 0.105), vec3(0.130, 0.140, 0.280), vec3(0.20, 0.215, 0.36)) * (0.45 + 0.55 * high);
  return c;
}`;

export const SKY = skyInk(
  DAY,
  `if (look.y > 0.0) {
    c += stars(look) * (1.0 - smoothstep(0.05, 0.50, uNow.x));
    // The ice clouds have the light first.
    float beside = look.x - SUN;
    c = mix(c, three(vec3(0.050, 0.045, 0.080), vec3(0.98, 0.42, 0.30), vec3(1.25, 0.86, 0.62)) * (0.55 + 0.45 * exp(-beside * beside * 2.0)), wisps(look) * 0.50);
    // The sun's disc.
    float r = length(look - vec2(SUN, uRise)) / 0.0165, edge = 1.2 / (uNow.w * 0.0165);
    c += vec3(6.0, 4.0, 2.0) * (1.0 - smoothstep(1.0 - edge, 1.0 + edge, r));
  } else {
    // Between the clouds one sees down into blue shade.
    vec3 deep = three(vec3(0.014, 0.016, 0.034), vec3(0.120, 0.070, 0.085), vec3(0.300, 0.215, 0.190));
    c = mix(deep, sky(vec2(look.x, 0.0)), exp(look.y * 26.0));
  }`,
);
