/*
 * The worlds of the journey (alpha.31), each a drawing on the graphics chip: lengths are in heights of the picture, its
 * middle at 0, up positive; light is linear and may be brighter than white, the last pass (LENS) makes a picture of it.
 * All that moves comes in as numbers (universes-journey.ts), so a moment is the same on every screen.
 */

/** What every world is told, and what they share: chance, soft noise, stars. */
const SHARED = `#version 300 es
precision highp float; precision highp int;
precision highp sampler2D;
uniform float uAspect, uGo, uAt, uSeed, uRoll, uPixel; uniform vec3 uFlung;
const float PI = 3.14159265;
uvec2 stir(uvec2 v) {
  v = v * 1664525u + 1013904223u; v.x += v.y * 1664525u; v.y += v.x * 1664525u;
  v ^= v >> 16u; v.x += v.y * 1664525u; v.y += v.x * 1664525u; return v ^ (v >> 16u);
}
vec2 chance2(vec2 p) { return vec2(stir(uvec2(ivec2(floor(p))))) / 4294967295.; }
float chance(vec2 p) { return chance2(p).x; }
float soft(vec2 p) {
  vec2 i = floor(p), f = p - i; f = f * f * (3. - 2. * f);
  return mix(mix(chance(i), chance(i + vec2(1, 0)), f.x), mix(chance(i + vec2(0, 1)), chance(i + vec2(1)), f.x), f.y);
}
float mist(vec2 p) {
  return .5 * soft(p) + .25 * soft(p * 2.03 + 7.) + .125 * soft(p * 4.01 + 19.) + .0625 * soft(p * 8.05 + 31.);
}
mat2 turn(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
vec3 lit(vec3 c) { return c * c * (c * .305 + .682) + c * .0125; }
/** Stars on a plane, \`many\` across a height; each a point a little wider than a pixel. */
vec3 stars(vec2 p, float many, float bright) {
  vec2 g = p * many, i = floor(g); vec2 a = chance2(i + uSeed * 17.), b = chance2(i + 91.);
  vec2 d = (g - i - .15 - a * .7) / many;
  float size = max(uPixel * .62, .0006) * (1. + 1.1 * pow(b.x, 8.)), m = pow(b.x, 14.) * 3.6 + .05 * b.x * b.x;
  vec3 ink = mix(vec3(.62, .78, 1.2), vec3(1.25, .92, .62), b.y * b.y);
  return ink * bright * m * exp(-dot(d, d) / (size * size));
}
vec3 sky(vec2 p) {
  vec2 w = turn(.5 + uSeed) * p;
  float band = exp(-w.y * w.y * 5.) , dust = mist(w * vec2(2.2, 4.4) + uSeed * 9.);
  vec3 c = vec3(.0016, .0030, .0085) + band * dust * dust * (vec3(.030, .052, .120) + vec3(.090, .040, .014) * smoothstep(.4, .75, mist(w * 5. + 3.)));
  return c + stars(p, 13., 1.) + stars(p + 3.7, 34., .55) + stars(p + 9.1, 80., .24 * (.4 + band));
}
`;
/** A world drawn over the whole picture. */
const whole = (own: string): string => `${SHARED}
in vec2 vAt; out vec4 oInk;
${own}
void main() { oInk = vec4(min(world(turn(uRoll) * vAt * uFlung.z + uFlung.xy), 24.), 1.); }`;

/** The whole picture, as one large triangle. */
export const WHOLE = `#version 300 es
uniform float uAspect; out vec2 vAt;
void main() {
  vec2 c = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.);
  vAt = c * vec2(uAspect, 1.) * .5; gl_Position = vec4(c, 0., 1.);
}`;

/** The sky above the clouds, from gold at the horizon to the stars. \`uAt\`: how high. */
export const SKY = whole(`
vec3 world(vec2 p) {
  float up = p.y + .16 - .10 * uAt, h = max(up, 0.);
  vec2 sun = vec2(-.60, .11 - .02 * uAt); float far = length((p - sun) * vec2(1., 1.15));
  // From gold through pale light to blue: straight from one to the other it would be mauve.
  vec3 low = mix(vec3(1.10, .60, .24), vec3(.98, .47, .15), uAt), pale = mix(vec3(.80, .74, .66), vec3(.40, .42, .46), uAt), mid = mix(vec3(.17, .36, .66), vec3(.030, .105, .30), uAt), high = mix(vec3(.030, .10, .30), vec3(.0022, .008, .032), uAt);
  float tall = mix(.95, .60, uAt); vec3 c = mix(mix(mix(low, pale, smoothstep(0., tall * .16, h)), mid, smoothstep(tall * .10, tall * .42, h)), high, smoothstep(tall * .30, tall, h));
  c = mix(c, vec3(1.02, .80, .52), exp(-far * 4.2) * .72); c += vec3(1.2, .92, .58) * exp(-far * far * 90.) * .8 + vec3(9., 6.8, 4.2) * smoothstep(.026, .021, far);
  c += (stars(p, 15., 1.) + stars(p + 5., 38., .6)) * smoothstep(.35, .95, uAt) * smoothstep(.12, .45, h);
  // Below, more cloud than anyone can count, lit from the left.
  vec2 q = vec2(p.x, 1.) / max(.05, -up + .05), g = q * vec2(.8, .55) + vec2(uSeed * 9., uGo * .16);
  float n = mist(g), m = mist(g + vec2(-.20, .12)), near = smoothstep(.0, .42, -up);
  vec3 sea = mix(vec3(.20, .25, .40), vec3(1.02, .80, .60), smoothstep(-.09, .13, n - m + .04)) * (.62 + .5 * n);
  sea = mix(vec3(.52, .55, .60), sea, smoothstep(.0, .5, uAt));
  c = mix(c, mix(mix(low, pale, .35) * .85, sea, near), smoothstep(.0, .035, -up));
  return c;
}`);

