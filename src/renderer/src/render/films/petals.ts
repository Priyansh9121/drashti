import {
  clamp,
  part,
  smooth,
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
  chances,
  deeper,
  MATTER,
  type Mesh,
  type Place,
  placeOf,
  type Program,
  program,
  progress,
  type Rgb,
  sheet,
  Solid,
  tone,
} from './solid';

/*
 * Petals: a gust brings marigold and rose petals from the left. They lay themselves down as they pass: pale rose petals
 * into a ground, marigolds head by head into a garland round it, red rose petals between. The words stand clear in the
 * middle. A second gust takes them all.
 *
 * Every petal is one small bent sheet with a place of its own; where it is in the air is worked out from the time alone.
 */

/** The red petals, where the design's own colours are used. */
const ROSE: Rgb = [0.62, 0.055, 0.09];
const OWN: FilmColours = { ground: '#fbf1df', ink: '#3c110b', light: '#fa8f14' };

const VERTEX = `
${CAMERA}
uniform vec4 uPlate;
uniform float uCome;
uniform float uGo;
layout(location = 0) in vec2 aAt;
layout(location = 1) in vec4 aHome;   // x, y, height over the ground, turned by
layout(location = 2) in vec4 aShape;  // length, width, how cupped, which kind (0 pale, 1 marigold, 2 red)
layout(location = 3) in vec4 aChance; // four chances of its own
out vec2 vAt;
out vec3 vNormal;
out vec3 vWhere;
out vec4 vKind;
out float vAir;
vec3 bend(vec2 at) {
  float s = at.x * 2. - 1., t = at.y;
  float round_ = pow(max(0., sin(3.1416 * pow(clamp(t, 0., 1.), aShape.w == 1. ? .82 : .62))), .72);
  float half_ = aShape.y * .5 * mix(.16, 1., round_);
  vec3 p = vec3(s * half_, (t - .12) * aShape.x, 0);
  // A rose petal has a small dent at its tip; a marigold's is ruffled.
  if (aShape.w == 1.) { p.y += sin(s * 7. + aChance.x * 6.) * aShape.x * .05 * t; p.z += sin(s * 5. + aChance.y * 9.) * aShape.y * .14 * t; }
  else p.y -= exp(-s * s * 7.) * smoothstep(.7, 1., t) * aShape.x * .07;
  p.z += aShape.z * aShape.y * (s * s * .5 - .1) + aShape.z * aShape.x * .30 * t * t;
  return p;
}
vec3 turn(vec3 p, vec3 axis, float a) { return p * cos(a) + cross(axis, p) * sin(a) + axis * dot(axis, p) * (1. - cos(a)); }
vec3 lie(vec3 p, float air, float gone) {
  // In the air it tumbles about an axis of its own; as it lands it turns flat.
  vec3 axis = normalize(vec3(aChance.x - .5, aChance.y * .7 + .2, aChance.z - .5));
  p = turn(p, vec3(0, 0, 1), aHome.w);
  float a = air * (5.5 + 5. * aChance.w) + gone * (4. + 6. * aChance.z);
  return turn(p, axis, a);
}
void main() {
  float across = clamp((aHome.x - uPlate.x) / uPlate.z, -.1, 1.1);
  float layer = aShape.w == 0. ? 0. : .10;
  float lands = .37 + layer + .36 * across + .12 * aChance.x;
  float t = clamp((uCome - lands + .44) / .44, 0., 1.);
  float air = pow(1. - t, 1.7);
  float leaves = .30 * across + .16 * aChance.y + (aShape.w == 0. ? .10 : 0.);
  float g = clamp((uGo - leaves) / .52, 0., 1.);
  float gone = g * g;
  vec3 home = vec3(aHome.xy, aHome.z);
  float swing = sin(aChance.z * 6.28 + air * 5.) * air;
  vec3 from = vec3(-(aHome.x + 70.) - 260. * aChance.y, -210. + 330. * aChance.w - 120. * aChance.x, 60. + 420. * aChance.z * aChance.z);
  vec3 p = home + from * vec3(air, air, sin(3.1416 * min(1., air * 1.2)) * .8 + air * .2) + vec3(0, swing * 75., swing * 40.);
  p += vec3(uCanvas.x * (.95 + .35 * aChance.x) * gone, (-120. - 330. * aChance.z) * gone + sin(g * 7. + aChance.x * 6.) * 40. * g, 340. * aChance.w * g);
  vec2 d = vec2(.06, 0);
  vec3 b = lie(bend(aAt), air, gone);
  vec3 dx = lie(bend(aAt + d.xy), air, gone) - lie(bend(aAt - d.xy), air, gone);
  vec3 dy = lie(bend(aAt + d.yx), air, gone) - lie(bend(aAt - d.yx), air, gone);
  vNormal = cross(dx, dy);
  vAt = aAt;
  vWhere = p + b;
  vKind = vec4(aShape.w, aChance.x, aChance.y, aHome.z);
  vAir = max(air, g);
  gl_Position = seen(p + b);
}
`;
const FRAGMENT = `
${MATTER}
${FLYING}
uniform vec4 uPlate;
uniform vec3 uGround;
uniform vec3 uAccent;
uniform vec3 uRose;
uniform float uSolid;
in vec2 vAt;
in vec3 vNormal;
in vec3 vWhere;
in vec4 vKind;
in float vAir;
out vec4 colour;
void main() {
  vec3 n = normalize(vNormal);
  bool under = n.z < 0.;
  if (under) n = -n;
  float s = vAt.x * 2. - 1., t = vAt.y;
  float d = dot(n, LIGHT);
  float vein = noise(vec2(s * 9. + vKind.y * 40., t * 2.5)) - .5;
  vec3 c;
  float soft = 1.;
  if (vKind.x == 0.) {
    c = uGround * (1. + (vKind.y - .5) * .05);
    c = mix(c, uRose * 1.5 + vec3(.25, .12, .1), smoothstep(.22, 0., t) * .10 + smoothstep(.6, 1.05, abs(s)) * .02);
    c += vein * .03;
    // Calm where the words stand.
    vec2 e = min(vWhere.xy - uPlate.xy, uPlate.xy + uPlate.zw - vWhere.xy);
    soft = mix(.24, 1., smoothstep(74., 26., min(e.x, e.y)));
    soft = max(soft, vAir);
  } else if (vKind.x == 1.) {
    c = mix(uAccent * vec3(.86, .52, .30), uAccent * vec3(1.05, 1.08, 1.3), smoothstep(.1, .95, t));
    c = mix(c, uAccent * vec3(1., .72, .4), vKind.z * .55);
    c += vein * .12;
  } else {
    c = mix(uRose * .62, uRose * 1.25, smoothstep(.0, .9, t)) + vein * .07 * uRose;
  }
  float lit = .40 + .72 * max(0., d) + .16 * max(0., n.z);
  // Pale petals are thin: light goes through them, and their shade is warm.
  if (vKind.x == 0.) { lit = mix(lit, 1., .42); c = mix(c * vec3(1., .93, .84), c, clamp(lit, 0., 1.)); }
  lit = mix(1., lit, soft);
  // Light comes through a petal in the air.
  vec3 through = c * c * .35 * vAir * (under ? 1. : .4);
  vec3 col = c * lit + through;
  col += vec3(1., .95, .88) * pow(max(0., dot(n, normalize(LIGHT + vec3(0, 0, 1)))), 24.) * (vKind.x == 0. ? .05 * soft : .16);
  // Darker at its foot and where another lies over it.
  col *= mix(1., mix(.72, 1., smoothstep(0., .45, t)), soft);
  float a = uSolid * inSight();
  colour = vec4(clamp(col, 0., 1.) * a, a);
}
`;

