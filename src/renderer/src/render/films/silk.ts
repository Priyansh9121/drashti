import {
  clamp,
  mix,
  type Film,
  type FilmDrawing,
  type FilmFrame,
  type FilmKit,
  type FilmPlace,
} from './film';
import {
  CAMERA,
  in2,
  MATTER,
  Mesh,
  out3,
  moving,
  placeOf,
  type Program,
  program,
  progress,
  ramp,
  sheet,
  Solid,
  tone,
  WORDS,
  wordsAtRest,
} from './solid';

/*
 * Silk: a length of heavy silk is drawn across in one pull; its folds run through it from the hand to the tail and
 * settle flat, a gold border woven along its edges and the words woven in as it comes to rest. It goes the way a fine
 * shawl is proved: a gold ring turns in at its end, and the whole length is drawn away through it.
 *
 * The silk is one sheet of points. Where each lies is worked out in the vertex program from the time alone; what light
 * does on it, in the fragment program: a satin's long shine across its threads, its valleys dark.
 */

/** Where the ring hangs, from the silk's right end, and how wide its opening is. */
const RING = { off: 58, radius: 54, tube: 6.5, turn: 1.02 };

const CLOTH = `
${CAMERA}
uniform vec4 uPlate;
uniform float uCome;   // 0..1 of the coming
uniform float uTravel; // how far left of its place it still is
uniform float uBunch;  // what was still running when the hand stopped
uniform float uPull;   // how far it has been drawn into the ring
uniform float uNeck;   // 0..1 how far the ring has narrowed it
uniform vec3 uRing;    // x, y, half its opening
layout(location = 0) in vec2 aAt;
out vec2 vAt;
out vec3 vWhere;
out vec3 vNormal;
out vec3 vAlong;
out float vDeep;
out float vFold;
const float TAU = 6.2831853;

float still(float u) { return smoothstep(.42 + .24 * (1. - u), .80 + .2 * (1. - u), uCome); }

vec4 lie(vec2 at) {
  float u = at.x, v = at.y - .5;
  float W = uPlate.z, H = uPlate.w;
  float loose = 1. - still(u);
  float t = uCome * 9.;
  // The hand holds the end by its middle: the silk is gathered there and opens as it lands.
  float held = loose * smoothstep(.30, 1., u) * (1. - smoothstep(.36, .62, uCome));
  float high = 1. - .52 * held;
  float len = u * W;
  // Long folds that run from the hand to the tail, leaning as they go.
  float a = 30. * loose * (.55 + .45 * (1. - u)) + 3.4;
  float p1 = TAU * (len / 265. + v * .62) + t * 1.15;
  float p2 = TAU * (len / 118. - v * .9) + t * 1.9 + 1.7;
  float p3 = TAU * (len / 540. + v * .25) + t * .6;
  float fold = sin(p1) + .36 * sin(p2) + .8 * sin(p3);
  float z = a * fold;
  float x = uPlate.x + len - uTravel * (1. + .06 * (1. - u)) + uBunch * (1. - u) * (1. - u);
  x += loose * (cos(p1) * 7. - 46. * (at.y - .15) * (1. - u * .4));
  float y = v * H * high;
  y += loose * (sin(p3 + .6) * 15. + sin(p1 * .5 + 2.) * 8. * (1. - u) + (at.y > .5 ? 1. : -1.) * sin(p2) * 2.5);
  // Gathered in the hand it makes long pleats.
  z += held * H * .055 * sin(TAU * (v * 3.4 + u * .8));

  // Drawn through the ring: narrower and narrower towards it, in pleats, then a rope that runs away from the hall.
  float s = uRing.x - x - uPull;
  s += uNeck * v * v * 150.;
  float reach = mix(60., 460., uNeck);
  float wide = mix(uRing.z * .82 / (H * .5), 1., smoothstep(0., reach, s));
  if (s < 0.) wide *= 1. + min(.5, -s / 900.);
  wide = mix(1., wide, uNeck);
  float pleat = sqrt(max(0., 1. - wide * wide));
  x = uRing.x - s;
  z *= wide;
  z += pleat * H * .062 * sin(TAU * v * 3.9 + s * .006) * (1. + .4 * sin(TAU * v * 1.7 + 1.));
  y = y * wide + (1. - wide) * (uRing.y - uPlate.y - H * .5);
  if (s < 0.) {
    x = uRing.x - s * .60;
    z += s * 1.25;
    y -= s * -.10;
  } else z += pleat * 10. * sin(s * .02 + uPull * .012);
  return vec4(x, y + uPlate.y + H * .5, z, (fold / 2.1) * smoothstep(3., 14., a) - pleat * .35);
}

void main() {
  vec4 here = lie(aAt);
  vec2 d = vec2(6. / uPlate.z, 6. / uPlate.w);
  vec3 along = lie(aAt + vec2(d.x, 0)).xyz - lie(aAt - vec2(d.x, 0)).xyz;
  vec3 down = lie(aAt + vec2(0, d.y)).xyz - lie(aAt - vec2(0, d.y)).xyz;
  vNormal = cross(along, down);
  vAlong = along;
  vAt = aAt;
  vWhere = here.xyz;
  vFold = here.w;
  vDeep = max(0., here.x - uRing.x) * step(.001, uNeck);
  gl_Position = seen(here.xyz);
}
`;

