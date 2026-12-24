import {
  clamp,
  mix,
  type Film,
  type FilmColours,
  type FilmDrawing,
  type FilmFrame,
  type FilmKit,
  type FilmPlace,
} from './film';
import {
  CAMERA,
  FLYING,
  deeper,
  EYE,
  in2,
  inOut3,
  MATTER,
  Mesh,
  out3,
  moving,
  placeOf,
  type Program,
  program,
  progress,
  ramp,
  type Rgb,
  sheet,
  Solid,
  tone,
  WORDS,
  wordsAtRest,
} from './solid';

/*
 * Folded paper: a small red packet of fine paper lands and opens along its creases, fold after fold, each panel
 * catching the light as it comes round; then the half folded over the words swings down, its ivory inside bright, and
 * they stand there, pressed into the sheet. It goes as paper does in good hands: folded shut, pleated together, turned
 * once, a crane, and the crane flies out of the picture.
 *
 * Every panel is stiff: a crease is the only place anything turns, so the sheet is one sheet at every moment.
 */

/** The most columns of panels a sheet is folded in. */
const MOST = 8;

const SHEET_VERTEX = `
${CAMERA}
uniform vec4 uPlate;
uniform float uCrease;        // how far down the sheet its one long crease lies
uniform float uFlap;          // how far the lower half is folded up over the words: 0 flat, pi folded
uniform float uAcross;        // how wide a column is
uniform vec4 uColumn[${String(MOST)}]; // each column's crease: x, z, and which way its paper runs (cos, sin)
uniform vec4 uBend[${String(MOST)}];   // how much it bellies in the air; how far folded; layers of it here; the next one's fold
uniform vec4 uWhole;          // the whole packet: moved by x, y, z, turned about the picture's axis
uniform vec2 uSpin;           // turned about its own upright axis, about x
layout(location = 0) in vec2 aAt;
layout(location = 1) in vec2 aPanel; // column, 0 upper or 1 lower
out vec2 vAt;
out vec3 vNormal;
out vec3 vEye;
out vec4 vFold;
void main() {
  int k = int(aPanel.x);
  vec4 c = uColumn[k];
  vec4 b = uBend[k];
  float x = aAt.x * uAcross;
  float y, z = 0.;
  vec3 n = vec3(0, 0, 1);
  if (aPanel.y < .5) y = aAt.y * uCrease;
  else {
    float d = aAt.y * (uPlate.w - uCrease);
    float belly = sin(uFlap) * 10. * sin(3.1416 * aAt.y);
    y = uCrease + d * cos(uFlap) + belly * sin(uFlap);
    z = d * sin(uFlap) - belly * cos(uFlap) + .8 * step(.02, uFlap);
    n = vec3(0, -sin(uFlap), cos(uFlap));
    // Folded over, its panels meet above the creases of the half below.
    x += (aAt.x * 2. - 1.) * .9 * step(.02, uFlap);
  }
  // The belly of a panel in the air, and a hair between two layers.
  z += b.x * sin(3.1416 * aAt.x);
  float lean = b.x * 3.1416 * cos(3.1416 * aAt.x) / uAcross;
  n = normalize(vec3(n.x - lean, n.y, n.z));
  vec3 p = vec3(c.x + x * c.z - z * c.w, uPlate.y + y, c.y + x * c.w + z * c.z);
  n = vec3(n.x * c.z - n.z * c.w, n.y, n.x * c.w + n.z * c.z);
  vec3 m = vec3(uPlate.x + uPlate.z * .5, uPlate.y + uCrease * .5, 0);
  vAt = vec2(float(k) * uAcross + x, aPanel.y < .5 ? aAt.y * uCrease : uCrease + aAt.y * (uPlate.w - uCrease));
  // The packet as one piece.
  vec3 q = p - vec3(uSpin.y > 90. ? m.x : uPlate.x + uAcross * .5, m.y, 0);
  vec3 o = p - q;
  float cs = cos(uSpin.x), ss = sin(uSpin.x);
  q = vec3(q.x * cs + q.z * ss, q.y, -q.x * ss + q.z * cs);
  n = vec3(n.x * cs + n.z * ss, n.y, -n.x * ss + n.z * cs);
  float cz = cos(uWhole.w), sz = sin(uWhole.w);
  q = vec3(q.x * cz - q.y * sz, q.x * sz + q.y * cz, q.z);
  n = vec3(n.x * cz - n.y * sz, n.x * sz + n.y * cz, n.z);
  p = o + q + uWhole.xyz;
  vNormal = n;
  vEye = vec3(uEye, ${EYE.toFixed(1)}) - p;
  vFold = vec4(b.yzw, aAt.x);
  gl_Position = seen(p);
}
`;

