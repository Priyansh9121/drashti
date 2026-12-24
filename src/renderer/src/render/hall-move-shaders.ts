import type { HallMove } from '../../../shared/hall-moves';

/*
 * What draws the changes of "Water, glass and light" (hall-moves.ts): one program each, on the two slides as they
 * stand. Colours are the canvas's own display values, premultiplied, as every native slide picture here is; light falls
 * only on what a slide has, so a slide with no ground of its own stays clear and a key and its fill agree. Places are in
 * slide heights from the top left. uView: the slide's width in heights, one pixel. uMove: how far the next slide has
 * come, the change's own clock (0 at the press, 1 when the words can be read, 2 at its end), how strong its glass, water
 * or cloth still is, and its share of the whole change. No clock and no chance of their own: every screen draws the same.
 */
const HEAD = `#version 300 es
precision highp float;
uniform sampler2D uOld, uNext, uChance;
uniform vec2 uView;
uniform vec4 uMove;
in vec2 vAt;
out vec4 color;
const vec3 SEEN = vec3(.2126, .7152, .0722);
vec4 old(vec2 at, float soft) { return textureLod(uOld, at / vec2(uView.x, 1.), soft); }
vec4 next(vec2 at, float soft) { return textureLod(uNext, at / vec2(uView.x, 1.), soft); }
float rough(vec2 at) {
  vec2 i = floor(at), f = fract(at);
  return textureLod(uChance, (i + f * f * f * (f * (f * 6. - 15.) + 10.) + .5) / 256., 0.).r;
}
float cloud(vec2 at) {
  return rough(at) * .5 + rough(at * 2.03 + 17.3) * .27 + rough(at * 4.1 + 41.7) * .15 + rough(at * 8.3 + 89.1) * .08;
}
/** White light, or shade, on what the slide has there. A light slide is shaded less: a shadow that passes is no flash. */
vec4 lit(vec4 c, float light) { return vec4(c.rgb + (light > 0. ? c.a - c.rgb : c.rgb * (1. - .68 * dot(c.rgb, SEEN))) * light, c.a); }
`;

export const HALL_MOVE_VERTEX = `#version 300 es
out vec2 vAt;
uniform vec2 uView;
void main() {
  vec2 at = vec2(gl_VertexID == 1 ? 2. : 0., gl_VertexID == 2 ? 2. : 0.);
  vAt = at * vec2(uView.x, 1.);
  gl_Position = vec4(at.x * 2. - 1., 1. - at.y * 2., 0., 1.);
}`;

