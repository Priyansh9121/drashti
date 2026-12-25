import {
  clamp,
  easeOut,
  mix,
  part,
  smooth,
  type Film,
  type FilmDrawing,
  type FilmFrame,
  type FilmKit,
  type FilmPlace,
  type FilmWords,
} from './film';
import { solidLetters, type SolidLetters } from './letters';
import {
  CAMERA,
  drawnWords,
  MATTER,
  type Mesh,
  moving,
  out3,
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
 * Moving type: the name itself is the show. Its letters are solid, of ivory with sides of gold. Each comes turned edge
 * on, a blade of gold in the air, sweeps past the light and stands straight in its place; a Gujarati syllable stays one
 * letter. A hairline runs out under them and the title follows. They go the other way: turned on past the light, edge on
 * again, and are gone one after another.
 */

/** How thick a letter is. */
const THICK = 15;

/** Where each letter is and how it is turned, from the time alone. */
const POSE = `
uniform float uCome;
uniform float uGo;
uniform float uMiddle; // the letters' own middle height on the plate
uniform vec2 uAt;      // the plate's place
const float THICK = ${THICK.toFixed(1)};
// x: turned by, y: how much of its height is there, zw: where it is from its place (x, z)
vec4 pose(float k) {
  float p = clamp((uCome - .06 - k * .44) / .44, 0., 1.);
  float e = 1. - pow(1. - p, 3.2);
  float g = clamp((uGo - k * .32) / .44, 0., 1.);
  float o = g * g * (3. - 2. * g);
  float turn = -1.5708 * (1. - e) + .10 * sin(3.1416 * smoothstep(.45, 1., p)) + 1.5708 * o;
  float high = smoothstep(0., .22, p) * (1. - smoothstep(.70, 1., g));
  return vec4(turn, high, 330. * pow(1. - e, 1.25) - 46. * o * o, 250. * (1. - e) + 60. * o);
}
// How far a letter's face is the page's own plain colour: once it stands, until it turns to go.
float plain(float k) {
  return smoothstep(.72, 1., (uCome - .06 - k * .44) / .44) * (1. - smoothstep(0., .22, (uGo - k * .32) / .44));
}
// Not come yet, or gone: outside the picture.
vec4 there(vec4 at, vec4 q) { return q.y < .004 ? vec4(2, 2, 2, 1) : at; }
vec3 stand(vec3 at, float middle, vec4 q) {
  float c = cos(q.x), s = sin(q.x);
  float x = at.x - middle, z = at.z + THICK * .5;
  return vec3(uAt.x + middle + x * c + z * s + q.z, uAt.y + uMiddle + (at.y - uMiddle) * q.y, -x * s + z * c - THICK * .5 + q.w);
}
`;

const FACE_VERTEX = `
${CAMERA}
${POSE}
layout(location = 0) in vec2 aAt;
layout(location = 1) in vec4 aHome;  // x, y, w, h
layout(location = 2) in vec4 aCut;   // where it is in the picture of the letters
layout(location = 3) in vec2 aOrder; // its middle, its turn in the row 0..1
out vec2 vCut;
out vec3 vWhere;
out vec3 vNormal;
out float vPlain;
void main() {
  vec4 q = pose(aOrder.y);
  vec3 p = stand(vec3(aHome.xy + aAt * aHome.zw, 0), aOrder.x, q);
  vCut = aCut.xy + aAt * aCut.zw;
  vWhere = p;
  vNormal = vec3(sin(q.x), 0, cos(q.x));
  vPlain = plain(aOrder.y);
  gl_Position = there(seen(p), q);
}
`;
const LAMP = `
uniform vec3 uLamp;    // where the light is that passes along the row
uniform float uBright; // how strong it is
uniform float uPale;   // 1 on a pale plate, where dark letters need less behind them
`;
const FACE = `
${MATTER}
${LAMP}
uniform sampler2D uText;
uniform vec3 uInk;
uniform float uOwnInk; // 0 once the page's own words stand on them: a face is only gold then
uniform float uSaid;
in vec2 vCut;
in vec3 vWhere;
in vec3 vNormal;
in float vPlain;
out vec4 colour;
void main() {
  // As sharp as its height allows: a letter turned away is narrow, not blurred.
  float high = length(vec2(dFdx(vCut.y), dFdy(vCut.y))) * float(textureSize(uText, 0).y);
  vec4 t = textureLod(uText, vCut, log2(max(1., high)));
  // Edge on, a face is only its sides.
  float seenFlat = smoothstep(.03, .14, abs(normalize(vNormal).z));
  if (t.r * seenFlat < .02) discard;
  vec2 px = 1. / vec2(textureSize(uText, 0));
  vec2 slope = vec2(texture(uText, vCut + vec2(px.x, 0)).g - texture(uText, vCut - vec2(px.x, 0)).g,
                    texture(uText, vCut + vec2(0, px.y)).g - texture(uText, vCut - vec2(0, px.y)).g);
  vec3 n0 = normalize(vNormal);
  vec3 side = vec3(n0.z, 0, -n0.x);
  vec3 n = normalize(n0 - (side * slope.x + vec3(0, 1, 0) * slope.y) * 1.6);
  vec3 to = uLamp - vWhere;
  float far = length(to);
  to /= far;
  float near = uBright / (1. + far * far / 90000.);
  float d = max(0., dot(n, to)), key = max(0., dot(n, LIGHT));
  float h = pow(max(0., dot(n, normalize(to + vec3(0, 0, 1)))), 42.);
  float face = max(0., n0.z);
  vec3 c = uInk * (.20 + .62 * key * face + d * near * 1.5) + vec3(1., .94, .82) * h * near * 1.3;
  c = mix(c, uInk, vPlain);
  c = mix(vec3(.36, .23, .08), c, uOwnInk);
  float a = t.r * seenFlat * uSaid;
  colour = vec4(clamp(c, 0., 1.) * a, a);
}
`;

const SIDE_VERTEX = `
${CAMERA}
${POSE}
layout(location = 0) in vec2 aAt;
layout(location = 1) in vec4 aFrom; // x, y, and which way is out
layout(location = 2) in vec4 aTo;
layout(location = 3) in vec2 aOrder;
out vec3 vWhere;
out vec3 vNormal;
out float vBack;
void main() {
  vec4 q = pose(aOrder.y);
  vec4 a = mix(aFrom, aTo, aAt.x);
  vec3 p = stand(vec3(a.xy, -THICK * aAt.y), aOrder.x, q);
  float c = cos(q.x), s = sin(q.x);
  vNormal = vec3(a.z * c, a.w, -a.z * s);
  vWhere = p;
  vBack = aAt.y;
  gl_Position = there(seen(p), q);
}
`;
const SIDE = `
${MATTER}
${LAMP}
uniform float uSaid;
in vec3 vWhere;
in vec3 vNormal;
in float vBack;
out vec4 colour;
void main() {
  vec3 n = normalize(vNormal);
  vec3 to = uLamp - vWhere;
  float far = length(to);
  to /= far;
  float near = uBright / (1. + far * far / 90000.);
  float key = max(0., dot(n, LIGHT));
  vec3 c = gold(normalize(n + vec3(-.12, -.42, .30))) * (.46 + key * .80 + near * max(0., dot(n, to)) * 1.4);
  c += vec3(1., .9, .66) * pow(max(0., dot(n, normalize(to + vec3(0, 0, 1)))), 14.) * near * 1.1;
  c *= mix(1.12, .50, vBack) * mix(1., .52, uPale);
  colour = vec4(clamp(c, 0., 1.) * uSaid, uSaid);
}
`;

const SHADE_VERTEX = `
${CAMERA}
${POSE}
${LAMP}
layout(location = 0) in vec2 aAt;
layout(location = 1) in vec4 aHome;
layout(location = 2) in vec4 aCut;
layout(location = 3) in vec2 aOrder;
out vec2 vCut;
out vec2 vAt;
out float vDark;
void main() {
  vec4 q = pose(aOrder.y);
  float c = max(.12, cos(q.x));
  vec2 p = aHome.xy + aAt * aHome.zw;
  p.x = aOrder.x + (p.x - aOrder.x) * c + q.z;
  p.y = uMiddle + (p.y - uMiddle) * q.y;
  p += uAt;
  float off = clamp((uAt.x + aOrder.x + q.z - uLamp.x) * .06, -26., 26.) * min(1., uBright);
  p += vec2(9. + off + q.w * .18, 11. + q.w * .22);
  vCut = aCut.xy + aAt * aCut.zw;
  vAt = p;
  vDark = q.y * (1. - q.w / 420.);
  gl_Position = there(seen(vec3(p, 0)), q);
}
`;
const SHADE = `
uniform sampler2D uText;
uniform vec4 uPlate;
uniform float uOpen;
uniform float uPale;
uniform float uSaid;
in vec2 vCut;
in vec2 vAt;
in float vDark;
out vec4 colour;
void main() {
  vec2 e = min(vAt - uPlate.xy, uPlate.xy + uPlate.zw - vAt);
  float in_ = smoothstep(0., 2., e.x) * smoothstep(0., 2., e.y) * uOpen;
  colour = vec4(0, 0, 0, texture(uText, vCut).b * mix(.85, .34, uPale) * vDark * in_ * uSaid);
}
`;

const PLATE_VERTEX = `
${CAMERA}
uniform vec4 uPlate;
layout(location = 0) in vec2 aAt;
out vec2 vAt;
void main() {
  vAt = uPlate.xy - 60. + aAt * (uPlate.zw + 120.);
  gl_Position = seen(vec3(vAt, 0));
}
`;
const PLATE = `
${MATTER}
${LAMP}
${WORDS}
uniform vec2 uPage;
uniform float uSaid;
uniform float uSkip; // how far the letters that reach down to it stand there
uniform vec4 uPlate;
uniform vec4 uLine;   // the hairline: x, y, how long, how bright its end is
uniform vec3 uGround;
uniform vec3 uAccent;
uniform float uOpen;  // how much of its height is open, from the hairline on
uniform float uSolid;
in vec2 vAt;
out vec4 colour;
void main() {
  vec4 b = uPlate;
  b.y = mix(uLine.y, b.y, uOpen);
  b.w *= uOpen;
  vec2 q = abs(vAt - b.xy - b.zw * .5) - b.zw * .5 + 5.;
  float d = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - 5.;
  float a = smoothstep(.7, -.7, d) * step(.004, uOpen);
  vec2 m = (vAt - uPlate.xy) / uPlate.zw;
  // Black lacquer: deep, with one long soft light lying in it and the passing lamp mirrored.
  float lie = smoothstep(.55, 0., abs(m.x * .9 - m.y * .22 - .16)) * smoothstep(1.1, 0., m.y);
  vec3 c = uGround * (.72 + .9 * lie);
  vec2 l = (vAt - vec2(uLamp.x, uPlate.y + uPlate.w * .40)) / vec2(230., 90.);
  c += vec3(1., .80, .52) * uBright * (.15 * exp(-dot(l, l)) + .05 * exp(-abs(l.x) * 1.4));
  c += (hash(vAt) - .5) * .012;
  // Its edges: lit above and left, gold.
  float rim = smoothstep(2.2, .6, -d);
  float up = smoothstep(b.w, 0., vAt.y - b.y);
  c = mix(c, uAccent * (.46 + .60 * up * smoothstep(1.15, .0, m.x)), rim * .9);
  float s = shade(vAt, b.xy + b.zw * .5 + vec2(9, 14), b.zw * .5, 26.) * .5 * uOpen;
  // The hairline, a bead of light at its end while it runs; a letter that reaches down to it has room.
  float run = uLine.x + uLine.z;
  float y = abs(vAt.y - uLine.y);
  float line = smoothstep(1.35, .55, y) * smoothstep(uLine.x - .5, uLine.x + .5, vAt.x) * smoothstep(run + .5, run - .5, vAt.x);
  vec2 word = vec2(vAt.x - uPlate.x, uLine.y - uPlate.y) / uPage;
  line *= 1. - smoothstep(.02, .14, letters(word, 2.6) * uSaid * uSkip);
  float bead = uLine.w * exp(-pow(length((vAt - vec2(run, uLine.y)) * vec2(.16, .4)), 1.1));
  vec3 g = uAccent;
  c = mix(c, g * (.75 + .5 * exp(-abs(vAt.x - uLamp.x) / 160.) * uBright), line);
  c += vec3(1., .88, .62) * bead;
  float whole = max(a, max(line, bead) * step(uOpen, .5));
  colour = vec4(clamp(c, 0., 1.) * whole, whole + s * (1. - whole)) * uSolid;
}
`;

class MovingType implements FilmDrawing {
  private readonly solid: Solid;
  private readonly programs: Record<'face' | 'side' | 'shade' | 'plate', Program>;
  private readonly square: Mesh;
  /** The letters of the words up, and of the ones before them while a name changes. */
  private cut: { key: string; letters: SolidLetters }[] = [];

  constructor(
    private readonly gl: WebGL2RenderingContext,
    private readonly kit: FilmKit,
  ) {
    this.solid = new Solid(gl);
    this.programs = {
      face: program(gl, kit, FACE_VERTEX, FACE),
      side: program(gl, kit, SIDE_VERTEX, SIDE),
      shade: program(gl, kit, SHADE_VERTEX, SHADE),
      plate: program(gl, kit, PLATE_VERTEX, PLATE),
    };
    this.square = sheet(gl, 1, 1);
  }

  ready(frame: FilmFrame, view: FilmPlace): boolean {
    const { programs } = this;
    const { faces, sides } = this.letters(frame, view.pixels);
    return this.solid.ready(placeOf(frame, view), [
      [programs.plate, this.square],
      [programs.shade, faces],
      ...sides.slice(0, 1).map((some) => [programs.side, some, this.gl.TRIANGLE_STRIP] as const),
      [programs.face, faces],
    ]);
  }

  paint(frame: FilmFrame, view: FilmPlace): void {
    const { solid, programs } = this;
    const { colours, opacity } = frame;
    const place = placeOf(frame, view);
    const { come, go } = progress(frame);
    const name = nameOf(frame.words);
    const letters = this.letters(frame, view.pixels);
    const start = place.x + name.x;
    // The light passes along the row as the letters turn, and once more, quicker, as they go.
    const pass = go > 0 ? ramp(go, 0, 0.95) : clamp((come - 0.1) / 0.86);
    const bright =
      go > 0 ? ramp(go, 0, 0.12) * (1 - ramp(go, 0.8, 1)) : ramp(come, 0.04, 0.2) * (1 - ramp(come, 0.86, 1));
    const open = out3(come / 0.3) * (1 - ramp(go, 0.6, 0.94));
    const end = place.x + place.w - PAD;
    const from = mix(start, end, ramp(go, 0.5, 1));
    const to = mix(start, end, out3((come - 0.5) / 0.46));
    const bead =
      go > 0
        ? ramp(go, 0.5, 0.6) * (1 - ramp(go, 0.92, 1))
        : ramp(come, 0.5, 0.56) * (1 - ramp(come, 0.88, 1));
    const [red, green, blue] = tone(colours.ground);
    const tell = (p: Program) =>
      p
        .use()
        .place(place)
        // The viewer stands a little above and left of the row: the letters' lit sides are seen at rest too.
        .set('uEye', place.x + place.w * 0.5 - 560, place.y - 900)
        .set('uAt', place.x, place.y)
        .set('uCome', come)
        .set('uGo', go)
        .set('uMiddle', name.middle)
        .set('uLamp', mix(start - 260, start + name.width + 420, pass), place.y - 40, 210)
        .set('uBright', bright)
        .set('uPale', ramp(red * 0.3 + green * 0.59 + blue * 0.11, 0.45, 0.8))
        .set('uSaid', drawnWords(frame, place));

    solid.begin(place);
    tell(programs.plate)
      .set('uGround', ...tone(colours.ground))
      .set('uAccent', ...tone(colours.light))
      .set('uOpen', open)
      .set('uSolid', opacity)
      .set('uLine', from, place.y + name.line, Math.max(0, to - from), bead)
      .set('uPage', frame.words.w, frame.words.h)
      .set('uSkip', ramp(come, 0.3, 0.6) * (1 - ramp(go, 0.1, 0.5)))
      .texture('uText', 0, this.kit.words(frame, view.pixels));
    this.square.draw();
    tell(programs.shade).set('uOpen', open).texture('uText', 0, letters.texture);
    letters.faces.draw();
    solid.deep(true);
    tell(programs.side);
    for (const some of letters.sides) some.draw(this.gl.TRIANGLE_STRIP);
    tell(programs.face)
      .set('uInk', ...tone(colours.ink))
      .set('uOwnInk', moving(frame) ? 1 : 0)
      .texture('uText', 0, letters.texture);
    letters.faces.draw();
    solid.end();
  }

  /** Those of the words up, cut as far as they are seen: evenly over the coming, each a little before its turn. */
  private letters(frame: FilmFrame, pixels: number): SolidLetters {
    const { words } = frame;
    const rows = words.rows.filter((row) => row.line === words.rows[0]?.line);
    const key = JSON.stringify([rows, pixels]);
    let one = this.cut.find((cut) => cut.key === key);
    if (!one) {
      one = { key, letters: solidLetters(this.gl, rows, pixels) };
      this.cut.unshift(one);
      for (const old of this.cut.splice(2)) old.letters.free();
    }
    one.letters.until(frame.phase === 'in' ? progress(frame).come / 0.46 : 1);
    return one.letters;
  }
}

const PAD = 60;

/** The name on its plate: its left end and width, its letters' middle height, and the hairline's height under it. */
function nameOf({ rows, h }: FilmWords): { x: number; width: number; middle: number; line: number } {
  const own = rows.filter((row) => row.line === rows[0]?.line);
  const [first, last] = [own[0], own.at(-1)];
  const next = rows.find((row) => row.line !== first?.line);
  if (!first || !last) return { x: 0, width: 1, middle: h / 2, line: h };
  return {
    x: Math.min(...own.map((row) => row.x)),
    width: Math.max(...own.map((row) => row.width)),
    middle: (first.baseline + last.baseline) / 2 - first.size * 0.34,
    line: next
      ? mix(last.baseline, next.baseline - next.size * 0.74, 0.62)
      : Math.min(h - 12, last.baseline + last.size * 0.4),
  };
}

export const movingType: Film = {
  font: 'Montserrat',
  type: [
    [70, 700, 0],
    [30, 400, 0.02],
    [25, 400, 0.02],
  ],
  pad: [36, PAD, 40, PAD],
  bleed: [150, 380, 90, 150],
  colours: { ground: '#0e0d0d', ink: '#fff6e3', light: '#f2bd61' },
  line: ({ ink }) => ({ color: ink }),
  words(frame, line) {
    // The name's letters are the drawing's own while they turn.
    if (line === 0) return wordsAtRest(frame);
    const { phase, ms, inMs, outMs } = frame;
    if (phase === 'rest') return { opacity: 1 };
    if (phase === 'out') return { opacity: 1 - smooth(part(ms, outMs * 0.05 * line, outMs * 0.4)) };
    const t = part(ms, inMs * (0.6 + line * 0.06), inMs * (0.86 + line * 0.06));
    return { opacity: smooth(t), y: 14 * (1 - easeOut(t)) };
  },
  card: ({ ground, light }) => ({
    borderRadius: 'calc(var(--film) * 5)',
    background: `linear-gradient(110deg, color-mix(in srgb, ${ground} 88%, #ffffff), ${ground} 45%)`,
    boxShadow: `inset 0 0 0 calc(var(--film) * 1.5) ${light}, 0 calc(var(--film) * 12) calc(var(--film) * 24) rgba(0, 0, 0, 0.45)`,
  }),
  make: (gl, kit) => new MovingType(gl, kit),
};