const PAPER = `
/** Fine paper, a little uneven, lit from above left: its lit side is near white, its far side warm grey. */
vec3 paperLight(vec3 c, vec3 n, vec3 eye) {
  float d = dot(n, LIGHT);
  float h = max(0., dot(n, normalize(LIGHT + normalize(eye))));
  float k = 1.02 * max(0., d);
  // Never burnt out: past its own white it only grows a little lighter.
  k = min(k, .62) + max(0., k - .62) * .22;
  vec3 lit = c * (vec3(.38, .39, .42) + vec3(.98, .96, .92) * k);
  return lit + vec3(1., .97, .9) * pow(h, 18.) * .07;
}
float fibre(vec2 m) {
  return (noise(m * vec2(.35, .9)) - .5) * .05 + (noise(m * 1.7) - .5) * .045 + (noise(m * .021) - .5) * .05;
}
/** The back: block-printed, small gold flowers in rows and a dot between them. */
vec3 back(vec2 m, vec3 red, vec3 accent) {
  vec2 cell = vec2(24., 21.);
  float row = floor(m.y / cell.y);
  vec2 q = mod(m + vec2(mod(row, 2.) * cell.x * .5, 0), cell) - cell * .5;
  float px = fwidth(m.x) + fwidth(m.y);
  float r = length(q), a = atan(q.y, q.x);
  float flower = r - (2.7 + 2.3 * cos(a * 4.));
  float g = smoothstep(px * .6, -px * .6, flower) * smoothstep(-px * .5, px * .5, r - .8);
  float bead = length(vec2(cell.x * .5 - abs(q.x), q.y)) - .95;
  g = max(g, smoothstep(px * .5, -px * .5, bead) * .7);
  return mix(red * (1. + .10 * sin(m.x * 1.9) * sin(m.y * 1.9)), accent * vec3(1.02, .94, .82), g * .86);
}
`;

const SHEET = `
${MATTER}
${WORDS}
${PAPER}
uniform vec4 uPlate;
uniform vec2 uPage;
uniform float uSaid;
uniform vec3 uGround;
uniform vec3 uBack;
uniform vec3 uInk;
uniform vec3 uAccent;
uniform float uCrease;
uniform float uAcross;
uniform float uCreased; // how plain the creases still are
uniform float uOwnInk;  // the words' ink, while the page's own words are not there
uniform float uSolid;
in vec2 vAt;
in vec3 vNormal;
in vec3 vEye;
in vec4 vFold;
out vec4 colour;
void main() {
  vec3 n = normalize(vNormal);
  bool front = dot(n, vEye) > 0.;
  vec2 m = vAt;
  vec3 c;
  float f = fibre(m);
  if (front) {
    vec2 w = m / uPage;
    float t = letters(w, 0.) * uSaid;
    // Pressed in: the paper goes down towards a letter, so its far edges face the light.
    n = normalize(n + vec3(slope(w, 1.8 / uPage), 0) * .7 * uSaid + vec3(f * .7, f * .5, 0));
    c = uGround * (1. + f * .55);
    // A line of gold leaf round the sheet, pressed in as well.
    vec2 e2 = min(m, uPlate.zw - m);
    float e = min(e2.x, e2.y);
    float g1 = fwidth(e);
    float leaf = smoothstep(.95 + g1, .95 - g1 * .2, abs(e - 15.)) + smoothstep(.5 + g1, .5, abs(e - 20.)) * .65;
    c = mix(c, gold(normalize(n + vec3(f * 2., f * 2., 0))) * uAccent / vec3(.83, .69, .22), clamp(leaf, 0., 1.) * .92);
    c = paperLight(c, n, vEye);
    c = mix(c, uInk * (.75 + .4 * max(0., dot(n, LIGHT))), t * uOwnInk);
    // Creases: a thread of shadow beside a thread of light.
    float near = m.x - round(m.x / uAcross) * uAcross;
    float inner = step(uAcross * .5, m.x) * step(m.x, uPlate.z - uAcross * .5);
    float low = m.y - uCrease;
    float crease = (exp(-abs(near - .8) * 1.1) * .15 - exp(-abs(near + 1.2) * .9) * .20) * inner;
    crease += exp(-abs(low - .9) * 1.) * .13 - exp(-abs(low + 1.2) * .8) * .17;
    c *= 1. + crease * uCreased * (1. - t);
  } else {
    n = -n;
    n = normalize(n + vec3(f * .6, f * .5, 0));
    c = paperLight(back(m, uBack, uAccent) * (1. + f * .8), n, vEye);
  }
  // What stands over a panel shades it: the next fold not yet open.
  float over = smoothstep(.35, 1., vFold.z) * smoothstep(0., 1., vFold.w);
  c *= 1. - .34 * over * (front ? 1. : .4);
  // The sheet's cut edge: a thickness, seen as a line of light.
  vec2 e3 = min(m, uPlate.zw - m);
  c += .16 * smoothstep(1.6, .4, min(e3.x, e3.y)) * (front ? 1. : .5);
  colour = vec4(clamp(c, 0., 1.) * uSolid, uSolid);
}
`;