const BED_VERTEX = `
${CAMERA}
uniform vec4 uPlate;
layout(location = 0) in vec2 aAt;
out vec2 vAt;
void main() { vAt = uPlate.xy - 70. + aAt * (uPlate.zw + 140.); gl_Position = seen(vec3(vAt, -30)); }
`;
const BED = `
${MATTER}
uniform vec4 uPlate;
uniform vec3 uGround;
uniform float uCome;
uniform float uGo;
uniform float uSolid;
in vec2 vAt;
out vec4 colour;
void main() {
  float x = (vAt.x - uPlate.x) / uPlate.z + (noise(vAt * .03) - .5) * .16;
  float here = smoothstep(0., .13, (uCome - .32) / .46 - x) * (1. - smoothstep(0., .10, (uGo - .12) / .34 - x));
  vec2 q = abs(vAt - uPlate.xy - uPlate.zw * .5) - uPlate.zw * .5 + 30.;
  float d = length(max(q, 0.)) - 30. + (noise(vAt * .06) - .5) * 14.;
  float a = smoothstep(1., -1., d + 9.) * here;
  float s = shade(vAt, uPlate.xy + uPlate.zw * .5 + vec2(9, 13), uPlate.zw * .5 + 4., 26.) * .46 * here;
  colour = vec4(uGround * .93 * a, a + s * (1. - a)) * uSolid;
}
`;