/** The Earth as it falls away: day, night with the cities' lights, clouds, and the thin air round it. */
export const EARTH_AWAY = whole(`
uniform sampler2D uDay, uMore, uGalaxy; uniform vec4 uBall; uniform vec3 uSun; uniform float uBright;
float cloud(vec2 u, float s) { return textureGrad(uMore, vec2(u.x, u.y * .5), vec2(s, 0.), vec2(0., s * .5)).r; }
vec3 world(vec2 p) {
  vec2 d = (p - uBall.xy) / uBall.z; float r2 = dot(d, d), r = sqrt(r2);
  vec2 far = p * .9 + vec2(.02, .01) * uGo * .1; vec3 c;
  if (uBright > 0.) {
    // The sky of a slide change: the galaxy all across it, and the sun just out of the picture, up to the left.
    vec2 q = turn(-.62) * (p - vec2(-.10, .06)); vec3 k = lit(texture(uGalaxy, q * vec2(.36, .62) + .5).rgb);
    float cloud = mist(q * vec2(3.4, 5.2) + uSeed * 7.), sun = length(p - vec2(-.5 * uAspect - .06, .46));
    c = k * (.04 + .34 * cloud) + vec3(.018, .046, .165) * (.19 + 1.30 * cloud * cloud) + vec3(1.3, .74, .34) * (exp(-sun * 6.) * .5 + exp(-sun * 2.) * .05)
      + vec3(.045, .075, .150) * exp(-3. * length(p - vec2(.5 * uAspect - .22, .24))) * .6 + vec3(.110, .070, .150) * exp(-3.5 * length(p - vec2(-.5 * uAspect + .14, -.40)))
      + stars(far, 13., 1.) + stars(far + 3.7, 34., .55) + stars(far + 9.1, 80., .24);
  } else c = sky(far);
  float edge = uPixel / uBall.z, rim = max(0., r - 1.), day0 = smoothstep(-.35, .45, dot(vec3(d / max(r, 1e-3), 0.), uSun));
  c += vec3(.16, .42, 1.2) * exp(-rim * 34.) * day0 * 1.15 * smoothstep(1. - edge, 1. + edge, r) + vec3(.03, .10, .32) * exp(-rim * 7.) * day0 * .7;
  if (r2 < 1.) {
    vec3 n = vec3(d, sqrt(1. - r2)); float light = dot(n, uSun);
    // The globe stands with its north a little to the left, and turns.
    vec3 g = n; g.xy = turn(-.38) * g.xy; g.yz = turn(mix(.68, -.30, smoothstep(0., 1., uAt))) * g.yz;
    vec2 u = vec2(atan(g.x, g.z) / (2. * PI) + uBall.w, .5 - asin(clamp(g.y, -1., 1.)) / PI);
    float s = edge * .25 / max(n.z, .22);
    vec3 land = lit(textureGrad(uDay, u, vec2(s, 0.), vec2(0., s * 1.4)).rgb);
    float wet = smoothstep(.012, .0, land.r - land.b * .55); land = mix(land, vec3(.0030, .0150, .0560), wet * .72); float k = cloud(u, s), shade = cloud(u + vec2(-.0035, -.002), s);
    float sun = smoothstep(-.10, .60, light) * 1.12;
    vec3 day = land * 2.1 * (1. - .55 * smoothstep(.2, .8, shade)) * sun;
    vec3 h = normalize(uSun + vec3(0., 0., 1.));
    day += wet * vec3(1.15, .82, .52) * pow(max(dot(n, h), 0.), 90.) * 1.1 * (1. - k);
    day = mix(day, vec3(.94, .97, 1.) * sun * .88 + vec3(.014, .022, .045), smoothstep(.16, .95, k) * .94);
    float dusk = smoothstep(.16, -.16, light);
    vec3 lamps = pow(textureGrad(uMore, vec2(u.x, .5 + u.y * .5), vec2(s, 0.), vec2(0., s * .5)).r, 1.35) * vec3(2.6, 1.45, .60) * (1. - .8 * k);
    vec3 warm = vec3(1.1, .42, .12) * exp(-pow(light / .13, 2.)) * (.05 + .30 * k);
    vec3 ball = day + warm + dusk * (lamps + land * vec3(.03, .05, .11) + k * vec3(.010, .016, .032));
    float thin = pow(1. - n.z, 2.6);
    ball = mix(ball, vec3(.20, .50, 1.25) * smoothstep(-.25, .5, light) * 1.05, thin * .82);
    c = mix(c, ball, smoothstep(1. + edge, 1. - edge * 2., r));
  }
  return c;
}`);

/** A tunnel of bent starlight. */
export const TUNNEL = whole(`
vec2 bend(float z) { return vec2(sin(z * .23 + uSeed * 3.) * .34 + sin(z * .11) * .30, cos(z * .19 + uSeed) * .24 + sin(z * .083 + 2.) * .20); }
/** How far its middle has bent away at a depth. */
vec2 gone(float z, vec2 here) { return (bend(uGo + min(z, 11.)) - here) * (1. - 1. / (1. + z * .5)) * .45; }
vec3 world(vec2 p) {
  vec2 here = bend(uGo); float z = .55 / max(length(p), .02);
  // Where the wall is: a few steps to the depth at which it stands behind this point.
  for (int i = 0; i < 5; i++) z = mix(z, .55 / max(length(p - gone(z, here)), .012), .72);
  vec2 q = p - gone(z, here); float a = atan(q.y, q.x) / (2. * PI), far = exp(-z * .085), w = z + uGo;
  float twist = a + .035 * sin(w * .31) + .05 * sin(w * .13 + 1.);
  // Threads drawn long by the speed, some deep blue, some lit.
  vec3 c = vec3(.0035, .010, .032) * (.5 + 1.2 * mist(vec2(cos(a * 2. * PI), sin(a * 2. * PI)) * 1.6 + vec2(w * .35, uSeed)));
  float thin = clamp(uPixel * 95. / max(length(q), .05), 0., 1.);
  for (int i = 0; i < 3; i++) {
    float n = float(i), lanes = 46. * pow(2.1, n), g = twist * lanes, id = mod(floor(g), lanes), across = abs(fract(g) - .5);
    vec2 h = chance2(vec2(id, n * 13. + uSeed)); float long_ = 1.6 + 5. * h.x, at = w / long_ + h.y * 19., cell = floor(at);
    vec2 k = chance2(vec2(id * 3.1 + n, cell)); float f = fract(at);
    float body = smoothstep(.0, .12, f) * smoothstep(1., .25, f), line = exp(-across * across * mix(70., 22., thin));
    vec3 ink = mix(vec3(.20, .48, 1.15), vec3(1.30, .60, .24), step(.70, k.y)); ink = mix(ink, vec3(1.1, 1.15, 1.25), step(.93, k.y) * .8);
    c += ink * line * body * pow(k.x, 5.) * 2.6 * far * mix(1., .55, n * .5);
  }
  // Ribs: light bent round us, each many fine hairs, uneven, some of copper.
  float rib = w / 3.4, id = floor(rib), f = fract(rib) - .5, h = chance(vec2(id, uSeed + 5.));
  float bow = .13 * sin(a * 2. * PI + h * 6.) + .04 * sin(a * 4. * PI + h * 17.); float d = (f - bow * .5) * 3.4;
  float hairs = 0.; for (int i = 0; i < 5; i++) { float o = (float(i) - 2.) * .10 * (1. + .8 * sin(a * 2. * PI * (1. + float(i)) + h * 30.)); float t = (d - o) / (.012 + uPixel * z * z * 1.3); hairs += exp(-t * t) * (.35 + .65 * soft(vec2(a * 9. + h * 40., float(i) * 3. + id))); }
  vec3 ink = h > .62 ? vec3(1.35, .66, .26) : vec3(.42, .78, 1.35);
  c += ink * (hairs * .85 + .16 * exp(-d * d * 7.)) * far * smoothstep(.25, .6, chance(vec2(id, 3.)) + .35);
  // Where it leads is only light.
  float end = length(p - gone(30., here)); c = mix(vec3(1.5, 1.08, .70) * 1.2, c, smoothstep(.02, .15, end)); c += vec3(1.25, .80, .44) * exp(-end * 6.) * .75;
  return c;
}`);

