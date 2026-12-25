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
  chances,
  drawnWords,
  MATTER,
  Mesh,
  out3,
  type Place,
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
 * Carved stone: a slab of white marble stands in the dark until light falls across it. A chisel of light goes along the
 * words and cuts them; dust falls from the cut; gold runs into the groove of the border from its first corner both ways
 * and closes. Then the light goes, and the slab turns away.
 */

const THICK = 30;
/** Specks of dust in all. */
const DUST = 420;

const TURN = `
uniform vec4 uPlate;
uniform float uTurn;
uniform vec3 uMove;
vec3 stand(vec3 p) {
  float m = uPlate.x + uPlate.z * .5;
  float c = cos(uTurn), s = sin(uTurn);
  float x = p.x - m, z = p.z + ${(THICK / 2).toFixed(1)};
  return vec3(m + x * c + z * s, p.y, -x * s + z * c - ${(THICK / 2).toFixed(1)}) + uMove;
}
vec3 facing(vec3 n) { float c = cos(uTurn), s = sin(uTurn); return vec3(n.x * c + n.z * s, n.y, -n.x * s + n.z * c); }
`;
const SLAB_VERTEX = `
${CAMERA}
${TURN}
layout(location = 0) in vec3 aAt;     // 0..1 across, down, and back
layout(location = 1) in vec3 aNormal;
out vec3 vAt;
out vec3 vNormal;
out vec3 vWhere;
void main() {
  vec3 p = vec3(uPlate.xy + aAt.xy * uPlate.zw, -aAt.z * ${THICK.toFixed(1)});
  vAt = vec3(aAt.xy * uPlate.zw, aAt.z * ${THICK.toFixed(1)});
  vNormal = facing(aNormal);
  vWhere = stand(p);
  gl_Position = seen(vWhere);
}
`;
const MARBLE = `
/** White marble: soft clouds, and grey veins that run together and part. */
vec3 marble(vec2 p, vec3 stone, vec3 vein) {
  vec2 q = p * .0052;
  vec2 w = vec2(fbm(q + 3.1), fbm(q + 8.7)) - .5;
  float v1 = 1. - abs(fbm(q * vec2(.85, 1.7) + w * 2.3 + vec2(q.y * .8, 0)) * 2. - 1.);
  float v2 = 1. - abs(noise(q * 5.2 + w * 5.) * 2. - 1.);
  float veins = pow(smoothstep(.915, 1., v1), 1.6) * .46 + smoothstep(.70, 1., v1) * .12 + pow(smoothstep(.93, 1., v2), 2.) * .10;
  float cloud = fbm(q * 2.2 + w) - .5;
  vec3 c = stone * (1. + cloud * .10);
  c = mix(c, vein, clamp(veins, 0., 1.) * .62);
  return c + (hash(floor(p * 1.4)) - .5) * .018;
}
`;
const SLAB = `
${MATTER}
${WORDS}
${MARBLE}
uniform vec4 uPlate;
uniform vec2 uPage;
uniform float uSaid;
uniform vec3 uGround;
uniform vec3 uInk;
uniform float uOwnInk; // 0 once the page's own words stand in the cut
uniform vec3 uAccent;
uniform float uLight;  // how far the light has fallen across it
uniform float uGone;   // how far it has gone again
uniform float uUnder; // on the plate, where the name ends and the smaller lines begin
uniform float uCut;    // where the chisel is, in units across the plate
uniform float uEdge;   // how strong the chisel's light is
uniform float uGold;   // how far round the gold has run, 0..1
uniform float uGroove;
uniform float uFlat;
uniform float uSolid;
uniform float uTurn;
in vec3 vAt;
in vec3 vNormal;
in vec3 vWhere;
out vec4 colour;
void main() {
  vec3 n0 = normalize(vNormal);
  vec2 m = vAt.xy;
  bool face = abs(vAt.z) < .01;
  float px = fwidth(m.x) + fwidth(m.y);
  vec3 n = n0;
  vec3 stone = marble(face ? m : m + vec2(vAt.z * 1.7, vAt.z), uGround, uGround * vec3(.49, .51, .56));
  vec3 c = stone;
  float metal = 0.;
  float deep = 0.;
  float t = 0.;
  if (face) {
    // Its edge is cut off at a slant, and polished.
    vec2 e = min(m, uPlate.zw - m);
    float slant = smoothstep(4.5, 3.6, min(e.x, e.y));
    vec2 way = e.x < e.y ? vec2(m.x < uPlate.z * .5 ? -1. : 1., 0) : vec2(0, m.y < uPlate.w * .5 ? -1. : 1.);
    n = normalize(n + vec3(way * slant * .95, 0));
    // The border's groove, and the gold in it.
    vec2 b = abs(m - uPlate.zw * .5) - uPlate.zw * .5 + 19.;
    float d = max(b.x, b.y);
    float corner = length(max(b + 9., 0.)) - 9.;
    d = b.x > -9. && b.y > -9. ? corner : d;
    float half_ = 2.7;
    float groove = smoothstep(half_ + px * .5, half_ - px * .5, abs(d));
    float thin = smoothstep(.8 + px * .5, .8 - px * .5, abs(d + 8.));
    vec2 out_ = b.x > b.y ? vec2(sign(m.x - uPlate.z * .5), 0) : vec2(0, sign(m.y - uPlate.w * .5));
    // Which way round from the first corner: across and down, or down and across.
    vec2 r = clamp((m - 19.) / (uPlate.zw - 38.), 0., 1.);
    float whole = uPlate.z + uPlate.w;
    float far = (r.x * uPlate.z + r.y * uPlate.w) / whole;
    float cut = smoothstep(0., .05, uGroove * 1.05 - far);
    float full = smoothstep(0., .018, uGold * 1.03 - far);
    float bead = exp(-pow(abs(uGold * 1.03 - far) * whole / 16., 1.4)) * step(.001, uGold) * step(uGold, .999);
    float gv = max(groove, thin);
    n = normalize(n - vec3(out_ * clamp(d / half_, -1., 1.) * groove * .8 * cut * (1. - full), 0));
    c = mix(c, c * .55, gv * cut * (1. - full));
    vec3 gn = normalize(n0 + vec3(out_ * clamp(d / half_, -1., 1.) * groove * .62, 0) + vec3(-.10, -.40, 0) + vec3(noise(m * .05) - .5, noise(m * .05 + 9.) - .5, 0) * .22);
    vec3 g = gold(gn) * mix(uAccent / vec3(.83, .69, .22), vec3(1), .6) + vec3(1., .85, .5) * bead * 1.3;
    c = mix(c, g, gv * full);
    metal = gv * full;
    // The words, cut down to a line in the middle of every stroke, dark in their depth.
    vec2 w = m / uPage;
    float done = smoothstep(4., -14., m.x - uCut) * uSaid;
    t = letters(w, 0.) * done;
    // Small letters are cut finer, or their edges would fill them.
    float fine = step(uUnder, m.y);
    n = normalize(n + vec3(slope(w, mix(2.4, 1.3, fine) / uPage), 0) * mix(1.7, 1., fine) * done);
    deep = t;
    // A lip round each cut: what is cut away in the first light shows raw and bright.
    c = mix(c, uInk, t * uOwnInk * .97);
    c += vec3(.10) * letters(w, 1.6) * done * (1. - t) * smoothstep(.3, 0., abs(uCut - m.x) / 400.);
  }
  // The room's low light, and the one that falls across.
  float slant = clamp(((m.x * .86 - m.y * 1.15) / uPlate.z + .60) / 1.46, 0., 1.);
  float fallen = smoothstep(0., .18, uLight * 1.2 - slant) * (1. - smoothstep(0., .18, uGone * 1.2 - slant));
  float brim = exp(-pow((uLight * 1.2 - slant - .09) * 10., 2.)) * step(uLight, .999);
  float d = max(0., dot(n, LIGHT));
  vec3 h = normalize(LIGHT + vec3(0, 0, 1));
  float gloss = pow(max(0., dot(n, h)), 44.);
  vec3 low = vec3(.175, .195, .245), sun = vec3(1.17, 1.12, 1.02);
  vec3 col = c * (low + (vec3(.09, .09, .08) + sun * d) * fallen);
  col += vec3(1., .95, .85) * gloss * fallen * mix(.10, .5, metal) * (1. - deep);
  col += c * vec3(1., .9, .7) * brim * .30 * (1. - uGone);
  col = mix(col, uInk * (.55 + .75 * d) * mix(.25, 1., fallen), deep * uOwnInk * .35);
  // As the light leaves them the words keep a last gold of it: they are read until the slab turns away.
  float dusk = smoothstep(0., .22, uGone * 1.2 - slant);
  col = mix(col, mix(uAccent, vec3(1., .90, .68), .55) * (.82 + .30 * d), deep * dusk);
  if (metal > 0.) col = mix(col, c * mix(.62, 1.02, fallen), metal * .75);
  // The chisel: a blade of light where it cuts.
  if (face) {
    float near = m.x - uCut;
    float on = letters(m / uPage, 3.2);
    col += vec3(1., .93, .78) * uEdge * (exp(-abs(near) / 3.2) * (.10 + 1.5 * on) + exp(-near * near / 5200.) * .20);
  }
  vec3 plain = mix(col, uInk, t * uOwnInk);
  col = mix(col, plain, uFlat);
  colour = vec4(clamp(col, 0., 1.) * uSolid, uSolid);
}
`;