/** The chances of one petal or head, told by where it belongs: it keeps them while the plate glides to another width. */
function chancesOf(part: number, n: number): () => number {
  let s = Math.imul(part * 4099 + n + 1, 0x9e3779b1);
  s = Math.imul(s ^ (s >>> 15), 0x85ebca6b);
  return chances(s ^ (s >>> 13));
}
/** What `chancesOf` calls a part: the red petals of the four sides (0 to 3), their marigolds (4 to 7), and these. */
const CORNERS = 8;
const GROUND = 9;

/** Every petal's home, shape and chances for a plate of this size: 12 numbers each, the pale ground first. */
export function petalsFor(plate: { x: number; y: number; w: number; h: number }): Float32Array {
  const out: number[] = [];
  const put = (
    random: () => number,
    x: number,
    y: number,
    z: number,
    turned: number,
    long: number,
    wide: number,
    cup: number,
    kind: number,
  ) => out.push(x, y, z, turned, long, wide, cup, kind, random(), random(), random(), random());
  // The ground: pale petals on a loose grid, each over its neighbour's foot.
  const step = 25;
  for (let row = 0; row * step < plate.h - 54; row++)
    for (let n = 0; n * (step + 5) < plate.w - 58; n++) {
      const random = chancesOf(GROUND + row, n);
      put(
        random,
        plate.x + 32 + (row % 2) * 9 + n * (step + 5) + (random() - 0.5) * 16,
        plate.y + 32 + row * step + (random() - 0.5) * 14,
        -14 + random() * 8,
        random() * 6.283,
        46 + random() * 16,
        38 + random() * 12,
        0.16 + random() * 0.2,
        0,
      );
    }
  // Round it, red petals half under the garland, then the marigolds, each head three rings of petals. Every side is laid
  // from its start, so a plate that grows only gets more at the end.
  const inset = 3;
  const [left, top, w, h] = [plate.x + inset, plate.y + inset, plate.w - inset * 2, plate.h - inset * 2];
  const sides = [
    { long: w, out_: -Math.PI / 2, at: (d: number) => [left + d, top] },
    { long: h, out_: 0, at: (d: number) => [left + w, top + d] },
    { long: w, out_: Math.PI / 2, at: (d: number) => [left + d, top + h] },
    { long: h, out_: Math.PI, at: (d: number) => [left, top + d] },
  ] as const;
  const head = (random: () => number, x: number, y: number, grown: number, over: number) => {
    const size = (0.86 + random() * 0.3) * grown;
    for (const [n, far, long, wide, lift, cup] of [
      [11, 10.5, 13, 11, 8, 0.3],
      [9, 5.8, 11.5, 9.5, 12, 0.65],
      [6, 2, 9, 7.5, 16, 1],
    ] as const) {
      const start = random() * 6.283;
      for (let k = 0; k < n; k++) {
        const a = start + (k / n) * 6.283 + (random() - 0.5) * 0.25;
        put(
          random,
          x + Math.cos(a) * far * size,
          y + Math.sin(a) * far * size,
          over + lift + random() * 2,
          a - Math.PI / 2,
          long * size * (0.9 + random() * 0.25),
          wide * size,
          cup,
          1,
        );
      }
    }
  };
  const pitch = 40;
  sides.forEach(({ long, out_, at }, side) => {
    for (let n = 0; (n + 0.4) * 15 < long; n++) {
      const random = chancesOf(side, n);
      const [x = 0, y = 0] = at((n + random() * 0.8) * 15);
      const way = out_ + (random() - 0.5) * 1.5 + (random() < 0.3 ? Math.PI : 0);
      put(
        random,
        x + Math.cos(way) * 9,
        y + Math.sin(way) * 9,
        2 + random() * 5,
        way - Math.PI / 2,
        31 + random() * 11,
        25 + random() * 9,
        0.35 + random() * 0.4,
        2,
      );
    }
    // The last one before the corner is small where there is little room for it.
    for (let n = 1; n * pitch < long - 20; n++) {
      const random = chancesOf(side + sides.length, n);
      const [x = 0, y = 0] = at(n * pitch + (random() - 0.5) * 5);
      head(random, x, y, smooth(clamp((long - n * pitch - 20) / 16)), 0);
    }
  });
  [left, left + w].forEach((x, k) => {
    [top, top + h].forEach((y, j) => {
      head(chancesOf(CORNERS, k * 2 + j), x, y, 1.08, 5);
    });
  });
  return new Float32Array(out);
}