/** A great planet with its rings, and a small moon. */
export const GIANT = whole(`
uniform sampler2D uGround; uniform vec3 uSun;
const vec3 AXIS = vec3(-.30, .90, .315);
float ring(float r, float fine) {
  float n = .55 * soft(vec2(r * 26., 1.)) + .45 * mix(.5, soft(vec2(r * 95., 5.)), fine) + .30 * mix(.0, soft(vec2(r * 330., 8.)) - .5, fine * fine);
  float body = smoothstep(1.30, 1.36, r) * smoothstep(2.42, 2.38, r);
  body *= 1. - .93 * smoothstep(.018, .008, abs(r - 2.02)) - .55 * smoothstep(.010, .004, abs(r - 2.27)); body *= mix(.35, 1., smoothstep(1.52, 1.62, r));
  return clamp(body * (.32 + .95 * n), 0., .97);
}
vec3 world(vec2 p) {
  vec3 v = normalize(vec3(p, -1.15)), o = vec3(1.62 - .62 * uAt, .50 - .10 * uAt, 3.15 - .35 * uAt); o.x *= uSeed > .5 ? -1. : 1.;
  vec3 axis = normalize(vec3(AXIS.x * (uSeed > .5 ? -1. : 1.), AXIS.yz)), sun = vec3(uSun.x * (uSeed > .5 ? -1. : 1.), uSun.yz);
  vec3 c = sky(p * .8 + vec2(uAt * .10, uSeed * 3.));
  float b = dot(o, v), q = b * b - dot(o, o) + 1.; float t = q > 0. ? -b - sqrt(q) : 1e3;
  float closest = sqrt(max(dot(o, o) - b * b, 0.)), edge = uPixel * 3.2;
  vec3 side = normalize(o - v * b);
  c += vec3(.95, .62, .34) * exp(-max(closest - 1., 0.) * 26.) * smoothstep(-.2, .6, dot(side, sun)) * step(1., closest) * .42;
  float hidden = 0.;
  if (q > 0.) {
    vec3 n = o + v * t; float light = dot(n, sun);
    vec3 e = normalize(cross(axis, vec3(0., 0., 1.))), f = cross(axis, e); float lat = dot(n, axis);
    vec2 u = vec2(atan(dot(n, e), dot(n, f)) / (2. * PI) + uGo * .0016, .5 - asin(clamp(lat, -1., 1.)) / PI);
    float s = uPixel * .55 / max(.2, -dot(n, v));
    vec3 ground = lit(textureGrad(uGround, u, vec2(s, 0.), vec2(0., s)).rgb);
    // The rings' shadow lies in curved bands over it.
    float k = -dot(n, axis) / dot(sun, axis); float shade = k > 0. ? ring(length(n + sun * k), .3) : 0.;
    float day = smoothstep(-.08, .30, light) * (.25 + .85 * max(light, 0.)), face = max(-dot(n, v), 0.);
    vec3 ball = ground * day * 1.10 * (1. - .86 * shade) * mix(.55, 1., smoothstep(0., .5, face));
    ball += vec3(1.0, .55, .28) * pow(1. - face, 3.5) * smoothstep(-.1, .5, light) * .30;
    hidden = smoothstep(0., edge, 1. - closest);
    c = mix(c, ball, hidden);
  }
  float down = -dot(o, axis) / dot(v, axis);
  if (down > 0.) {
    vec3 h = o + v * down; float r = length(h);
    if (r > 1.25 && r < 2.5 && (down < t || hidden < 1.)) {
      float grain = uPixel * down / max(abs(dot(v, axis)), .04), fine = smoothstep(.012, .002, grain);
      float a = ring(r, fine);
      float sb = dot(h, sun), sq = sb * sb - dot(h, h) + 1.; float night = sb < 0. ? smoothstep(-.02, .06, sq) : 0.;
      vec3 ink = mix(vec3(.78, .55, .38), vec3(1.05, .93, .78), soft(vec2(r * 11., 3.))) * (1. - .96 * night) * (.62 + .5 * smoothstep(.3, 1., dot(v, sun)));
      float seen = down < t ? 1. : 1. - hidden;
      c = mix(c, ink * (.16 + .74 * a), a * seen);
    }
  }
  // A small moon, far from it all.
  vec2 m = p - vec2((uSeed > .5 ? .66 : -.66) - .06 * uAt * (uSeed > .5 ? -1. : 1.), .27); float mr = length(m) / .052;
  if (mr < 1.05) { vec3 n = vec3(m / .052, sqrt(max(0., 1. - mr * mr))); float l = smoothstep(-.05, .5, dot(n, sun)); c = mix(c, vec3(.62, .58, .55) * (.55 + .7 * mist(n.xy * 4. + 11.)) * l, smoothstep(1.03, .97, mr)); }
  return c;
}`);