const DUST_VERTEX = `
${CAMERA}
uniform float uTime;  // seconds of the coming
uniform float uUnit;
layout(location = 0) in vec4 aFrom;   // x, y, when it is cut loose (s), its size
layout(location = 1) in vec4 aChance;
out float vThere;
void main() {
  float t = uTime - aFrom.z;
  float life = .50 + .40 * aChance.z;
  vec2 v = vec2((aChance.x - .35) * 95., -40. - 85. * aChance.y);
  vec3 p = vec3(aFrom.xy + v * t * exp(-t * 1.4) + vec2(0, 430. * t * t), 14. + 50. * aChance.w * t);
  vThere = step(0., t) * (1. - smoothstep(life * .55, life, t));
  gl_Position = vThere > 0. ? seen(p) : vec4(2, 2, 2, 1);
  gl_PointSize = aFrom.w * uUnit;
}
`;
const DUST_FRAGMENT = `
uniform vec3 uGround;
uniform float uSolid;
in float vThere;
out vec4 colour;
void main() {
  float l = length(gl_PointCoord * 2. - 1.);
  float a = smoothstep(1., .3, l) * vThere * .9 * uSolid;
  colour = vec4(uGround * vec3(.70, .67, .62) * a, a);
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
in vec2 vAt;
out vec4 colour;
void main() { colour = vec4(0, 0, 0, shade(vAt, uBox.xy, uBox.zw, 30.) * uDark); }
`;