const SATIN = `
${MATTER}
${WORDS}
uniform vec4 uPlate;
uniform vec2 uPage;
uniform vec3 uGround;
uniform vec3 uInk;
uniform vec3 uAccent;
uniform float uWoven;  // how far across the words are woven in
uniform float uOnSilk; // 1 while the words are the silk's own, 0 once the page's stand there
uniform float uFlat;   // 1 when the words are the page's own plain colour
uniform float uSolid;
in vec2 vAt;
in vec3 vWhere;
in vec3 vNormal;
in vec3 vAlong;
in float vDeep;
in float vFold;
out vec4 colour;

void main() {
  vec2 m = vAt * uPlate.zw;
  vec3 n = normalize(vNormal);
  if (n.z < 0.) n = -n;
  // Threads: a fine twill, felt more than seen.
  float px = fwidth(m.x) + fwidth(m.y);
  float twill = sin((m.x + m.y * 2.) * 1.35);
  float cloud = noise(m * vec2(.012, .05)) - .5;
  float fine = 1. - smoothstep(1.2, 3., px);
  n = normalize(n + vec3(cloud * .035, cloud * .05 + twill * .018 * fine, 0));
  vec3 t = normalize(vAlong);
  vec3 half_ = normalize(LIGHT + vec3(0, 0, 1));
  float d = dot(n, LIGHT);
  float lit = max(0., d * .78 + .22);
  float across = dot(t, half_);
  float shine = pow(max(0., 1. - across * across), 26.) * smoothstep(-.1, .55, d);
  float gloss = pow(max(0., dot(n, half_)), 34.);
  float edge = pow(1. - abs(n.z), 2.);
  float valley = mix(.42, 1., smoothstep(-.95, .35, vFold));

  // Pale silk has its light already: less is laid on it, and its border is worked deeper.
  float pale = smoothstep(.45, .85, dot(uGround, vec3(.3, .59, .11)));

  // Shot silk: a warm weft under a deep warp, seen where it turns away.
  vec3 deep = uGround * uGround * .55;
  vec3 light = mix(uGround * 1.55, vec3(.62, .72, 1.), .17);
  vec3 c = mix(deep, uGround * mix(1.12, .98, pale), smoothstep(.05, .8, lit));
  c += (light * shine * .42 + vec3(.80, .86, 1.) * gloss * .20) * mix(1., .30, pale);
  c += mix(uGround, uAccent, .55) * edge * .34 * lit;
  c *= valley;

  // The border: gold thread along every edge, a row of small diamonds between two lines, wider at the two ends.
  vec2 from = min(m, uPlate.zw - m);
  float end = step(from.x, from.y);
  float e = min(from.x * .74, from.y);
  float run = mix(m.x, m.y, end);
  float line1 = smoothstep(px, 0., abs(e - 10.) - 1.5);
  float line2 = smoothstep(px, 0., abs(e - 27.) - 1.);
  float cell = 15.;
  vec2 q = vec2(mod(run, cell) - cell * .5, e - 18.5);
  float diamond = smoothstep(px * .8, 0., abs(q.x) + abs(q.y) - 5.1) - smoothstep(px * .8, 0., abs(q.x) + abs(q.y) - 1.7);
  float dot_ = smoothstep(px * .7, 0., length(vec2(cell * .5 - abs(q.x), q.y)) - 1.25);
  float zari = max(max(line1, line2), max(diamond, dot_));
  // A corner has a square of its own: one flower where the two borders would run into each other.
  vec2 k = vec2(from.x * .74, from.y) - 18.5;
  if (max(k.x, k.y) < 9.6) {
    float r = length(k), leaf = 3.6 + 2.6 * abs(cos(atan(k.y, k.x) * 2.));
    zari = max(smoothstep(px, 0., abs(max(abs(k.x), abs(k.y)) - 8.6) - 1.2), smoothstep(px * .8, 0., r - leaf) - smoothstep(px * .7, 0., r - 1.4));
  }
  float woven = smoothstep(1., -1., (abs(e - 18.5) - 9.) / min(px, 5.));
  // Drawn small (a tile of the studio), its threads are finer than a pixel: an even gold, not stripes.
  zari = mix(zari, woven * .55, smoothstep(3.6, 8., px));
  vec3 gn = normalize(n + vec3(sin(m.x * 2.1) * .12 - .10, sin(m.y * 2.1) * .12 - .42, 0));
  vec3 g = gold(gn) * mix(uAccent * 1.3, vec3(1), .45);
  g = mix(g, vec3(1., .92, .70), clamp(shine * .5 + gloss * .3, 0., 1.)) * mix(.5, 1., valley);
  g *= mix(1., .74, pale);
  c = mix(c, g * .42, woven * mix(.62, .82, pale));
  c = mix(c, g * 1.12, zari * .97);

  // The words, thread by thread as the shine reaches them.
  float letter = letters(m / uPage, .35 * px);
  float row = hash(vec2(floor(m.y / 3.), 7.)) * .10;
  float here = smoothstep(0., .035, uWoven * 1.2 - row - vAt.x);
  float wet = smoothstep(.0, .10, uWoven * 1.2 - row - vAt.x) ;
  float thread = .93 + .07 * sin(m.y * 2.1) * fine;
  vec3 ink = uInk * thread * mix(.80, 1.04, lit) * mix(.6, 1., valley);
  ink = mix(uAccent * 1.5 + .25, ink, wet);
  ink = mix(ink, uInk, uFlat);
  c = mix(c, ink, letter * here * uOnSilk);

  // The very edge catches the light: a hem has a thickness.
  float hem = smoothstep(2.6 + px, 1., from.y) * step(m.y, uPlate.w * .5);
  c += vec3(.9, .86, .8) * hem * .22 * lit;

  float a = uSolid * (1. - smoothstep(330., 760., vDeep));
  c *= 1. - .5 * smoothstep(60., 520., vDeep);
  colour = vec4(clamp(c, 0., 1.) * a, a);
}
`;