/** Mountains and sea in mirrors that fold into themselves: ring within ring, each coming nearer. */
export const FOLDED = whole(`
uniform sampler2D uPeaks;
vec4 peak(float u, float v, float card, float s) {
  u = abs(mod(u, 2.) - 1.); vec4 c = textureGrad(uPeaks, vec2(.01 + .98 * (1. - u), (card + clamp(.988 - v * .97, .01, .99)) / 3.), vec2(s, 0.), vec2(0., s * .6));
  return vec4(lit(c.a > .001 ? c.rgb / c.a : vec3(0.)) * c.a, c.a);
}
/** One landscape: \`q.y\` up from the water's edge. Three chains of mountains, each behind the other in more light, over a sea. */
vec3 view(vec2 q, float grain, float which) {
  vec3 low = vec3(1.30, .72, .28), pale = vec3(.50, .50, .48), blue = vec3(.022, .080, .235); float h = abs(q.y);
  float water = step(q.y, 0.); if (water > 0.) q.x += (soft(vec2(q.x * 34., 7. / (.03 - q.y) + uGo * .7)) - .5) * .05 * min(1., -q.y * 7. + .08);
  float lamp = exp(-abs(q.x + .05 - .1 * which) * 1.9); vec3 c = mix(mix(low * (.34 + 1.1 * lamp), pale * vec3(1.15, 1., .80) * (.35 + .7 * lamp), smoothstep(.03, .24, h)), blue, smoothstep(.05, .36, h)); c += vec3(1.2, .78, .38) * exp(-(h * h * 30. + (q.x + .05 - .1 * which) * (q.x + .05 - .1 * which) * 6.)) * .5; float seen = 1.; vec3 sum = vec3(0.);
  c += stars(q * 1.2, 22., .9) * smoothstep(.22, .5, h);
  // Two shoulders with the light between them, and what lies far down the water.
  for (int i = 0; i < 3; i++) {
    float n = float(i), big = i == 0 ? .60 : i == 1 ? .46 : .30, at = i == 0 ? 1.02 : i == 1 ? 1.24 : .42, slide = .06 * sin(uGo * .020 + n * 1.3 + which) * (1. - n * .3);
    vec4 m = peak((q.x + slide) / (big * 2.) + at + which * (.13 - .09 * n), (h + .003) / big, mod(n + which, 3.), grain / big);
    float fog = clamp(.02 + .24 * n + .45 * exp(-h * 16.), 0., .92); vec3 air = mix(low * (.35 + .8 * lamp), pale * (.5 + .5 * lamp), .30 + .2 * n) * .8;
    vec3 rock = m.rgb * .72 + m.rgb * m.rgb * .38; rock = mix(rock, vec3(dot(rock, vec3(.3, .6, .1))) * vec3(.90, 1., 1.16), .45) * (.55 + .75 * lamp);
    sum += seen * (rock * (1. - fog) + air * fog * m.a); seen *= 1. - m.a;
  }
  c = sum + seen * c;
  if (water > 0.) {
    float d = -q.y, light = pow(soft(vec2(q.x * 50., 9. / (.03 + d) + uGo * 1.3)), 5.);
    c = c * mix(.85, .30, smoothstep(0., .45, d)) * vec3(.58, .86, 1.14) + vec3(.002, .015, .048) * smoothstep(0., .3, d) + low * light * 1.5 * lamp * lamp * exp(-d * 3.);
  }
  return c;
}
vec3 world(vec2 p) {
  // A mirror at each side, aslant, and moving: what is in it is the land again, turned.
  float shade = 1., cut = 1e3; vec2 q = p;
  for (int i = 0; i < 2; i++) {
    float side = i == 0 ? 1. : -1., a = .42 * side + .10 * sin(uGo * .021 + side) + (i == 0 ? 0. : PI);
    vec2 m = vec2(cos(a), sin(a)); float d = dot(q, m) - .66 - .05 * sin(uGo * .017 + side * 2.3);
    if (d > 0.) { q -= 2. * d * m; shade *= .74; }
    cut = min(cut, abs(d));
  }
  // And the land overhead, upside down, as if the sky were a mirror too.
  float up = .07 + .03 * sin(uGo * .019), over = step(up, q.y); vec2 v = over > 0. ? vec2(q.x, 2. * up - q.y) : q;
  vec3 c = view(vec2(v.x, v.y + .30), uPixel * 1.2, over) * shade * mix(1., .80, smoothstep(up, up + .22, q.y));
  return c * (1. - .55 * exp(-cut * 26.));
}`);

/** A drop of water with a galaxy in it. */
export const DROP = whole(`
uniform sampler2D uGalaxy; uniform float uBright;
vec3 room(vec3 d) {
  vec3 c = mix(vec3(.004, .012, .036), vec3(.018, .055, .15), smoothstep(-.8, .9, d.y));
  c += vec3(.75, 1.05, 1.5) * smoothstep(.86, .97, dot(d, normalize(vec3(-.55, .72, .42)))) * 1.5;
  return c + vec3(1.5, .72, .26) * smoothstep(.80, 1., dot(d, normalize(vec3(.72, -.55, .42)))) * .8;
}
/** What is seen through and on a ball of water at \`d\` from its middle (its edge at 1). */
vec3 water(vec2 d, float size, bool great) {
  float r2 = min(dot(d, d), .9999); vec3 n = vec3(d, sqrt(1. - r2));
  vec2 ripple = vec2(soft(d * 2.6 + vec2(uGo * .05, uSeed)), soft(d * 2.4 + 9. - uGo * .04)) - .5; n = normalize(n + vec3(ripple * .12, 0.) * n.z);
  vec3 t = refract(vec3(0., 0., -1.), n, .752), back = normalize(n + t * (-2. * dot(n, t))); vec3 c;
  if (great) {
    // The galaxy lies aslant through its middle and turns.
    vec3 m = normalize(vec3(.26, .74, .62)), e = normalize(cross(vec3(0., 0., 1.), m)), f = cross(m, e);
    float s = -dot(n, m) / min(dot(t, m), -.05); vec3 q = n + t * s; vec2 u = vec2(dot(q, e), dot(q, f));
    u = turn(uGo * .020 + uSeed) * u; float g = uPixel / size * .9;
    // In a slide change, clouds of light where the galaxy leaves it dark.
    vec2 low = d - vec2(-.62, -.52), high = d - vec2(.70, .62);
    c = vec3(.0025, .0065, .020) + uBright * (vec3(.006, .018, .058) + vec3(.050, .085, .165) * exp(-dot(low, low) * 2.6) + vec3(.060, .050, .110) * exp(-dot(high, high) * 3.)) + (stars(back.xy * 1.3 + 2., 22., .9) + stars(back.xy * 1.3, 48., .5));
    vec2 w = u * .60 + .5; if (all(greaterThan(w, vec2(0.))) && all(lessThan(w, vec2(1.)))) { vec3 k = lit(textureGrad(uGalaxy, w, vec2(g, 0.), vec2(0., g)).rgb); c += k * mix(3., 6., uBright); }
  } else c = mix(room(-back) * .9 + vec3(.004, .012, .034), lit(textureLod(uGalaxy, back.xy * .33 + .5, 3.).rgb) * 1.4, .35);
  float f = .02 + .98 * pow(1. - n.z, 5.);
  // Light that went in at the upper left gathers at the lower right.
  float pool = pow(max(dot(normalize(d + 1e-4), normalize(vec2(.62, -.78))), 0.), 3.) * smoothstep(.74, .965, sqrt(r2)) * smoothstep(1., .955, sqrt(r2));
  c += vec3(.30, .60, 1.15) * pool * .34 + vec3(1.4, .76, .30) * pow(pool, 4.) * .45;
  vec3 up = reflect(vec3(0., 0., -1.), n); c = mix(c, room(up) * 1.25, clamp(f, 0., .85));
  c += vec3(1.5, 1.9, 2.5) * pow(max(dot(up, normalize(vec3(-.62, .66, .42))), 0.), 90.) * 1.1;
  return c * mix(.35, 1., smoothstep(1., .955, sqrt(r2)) + f * .4);
}
vec3 world(vec2 p) {
  float grow = mix(.56, .84, uAt * uAt * (3. - 2. * uAt)); vec2 m = vec2(.05 * sin(uGo * .021), .02 * cos(uGo * .027) - .01); vec2 d = (p - m) / grow; float r = length(d), e = uPixel / grow;
  d *= 1. + .012 * sin(3. * atan(d.y, d.x) + uGo * .35);
  if (r < .98) return water(d, grow, true);
  vec3 c = mix(vec3(.004, .012, .036), vec3(.016, .046, .125), smoothstep(-.6, .7, p.y)) + vec3(.26, .125, .035) * exp(-length(p - vec2(.80, -.66)) * 2.6);
  // Lights far behind, out of focus.
  for (int i = 0; i < 11; i++) { vec2 h = chance2(vec2(float(i), uSeed + 1.)), k = chance2(vec2(float(i), 77.)); vec2 q = p - (h - .5) * vec2(uAspect * 1.15, 1.2) - vec2(.02 * sin(uGo * .05 + k.x * 6.), .03 * cos(uGo * .04 + k.y * 6.)); float r = .016 + .05 * k.x, d = length(q);
    c += mix(vec3(.10, .24, .55), vec3(.75, .36, .13), step(.66, k.y)) * smoothstep(r, r * .90, d) * (.10 + .10 * smoothstep(r * .6, r, d)); }
  for (int i = 0; i < 5; i++) { vec2 h = chance2(vec2(float(i) + 40., uSeed)); float a = 6.28 * (float(i) + h.x * .6) / 5. + uGo * .006, s = .022 + .055 * h.y * h.y, o = grow + s + .05 + .20 * h.x; vec2 q = (p - m - vec2(cos(a) * o * 1.18, sin(a) * o * .74)) / s; float l = length(q); if (l < 1.) c = mix(c, water(q, s, false), smoothstep(1., 1. - uPixel / s * 1.6, l)); }
  c *= 1. - .35 * exp(-max(r - 1., 0.) * 9.);
  return r < 1. ? mix(c, water(d, grow, true), smoothstep(1., 1. - e * 1.6, r)) : c;
}`);