/** A slab's front and four sides: 0..1 across, down and back, with which way each looks. */
function slab(gl: WebGL2RenderingContext): Mesh {
  const at: number[] = [];
  const side = (n: readonly number[], corners: readonly (readonly number[])[]) => {
    for (const i of [0, 1, 2, 2, 1, 3]) at.push(...(corners[i] ?? []), ...n);
  };
  side(
    [0, 0, 1],
    [
      [0, 0, 0],
      [1, 0, 0],
      [0, 1, 0],
      [1, 1, 0],
    ],
  );
  side(
    [-1, 0, 0],
    [
      [0, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
      [0, 1, 1],
    ],
  );
  side(
    [1, 0, 0],
    [
      [1, 0, 0],
      [1, 1, 0],
      [1, 0, 1],
      [1, 1, 1],
    ],
  );
  side(
    [0, -1, 0],
    [
      [0, 0, 0],
      [1, 0, 0],
      [0, 0, 1],
      [1, 0, 1],
    ],
  );
  side(
    [0, 1, 0],
    [
      [0, 1, 0],
      [1, 1, 0],
      [0, 1, 1],
      [1, 1, 1],
    ],
  );
  return new Mesh(gl).data(0, [3, 3], new Float32Array(at));
}

/** When the chisel sets out and arrives (shares of the coming). */
const CUT = [0.3, 0.84] as const;
const chisel = (come: number): number => {
  const t = clamp((come - CUT[0]) / (CUT[1] - CUT[0]));
  return t * t * (1.6 - 0.6 * t);
};

class Stone implements FilmDrawing {
  private readonly solid: Solid;
  private readonly programs: Record<'slab' | 'dust' | 'shade', Program>;
  private readonly block: Mesh;
  private readonly square: Mesh;
  private dust: { words: FilmWords; mesh: Mesh } | null = null;

  constructor(
    private readonly gl: WebGL2RenderingContext,
    private readonly kit: FilmKit,
  ) {
    this.solid = new Solid(gl);
    this.programs = {
      slab: program(gl, kit, SLAB_VERTEX, SLAB),
      dust: program(gl, kit, DUST_VERTEX, DUST_FRAGMENT),
      shade: program(gl, kit, SHADE_VERTEX, SHADE),
    };
    this.block = slab(gl);
    this.square = sheet(gl, 1, 1);
  }

  ready(frame: FilmFrame, view: FilmPlace): boolean {
    const { programs } = this;
    return this.solid.ready(placeOf(frame, view), [
      [programs.shade, this.square],
      [programs.slab, this.block],
      [programs.dust, this.specks(frame, placeOf(frame, view)), this.gl.POINTS],
    ]);
  }

  paint(frame: FilmFrame, view: FilmPlace): void {
    const { solid, programs } = this;
    const { colours, phase } = frame;
    const place = placeOf(frame, view);
    const { come, go } = progress(frame);
    const words = this.kit.words(frame, view.pixels);
    const rise = out3(come / 0.22);
    const [first, last] = wayOf(frame.words);
    const turn = 1.5708 * ramp(go, 0.16, 0.98) ** 1.15;
    const opacity = frame.opacity * (phase === 'in' ? ramp(come, 0, 0.1) : 1 - ramp(go, 0.93, 1));

    solid.begin(place);
    programs.shade
      .use()
      .place(place)
      .set(
        'uBox',
        place.x + place.w / 2 + 12,
        place.y + place.h / 2 + 18 + 26 * (1 - rise),
        (place.w / 2) * Math.max(0.03, Math.cos(turn)),
        place.h / 2,
      )
      .set('uDark', 0.5 * opacity * rise * (1 - ramp(go, 0.6, 1)));
    this.square.draw();
    solid.deep(true);
    programs.slab
      .use()
      .place(place)
      .set('uTurn', turn)
      .set('uMove', 0, 46 * (1 - rise), -220 * ramp(go, 0.2, 1))
      .set('uPage', frame.words.w, frame.words.h)
      .set('uSaid', drawnWords(frame, place))
      .set('uGround', ...tone(colours.ground))
      .set('uInk', ...tone(colours.ink))
      .set('uOwnInk', moving(frame) ? 1 : 0)
      .set('uAccent', ...tone(colours.light))
      .set('uLight', ramp(come, 0.08, 0.5))
      .set('uGone', ramp(go, 0, 0.62))
      .set('uUnder', underName(frame.words))
      .set('uCut', mix(first, last, phase === 'in' ? chisel(come) : 1))
      .set('uEdge', ramp(come, CUT[0] - 0.03, CUT[0] + 0.03) * (1 - ramp(come, CUT[1] - 0.02, CUT[1] + 0.07)))
      .set('uGroove', ramp(come, 0.26, 0.66))
      .set('uGold', ramp(come, 0.5, 0.97))
      .set('uFlat', phase === 'in' ? ramp(come, 0.92, 1) : 1 - ramp(go, 0, 0.1))
      .set('uSolid', opacity)
      .texture('uText', 0, words);
    this.block.draw();
    if (phase === 'in' && come > CUT[0] && come < 1) {
      programs.dust
        .use()
        .place(place)
        .set('uTime', frame.ms / 1000)
        .set('uUnit', place.pixels)
        .set('uGround', ...tone(colours.ground))
        .set('uSolid', opacity * (1 - ramp(come, 0.84, 0.99)));
      this.specks(frame, place).draw(this.gl.POINTS);
    }
    solid.end();
  }

  /** The dust: each speck is cut loose where and when the chisel passes. */
  private specks({ words, inMs }: FilmFrame, place: Place): Mesh {
    if (this.dust?.words === words) return this.dust.mesh;
    this.dust?.mesh.free();
    const [first, last] = wayOf(words);
    const random = chances(1812);
    const at: number[] = [];
    const long = words.rows.reduce((n, row) => n + row.width * row.size, 0) || 1;
    for (const row of words.rows) {
      const n = Math.round((DUST * row.width * row.size) / long);
      for (let i = 0; i < n; i++) {
        const x = row.x + random() * row.width;
        // The moment the chisel is there: its way along, turned round by halving.
        let a: number = CUT[0],
          b: number = CUT[1];
        for (let k = 0; k < 12; k++) {
          const m = (a + b) / 2;
          if (mix(first, last, chisel(m)) < x) a = m;
          else b = m;
        }
        at.push(
          place.x + x,
          place.y + row.baseline - row.size * (0.35 + (random() - 0.5) * 0.7),
          (a * inMs) / 1000 + random() * 0.05,
        );
        at.push(1.4 + random() * random() * 4.6, random(), random(), random(), random());
      }
    }
    const mesh = new Mesh(this.gl).data(0, [4, 4], new Float32Array(at));
    this.dust = { words, mesh };
    return mesh;
  }
}

/** The chisel's way: from before the first letter to past the last. */
const wayOf = ({ rows }: FilmWords): [from: number, to: number] => [
  Math.min(...rows.map((row) => row.x)) - 24,
  Math.max(...rows.map((row) => row.x + row.width)) + 30,
];

/** Just under the name's last row. */
function underName({ rows, h }: FilmWords): number {
  const name = rows.filter((row) => row.line === 0).at(-1);
  return name ? name.baseline + name.size * 0.3 : h;
}

export const stone: Film = {
  font: 'Libre Baskerville',
  type: [
    [50, 700, 0],
    [28, 400, 0.01],
    [24, 400, 0.01],
  ],
  pad: [52, 80, 54, 80],
  bleed: [110, 110, 170, 110],
  colours: { ground: '#ede9e1', ink: '#221a13', light: '#dba847' },
  line: ({ ink }) => ({ color: ink }),
  // The chisel cuts them; the page's own words stand in the cut once it is done.
  words: wordsAtRest,
  card: ({ ground, light }) => ({
    background: `linear-gradient(115deg, #ffffff, ${ground} 40%)`,
    outline: `calc(var(--film) * 4) solid ${light}`,
    outlineOffset: 'calc(var(--film) * -21)',
    boxShadow: 'inset 0 1px 0 #ffffff, 0 calc(var(--film) * 14) calc(var(--film) * 26) rgba(0, 0, 0, 0.45)',
  }),
  make: (gl, kit) => new Stone(gl, kit),
};