const RING_VERTEX = `
${CAMERA}
uniform vec4 uPlate;
uniform vec3 uRing;
uniform float uTurn;
uniform float uGrow;
layout(location = 0) in vec3 aAt;
layout(location = 1) in vec3 aNormal;
out vec3 vNormal;
vec3 turned(vec3 p) {
  float c = cos(uTurn), s = sin(uTurn);
  return vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c);
}
void main() {
  vNormal = turned(aNormal);
  gl_Position = seen(vec3(uRing.xy, 0) + turned(aAt) * uGrow);
}
`;
const RING_FRAGMENT = `
${MATTER}
in vec3 vNormal;
out vec4 colour;
void main() { colour = vec4(gold(normalize(vNormal)), 1); }
`;

const SHADE_VERTEX = `
${CAMERA}
layout(location = 0) in vec2 aAt;
uniform vec4 uBox;
out vec2 vAt;
void main() {
  vAt = uBox.xy + (aAt * 2. - 1.) * (uBox.zw + 70.);
  gl_Position = seen(vec3(vAt, 0));
}
`;
const SHADE_FRAGMENT = `
${MATTER}
uniform vec4 uBox;
uniform float uDark;
in vec2 vAt;
out vec4 colour;
void main() { colour = vec4(0, 0, 0, shade(vAt, uBox.xy, uBox.zw, 34.) * uDark); }
`;

/** A ring, its hole along z. */
function ringMesh(gl: WebGL2RenderingContext, radius: number, tube: number): Mesh {
  const N = 72,
    M = 20;
  const at: number[] = [];
  const order: number[] = [];
  for (let i = 0; i <= N; i++)
    for (let j = 0; j <= M; j++) {
      const a = (i / N) * Math.PI * 2,
        b = (j / M) * Math.PI * 2;
      const n = [Math.cos(a) * Math.cos(b), Math.sin(a) * Math.cos(b), Math.sin(b)] as const;
      at.push(Math.cos(a) * radius + n[0] * tube, Math.sin(a) * radius + n[1] * tube, n[2] * tube, ...n);
      if (i < N && j < M) {
        const p = i * (M + 1) + j;
        order.push(p, p + M + 1, p + 1, p + 1, p + M + 1, p + M + 2);
      }
    }
  return new Mesh(gl).data(0, [3, 3], new Float32Array(at)).indexed(new Uint16Array(order));
}

class Silk implements FilmDrawing {
  private readonly solid: Solid;
  private readonly cloth: Program;
  private readonly ring: Program;
  private readonly shade: Program;
  private readonly sheet: Mesh;
  private readonly hoop: Mesh;
  private readonly square: Mesh;