/** Rest: the edge of the Earth over India, its cities lit, as the sun comes up. \`uAt\`: how far it has risen. */
export const REST = whole(`
uniform sampler2D uRest;
const float ALT = 1.30, PITCH = -.58294, WIDE = .62;
vec3 world(vec2 p) {
  float k = max(uAspect / 1.77778, 1.); p /= k; vec3 d = normalize(vec3(p.x * 1.125 * WIDE, p.y * 1.125 * WIDE, -1.));
  d.yz = turn(PITCH) * d.yz; vec3 eye = vec3(0., ALT, 0.); float b = dot(eye, d); vec3 near = eye - d * b; float h = length(near) - 1.;
  vec3 sun = normalize(vec3(.30, -.6500 + .0235 * uAt, -.72)); float to = dot(d, sun), side = exp(-abs(p.x - .37) * 1.9), dawn = mix(.42, 1., uAt);
  vec3 c = (stars(p + 2., 15., 1.) + stars(p, 36., .6) + stars(p + 7., 85., .25)) * smoothstep(.02, .16, h) + vec3(.0012, .0026, .008);
  // The air: thin gold at the ground, ice above it, and a deep blue far out.
  float up = max(h, 0.);
  vec3 air = vec3(1.7, .84, .28) * exp(-up * 170.) * (.12 + 1.9 * side) + mix(vec3(.30, .52, .95), vec3(1.15, .95, .70), side) * exp(-pow((up - .010) / .009, 2.)) * (.12 + .7 * side)
    + mix(vec3(.05, .24, .92), vec3(.22, .42, .80), side) * exp(-up * 34.) * (.30 + .8 * side) + vec3(.012, .062, .25) * exp(-up * 9.) * (.25 + .6 * side);
  c += air * dawn; c = mix(c, vec3(.62, .44, .25), exp(-acos(clamp(to, -1., 1.)) * 8.) * .42 * dawn);
  vec2 u = vec2(1. - abs(mod(p.x / 1.77778 + .5, 2.) - 1.), (.5 - p.y - .6) / .4);
  vec3 ground = lit(texture(uRest, clamp(u, .001, .999)).rgb) * 2.2; float in_ = -h;
  ground += vec3(.05, .15, .42) * exp(-in_ * 26.) * (.35 + .8 * side) * dawn + vec3(1.3, .52, .15) * exp(-in_ * 60.) * side * side * dawn * 1.1;
  c = mix(ground, c, smoothstep(-.0010, .0010, h));
  // The sun itself, half over the edge.
  float disc = acos(clamp(to, -1., 1.)); c += (vec3(14., 9.4, 4.8) * smoothstep(.022, .017, disc) * smoothstep(-.0004, .0016, h) + vec3(2.0, 1.30, .62) * exp(-disc * 19.)) * dawn * smoothstep(-.02, .0, h);
  return c;
}`);