const CRANE_VERTEX = `
${CAMERA}
uniform vec3 uPoint[18];
layout(location = 0) in vec3 aPoint; // this corner, and the two others of its face
layout(location = 1) in vec2 aFlat;  // where it is on the sheet
out vec3 vNormal;
out vec3 vEye;
out vec2 vAt;
void main() {
  vec3 a = uPoint[int(aPoint.x)], b = uPoint[int(aPoint.y)], c = uPoint[int(aPoint.z)];
  vNormal = cross(b - a, c - a);
  vEye = vec3(uEye, ${EYE.toFixed(1)}) - a;
  vAt = aFlat;
  gl_Position = seen(a);
}
`;
const CRANE = `
${MATTER}
${FLYING}
${PAPER}
uniform vec3 uBack;
uniform vec3 uAccent;
uniform float uSolid;
in vec3 vNormal;
in vec3 vEye;
in vec2 vAt;
out vec4 colour;
void main() {
  vec3 n = normalize(vNormal);
  if (dot(n, vEye) < 0.) n = -n;
  float f = fibre(vAt);
  vec3 c = paperLight(back(vAt * 1.5, uBack, uAccent) * (1. + f), n, vEye);
  // Light comes a little through one sheet of paper.
  c += uBack * .16 * max(0., -dot(n, LIGHT));
  float a = uSolid * inSight();
  colour = vec4(clamp(c, 0., 1.) * a, a);
}
`;

const SHADE_VERTEX = `
${CAMERA}
layout(location = 0) in vec2 aAt;
uniform vec4 uBox;
out vec2 vAt;
void main() { vAt = uBox.xy + (aAt * 2. - 1.) * (uBox.zw + 80.); gl_Position = seen(vec3(vAt, 0)); }
`;
const SHADE = `
${MATTER}
uniform vec4 uBox;
uniform float uDark;
uniform float uSoft;
in vec2 vAt;
out vec4 colour;
void main() { colour = vec4(0, 0, 0, shade(vAt, uBox.xy, uBox.zw, uSoft) * uDark); }
`;

/** The paper's back, where the design's own colours are used. */
const RED: Rgb = [0.6, 0.075, 0.085];
const OWN: FilmColours = { ground: '#f9f2e4', ink: '#1c1a29', light: '#d9a145' };

type Point = readonly [x: number, y: number, z: number];