class Petals implements FilmDrawing {
  private readonly solid: Solid;
  private readonly petals: Program;
  private readonly bed: Program;
  private readonly square: Mesh;
  private laid: { key: string; mesh: Mesh } | null = null;

  constructor(
    private readonly gl: WebGL2RenderingContext,
    kit: FilmKit,
  ) {
    this.solid = new Solid(gl);
    this.petals = program(gl, kit, VERTEX, FRAGMENT);
    this.bed = program(gl, kit, BED_VERTEX, BED);
    this.square = sheet(gl, 1, 1);
  }

  ready(frame: FilmFrame, view: FilmPlace): boolean {
    const place = placeOf(frame, view);
    return this.solid.ready(place, [
      [this.bed, this.square],
      [this.petals, this.mesh(place)],
    ]);
  }

  paint(frame: FilmFrame, view: FilmPlace): void {
    const { solid } = this;
    const { colours, opacity } = frame;
    const place = placeOf(frame, view);
    const { come, go } = progress(frame);
    const light = tone(colours.light);
    solid.begin(place);
    this.bed
      .use()
      .place(place)
      .set('uGround', ...tone(colours.ground))
      .set('uCome', come)
      .set('uGo', go)
      .set('uSolid', opacity);
    this.square.draw();
    solid.deep(true);
    this.petals
      .use()
      .place(place)
      .set('uCome', come)
      .set('uGo', go)
      .set('uGround', ...tone(colours.ground))
      .set('uAccent', ...light)
      .set('uRose', ...(colours === OWN ? ROSE : deeper(light, 0.55)))
      .set('uSolid', opacity);
    this.mesh(place).draw();
    solid.end();
  }

  private mesh(place: Place): Mesh {
    const key = [place.x, place.y, place.w, place.h].map((v) => v.toFixed(1)).join();
    if (this.laid?.key === key) return this.laid.mesh;
    this.laid?.mesh.free();
    const mesh = sheet(this.gl, 4, 5).data(1, [4, 4, 4], petalsFor(place), true);
    this.laid = { key, mesh };
    return mesh;
  }
}

export const petals: Film = {
  font: 'Noto Serif',
  type: [
    [54, 700, 0],
    [30, 400, 0.01],
    [26, 400, 0.01],
  ],
  pad: [58, 88, 60, 88],
  bleed: [240, 1700, 100, 300],
  colours: OWN,
  line: ({ ink }) => ({ color: ink }),
  words({ phase, ms, inMs, outMs }, line) {
    if (phase === 'rest' || (phase === 'in' && ms >= inMs)) return { opacity: 1 };
    if (phase === 'out') return { opacity: 1 - smooth(part(ms, 0, outMs * 0.24)) };
    const t = part(ms, inMs * (0.6 + line * 0.05), inMs * (0.9 + line * 0.05));
    return { opacity: smooth(part(t, 0, 0.5)), to: smooth(t) };
  },
  card: ({ ground, light }) => ({
    borderRadius: 'calc(var(--film) * 30)',
    background: ground,
    boxShadow: `inset 0 0 0 calc(var(--film) * 12) ${light}, 0 calc(var(--film) * 10) calc(var(--film) * 24) rgba(0, 0, 0, 0.4)`,
  }),
  make: (gl, kit) => new Petals(gl, kit),
};