/** The land rolled up all round, as a net bent into a tube; its heights are lifted here. */
export const ROLLED_NET = `#version 300 es
precision highp float; precision highp sampler2D;
layout(location = 0) in vec2 aNet;
uniform sampler2D uUnder; uniform float uAspect, uGo, uRoll, uSeed; uniform vec2 uNet; uniform vec3 uFlung;
out vec2 vLand; out vec3 vHere;
void main() {
  float cell = uNet.y, ahead = (aNet.y - 3.) * cell - mod(uGo * .115, cell), z = ahead + uGo * .115, a = aNet.x * 6.2831853;
  // Each length of the picture lies turned a little on from the one before: nothing is seen to come again.
  vLand = vec2(aNet.x + z * .083 + uSeed * .37, z / 3.14159);
  float high = textureLod(uUnder, vec2(vLand.x, (clamp(fract(vLand.y), .002, .998)) / 3.), clamp(ahead * .7, 0., 4.)).r;
  float r = 1. - high * .30; vHere = vec3(sin(a) * r, -cos(a) * r, ahead);
  vec3 e = vHere - vec3(0., -.24, 0.); float c = cos(uRoll), s = sin(uRoll); e.xy = mat2(c, s, -s, c) * e.xy;
  float focal = .66; e.xy = (e.xy * focal - uFlung.xy * e.z) / uFlung.z; gl_Position = vec4(e.xy * 2. / vec2(uAspect, 1.), (e.z * 1.004 - .06), e.z);
}`;
export const ROLLED_LAND = `${SHARED}
uniform sampler2D uLand, uUnder; in vec2 vLand; in vec3 vHere; out vec4 oInk;
void main() {
  vec2 u = vLand; vec3 land = lit(texture(uLand, u).rgb); vec2 v = vec2(u.x, clamp(fract(u.y), .002, .998)), dx = dFdx(u) * vec2(1., 1. / 3.), dy = dFdy(u) * vec2(1., 1. / 3.);
  float lamps = textureGrad(uUnder, vec2(v.x, (v.y + 1.) / 3.), dx, dy).r, sea = textureGrad(uUnder, vec2(v.x, (v.y + 2.) / 3.), dx, dy).r;
  float z = vHere.z, a = atan(vHere.x, -vHere.y), day = smoothstep(-.55, .75, cos(a - .95 + .10 * sin(uGo * .02)));
  // The sea's own blue, and fields a little less yellow than the sun makes them.
  land = mix(land, vec3(dot(land, vec3(.3, .6, .1))) * vec3(.95, 1., .92), .16); land = mix(land, vec3(.010, .060, .16), sea * .8);
  // Forests and rivers are the darkest of it, by day and in the evening: they alone get more light.
  land *= 1. + 1.5 * exp(-dot(land, vec3(.3, .6, .1)) * 14.);
  vec3 c = land * mix(vec3(.075, .125, .260), vec3(2.05, 1.76, 1.36), day);
  // Water takes the light from the far end; lamps where evening is.
  float glint = soft(vec2(u.x * 900., u.y * 420. + uGo * .4)); c += sea * mix(vec3(.05, .10, .22), vec3(1.25, .80, .42), .35 + .65 * day) * (.02 + .5 * pow(glint, 5.)) * smoothstep(.6, 3.6, z);
  c += vec3(2.9, 1.50, .58) * lamps * lamps * (1. - .94 * day) * 1.1;
  vec3 air = mix(mix(vec3(.045, .11, .29), vec3(.86, .74, .58), smoothstep(.1, .8, day)), vec3(1.35, 1.05, .70), smoothstep(2.2, 6., z));
  c = mix(c, air, max(1. - exp(-pow(z * .225, 1.7)), smoothstep(4.5, 8., z)));
  oInk = vec4(c, 1.);
}`;

/** Clouds as cards that always face us, the farthest first: a sea of them to rise from, or a ring of them within the land. */
export const CLOUD_CARDS = `#version 300 es
precision highp float; precision highp int;
uniform float uAspect, uGo, uAt, uRoll, uSeed, uFirst, uMany, uGap; uniform int uRing; uniform vec3 uFlung;
out vec2 vCard; flat out float vCell; out float vSeen, vFar, vDay;
uvec2 stir(uvec2 v) { v = v * 1664525u + 1013904223u; v.x += v.y * 1664525u; v.y += v.x * 1664525u; v ^= v >> 16u; v.x += v.y * 1664525u; v.y += v.x * 1664525u; return v ^ (v >> 16u); }
vec2 chance2(float a, float b) { return vec2(stir(uvec2(uint(int(a)), uint(int(b))))) / 4294967295.; }
void main() {
  float id = uFirst + uMany - 1. - float(gl_InstanceID); vec2 h = chance2(id, 1. + uSeed * 9.), k = chance2(id, 2.), m = chance2(id, 3.);
  vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1); float side = k.x < .5 ? -1. : 1.; vec3 at; float size; vDay = 1.;
  if (uRing == 1) {
    float ahead = id * uGap - uGo * .115, a = h.x * 6.2831853; at = vec3(sin(a), -cos(a), 0.) * (.52 + .16 * h.y) + vec3(0., .24, 0.); at.z = ahead; size = .30 + .26 * m.x;
    vDay = smoothstep(-.55, .75, cos(a - .95)); vSeen = smoothstep(.12, .75, ahead) * .62 * smoothstep(uMany * uGap, uMany * uGap * .6, ahead);
  } else {
    // They leave the middle free, and sink as we rise.
    float ahead = id * uGap - uGo * .30, x = side * (.16 + 2.3 * pow(h.x, 1.2)); at = vec3(x, (h.y - .5) * mix(1.7, .9, smoothstep(0., .4, uAt)) + .05 - 1.0 * uAt - .16 * uAt * ahead * .2, ahead); size = 1.25 + 1.15 * m.x;
    vSeen = smoothstep(.10, .85, ahead) * smoothstep(uMany * uGap, uMany * uGap * .75, ahead); vDay = 1.;
  }
  vFar = at.z; float cell = floor(m.y * 5.999); vCell = cell; vCard = q;
  vec2 c = (q - vec2(.5, .45)) * vec2(size, size * .625); vec2 e = at.xy + c; float co = cos(uRoll), s = sin(uRoll); e = mat2(co, s, -s, co) * e;
  gl_Position = vec4((e * (uRing == 1 ? .66 : .85) - uFlung.xy * at.z) / uFlung.z * 2. / vec2(uAspect, 1.), at.z * .999, at.z);
}`;
export const CLOUD_INK = `${SHARED}
uniform sampler2D uCards; uniform int uRing; in vec2 vCard; flat in float vCell; in float vSeen, vFar, vDay; out vec4 oInk;
void main() {
  vec2 cell = vec2(mod(vCell, 2.), floor(vCell * .5)), u = (cell + clamp(vec2(vCard.x, 1. - vCard.y), .004, .996)) / vec2(2., 3.);
  vec4 c = texture(uCards, u); if (c.a < .004) discard; vec3 ink = lit(c.rgb / c.a) * mix(.72, .95, uAt);
  if (uRing == 1) ink *= mix(vec3(.13, .19, .36), vec3(1.05, .98, .92), vDay);
  vec3 air = uRing == 1 ? mix(vec3(.06, .13, .32), vec3(.92, .80, .64), vDay) : mix(vec3(.92, .74, .56), vec3(.62, .50, .40), uAt);
  ink = mix(ink, air, 1. - exp(-vFar * (uRing == 1 ? .28 : .16)));
  oInk = vec4(ink, 1.) * c.a * vSeen;
}`;