/** The crane's corners, its wings but for: 150 long from beak to tail, its middle at 0. */
const BIRD: readonly Point[] = [
  [20, -2, 0], // 0 where the wings begin on its back
  [-20, -2, 0], // 1 and end
  [0, 27, 0], // 2 keel
  [11, -8, 6], // 3 the neck's foot, two sides
  [11, -8, -6], // 4
  [68, -47, 0], // 5 top of the neck
  [93, -30, 0], // 6 beak
  [55, -30, 0], // 7 throat
  [-11, -8, 6], // 8 the tail's foot, two sides
  [-11, -8, -6], // 9
  [-80, -46, 0], // 10 tip of the tail
  [0, -16, 0], // 11 the hump between its wings
];
/** Its faces, by their corners; 12 to 14 are the wing towards the hall (front and rear of its joint, tip), 15 to 17 the other. */
const FACES: readonly Point[] = [
  [2, 3, 8],
  [2, 9, 4],
  [3, 11, 8],
  [4, 9, 11],
  [2, 5, 3],
  [2, 4, 5],
  [3, 5, 4],
  [5, 6, 7],
  [2, 8, 10],
  [2, 10, 9],
  [8, 9, 10],
  [0, 12, 1],
  [1, 12, 13],
  [12, 14, 13],
  [0, 1, 15],
  [1, 16, 15],
  [15, 16, 17],
];
/** From a wing's root to its joint, and on to its tip. */
const WING = [46, 64] as const;

/**
 * The crane's points at a moment: `open` from pressed together to wings out, its wings held up by `beat` (radians; the
 * outer half follows by `trail`), its back shown by `bank`, turned by `yaw`, its beak up by `climb`.
 */