  constructor(
    gl: WebGL2RenderingContext,
    private readonly kit: FilmKit,
  ) {
    this.solid = new Solid(gl);
    this.cloth = program(gl, kit, CLOTH, SATIN);
    this.ring = program(gl, kit, RING_VERTEX, RING_FRAGMENT);
    this.shade = program(gl, kit, SHADE_VERTEX, SHADE_FRAGMENT);
    this.sheet = sheet(gl, 260, 44);
    this.hoop = ringMesh(gl, RING.radius, RING.tube);
    this.square = sheet(gl, 1, 1);
  }

  ready(frame: FilmFrame, view: FilmPlace): boolean {
    return this.solid.ready(placeOf(frame, view), [
      [this.shade, this.square],
      [this.cloth, this.sheet],
      [this.ring, this.hoop],
    ]);
  }

  paint(frame: FilmFrame, view: FilmPlace): void {
    const { solid } = this;
    const { colours, opacity, phase } = frame;
    const place = placeOf(frame, view);
    const { come, go } = progress(frame);
    const words = this.kit.words(frame, view.pixels);
    // From outside the picture's own side.
    const travel = (frame.margin.left + place.w + 60) * (1 - out3(come / 0.62));
    const bunch = 74 * ramp(come, 0.3, 0.56) * (1 - ramp(come, 0.56, 0.97));
    const neck = ramp(go, 0.02, 0.4);
    const pull = (place.w + 900) * (0.12 * ramp(go, 0.05, 0.4) * go + 0.88 * in2(ramp(go, 0.1, 1.12)));
    const ringX = place.x + place.w + RING.off,
      ringY = place.y + place.h / 2;
    solid.begin(place);

    // Its shadow on the picture behind.
    const left = go > 0 ? mix(place.x, ringX, clamp(pull / (place.w + RING.off))) : place.x - travel + bunch;
    const right = place.x + place.w - (go > 0 ? 0 : travel);
    const lift = 1 - ramp(come, 0.55, 0.98);
    this.shade
      .use()
      .place(place)
      .set(
        'uBox',
        (left + right) / 2 + 10 + 16 * lift,
        ringY + 15 + 22 * lift,
        Math.max(1, (right - left) / 2),
        (place.h / 2) * mix(1, 0.6, neck),
      )
      .set('uDark', 0.42 * opacity * (1 - 0.35 * lift) * (1 - ramp(go, 0.25, 0.8)));
    this.square.draw();

    solid.deep(true);
    this.cloth
      .use()
      .place(place)
      .set('uCome', come)
      .set('uTravel', travel)
      .set('uBunch', bunch)
      .set('uPull', pull)
      .set('uNeck', neck)
      .set('uRing', ringX, ringY, RING.radius)
      .set('uPage', frame.words.w, frame.words.h)
      .set('uGround', ...tone(colours.ground))
      .set('uInk', ...tone(colours.ink))
      .set('uAccent', ...tone(colours.light))
      .set('uWoven', ramp(come, 0.42, 0.99))
      .set('uOnSilk', moving(frame) ? 1 : 0)
      .set('uFlat', phase === 'in' ? ramp(come, 0.84, 1) : 1 - ramp(go, 0, 0.2))
      .set('uSolid', opacity)
      .texture('uText', 0, words);
    this.sheet.draw();

    if (go > 0) {
      this.ring
        .use()
        .place(place)
        .set('uRing', ringX, ringY, 0)
        .set('uGrow', Math.max(0.001, out3(go / 0.2) * (1 - ramp(go, 0.86, 1))))
        .set('uTurn', mix(1.57, RING.turn, out3(go / 0.24)) + 0.55 * ramp(go, 0.8, 1));
      this.hoop.draw();
    }
    solid.end();
  }
}

export const silk: Film = {
  font: 'Noto Serif',
  type: [
    [58, 700, 0],
    [30, 400, 0.01],
    [26, 400, 0.01],
  ],
  pad: [48, 70, 50, 70],
  bleed: [120, 420, 120, 900],
  colours: { ground: '#132266', ink: '#fff4db', light: '#dbab4d' },
  line: ({ ink }) => ({ color: ink }),
  // While it moves the words are the silk's own threads: they fold with it.
  words: wordsAtRest,
  card: ({ ground, light }) => ({
    background: `linear-gradient(105deg, ${ground}, color-mix(in srgb, ${ground} 84%, #ffffff) 38%, ${ground} 70%)`,
    outline: `calc(var(--film) * 2) solid ${light}`,
    outlineOffset: 'calc(var(--film) * -12)',
    boxShadow: '0 calc(var(--film) * 12) calc(var(--film) * 26) rgba(0, 0, 0, 0.42)',
  }),
  make: (gl, kit) => new Silk(gl, kit),
};