/** A slide that is pulled away like a sheet: its corners lag, its middle goes first. */
export const SHEET_NET = `#version 300 es
precision highp float; layout(location = 0) in vec2 aNet;
uniform float uAspect, uAway; uniform vec4 uPose; out vec2 vAt; out float vLight;
void main() {
  vec2 q = (aNet - .5) * vec2(uAspect, 1.); vAt = vec2(aNet.x, aNet.y); float r = length(q);
  float pull = uAway, lag = r * r * 1.1 * pull * (1. - .35 * pull), wave = .055 * pull * sin(q.x * 5.2 + q.y * 3.1 + pull * 9.);
  vec3 e = vec3(q, -lag * .9 + wave); vLight = 1. + 2.6 * .055 * pull * cos(q.x * 5.2 + q.y * 3.1 + pull * 9.) * 1.6;
  float a = uPose.w, b = pull * .5 * sin(a + 1.), c = pull * .5 * cos(a); e.xz = vec2(e.x * cos(b) + e.z * sin(b), -e.x * sin(b) + e.z * cos(b)); e.yz = vec2(e.y * cos(c) - e.z * sin(c), e.y * sin(c) + e.z * cos(c));
  float far = 1. + uPose.z; e.xy += uPose.xy * far; float z = far - e.z * .55;
  gl_Position = vec4(e.xy * 2. / vec2(uAspect, 1.), z - .2, z);
}`;
export const SHEET_INK = `#version 300 es
precision highp float; uniform sampler2D uSlide; uniform float uShow; in vec2 vAt; in float vLight; out vec4 oInk;
vec3 lit(vec3 c) { return c * c * (c * .305 + .682) + c * .0125; }
/** The light that the last pass (its film) makes this colour of again: a slide keeps its colours as it goes and comes. */
vec3 unfilm(vec3 y) { y = min(y, .96); vec3 a = 2.51 - 2.43 * y, b = .59 * y - .03; return (b + sqrt(b * b + .56 * a * y)) / (2. * a) / .92; }
void main() { vec4 c = texture(uSlide, vAt); oInk = vec4(unfilm(lit(c.rgb)) * clamp(vLight, .5, 1.45) * c.a, c.a) * uShow; }`;

/**
 * The last pass: the world before and the world after, with the skin of light between them that gives, stretches and
 * lets go; the glass the time stands in; and the lens: bloom, a dark rim, a grain.
 */
