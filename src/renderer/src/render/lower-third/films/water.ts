import {
  clamp,
  mix,
  type Film,
  type FilmDrawing,
  type FilmFrame,
  type FilmKit,
  type FilmPlace,
  type FilmWords,
} from './film';
import {
  CAMERA,
  in2,
  MATTER,
  type Mesh,
  out3,
  moving,
  placeOf,
  type Program,
  program,
  progress,
  ramp,
  sheet,
  tone,
  WORDS,
  wordsAtRest,
} from './solid';

/*
 * Still water: a dark sheet of water lies down, seen first along its edge and then from above. One drop falls. Its rings
 * run out with light on their backs, and where they have passed the words stand in the water, broken at first, then
 * sharp as it stills. It drains away to a line of light, and the line to nothing.
 */

/** When the drop meets the water (a share of the coming), and where across the plate. */
const MEETS = 0.3;
const WHERE = 0.27;

const VERTEX = `
${CAMERA}
uniform vec4 uPlate;
layout(location = 0) in vec2 aAt;
out vec2 vAt;
void main() {
  vAt = uPlate.xy - vec2(90, 330) + aAt * (uPlate.zw + vec2(180, 420));
  gl_Position = seen(vec3(vAt, 0));
}
`;

const FRAGMENT = `
${MATTER}
${WORDS}
uniform vec4 uPlate;
uniform vec2 uPage;
uniform float uSaid;
uniform vec3 uGround;
uniform vec3 uInk;
uniform vec3 uAccent;
uniform float uLie;     // 0 seen along its edge, 1 from above
uniform float uWide;    // how much of its width is there
uniform float uSince;   // since the drop met it (s), below 0 before
uniform float uCalm;    // 1 while it moves, towards 0 as it stills
uniform float uDrop;    // the drop's height over the water, in units; below 0 none
uniform float uDrain;   // 0..1 of the going
uniform float uShown;   // 1 once the words stand everywhere
uniform float uLamps;   // how plain the lamp's light and the words' own reflection are
uniform float uFoot;    // where the words stand on it, on the plate
uniform float uOwnInk;
uniform float uSolid;
uniform vec2 uHit;
in vec2 vAt;
out vec4 colour;

const float SPEED = 1050.;
/** The water's slope and height at a place: two or three fine rings from the drop, lower the farther they have run. */
vec3 water(vec2 p) {
  vec2 d = (p - uHit) * vec2(1., 1.75);
  float r = length(d) + .001;
  vec2 way = d / r * vec2(1., 1.75);
  float h = 0., s = 0.;
  if (uSince > 0.) {
    float x = SPEED * uSince * (1. - .16 * uSince) - r;
    if (x > -30.) {
      float a = smoothstep(-30., 20., x) * exp(-max(0., x) / mix(70., 165., clamp(uSince, 0., 1.))) / (1. + r / 420.) * uCalm;
      float k = 6.2832 / mix(46., 78., clamp(uSince * .9, 0., 1.));
      h += a * sin(x * k);
      s += -a * k * cos(x * k);
      // The place it fell keeps rocking a little longer.
      float b = exp(-r / 70.) * exp(-uSince * 3.2) * uCalm;
      h += b * cos(uSince * 17. - r * .09);
      s += b * .09 * sin(uSince * 17. - r * .09);
    }
  }
  return vec3(way * s, h);
}

/** What the water mirrors: a dark hall, one long window above left, a low warm light. */
vec3 mirrored(vec3 n) {
  vec3 r = reflect(vec3(0, 0, -1), n);
  vec3 c = mix(uGround * .7, uGround * 1.7 + .012, smoothstep(-.4, .7, -r.y));
  float to = -r.y - r.x * .45;
  float window = smoothstep(.07, .14, to) * smoothstep(.36, .17, to);
  c += vec3(.74, .85, 1.) * window * .58;
  float low = smoothstep(.12, .24, -to) * smoothstep(.55, .30, -to);
  c += uAccent * low * .24;
  return c;
}

/** A lamp far off, its light drawn down the water in short soft strokes, wider the nearer they are. */
vec3 lamp(vec2 m) {
  float down = m.y / uPlate.w;
  float off = (m.x - uPlate.z + 64.) / mix(6., 25., down);
  float there = exp(-off * off);
  float stroke = noise(vec2(m.x * .032 + 4., m.y * .27)) * .62 + noise(vec2(m.x * .075, m.y * .61 + 30.)) * .38;
  float lit = smoothstep(.30, .92, stroke * .75 + there * .52) * there;
  lit *= smoothstep(.02, .16, down) * smoothstep(1., .60, down);
  return mix(uAccent * vec3(.95, .72, .45), vec3(1., .93, .78), smoothstep(.25, .85, lit)) * lit;
}

void main() {
  vec2 middle = uPlate.xy + uPlate.zw * .5;
  // Lying down: what is far is narrower, until it is seen from straight above.
  float open = max(.012, sin(uLie * 1.5708));
  float line = middle.y + uPlate.w * .02;
  float s = open * mix(1., .0065, smoothstep(0., .62, uDrain));
  vec2 p = vAt;
  float y = (p.y - mix(middle.y, line, uDrain)) / s;
  float far = y / uPlate.w; // -.5 at the back, .5 in front
  float lean = 1. + far * .16 * (1. - uLie);
  float x = (p.x - middle.x) / (lean * max(.001, uWide));
  vec2 m = vec2(x, y) + middle;
  float aa = 1. / s;

  // The water's own rim: it stands a little over the edge of its place, rounded, and trembles when the rings reach it.
  vec3 w = water(clamp(m, uPlate.xy, uPlate.xy + uPlate.zw));
  float tremble = w.z * 2.2;
  vec2 q = abs(vec2(x, y)) - uPlate.zw * .5 + 30.;
  // Water has no ruler's edge.
  float d = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - 30. - tremble + (noise(m * .014) - .5) * 1.8;
  float stretch = q.x > q.y ? 1. / max(.001, uWide) : aa;
  float inside = smoothstep(.75 * stretch, -.75 * stretch, d);
  vec2 g = max(q, 0.);
  vec2 out_ = (length(g) > 0. ? normalize(g) : (q.x > q.y ? vec2(1, 0) : vec2(0, 1))) * sign(vec2(x, y));
  float roll = smoothstep(-8.5, -.5, d);
  float a = .93 + .07 * roll;

  // The rings break what lies in it and catch the light.
  vec3 n = normalize(vec3(-w.xy * 3.4, 1.));
  float drift = fbm(m * vec2(.0045, .011) + 3.) - .5;
  n = normalize(n + vec3(drift * .035, drift * .055, 0) + vec3(out_ * roll * roll * 1.15, 0));
  vec3 c = mirrored(n);
  c += vec3(.86, .93, 1.) * pow(max(0., dot(n, normalize(LIGHT + vec3(0, 0, 1)))), 60.) * smoothstep(.01, .12, length(w.xy) + roll) * .75;
  c *= mix(.80, 1.06, smoothstep(.5, -.5, far));
  c += lamp(m - uPlate.xy - w.xy * 90.) * .85 * uLamps;

  // The words, where the rings have been: bent by the water over them.
  float r = length((m - uHit) * vec2(1., 1.75));
  float front = SPEED * uSince * (1. - .16 * uSince);
  float shown = max(uShown, uSince > 0. ? smoothstep(60., 230., front - r) : 0.);
  vec2 bent = m - w.xy * 46. - vec2(0, uDrain * uDrain * 22. * sin(m.x * .03 + uDrain * 14.));
  vec2 at = (bent - uPlate.xy) / uPage;
  float t = letters(at, clamp(length(w.xy) * 22., 0., 2.));
  float glow = letters(at + vec2(0, .004), 3.6) * uSaid;
  c += uInk * vec3(.35, .5, .7) * glow * .10 * shown;
  // Under their feet the same words upside down, broken a little by the water, and soon lost in it.
  float under_ = bent.y - uPlate.y - uFoot;
  if (under_ > 0.) {
    vec2 back = vec2(bent.x - uPlate.x + (noise(vec2(m.x * .03, m.y * .5)) - .5) * (2. + under_ * .22), uFoot - under_ * 1.12);
    c += uInk * vec3(.80, .92, 1.) * letters(back / uPage, 1. + under_ * .03) * exp(-under_ / 26.) * .42 * shown * uSaid * uLamps;
  }
  float glint = 1. + dot(w.xy, vec2(-.6, -.8)) * 5.;
  c = mix(c, uInk * clamp(glint, .55, 1.25), t * shown * uOwnInk * (1. - smoothstep(.45, .7, uDrain)));

  // As it lies along its edge, and as it drains, only its rim is left: a line of light.
  float thin = max(1. - smoothstep(.0, .24, uLie), smoothstep(.36, .62, uDrain));
  float along = abs(x) / (uPlate.z * .5);
  float reach = 1. - smoothstep(.62, 1., uDrain) * 1.02;
  vec3 bright = mix(uAccent * 1.15, vec3(1., .95, .86), .55);
  float bar = exp(-pow(abs(p.y - line) / 1.5, 1.6)) * smoothstep(reach, reach - .10, along) * step(.001, reach);
  float body = inside * a * smoothstep(1.6, .8, thin + .0) * (uDrain > .62 ? 0. : 1.);
  vec3 total = c * body;
  float cover = body;
  float shine = bar * thin;
  total = total * (1. - shine) + bright * shine;
  cover = cover + shine * (1. - cover);

  // Its soft shadow on the picture.
  float under = shade(p, middle + vec2(7, 12), uPlate.zw * .5 * vec2(uWide, s), 24.) * .42 * smoothstep(.1, 1., uLie) * (1. - smoothstep(.0, .5, uDrain));
  cover = cover + under * (1. - cover);

  // The drop, and the few it throws up.
  if (uDrop >= 0.) {
    vec2 e = (p - vec2(uHit.x, uHit.y - uDrop)) / vec2(9.5, 15.);
    e.x *= 1. + .55 * smoothstep(.1, -1.2, e.y);
    float l = length(e);
    float k = smoothstep(1.05, .93, l);
    // Clear water: dark in its middle, the hall's light gathered at its foot, one bright window near its top.
    vec3 dc = mix(uGround * 2.2 + .05, vec3(.62, .74, .88), smoothstep(.45, 1., l) * (.35 + .5 * smoothstep(-.2, .9, e.y)));
    dc += vec3(.95, .98, 1.) * (smoothstep(.34, .12, length((e - vec2(-.32, -.28)) * vec2(1., .7))) + .55 * exp(-pow((l - .72) * 5., 2.)) * smoothstep(.1, .9, e.y));
    total = total * (1. - k) + dc * k;
    cover = cover * (1. - k) + k;
  }
  if (uSince > 0. && uSince < .62) {
    for (int i = 0; i < 9; i++) {
      float f = float(i);
      float up = 210. + 170. * hash(vec2(f, 3.)), side = (hash(vec2(f, 5.)) - .5) * 330.;
      float ty = uSince * (1. + .35 * hash(vec2(f, 9.)));
      vec2 b = uHit + vec2(side * ty, -up * ty * 1.9 + 1250. * ty * ty);
      float size = 2.2 + 3. * hash(vec2(f, 1.));
      float l = length(p - b) / size;
      float k = smoothstep(1.2, .8, l) * step(b.y, uHit.y + 6.);
      vec3 dc = mix(uGround * 2., vec3(.92, .97, 1.), smoothstep(.9, .1, length((p - b) / size + vec2(.35, .4))));
      total = total * (1. - k) + dc * k;
      cover = cover * (1. - k) + k;
    }
  }
  cover = clamp(cover, 0., 1.);
  colour = vec4(min(max(total, 0.), cover), cover) * uSolid;
}
`;