export const HALL_MOVE_SHADERS: Readonly<Record<HallMove, string>> = {
  /** The next slide rises like clear water: a soft wave with a glassy lip, the picture bent in it. */
  liquid: `${HEAD}
float sway(float x) {
  float t = uMove.y * 3.;
  return .046 * sin(x * 2.3 + t) + .020 * sin(x * 5.1 - t * 1.6 + 1.2) + .008 * sin(x * 9.7 + t * 2.3 + 4.) - .14 * (x / uView.x - .5);
}
void main() {
  float here = sway(vAt.x), px = uView.y;
  vec2 into = vec2((sway(vAt.x + .004) - here) / .004, 1.);
  float d = (uMove.x - 1. + vAt.y + here) / length(into);
  into = normalize(into);
  // The lip: a rounded edge, as thick as a finger; behind it the ripples it leaves.
  float t = clamp(d / .085, 0., 1.), edge = 1. - t, past = max(d - .06, 0.);
  float ripple = sin(past * 46. - uMove.y * 7.) * exp(-past * 9.) * smoothstep(0., .03, past) * uMove.z;
  vec4 b = next(vAt + into * (edge * edge * .085 + ripple * .0065), edge * 1.2);
  vec4 through = old(vAt - into * edge * edge * .055, edge * 1.5);
  b = mix(through, b, .30 + .70 * smoothstep(0., .62, t));
  float lamp = max(dot(-into, normalize(vec2(-.42, -.90))), 0.);
  b = lit(b, -.22 * exp(-pow((t - .42) / .17, 2.)) * uMove.z);
  b = lit(b, (.80 * lamp * lamp * exp(-pow((t - .15) / .065, 2.)) + .16 * exp(-pow((t - .72) / .16, 2.))) * uMove.z);
  // Light gathered under the water, dancing just behind the lip.
  vec2 at = vAt * 8.;
  for (float i = 0.; i < 3.; i++) at += .62 * vec2(sin(at.y * 1.3 + uMove.y * 2.6 + i * 2.1), cos(at.x * 1.2 - uMove.y * 2.1 + i * 1.7));
  float net = 1. - abs(sin(at.x) * cos(at.y));
  b = lit(b, (.30 * net * net * net * smoothstep(.05, .14, d) + .10 * ripple) * exp(-max(d, 0.) * 7.) * uMove.z);
  vec4 a = lit(old(vAt, 0.), -.30 * exp(min(d, 0.) * 24.) * uMove.z);
  color = mix(a, b, smoothstep(-px, px, d));
}`,

  /** Upright reeded glass comes over the old slide; each flute draws it aside and the next one in, and clears. */
  'fluted-glass': `${HEAD}
void main() {
  float flutes = max(8., floor(uView.x * 13.)), wide = uView.x / flutes, i = floor(vAt.x / wide);
  float c = (vAt.x / wide - i) * 2. - 1.;
  float turn = clamp(uMove.x * 1.9 - .62 * (i + .5) / flutes, 0., 1.);
  float glass = smoothstep(0., .30, turn) * (1. - smoothstep(.66, .97, turn));
  float gone = smoothstep(.14, .88, turn);
  float bend = -glass * wide * .62 * c * (.55 + .45 * c * c);
  float soft = glass * 2.2;
  vec4 a = old(vec2(vAt.x - bend + gone * wide * 1.6, vAt.y), soft);
  vec4 b = next(vec2(vAt.x - bend - (1. - gone) * wide * 1.6, vAt.y), soft);
  float edge = gone * 2.9 - 1.45;
  color = mix(b, a, smoothstep(edge - .45, edge + .45, c));
  // The light on each flute stays a while after its glass has let the slide go.
  float shine = max(glass, .30 * uMove.z * smoothstep(.5, .9, turn));
  float rim = smoothstep(.66, 1., abs(c)), line = exp(-pow((c + .52) * 8., 2.)), glow = exp(-pow((c - .36) * 3., 2.));
  color = lit(color, -.30 * rim * shine);
  color = lit(color, shine * (.34 * line + .09 * glow));
}`,

  /** The next slide grows through ink let into water: its own colours first, in curling clouds, then itself. */
  'ink-in-water': `${HEAD}
void main() {
  vec2 mid = vec2(uView.x * .5, .48), c = vAt - mid;
  float t = uMove.y;
  vec2 curl = vec2(cloud(vAt * 2.1 + vec2(3.1, t * .35)), cloud(vAt * 2.1 + vec2(37.7, 11.3 - t * .35))) - .5;
  vec2 fine = vec2(cloud(vAt * 5.3 + curl * 2.6 + 61.), cloud(vAt * 5.3 - curl * 2.6 + 97.)) - .5;
  vec2 at = c + curl * .62 + fine * .20;
  float wideness = uView.x / 1.778;
  float a1 = length(at * vec2(.82 / wideness, 1.));
  float a2 = length((at - vec2(-.52 * wideness, .20)) * vec2(1., 1.1)) + .20;
  float a3 = length((at - vec2(.55 * wideness, -.18)) * vec2(1., 1.1)) + .24;
  float come = min(a1, min(a2, a3));
  float thread = abs(rough(vAt * 9. + curl * 7. + fine * 5.) - .5) * 2.;
  come += .055 * thread;
  float d = uMove.x - come;
  float ink = smoothstep(-.05, .16, d) * .82 + .10 * smoothstep(-.20, .0, d);
  float clear = smoothstep(.06, .36, d);
  vec2 drift = (curl * .10 + fine * .07) * uMove.z * (1. - clear);
  vec4 b = next(vAt + drift, (1. - clear) * 4.2);
  vec4 dye = next(vAt + drift * 2., 6.);
  float deep = dot(dye.rgb, SEEN);
  dye.rgb *= mix(.68, .92, deep);
  vec4 a = old(vAt - drift * .6, 0.);
  // Where a slide has no ground, its words thin away there instead of standing black in the ink (a key and a fill).
  vec4 dyed = vec4(min(a.rgb * dye.a, dye.rgb * a.a + .12 * a.rgb * dye.a), a.a * dye.a)
    + a * (1. - dye.a) * .12 + dye * (1. - a.a);
  a = mix(mix(a, dyed, ink), dye, ink * ink * .7);
  color = mix(a, b, clear);
}`,

  /** A great clear lens goes slowly across; the next slide stands behind it. */
  lens: `${HEAD}
void main() {
  const float r = .47;
  vec2 mid = vec2(uMove.x, .5), c = vAt - mid;
  float far = length(c), k = far / r;
  vec2 way = far > 1e-5 ? c / far : vec2(0.);
  float inside = 1. - smoothstep(1. - uView.y * 1.5 / r, 1. + uView.y * .5 / r, k);
  float rim = smoothstep(.66, 1., k);
  float bend = (rim * rim * .15 + k * k * .024) * inside;
  // The two slides meet on a curve just within the lens's leading edge, where its glass bends most.
  float lead = mid.x - .10 + .43 * sqrt(max(0., 1. - c.y * c.y * 4.));
  vec4 both = vec4(0.);
  for (int i = 0; i < 3; i++) {
    vec2 at = vAt - way * bend * (.988 + .012 * float(i));
    vec4 seen = mix(old(at, rim * 1.4), next(at, rim * 1.4), 1. - smoothstep(-.05, .05, at.x - lead));
    both[i] = seen[i];
    both.a += seen.a / 3.;
  }
  float up = dot(way, normalize(vec2(-.55, -.84)));
  both = lit(both, -.32 * smoothstep(.84, .95, k) * (1. - .7 * abs(up)) * inside);
  float arc = smoothstep(.930, .958, k) * (1. - smoothstep(.968, .990, k));
  both = lit(both, arc * (.92 * pow(max(up, 0.), 2.) + .55 * pow(max(-up, 0.), 4.) + .14));
  both = lit(both, .18 * exp(-pow((k - .78) * 9., 2.)) * max(up, 0.) + .05 * (1. - k * k));
  float shade = 1. - smoothstep(.90, 1.36, length(c - vec2(.014, .036)) / r);
  vec4 bare = mix(old(vAt, 0.), next(vAt, 0.), 1. - smoothstep(-.05, .05, vAt.x - lead));
  color = mix(lit(bare, -.34 * shade), both, inside);
}`,

  /** One fold of light silk is drawn across, and the next slide is there where it has passed. */
  'silk-curtain': `${HEAD}
void main() {
  float lean = .20 * (vAt.y - .5) + .034 * sin(vAt.y * 4.1 + uMove.y * 2.2) + .012 * sin(vAt.y * 11. - uMove.y * 3.);
  float s = (uMove.x - vAt.x - lean) / .80, px = uView.y / .80;
  float cloth = smoothstep(0., px * 2., s) * (1. - smoothstep(.52, .95, s));
  float w = s * 16. + 1.5 * sin(vAt.y * 2.3 + uMove.y * 1.7) + .6 * sin(vAt.y * 5.1 + s * 5.);
  float w2 = w * 2.1 + 1.3 + vAt.y * 1.9, w3 = w * 4.7 + vAt.y * 3.7;
  float fold = .66 * sin(w) + .24 * sin(w2) + .10 * sin(w3);
  float slope = .66 * cos(w) + .50 * cos(w2) + .47 * cos(w3);
  vec3 n = normalize(vec3(slope * .62, -.10, 1.));
  float light = max(dot(n, normalize(vec3(-.50, -.42, .76))), 0.);
  float sheen = pow(max(dot(n, normalize(vec3(-.30, -.24, 1.))), 0.), 22.);
  float clear = smoothstep(.20, .50, s);
  vec2 at = vAt + vec2(slope * .008, 0.) * cloth;
  vec4 under = mix(old(at, cloth * 3.), next(at, cloth * 3. * (1. - smoothstep(.35, .80, s))), clear);
  under = lit(under, -.34 * exp(min(s, 0.) * 10.) * step(s, 0.));
  // The cloth is as light as the slides let it be: it passes over a dark hall without a flash.
  vec3 ground = mix(old(vec2(uView.x, 1.) * .5, 9.).rgb, next(vec2(uView.x, 1.) * .5, 9.).rgb, clear);
  float room = smoothstep(.04, .55, dot(ground, SEEN));
  vec3 silk = mix(vec3(.74, .69, .63), vec3(1., .972, .925), room);
  vec3 dress = silk * mix(vec3(.66, .60, .56), vec3(1.05), smoothstep(.22, .95, light)) + silk * sheen * .22;
  dress = mix(dress, dress * (.45 + .75 * under.rgb), .30);
  float hem = exp(-pow((s - .012) / .007, 2.));
  dress += hem * .16;
  float solid = cloth * (.26 + .66 * (1. - smoothstep(.16, .74, s)) + .10 * fold);
  color = mix(under, vec4(min(dress, vec3(1.)), 1.) * under.a, clamp(solid, 0., 1.));
}`,

  /** First light comes up from below, through the old slide; the next stands in it. */
  dawn: `${HEAD}
void main() {
  float up = 1. - vAt.y, from = vAt.x / uView.x - .5;
  float d = uMove.x - up - .64 * from * from + .05 * (cloud(vec2(vAt.x * 1.6, up * 1.2 + 5.)) - .5);
  float clear = smoothstep(.0, .42, d);
  vec4 both = mix(old(vAt, 0.), next(vAt, 0.), clear);
  // Rays from a sun still under the edge, reaching up into the old slide ahead of the light itself.
  vec2 ray = vAt - vec2(uView.x * .5, 1.55 - .25 * uMove.y);
  float turn = atan(ray.x, -ray.y);
  float rays = rough(vec2(turn * 9. + 20., uMove.y * .6)) * .6 + rough(vec2(turn * 23. + 70., 9. - uMove.y * .8)) * .4;
  float glow = d > .10 ? exp(-pow((d - .10) * 3.2, 2.)) : exp(-pow((d - .10) * (4.6 - 2.6 * rays), 2.));
  glow *= (.45 + .85 * rays) * uMove.z;
  // Gold in place of the slide's own colour, as light as it was (less on a light slide), and a little light on top.
  float seen = dot(both.rgb, SEEN);
  vec3 gold = mix(vec3(1.42, .86, 1.02), vec3(1.55, .93, .42), smoothstep(-.30, .02, d));
  gold = mix(gold, vec3(1.24, 1., .70), smoothstep(.0, .45, d));
  vec3 shone = mix(both.rgb, gold * seen, min(.86, glow * 1.05) * (1. - .58 * seen));
  shone += (both.a - shone) * vec3(1., .76, .44) * glow * .17;
  // Where it is lightest: a broad soft crest, never a line.
  float crest = exp(-pow((d - .13) / .10, 2.)) * (.55 + .6 * rays) * uMove.z;
  shone += (both.a - shone) * vec3(1., .90, .68) * crest * .30;
  color = vec4(clamp(shone, vec3(0.), vec3(both.a)), both.a);
}`,
};