export const LENS = `#version 300 es
precision highp float; precision highp sampler2D;
uniform sampler2D uFrom, uTo; uniform float uAspect, uPixel, uGrain, uDim, uCalm, uBright; uniform vec2 uBase;
/** \`uThrow\`: how far the skin is pressed, how far it has opened, how bright it is. */
uniform vec3 uThrow; uniform vec2 uPush; uniform vec4 uDrag; uniform int uTaps;
/** \`uGlass\`: its half width without the round ends, their radius (0: no glass), its middle's height. */
uniform vec3 uGlass; uniform float uShare, uHere; uniform vec3 uRimInk;
in vec2 vAt; out vec4 oInk;
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float soft(vec2 p) { vec2 i = floor(p), f = p - i; f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y); }
vec2 seat(vec2 p) { vec2 u = p / vec2(uAspect, 1.) + .5; u = abs(mod(u + 1., 2.) - 1.); return u; }
vec3 blur(sampler2D t, vec2 p, float l) {
  l = max(l, 0.); vec2 u = seat(p), s = exp2(l) * .5 / vec2(textureSize(t, 0));
  return .25 * (textureLod(t, u + s * vec2(.7, .3), l).rgb + textureLod(t, u + s * vec2(-.3, .7), l).rgb + textureLod(t, u + s * vec2(-.7, -.3), l).rgb + textureLod(t, u + s * vec2(.3, -.7), l).rgb);
}
/** How far from the skin's edge, and the way out from where it is touched. */
float gOut, gTorn; vec2 gWay;
void touch(vec2 p) {
  vec2 w = p - uPush * .16; float r = length(w); gWay = w / max(r, 1e-3); float a = atan(w.y, w.x);
  float torn = 1. + .13 * sin(a * 3. + uPush.x * 9.) + .07 * sin(a * 7. - uPush.y * 11.) + .10 * (soft(gWay * 3. + uThrow.y + 9.) - .5);
  gTorn = r * torn; gOut = gTorn - uThrow.y;
}
/** Where the world before is seen at \`p\`: drawn towards us where the skin is pressed, thrown off once it has gone. */
vec2 before(vec2 p) { vec2 w = p - uPush * .16; float r2 = dot(w, w); p -= w * uThrow.x * .62 * exp(-r2 * 2.6); return p - gWay * .30 * uThrow.y * exp(-max(gOut, 0.) * 3.2); }
vec2 after_(vec2 p) { return p - (p - uPush * .16) * .55 * exp(-max(-gOut, 0.) * 4.5) * step(.001, uThrow.y); }
/** Where each world is seen at a point, and how much of the second: worked out once, for the picture and for its glow. */
vec2 gOld, gNew; float gOver;
void find(vec2 p) {
  gOld = p; gOver = 0.; if (uThrow.x == 0. && uThrow.y == 0.) return;
  touch(p); gOver = uThrow.y <= 0. ? 0. : smoothstep(uPixel * 1.5, -uPixel * 1.5, gOut); gOld = before(p); gNew = after_(p);
}
vec3 soften(float l) { return gOver <= 0. ? blur(uFrom, gOld, l + uBase.x) : gOver >= 1. ? blur(uTo, gNew, l + uBase.y) : mix(blur(uFrom, gOld, l + uBase.x), blur(uTo, gNew, l + uBase.y), gOver); }
/** One world as it flies: a few looks along its way, each pixel's a little off its neighbour's. */
vec3 along(sampler2D t, vec2 p, vec2 way, float l, float off) {
  if (uTaps < 2) return textureLod(t, seat(p), l).rgb;
  vec3 c = vec3(0.); for (int i = 0; i < uTaps; i++) c += textureLod(t, seat(p + way * ((float(i) + off) / float(uTaps) - .5)), l).rgb; return c / float(uTaps);
}
vec3 sharp(vec2 p) {
  float off = uTaps < 2 ? .5 : hash(gl_FragCoord.xy); vec3 c = vec3(0.);
  if (gOver < 1.) c = along(uFrom, gOld, uDrag.xy + (p - uPush * .16) * uThrow.x * .035, uBase.x, off);
  if (gOver > 0.) c = mix(c, along(uTo, gNew, uDrag.zw, uBase.y, off), gOver);
  return c;
}
/** The skin itself: silk threads that run to where it is touched, hairs of light along its edge. */
vec3 skin(vec2 p) { float quiet = min(uCalm, 1.);
  vec2 w = p - uPush * .16; float r = length(w), a = atan(w.y, w.x); vec3 ice = vec3(.55, .85, 1.35), gold = vec3(1.45, .86, .40);
  vec3 ink = mix(ice, gold, smoothstep(-.6, .8, dot(gWay, normalize(uPush + 1e-4))));
  float threads = pow(soft(gWay * 22. + r + 40.), 3.) + .6 * pow(soft(gWay * 61. + r * 2. + 90.), 4.);
  threads *= .35 + .9 * soft(gWay * 2.6 + r * 1.7 + 20.);
  vec3 c = ink * threads * uThrow.x * (1. - .80 * quiet) * (.50 * exp(-r * 2.) + .14 * exp(-r * .8)) * smoothstep(.02, .22, r);
  c += ink * .07 * uThrow.x * (1. - .9 * quiet) * pow(.5 + .5 * sin(gTorn * 34. - uThrow.x * 9.), 6.) * exp(-r * 1.8);
  if (uThrow.y > 0.) {
    float d = abs(gOut), fibre = .35 + .65 * soft(gWay * 24. + uThrow.y * 2. + 60.);
    float edge = exp(-d * d / (uPixel * uPixel * 5.)) * 1.5 + (.55 * exp(-d * 60.) + .16 * exp(-d * 13.)) * (1. - clamp(uCalm - 1., 0., 1.));
    float hairs = 0.; for (int i = 1; i < 4; i++) { float o = .030 * float(i) * (1. + .6 * sin(a * (2. + float(i)) + uThrow.y * 4. + float(i))); float t = (gOut - o) / (uPixel * 1.6 + .0012); hairs += exp(-t * t) * soft(gWay * 12. + float(i) * 37.); }
    c += ink * (edge * fibre + hairs * .55) * uThrow.z * (1. - .4 * quiet) * (1. - .3 * clamp(uCalm - 1., 0., 1.));
  }
  return c;
}
vec3 film(vec3 x) { return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.); }
void main() {
  vec2 p = vAt; find(p); vec3 c = sharp(p) + (soften(1.3) * .55 + soften(3.2) * .45) * .16;
  // An eye that is thrown about closes a little: what is bright over a whole part of the picture is held back there, so
  // that no part of it flashes as the worlds go by.
  if (uCalm > 0.) {
    // Held more than whole (a Big moment, a world every half second), the dark is lifted too: all are about as bright.
    float lift = 1. + (1.2 + 7.5 * uBright) * max(uCalm - 1., 0.), much = lift * uCalm * dot(soften(7.4), vec3(.3, .6, .1)); c *= lift / (1. + mix(6.5, 4.4, uBright) * much);
    // Light held back is deeper in colour, not greyer.
    c = max(mix(vec3(dot(c, vec3(.3, .6, .1))), c, 1. + .45 * min(much * 2.5, 1.)), 0.);
  }
  if (uThrow.x + uThrow.y > 0.) {
    // A sheet that bulges towards us: bright on the side to the light, shaded on the other, with folds that run to its middle.
    float quiet = min(uCalm, 1.);
    vec2 w = p - uPush * .16; float r = length(w), rise = uThrow.x * exp(-r * r * 5.) * r * 5.; vec2 n = -w / max(r, 1e-3) * rise + (soft(w / max(r, 1e-3) * 15. + 70.) - .5) * uThrow.x * vec2(-w.y, w.x) * 2.2 * exp(-r * 1.6);
    float side = dot(n, normalize(vec2(-.6, .8))); c *= clamp(1. - side * .55, .45, 1.5 - .3 * quiet); c += vec3(.75, .95, 1.25) * pow(clamp(-side * .8, 0., 1.), 3.) * .30 * uThrow.x * (1. - .6 * quiet);
    c += skin(p);
  }
  float rim = length(p / vec2(max(uAspect, 1.), 1.)); c *= 1. - mix(.62, .30, uBright) * smoothstep(.30, .82, rim);
  if (uGlass.y > 0.) {
    vec2 q = p - vec2(0., uGlass.z), b = vec2(uGlass.x, 0.), e = abs(q) - b; float d = length(max(e, 0.)) + min(max(e.x, e.y), 0.) - uGlass.y;
    vec2 n = normalize(max(e, 0.) * sign(q) + 1e-5); if (max(e.x, e.y) < 0.) n = vec2(0.);
    c *= 1. - .55 * uHere * exp(-max(d, 0.) * 11.);
    float in_ = smoothstep(uPixel, -uPixel, d) * uHere, deep = clamp(-d / uGlass.y, 0., 1.), curve = pow(1. - min(deep * 3.4, 1.), 2.);
    // Dark glass: the world bent small at its edge, quiet in its middle.
    vec3 g = vec3(0.); if (in_ > 0.) { find(p - n * uGlass.y * (.62 * curve) - q * .22); g = soften(4.6); } float bright = dot(g, vec3(.3, .6, .1)); g = g / (1. + bright * 1.6);
    g = g * mix(.050, .34, curve) + vec3(.0035, .0055, .012);
    float upper = dot(n, normalize(vec2(-.5, .86))), lower = -upper;
    float line = exp(-pow((d + uPixel * 1.6) / (uPixel * 1.5), 2.)), wide = exp(-pow((d + .010) / .0075, 2.));
    g += vec3(.75, .92, 1.2) * (line * .85 + wide * .16) * smoothstep(.05, .95, upper) + vec3(1.2, .70, .34) * (line * .55 + wide * .12) * smoothstep(.2, 1., lower);
    g += vec3(.35, .50, .75) * line * .16;
    // The time that is left, as a thread of light round it from the top.
    float ang = atan(q.x / (b.x + uGlass.y), q.y / (b.y + uGlass.y)) / 6.2831853; ang = ang < 0. ? ang + 1. : ang; float back = -d - .024;
    float thread = exp(-pow(back / (.0016 + uPixel * .8), 2.)); g += thread * mix(vec3(.05, .07, .11), uRimInk * 1.15, smoothstep(.0015, -.0015, ang - uShare));
    c = mix(c, g, in_);
  }
  c = film(c * .92 * uDim); c = mix(c * 12.92, 1.055 * pow(max(c, 1e-5), vec3(1. / 2.4)) - .055, step(.0031308, c));
  c += (hash(gl_FragCoord.xy + uGrain * 61.) - .5) * .016;
  oInk = vec4(c, 1.);
}`;