class Water implements FilmDrawing {
  private readonly water: Program;
  private readonly square: Mesh;

  constructor(
    gl: WebGL2RenderingContext,
    private readonly kit: FilmKit,
  ) {
    this.water = program(gl, kit, VERTEX, FRAGMENT);
    this.square = sheet(gl, 1, 1);
  }

  paint(frame: FilmFrame, view: FilmPlace): void {
    const { colours, opacity, phase } = frame;
    const place = placeOf(frame, view);
    const { come, go } = progress(frame);
    const words = this.kit.words(frame, view.pixels);
    const falling = phase === 'in' && come > 0.1 && come < MEETS;
    this.water
      .use()
      .place(place)
      .set('uPage', frame.words.w, frame.words.h)
      .set('uSaid', frame.said)
      .set('uGround', ...tone(colours.ground))
      .set('uInk', ...tone(colours.ink))
      .set('uAccent', ...tone(colours.light))
      .set('uLie', out3(come / 0.3))
      .set('uWide', out3(come / 0.16))
      .set('uSince', ((come - MEETS) * frame.inMs) / 1000)
      .set('uCalm', 1 - ramp(come, 0.6, 1))
      .set('uShown', ramp(come, 0.74, 0.96))
      .set('uFoot', footOf(frame.words))
      .set('uLamps', ramp(come, 0.12, 0.6) * (1 - ramp(go, 0, 0.4)))
      .set('uDrop', falling ? mix(300, 0, in2(clamp((come - 0.1) / (MEETS - 0.1)))) : -1)
      .set('uDrain', go)
      .set('uOwnInk', moving(frame) ? 1 : 0)
      .set('uHit', place.x + place.w * WHERE, place.y + place.h * 0.46)
      .set('uSolid', opacity)
      .texture('uText', 0, words);
    this.square.draw();
  }
}

/** Just under the last row's letters. */
function footOf({ rows, h }: FilmWords): number {
  const last = rows.at(-1);
  return last ? last.baseline + last.size * 0.24 : h;
}

export const water: Film = {
  font: 'Noto Sans',
  type: [
    [56, 700, 0],
    [30, 400, 0.03],
    [26, 400, 0.03],
  ],
  pad: [42, 124, 78, 66],
  bleed: [330, 60, 60, 60],
  colours: { ground: '#070e17', ink: '#f2f9ff', light: '#f2b86b' },
  line: ({ ink }) => ({ color: ink }),
  // Until it is still the words lie in the water and move with it.
  words: wordsAtRest,
  card: ({ ground }) => ({
    borderRadius: 'calc(var(--film) * 26)',
    background: `linear-gradient(120deg, color-mix(in srgb, ${ground} 78%, #ffffff), ${ground} 34%)`,
    boxShadow:
      'inset 0 1px 0 rgba(255, 255, 255, 0.35), 0 calc(var(--film) * 10) calc(var(--film) * 24) rgba(0, 0, 0, 0.42)',
  }),
  make: (gl, kit) => new Water(gl, kit),
};