function cranePoints(
  open: number,
  [beat, trail]: readonly [number, number],
  [bank, yaw, climb]: Point,
  size: number,
  at: Point,
): number[] {
  const points: Point[] = BIRD.map(([x, y, z], i) =>
    // Pressed together, neck and tail stand up along the wings.
    i === 5 || i === 6 || i === 7 || i === 10
      ? [mix(x * 0.24, x, open), mix(y - 16, y, open), z]
      : [x, y, z * open],
  );
  for (const side of [1, -1]) {
    const [y1, z1] = [-Math.sin(beat) * WING[0], side * Math.cos(beat) * WING[0]];
    points.push([15, y1 - 5, z1], [-15, y1 - 5, z1]);
    points.push([-13, y1 - 5 - Math.sin(trail) * WING[1], z1 + side * Math.cos(trail) * WING[1]]);
  }
  const k = size / 150;
  const [cb, sb, cy, sy, cc, sc] = [bank, yaw, climb].flatMap((a) => [Math.cos(a), Math.sin(a)]) as [
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  return points.flatMap(([x, y, z]) => {
    const [y1, z1] = [y * cb + z * sb, -y * sb + z * cb];
    const [x2, z2] = [x * cy - z1 * sy, x * sy + z1 * cy];
    return [at[0] + (x2 * cc + y1 * sc) * k, at[1] + (y1 * cc - x2 * sc) * k, at[2] + z2 * k];
  });
}

/** How many panels a sheet so wide is folded into. */
const columnsOf = (wide: number): number => Math.max(4, Math.min(MOST, Math.round(wide / 178)));

class Paper implements FilmDrawing {
  private readonly solid: Solid;
  private readonly sheet: Program;
  private readonly crane: Program;
  private readonly shade: Program;
  private readonly bird: Mesh;
  private readonly square: Mesh;
  private panels: { columns: number; mesh: Mesh } | null = null;

  constructor(
    private readonly gl: WebGL2RenderingContext,
    private readonly kit: FilmKit,
  ) {
    this.solid = new Solid(gl);
    this.sheet = program(gl, kit, SHEET_VERTEX, SHEET);
    this.crane = program(gl, kit, CRANE_VERTEX, CRANE);
    this.shade = program(gl, kit, SHADE_VERTEX, SHADE);
    this.square = sheet(gl, 1, 1);
    const flat = (i: number): readonly [number, number] => {
      const [x = 0, y = 0] = BIRD[i] ?? [];
      if (i < 12) return [x, y];
      return i % 3 === 2 ? [-13, WING[0] + WING[1]] : [i % 3 === 0 ? 15 : -15, WING[0]];
    };
    const corners = FACES.flatMap(([a, b, c]) => [
      a,
      b,
      c,
      ...flat(a),
      b,
      c,
      a,
      ...flat(b),
      c,
      a,
      b,
      ...flat(c),
    ]);
    this.bird = new Mesh(gl).data(0, [3, 2], new Float32Array(corners));
  }

  ready(frame: FilmFrame, view: FilmPlace): boolean {
    return this.solid.ready(placeOf(frame, view), [
      [this.shade, this.square],
      [this.sheet, this.mesh(columnsOf(frame.box.w))],
      [this.crane, this.bird],
    ]);
  }

  paint(frame: FilmFrame, view: FilmPlace): void {
    const { solid } = this;
    const { colours, opacity, phase } = frame;
    const place = placeOf(frame, view);
    const { come, go } = progress(frame);
    const words = this.kit.words(frame, view.pixels);
    const crease = creaseOf(frame);
    const [ground, light] = [tone(colours.ground), tone(colours.light)];
    const back = colours === OWN ? RED : deeper(light, 0.8);
    const columns = columnsOf(place.w);
    const across = place.w / columns;
    const mesh = this.mesh(columns);

    // Each crease's fold: closed (pi) to flat on the way in, pleated this way and that on the way out.
    const step = 0.27 / Math.max(1, columns - 2);
    const fold: number[] = [0];
    const speed: number[] = [0];
    for (let k = 1; k < columns; k++) {
      const t = (come - 0.08 - (k - 1) * step) / 0.24;
      const land = clamp(t);
      const bounce = 0.1 * Math.sin(Math.PI * clamp((t - 0.82) / 0.55)) ** 2;
      fold.push(go > 0 ? 0 : Math.PI * (1 - inOut3(land)) + (t > 0.82 ? bounce : 0));
      speed.push(go > 0 ? 0 : Math.sin(Math.PI * land));
    }
    const pleat = 1.5 * inOut3((go - 0.11) / 0.24);
    let x = place.x,
      z = 0,
      turned = 0;
    const at: number[] = [],
      bend: number[] = [];
    if (go > 0) {
      // Pleated towards its own middle.
      x = place.x + (place.w / 2) * (1 - Math.cos(pleat));
      z = -Math.sin(pleat) * across * 0.5;
      turned = pleat;
    }
    for (let k = 0; k < columns; k++) {
      if (go > 0) turned = k % 2 === 0 ? pleat : -pleat;
      else turned += fold[k] ?? 0;
      const c = Math.cos(turned),
        s = Math.sin(turned);
      at.push(x, z, c, s);
      bend.push(
        -15 * (speed[k] ?? 0),
        (fold[k] ?? 0) / Math.PI,
        0,
        go > 0 ? 0 : (fold[k + 1] ?? 0) / Math.PI,
      );
      x += across * c;
      z += across * s;
      // One layer lies on the next, not in it.
      if (go === 0 && (fold[k + 1] ?? 0) > 3) z += 2;
    }
    for (let k = columns; k < MOST; k++) {
      at.push(0, 0, 1, 0);
      bend.push(0, 0, 0, 0);
    }
    const flapT = (come - 0.54) / 0.4;
    const flap =
      go > 0
        ? Math.PI * inOut3(go / 0.17)
        : Math.PI * (1 - inOut3(flapT)) +
          (flapT > 0.85 ? 0.12 * Math.sin(Math.PI * clamp((flapT - 0.85) / 0.29)) ** 2 : 0);

    const land = out3(come / 0.18);
    const spin = go > 0 ? 1.5708 * in2((go - 0.2) / 0.15) : -1.15 * (1 - land);
    const middle = place.x + place.w / 2;
    const high = place.y + crease / 2;

    solid.begin(place);
    // The shadow on the picture behind: of what is open, higher and softer while it is in the air.
    const openTo =
      go > 0
        ? middle + (place.w / 2) * Math.cos(pleat)
        : place.x + across * (1 + sum(fold.slice(1).map((f) => clamp(Math.cos(f)))));
    const openFrom = go > 0 ? middle - (place.w / 2) * Math.cos(pleat) : place.x;
    const down = Math.max(crease, crease + (place.h - crease) * Math.cos(flap));
    const air = go > 0 ? ramp(go, 0, 0.3) : 1 - land;
    this.shade
      .use()
      .place(place)
      .set(
        'uBox',
        (openFrom + openTo) / 2 + 9 + 30 * air - (go > 0 ? 0 : 260 * (1 - land)),
        place.y + down / 2 + 12 + 34 * air,
        Math.max(8, (openTo - openFrom) / 2 - 4),
        Math.max(8, down / 2 - 4),
      )
      .set('uDark', 0.4 * opacity * (1 - 0.4 * air) * (1 - ramp(go, 0.24, 0.37)))
      .set('uSoft', 22 + 22 * air);
    this.square.draw();

    solid.deep(true);
    if (go < 0.355) {
      const p = this.sheet.use().place(place);
      p.set('uCrease', crease).set('uFlap', flap).set('uAcross', across);
      p.vectors('uColumn', 4, at).vectors('uBend', 4, bend);
      p.set(
        'uWhole',
        go > 0 ? 0 : -330 * (1 - land),
        go > 0 ? -22 * ramp(go, 0.12, 0.35) : -130 * (1 - land),
        go > 0 ? 0 : 330 * (1 - land),
        go > 0 ? 0 : -0.32 * (1 - land),
      )
        .set('uSpin', spin, go > 0 ? 100 : 0)
        .set('uPage', frame.words.w, frame.words.h)
        .set('uSaid', frame.said)
        .set('uGround', ...ground)
        .set('uBack', ...back)
        .set('uInk', ...tone(colours.ink))
        .set('uAccent', ...light)
        .set('uCreased', go > 0 ? 1 : mix(1.5, 0.75, ramp(come, 0.7, 1)))
        .set('uOwnInk', moving(frame) ? 1 : 0)
        .set('uSolid', opacity)
        .texture('uText', 0, words);
      mesh.draw();
    }
    if (go > 0.345) {
      const t = (go - 0.345) / 0.655;
      const open = out3(t / 0.42);
      const away = clamp((t - 0.1) / 0.9) ** 1.6;
      const wings = (late: number) =>
        mix(1.5, 0.34, open) + 0.56 * Math.sin((t - 0.2 - late) * 13) * ramp(t, 0.14, 0.34);
      // From the pleats' own place, up in an arc and out past the picture's side.
      const points = cranePoints(
        open,
        [wings(0), wings(0.035) - 0.12 * open],
        [0.62 * open, mix(1.5708, 0.34, open), mix(0, 0.3, ramp(t, 0.1, 0.6))],
        mix(crease * 1.15, 270, ramp(t, 0, 0.5)),
        [
          middle + (place.w / 2 + frame.margin.right + 210) * away,
          high -
            22 -
            60 * ramp(t, 0.04, 0.4) -
            (high - 120) * 0.48 * ramp(t, 0.1, 1.1) -
            12 * wings(0.1) * open,
          420 * away,
        ],
      );
      this.crane
        .use()
        .place(place)
        .vectors('uPoint', 3, points)
        .set('uBack', ...back)
        .set('uAccent', ...light)
        .set('uSolid', opacity);
      this.bird.draw();
    }
    solid.end();
  }

  private mesh(columns: number): Mesh {
    if (this.panels?.columns === columns) return this.panels.mesh;
    this.panels?.mesh.free();
    const which: number[] = [];
    for (let k = 0; k < columns; k++) which.push(k, 0, k, 1);
    const mesh = sheet(this.gl, 14, 6).data(1, [2], new Float32Array(which), true);
    this.panels = { columns, mesh };
    return mesh;
  }
}

const sum = (v: readonly number[]): number => v.reduce((a, b) => a + b, 0);

/** Where the long crease lies on the plate: between the name and what stands under it. */
function creaseOf({ words: { rows }, box }: FilmFrame): number {
  const first = rows.filter((row) => row.line === rows[0]?.line).at(-1);
  const next = rows.find((row) => row.line !== first?.line);
  if (!first || !next) return box.h / 2;
  return (first.baseline + first.size * 0.24 + next.baseline - next.size * 0.8) / 2;
}

export const paper: Film = {
  font: 'Noto Serif',
  type: [
    [56, 700, 0],
    [30, 400, 0.01],
    [26, 400, 0.01],
  ],
  pad: [46, 74, 48, 74],
  bleed: [400, 1700, 100, 200],
  colours: OWN,
  line: ({ ink }) => ({ color: ink }),
  // While it folds, the words are the paper's own print.
  words: wordsAtRest,
  card: ({ ground, light }) => ({
    background: ground,
    outline: `calc(var(--film) * 1.5) solid ${light}`,
    outlineOffset: 'calc(var(--film) * -16)',
    boxShadow: '0 calc(var(--film) * 10) calc(var(--film) * 24) rgba(0, 0, 0, 0.4)',
  }),
  make: (gl, kit) => new Paper(gl, kit),
};
