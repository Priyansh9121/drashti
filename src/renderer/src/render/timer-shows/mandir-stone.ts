import { mix, unit } from './kit';

/*
 * The mandir's stone (alpha.31): a building of our own in the Nagara manner, drawn once for a size: a plinth of carved
 * bands with its row of elephants, steps, pillars with cusped arches between them, domes, and shikhars with smaller ones
 * leaning on them. White marble, light from the upper left. The same drawing gives its carving alone, in gold lines.
 *
 * Measures: as many as the pixels of a full HD picture, 0 across in the middle of it, 0 up at the ground, up is up.
 */

/** The building's half width, the top of the great shikhar's stone, and the crown's height over that. */
export const HALF = 812;
export const NECK = 800;
export const CROWN = 200;
export const FLOOR = 122;
const EAVE = 304;
const ROOF = 376;

interface Mason {
  ctx: CanvasRenderingContext2D;
  /** Gold lines alone: what stands in front hides the lines behind it. */
  gold: boolean;
  /** Pixels to a measure: fine carving is left out when it would be a blur. */
  k: number;
}

const STONE: readonly (readonly [number, number, number, number])[] = [
  [0, 255, 251, 243],
  [0.22, 248, 234, 214],
  [0.48, 224, 188, 154],
  [0.74, 166, 114, 84],
  [1, 66, 36, 26],
];
/** Marble from full light (0) to deep shade (1). */
function stone(t: number, a = 1): string {
  const at = unit(t);
  const i = Math.max(
    1,
    STONE.findIndex(([s]) => s >= at),
  );
  const [from, to] = [STONE[i - 1], STONE[i]];
  if (!from || !to) return '#fff';
  const p = (at - from[0]) / (to[0] - from[0]);
  const c = [1, 2, 3].map((n) => String(Math.round(mix(from[n] ?? 0, to[n] ?? 0, p))));
  return `rgba(${c.join(', ')}, ${String(a)})`;
}

function fill(m: Mason, path: Path2D, style: string | CanvasGradient): void {
  m.ctx.globalCompositeOperation = m.gold ? 'destination-out' : 'source-over';
  m.ctx.fillStyle = m.gold ? '#000' : style;
  m.ctx.fill(path);
  m.ctx.globalCompositeOperation = 'source-over';
}
/** A carved line: rose-gold in the stone, or gold alone. */
function cut(m: Mason, path: Path2D, wide = 1, deep = 0.5): void {
  m.ctx.lineWidth = Math.max(wide, 0.6 / m.k);
  m.ctx.strokeStyle = m.gold ? 'rgba(255, 214, 130, 0.9)' : `rgba(136, 78, 40, ${String(deep)})`;
  m.ctx.stroke(path);
}
/** Shade or light laid over stone alone. */
function over(m: Mason, path: Path2D, style: string | CanvasGradient): void {
  if (m.gold) return;
  m.ctx.fillStyle = style;
  m.ctx.fill(path);
}
const box = (x0: number, y0: number, x1: number, y1: number): Path2D => {
  const p = new Path2D();
  p.rect(x0, y0, x1 - x0, y1 - y0);
  return p;
};
/** Tones one after another along a line. */
function tones(
  m: Mason,
  from: [number, number],
  to: [number, number],
  all: readonly number[],
): CanvasGradient {
  const g = m.ctx.createLinearGradient(...from, ...to);
  all.forEach((t, i) => {
    g.addColorStop(i / (all.length - 1), stone(t));
  });
  return g;
}

/** Bands across, by the shape they are cut to: their tones from the top edge down. */
const PROFILE = {
  flat: [0.05, 0.14, 0.2],
  round: [0.16, 0, 0.1, 0.42, 0.66],
  hollow: [0.72, 0.5, 0.26, 0.12],
  ledge: [0, 0.02, 0.12, 0.62],
  deep: [0.92, 0.84, 0.8],
} as const;
function band(m: Mason, x0: number, x1: number, y: number, h: number, kind: keyof typeof PROFILE): void {
  fill(m, box(x0, y, x1, y + h), tones(m, [0, y + h], [0, y], PROFILE[kind]));
  const edges = new Path2D();
  edges.moveTo(x0, y);
  edges.lineTo(x1, y);
  edges.moveTo(x0, y + h);
  edges.lineTo(x1, y + h);
  cut(m, edges, 0.8, 0.4);
}
/** The same thing side by side from `x0` to `x1`, about `step` wide each, gathered in one path. */
function row(x0: number, x1: number, step: number, one: (p: Path2D, x: number, w: number) => void): Path2D {
  const n = Math.max(1, Math.round((x1 - x0) / step));
  const w = (x1 - x0) / n;
  const p = new Path2D();
  for (let i = 0; i < n; i++) one(p, x0 + (i + 0.5) * w, w);
  return p;
}
const petal = (y: number, h: number) => (p: Path2D, x: number, w: number) => {
  p.moveTo(x - w * 0.46, y);
  p.quadraticCurveTo(x - w * 0.5, y + h * 0.72, x, y + h);
  p.quadraticCurveTo(x + w * 0.5, y + h * 0.72, x + w * 0.46, y);
};
const diamond = (y: number, h: number) => (p: Path2D, x: number, w: number) => {
  p.moveTo(x - w * 0.42, y + h / 2);
  p.lineTo(x, y + h * 0.9);
  p.lineTo(x + w * 0.42, y + h / 2);
  p.lineTo(x, y + h * 0.1);
  p.closePath();
};
const niche = (y: number, h: number) => (p: Path2D, x: number, w: number) => {
  p.moveTo(x - w * 0.32, y);
  p.lineTo(x - w * 0.32, y + h * 0.55);
  p.quadraticCurveTo(x - w * 0.3, y + h * 0.82, x, y + h * 0.96);
  p.quadraticCurveTo(x + w * 0.3, y + h * 0.82, x + w * 0.32, y + h * 0.55);
  p.lineTo(x + w * 0.32, y);
  p.closePath();
};
/** An elephant in relief, walking towards the middle of the building. */
const elephant = (y: number, h: number) => (p: Path2D, x: number) => {
  const d = x > 0 ? -1 : 1;
  const at = (u: number, v: number): [number, number] => [x + d * (u - 0.62) * h, y + (1 - v) * h];
  p.moveTo(...at(0.1, 1));
  p.lineTo(...at(0.09, 0.5));
  p.quadraticCurveTo(...at(0.1, 0.14), ...at(0.46, 0.14));
  p.quadraticCurveTo(...at(0.68, 0.15), ...at(0.76, 0.1));
  p.quadraticCurveTo(...at(1.02, 0.02), ...at(1.06, 0.4));
  p.quadraticCurveTo(...at(1.06, 0.72), ...at(1.18, 0.9));
  p.lineTo(...at(1.08, 0.98));
  p.quadraticCurveTo(...at(0.94, 0.84), ...at(0.93, 0.6));
  p.lineTo(...at(0.88, 0.64));
  p.lineTo(...at(0.88, 1));
  p.lineTo(...at(0.7, 1));
  p.lineTo(...at(0.68, 0.72));
  p.quadraticCurveTo(...at(0.5, 0.8), ...at(0.31, 0.7));
  p.lineTo(...at(0.29, 1));
  p.closePath();
};

/** Shade that lies to the right of what stands out, from `x`. */
function shadeRight(m: Mason, x: number, wide: number, deep: number): CanvasGradient {
  const g = m.ctx.createLinearGradient(x, 0, x + wide, 0);
  g.addColorStop(0, stone(1, deep));
  g.addColorStop(1, stone(1, 0));
  return g;
}

/** The plinth between two sides; one that stands farther `out` to us lays its shade on what is to its right. */
function plinth(m: Mason, x0: number, x1: number, out: boolean): void {
  if (out && !m.gold) {
    m.ctx.globalCompositeOperation = 'source-atop';
    over(m, box(x1 + 5, 0, x1 + 30, FLOOR), shadeRight(m, x1 + 5, 25, 0.6));
    m.ctx.globalCompositeOperation = 'source-over';
  }
  band(m, x0 - 5, x1 + 5, 0, 13, 'flat');
  band(m, x0 - 2, x1 + 2, 13, 17, 'round');
  const leaves = row(x0, x1, 15, petal(14, 15));
  over(m, leaves, 'rgba(255, 252, 244, 0.35)');
  cut(m, leaves, 0.9);
  band(m, x0 + 2, x1 - 2, 30, 5, 'deep');
  band(m, x0 + 1, x1 - 1, 35, 38, 'deep');
  const herd = row(x0 + 4, x1 - 4, 46, elephant(37, 33));
  fill(m, herd, tones(m, [0, 72], [0, 36], [0.02, 0.16, 0.44]));
  cut(m, herd, 0.9, 0.8);
  band(m, x0 - 2, x1 + 2, 73, 6, 'ledge');
  band(m, x0, x1, 79, 15, 'flat');
  const gems = row(x0 + 2, x1 - 2, 19, diamond(80, 13));
  fill(m, gems, tones(m, [0, 93], [0, 80], [0.5, 0.2, 0.02]));
  cut(m, gems, 0.8, 0.6);
  band(m, x0 - 3, x1 + 3, 94, 12, 'hollow');
  cut(m, row(x0, x1, 13, petal(94, 11)), 0.8, 0.45);
  band(m, x0 - 8, x1 + 8, 106, FLOOR - 106, 'ledge');
}

/** A pillar from the floor up: foot, square shaft with its niche, fluted shaft, vase, and brackets that spread. */
function pillar(m: Mason, x: number, y: number, top: number, w: number, shade = 0): void {
  const h = top - y;
  const round = [0.2, 0.02, 0, 0.16, 0.42, 0.7].map((t) => t + shade);
  const part = (from: number, to: number, wide: number, dark = 0): void => {
    const half = (w * wide) / 2;
    const at = box(x - half, y + h * from, x + half, y + h * to);
    fill(
      m,
      at,
      tones(
        m,
        [x - half, 0],
        [x + half, 0],
        round.map((t) => t + dark),
      ),
    );
    cut(m, at, 0.7, 0.45);
  };
  part(0, 0.05, 1.7);
  part(0.05, 0.1, 1.45, 0.08);
  part(0.1, 0.14, 1.2);
  part(0.14, 0.42, 1);
  if (w * m.k > 9) {
    const panel = row(x - w * 0.42, x + w * 0.42, w, niche(y + h * 0.17, h * 0.22));
    over(m, panel, stone(0.7, 0.35));
    cut(m, panel, 0.8, 0.7);
  }
  part(0.42, 0.45, 1.25);
  part(0.45, 0.66, 0.84, 0.03);
  const flutes = new Path2D();
  for (const u of [-0.24, -0.08, 0.08, 0.24]) {
    flutes.moveTo(x + u * w, y + h * 0.46);
    flutes.lineTo(x + u * w, y + h * 0.65);
  }
  cut(m, flutes, 0.8, 0.45);
  part(0.66, 0.69, 1.2);
  const vase = new Path2D();
  vase.ellipse(x, y + h * 0.73, w * 0.62, h * 0.042, 0, 0, 7);
  fill(m, vase, tones(m, [x - w * 0.6, 0], [x + w * 0.6, 0], round));
  cut(m, vase, 0.8);
  part(0.77, 0.8, 1.3);
  part(0.8, 0.84, 1.05, 0.08);
  const spread = new Path2D();
  spread.moveTo(x - w * 0.6, y + h * 0.84);
  spread.bezierCurveTo(x - w * 0.62, y + h * 0.92, x - w * 1.05, y + h * 0.9, x - w * 1.08, top);
  spread.lineTo(x + w * 1.08, top);
  spread.bezierCurveTo(x + w * 1.05, y + h * 0.9, x + w * 0.62, y + h * 0.92, x + w * 0.6, y + h * 0.84);
  spread.closePath();
  fill(m, spread, tones(m, [x - w, 0], [x + w, 0], round));
  cut(m, spread, 0.9, 0.6);
}

/** The arch that hangs between two pillars, cut in cusps, with a bud at its crown. */
function toran(m: Mason, x0: number, x1: number, top: number, deep: number): void {
  const mid = (x0 + x1) / 2;
  const half = (x1 - x0) / 2;
  const n = 7;
  const at = (i: number): [number, number] => {
    const u = (i / n) * 2 - 1;
    return [mid + u * half, top - deep * (0.16 + 0.84 * Math.abs(u) ** 1.7)];
  };
  const shape = new Path2D();
  shape.moveTo(x0, top);
  shape.lineTo(...at(0));
  const lip = new Path2D();
  lip.moveTo(...at(0));
  for (let i = 1; i <= n; i++) {
    const [ax, ay] = at(i - 1);
    const [bx, by] = at(i);
    const c: [number, number] = [mix((ax + bx) / 2, mid, 0.1), (ay + by) / 2 - deep * 0.24];
    shape.quadraticCurveTo(...c, bx, by);
    lip.quadraticCurveTo(...c, bx, by);
  }
  shape.lineTo(x1, top);
  shape.closePath();
  fill(m, shape, tones(m, [0, top], [0, top - deep], [0.6, 0.3, 0.1, 0.24]));
  cut(m, lip, 1.7, 0.85);
  const beads = new Path2D();
  for (let i = 0.5; i < n; i++) {
    const [x, y] = at(i);
    beads.moveTo(x + deep * 0.05, y + deep * 0.05);
    beads.arc(x, y + deep * 0.05, deep * 0.05, 0, 7);
  }
  cut(m, beads, 0.8, 0.7);
  const bud = new Path2D();
  bud.moveTo(mid, top - deep * 0.72);
  bud.quadraticCurveTo(mid + deep * 0.17, top - deep * 0.44, mid, top - deep * 0.16);
  bud.quadraticCurveTo(mid - deep * 0.17, top - deep * 0.44, mid, top - deep * 0.72);
  fill(m, bud, tones(m, [mid - deep * 0.1, 0], [mid + deep * 0.1, 0], [0, 0.1, 0.5]));
  cut(m, bud, 0.9, 0.8);
}

/** Beam, eave and parapet over pillars: the eave stands out and lays its shade on what is under it. */
function eaves(m: Mason, x0: number, x1: number, y: number, tall: number): void {
  if (!m.gold) {
    const under = m.ctx.createLinearGradient(0, y, 0, y - 46);
    under.addColorStop(0, stone(1, 0.62));
    under.addColorStop(1, stone(1, 0));
    m.ctx.globalCompositeOperation = 'source-atop';
    over(m, box(x0, y - 46, x1, y), under);
    m.ctx.globalCompositeOperation = 'source-over';
  }
  band(m, x0, x1, y, tall * 0.2, 'flat');
  const teeth = row(x0, x1, 8, (p, x, w) => {
    p.moveTo(x - w * 0.3, y + tall * 0.03);
    p.lineTo(x - w * 0.3, y + tall * 0.17);
  });
  cut(m, teeth, 1.6, 0.5);
  const slab = new Path2D();
  slab.moveTo(x0 - 4, y + tall * 0.2);
  slab.lineTo(x0 - 16, y + tall * 0.3);
  slab.quadraticCurveTo(x0 - 6, y + tall * 0.4, x0 - 2, y + tall * 0.52);
  slab.lineTo(x1 + 2, y + tall * 0.52);
  slab.quadraticCurveTo(x1 + 6, y + tall * 0.4, x1 + 16, y + tall * 0.3);
  slab.lineTo(x1 + 4, y + tall * 0.2);
  slab.closePath();
  fill(m, slab, tones(m, [0, y + tall * 0.52], [0, y + tall * 0.2], [0.02, 0, 0.12, 0.3, 0.8]));
  cut(m, slab, 0.9, 0.6);
  const ridges = row(x0, x1, 11, (p, x) => {
    p.moveTo(x, y + tall * 0.29);
    p.lineTo(x, y + tall * 0.5);
  });
  cut(m, ridges, 0.7, 0.3);
  band(m, x0 + 2, x1 - 2, y + tall * 0.52, tall * 0.2, 'hollow');
  const holes = row(x0 + 4, x1 - 4, 17, niche(y + tall * 0.53, tall * 0.18));
  over(m, holes, stone(0.85, 0.55));
  cut(m, holes, 0.7, 0.6);
  const crest = row(x0, x1, 15, petal(y + tall * 0.72, tall * 0.28));
  fill(m, crest, tones(m, [0, y + tall], [0, y + tall * 0.72], [0, 0.1, 0.4]));
  cut(m, crest, 0.9, 0.6);
}

const GOLD = ['#8a5312', '#f2bd4a', '#fff6cc', '#f3c04e', '#b87a1e', '#5e350a'];
/** What stands on a shikhar: neck, the ribbed amalaka, a smaller one, and the golden kalash; `s` 1 is the great one's. */
export function crown(m: Mason, x: number, y: number, s: number): void {
  const at = (v: number): number => y + v * s;
  const disc = (v: number, h: number, w: number, ribs: number): void => {
    const p = new Path2D();
    const half = (w * s) / 2;
    p.moveTo(x - half * 0.78, at(v));
    p.bezierCurveTo(
      x - half * 1.1,
      at(v + h * 0.1),
      x - half * 1.1,
      at(v + h * 0.9),
      x - half * 0.78,
      at(v + h),
    );
    p.lineTo(x + half * 0.78, at(v + h));
    p.bezierCurveTo(x + half * 1.1, at(v + h * 0.9), x + half * 1.1, at(v + h * 0.1), x + half * 0.78, at(v));
    p.closePath();
    fill(m, p, tones(m, [x - half, at(v + h)], [x + half * 0.9, at(v)], [0.16, 0, 0.04, 0.24, 0.52, 0.8]));
    const lines = new Path2D();
    const lit = new Path2D();
    for (let i = 1; i < ribs; i++) {
      const u = Math.sin(((i / ribs) * 2 - 1) * 1.45);
      for (const [q, off] of [
        [lines, 0],
        [lit, 0.05],
      ] as const) {
        const c = half * (u + off);
        q.moveTo(x + c * 0.78, at(v + h * 0.03));
        q.bezierCurveTo(
          x + c * 1.06,
          at(v + h * 0.2),
          x + c * 1.06,
          at(v + h * 0.8),
          x + c * 0.78,
          at(v + h * 0.97),
        );
      }
    }
    if (!m.gold) {
      m.ctx.strokeStyle = 'rgba(255, 253, 246, 0.6)';
      m.ctx.lineWidth = Math.max(1.4 * s, 0.4);
      m.ctx.stroke(lit);
    }
    cut(m, lines, 1.7 * s, 0.75);
    cut(m, p, s, 0.7);
  };
  const golden = (path: Path2D, half: number): void => {
    const g = m.ctx.createLinearGradient(x - half * s, 0, x + half * s, 0);
    GOLD.forEach((c, i) => {
      g.addColorStop([0, 0.18, 0.34, 0.52, 0.8, 1][i] ?? 1, c);
    });
    fill(m, path, g);
    cut(m, path, s, 0.8);
  };
  const slab = (v: number, h: number, w: number): Path2D =>
    box(x - (w * s) / 2, at(v), x + (w * s) / 2, at(v + h));
  const neck = slab(0, 18, 92);
  fill(m, neck, tones(m, [x - 46 * s, 0], [x + 46 * s, 0], [0.4, 0.2, 0.36, 0.7, 0.95]));
  cut(m, neck, s, 0.6);
  disc(18, 50, 176, 15);
  disc(68, 9, 108, 9);
  disc(77, 21, 90, 11);
  // The kalash: a foot of petals, the pot, its neck and lip, and the bud.
  const foot = new Path2D();
  foot.moveTo(x - 38 * s, at(98));
  foot.quadraticCurveTo(x - 26 * s, at(110), x - 17 * s, at(111));
  foot.lineTo(x + 17 * s, at(111));
  foot.quadraticCurveTo(x + 26 * s, at(110), x + 38 * s, at(98));
  foot.closePath();
  golden(foot, 38);
  const pot = new Path2D();
  pot.moveTo(x - 17 * s, at(111));
  pot.bezierCurveTo(x - 52 * s, at(118), x - 50 * s, at(150), x - 14 * s, at(154));
  pot.lineTo(x + 14 * s, at(154));
  pot.bezierCurveTo(x + 50 * s, at(150), x + 52 * s, at(118), x + 17 * s, at(111));
  pot.closePath();
  golden(pot, 44);
  const girdle = new Path2D();
  for (const v of [131, 136]) {
    girdle.moveTo(x - 41 * s, at(v));
    girdle.quadraticCurveTo(x, at(v - 6), x + 41 * s, at(v));
  }
  cut(m, girdle, 1.2 * s, 0.85);
  golden(slab(154, 9, 24), 12);
  const lip = new Path2D();
  lip.ellipse(x, at(166), 24 * s, 5 * s, 0, 0, 7);
  golden(lip, 24);
  const bud = new Path2D();
  bud.moveTo(x - 10 * s, at(170));
  bud.bezierCurveTo(x - 20 * s, at(182), x - 6 * s, at(188), x, at(CROWN));
  bud.bezierCurveTo(x + 6 * s, at(188), x + 20 * s, at(182), x + 10 * s, at(170));
  bud.closePath();
  golden(bud, 15);
}

/** How wide a shikhar is at a share of its height: upright at its foot, then in, and in. */
const lean = (t: number): number => 0.27 + 0.73 * (1 - t ** 2.05) ** 0.92;
/** The smaller ones on it, those behind first: how far out, how wide, how tall, as shares of it. */
const LEANING = [
  [0.6, 0.44, 0.7],
  [0.94, 0.32, 0.46],
  [0, 0.52, 0.74],
  [0.4, 0.27, 0.36],
  [0.74, 0.23, 0.26],
] as const;
/** Its five faces, each standing out from the next: from where to where, and the tones across it, light from the left. */
const FACES = [
  [-1, -0.68, 0.3, 0.12],
  [-0.68, -0.32, 0.1, 0.22],
  [-0.32, 0.32, 0, 0.16],
  [0.32, 0.68, 0.24, 0.46],
  [0.68, 1, 0.5, 0.78],
] as const;
function shikhar(
  m: Mason,
  x: number,
  y: number,
  half: number,
  h: number,
  smaller: boolean,
  crowned = true,
): void {
  const steps = 16;
  const side = (p: Path2D, u: number, down: boolean, start: boolean): void => {
    for (let i = 0; i <= steps; i++) {
      const t = (down ? steps - i : i) / steps;
      const to: [number, number] = [x + u * half * lean(t), y + h * t];
      if (i === 0 && start) p.moveTo(...to);
      else p.lineTo(...to);
    }
  };
  const edges = new Path2D();
  for (const [a, b, light, dark] of FACES) {
    const p = new Path2D();
    side(p, a, false, true);
    side(p, b, true, false);
    p.closePath();
    const across = [light + 0.06, light, mix(light, dark, 0.4), dark];
    fill(m, p, tones(m, [x + a * half, 0], [x + b * half, 0], across));
    side(edges, a, false, true);
  }
  side(edges, 1, false, true);
  cut(m, edges, 1.1, 0.6);
  // Its courses, a little bowed, each with its row of little arched windows on the middle face.
  const n = Math.max(6, Math.round(h / 12.5));
  const courses = new Path2D();
  const lit = new Path2D();
  const windows = new Path2D();
  const buds = new Path2D();
  for (let i = 1; i < n; i++) {
    const wide = half * lean(i / n);
    const at = y + (h * i) / n;
    courses.moveTo(x - wide, at);
    courses.quadraticCurveTo(x, at + wide * 0.05, x + wide, at);
    lit.moveTo(x - wide, at - 1.5);
    lit.quadraticCurveTo(x - wide * 0.3, at - 1.5 + wide * 0.05, x + wide * 0.3, at - 1.5);
    const r = Math.min((h / n) * 0.42, wide * 0.13);
    for (const u of [-0.5, -0.16, 0.16, 0.5]) {
      windows.moveTo(x + u * wide + r, at + r * 0.5);
      windows.arc(x + u * wide, at + r * 0.5, r, 0, Math.PI);
    }
    if (i % 3 !== 0) continue;
    for (const s of [-1, 1]) {
      buds.moveTo(x + s * wide * 0.86 + wide * 0.17, at);
      buds.ellipse(x + s * wide * 0.86, at, wide * 0.17, (h / n) * 0.36, 0, 0, 7);
    }
  }
  if (!m.gold) {
    m.ctx.strokeStyle = 'rgba(255, 253, 246, 0.5)';
    m.ctx.lineWidth = Math.max(1, 0.5 / m.k);
    m.ctx.stroke(lit);
  }
  cut(m, courses, 1, 0.42);
  if (h * m.k > 60) {
    over(m, windows, stone(0.8, 0.42));
    cut(m, windows, 0.8, 0.5);
    fill(m, buds, tones(m, [x - half, 0], [x + half, 0], [0.02, 0, 0.2, 0.5, 0.66]));
    cut(m, buds, 0.8, 0.6);
  }
  if (crowned) crown(m, x, y + h - 2, (half * lean(1) * 2) / 100);
  if (!smaller) return;
  for (const [out, wide, tall] of LEANING)
    for (const s of out === 0 ? [0] : [-1, 1]) {
      const at = x + s * out * half * 0.94;
      const own = wide * half;
      // It lays its shade on the stone to its right.
      if (!m.gold) {
        m.ctx.globalCompositeOperation = 'source-atop';
        for (const by of [0.12, 0.26]) {
          const shape = new Path2D();
          for (let i = 0; i <= 2 * steps; i++) {
            const t = 1 - Math.abs(i / steps - 1);
            shape.lineTo(at + own * by + (i < steps ? -1 : 1) * own * lean(t), y + h * tall * t);
          }
          over(m, shape, stone(0.95, 0.2));
        }
        m.ctx.globalCompositeOperation = 'source-over';
      }
      shikhar(m, at, y, own, h * tall, false);
    }
}

/** A ribbed dome on its ring of niches, petals at its foot, a small kalash on it. */
function dome(m: Mason, x: number, y: number, r: number, h: number): void {
  const drum = h * 0.2;
  band(m, x - r * 1.04, x + r * 1.04, y, drum * 0.3, 'round');
  band(m, x - r * 0.98, x + r * 0.98, y + drum * 0.3, drum * 0.7, 'hollow');
  const holes = row(x - r * 0.94, x + r * 0.94, 15, niche(y + drum * 0.32, drum * 0.62));
  over(m, holes, stone(0.9, 0.5));
  cut(m, holes, 0.8, 0.6);
  const foot = y + drum;
  const up = h * 0.72;
  const shape = new Path2D();
  shape.moveTo(x - r, foot);
  shape.bezierCurveTo(x - r * 1.12, foot + up * 0.5, x - r * 0.62, foot + up * 0.92, x, foot + up);
  shape.bezierCurveTo(x + r * 0.62, foot + up * 0.92, x + r * 1.12, foot + up * 0.5, x + r, foot);
  shape.closePath();
  const g = m.ctx.createRadialGradient(
    x - r * 0.4,
    foot + up * 0.66,
    r * 0.05,
    x - r * 0.1,
    foot + up * 0.4,
    r * 1.25,
  );
  [0, 0.05, 0.22, 0.52, 0.86].forEach((t, i) => {
    g.addColorStop([0, 0.25, 0.52, 0.78, 1][i] ?? 1, stone(t));
  });
  fill(m, shape, g);
  const ribs = new Path2D();
  for (let i = -5; i <= 5; i++) {
    const u = Math.sin((i / 6) * 1.5) * r;
    ribs.moveTo(x + u, foot);
    ribs.bezierCurveTo(x + u * 1.12, foot + up * 0.5, x + u * 0.62, foot + up * 0.9, x, foot + up);
  }
  cut(m, ribs, 1, 0.45);
  const leaves = row(x - r * 0.98, x + r * 0.98, r * 0.24, petal(foot, up * 0.26));
  over(m, leaves, 'rgba(255, 252, 244, 0.4)');
  cut(m, leaves, 1, 0.6);
  cut(m, shape, 1.1, 0.6);
  crown(m, x, foot + up - 3, (r * 0.62) / 176);
}

/** Where the pillars stand to the right of the middle; the same on the left. */
const PORCH = [105, 225] as const;
const WING = [306, 380, 454, 528, 602] as const;
const PAVILION = [644, 770] as const;
const PORCH_TOP = 337;
/** The openings between them, from the middle out: where a lamp hangs in each, and how far out its light goes. */
export const BAYS: readonly { x: number; w: number; top: number; from: number; to: number }[] = [
  { x: 0, w: 178, top: PORCH_TOP, from: 0, to: 105 },
  { x: 165, w: 88, top: PORCH_TOP, from: 105, to: 225 },
  { x: 268, w: 50, top: EAVE, from: 225, to: 306 },
  { x: 343, w: 54, top: EAVE, from: 306, to: 380 },
  { x: 417, w: 54, top: EAVE, from: 380, to: 454 },
  { x: 491, w: 54, top: EAVE, from: 454, to: 528 },
  { x: 565, w: 54, top: EAVE, from: 528, to: 622 },
  { x: 707, w: 96, top: EAVE, from: 622, to: 790 },
];
/** How high a lamp hangs under its arch, from the floor (0) to the beam (1). */
export const LAMP_AT = 0.56;

/**
 * Shades one plane from the left to the right, as the light falls on the whole, and darkens its foot (from `foot` up),
 * where it stands behind the plane before it: so the planes come apart.
 */
function daylight(m: Mason, half: number, top: number, foot = 0): void {
  if (m.gold) return;
  const g = m.ctx.createLinearGradient(-half, top, half, 0);
  g.addColorStop(0, 'rgba(255, 250, 232, 0.24)');
  g.addColorStop(0.42, 'rgba(255, 240, 214, 0)');
  g.addColorStop(1, 'rgba(96, 40, 24, 0.42)');
  m.ctx.globalCompositeOperation = 'source-atop';
  over(m, box(-HALF, -10, HALF, top + CROWN), g);
  if (foot > 0) {
    const low = m.ctx.createLinearGradient(0, foot, 0, foot + 170);
    low.addColorStop(0, 'rgba(84, 36, 24, 0.62)');
    low.addColorStop(0.4, 'rgba(110, 54, 36, 0.3)');
    low.addColorStop(1, 'rgba(110, 54, 36, 0)');
    over(m, box(-HALF, foot, HALF, foot + 170), low);
  }
  m.ctx.globalCompositeOperation = 'source-over';
}

function drawBack(m: Mason): void {
  for (const s of [-1, 1]) shikhar(m, s * 392, ROOF - 14, 122, 304, true);
  shikhar(m, 0, ROOF - 14, 206, NECK - ROOF + 14, true, false);
  daylight(m, 420, NECK, ROOF);
}

function drawMiddle(m: Mason): void {
  for (const s of [-1, 1]) {
    dome(m, s * 536, ROOF - 6, 50, 88);
    shikhar(m, s * 707, ROOF - 6, 74, 178, true);
  }
  // Over the porch, storey on storey, then the great dome.
  for (const [y, half] of [
    [378, 246],
    [410, 196],
  ] as const) {
    band(m, -half, half, y, 9, 'round');
    band(m, -half + 6, half - 6, y + 9, 15, 'hollow');
    const holes = row(-half + 8, half - 8, 20, niche(y + 10, 13));
    over(m, holes, stone(0.9, 0.5));
    cut(m, holes, 0.8, 0.6);
    const crest = row(-half, half, 16, petal(y + 24, 12));
    fill(m, crest, tones(m, [0, y + 36], [0, y + 24], [0, 0.1, 0.4]));
    cut(m, crest, 0.9, 0.6);
    for (const s of [-1, 1]) crown(m, s * (half - 12), y + 24, 0.17);
  }
  dome(m, 0, 440, 128, 144);
  daylight(m, 760, 640);
}

function drawFront(m: Mason): void {
  for (const s of [-1, 1]) {
    for (const x of WING) pillar(m, s * x, FLOOR, EAVE, 19);
    for (const x of [268, 343, 417, 491, 565]) toran(m, s * x - 27, s * x + 27, EAVE, 44);
    eaves(m, Math.min(s * 262, s * 620), Math.max(s * 262, s * 620), EAVE, ROOF - EAVE);
    // The pavilion at the end stands out from the wing.
    for (const x of PAVILION) pillar(m, s * x, FLOOR, EAVE, 27);
    toran(m, s * 707 - 50, s * 707 + 50, EAVE, 62);
    eaves(m, s * 707 - 87, s * 707 + 87, EAVE, ROOF - EAVE + 4);
    for (const x of PORCH) pillar(m, s * x, FLOOR, PORCH_TOP, 34);
    toran(m, s * 165 - 44, s * 165 + 44, PORCH_TOP, 64);
  }
  toran(m, -89, 89, PORCH_TOP, 88);
  eaves(m, -262, 262, PORCH_TOP, 62);
  // Behind the joints of the plinth's parts.
  fill(m, box(-700, 0, 700, FLOOR - 2), stone(0.7));
  for (const s of [-1, 1]) {
    plinth(m, s * 443 - 168, s * 443 + 168, false);
    plinth(m, s * 707 - 92, s * 707 + 92, true);
  }
  plinth(m, -272, 272, true);
  daylight(m, HALF, 390);
}

export const STEPS = 11;
/** The steps' half width at a height. */
export const stepWide = (y: number): number => mix(236, 150, y / FLOOR);
function drawSteps(m: Mason): void {
  const h = FLOOR / STEPS;
  for (let i = 0; i < STEPS; i++) {
    const y = i * h;
    const w = stepWide(y);
    fill(m, box(-w, y, w, y + h * 0.66), tones(m, [-w, 0], [w, 0], [0.46, 0.34, 0.44, 0.62]));
    fill(m, box(-w, y + h * 0.66, w, y + h), tones(m, [-w, 0], [w, 0], [0, 0, 0.05, 0.2]));
    const lines = new Path2D();
    for (const at of [y + h * 0.66, y + h]) {
      lines.moveTo(-w, at);
      lines.lineTo(w, at);
    }
    cut(m, lines, 0.8, 0.45);
  }
  for (const s of [-1, 1]) {
    const rail = new Path2D();
    rail.moveTo(s * 232, 0);
    rail.lineTo(s * 262, 0);
    rail.lineTo(s * 262, 26);
    rail.quadraticCurveTo(s * 214, 66, s * 176, FLOOR + 14);
    rail.lineTo(s * 148, FLOOR + 14);
    rail.quadraticCurveTo(s * 178, 56, s * 232, 22);
    rail.closePath();
    fill(m, rail, tones(m, [s * 148, FLOOR], [s * 262, 0], s < 0 ? [0.02, 0.1, 0.3] : [0.2, 0.36, 0.6]));
    cut(m, rail, 1.1, 0.7);
    crown(m, s * 247, 24, 0.2);
    crown(m, s * 162, FLOOR + 12, 0.17);
  }
  daylight(m, 260, FLOOR);
}

/** The planes of the building, far to near: how far to each side and how high each reaches. */
export const PLANES = {
  back: { half: 544, top: NECK, draw: drawBack },
  middle: { half: HALF, top: 640, draw: drawMiddle },
  front: { half: HALF, top: 400, draw: drawFront },
  steps: { half: 276, top: 180, draw: drawSteps },
} as const;
export type Plane = keyof typeof PLANES;

/** The deep of the hall behind the pillars: a second row in the shade, or in lamplight; the way in, full of light. */
export function drawInside(m: Mason, lit: boolean): void {
  const wall = m.ctx.createLinearGradient(0, PORCH_TOP, 0, FLOOR);
  wall.addColorStop(0, lit ? '#3a1a0a' : '#170d0d');
  wall.addColorStop(1, lit ? '#8f4c1a' : '#46291e');
  const shade = lit ? 0.46 : 0.7;
  fill(m, box(-262, FLOOR, 262, PORCH_TOP + 4), wall);
  for (const s of [-1, 1])
    fill(m, box(Math.min(s * 255, s * 786), FLOOR, Math.max(s * 255, s * 786), EAVE + 4), wall);
  // Each lamp's light on the wall behind it.
  if (lit)
    for (const { x, top, from, to } of BAYS)
      for (const s of x === 0 ? [1] : [-1, 1]) {
        const y = mix(FLOOR, top, LAMP_AT);
        const g = m.ctx.createRadialGradient(s * x, y, 2, s * x, y - 14, 104);
        g.addColorStop(0, '#ffeab0');
        g.addColorStop(0.2, 'rgba(255, 192, 92, 0.92)');
        g.addColorStop(0.55, 'rgba(226, 130, 40, 0.62)');
        g.addColorStop(1, 'rgba(150, 70, 20, 0)');
        const [a, b] = x === 0 ? [-to, to] : [Math.min(s * from, s * to), Math.max(s * from, s * to)];
        fill(m, box(a, FLOOR, b, top + 4), g);
      }
  for (const s of [-1, 1]) {
    for (const x of [268, 343, 417, 491, 565]) pillar(m, s * x + s * 17, FLOOR + 6, EAVE - 18, 11, shade);
    for (const x of [676, 738]) pillar(m, s * x, FLOOR + 6, EAVE - 14, 13, shade);
    pillar(m, s * 143, FLOOR + 6, PORCH_TOP - 22, 15, shade);
    pillar(m, s * 188, FLOOR + 6, PORCH_TOP - 22, 15, shade);
  }
  // The door: frame within frame, an arch over it, and light beyond it.
  for (const [half, high, t] of [
    [68, 158, shade],
    [58, 146, shade + 0.16],
    [48, 134, shade - 0.08],
    [39, 122, shade + 0.12],
  ] as const) {
    const frame = box(-half, FLOOR, half, FLOOR + high);
    fill(m, frame, tones(m, [-half, 0], [half, 0], [t, t - 0.14, t + 0.2]));
    cut(m, frame, 0.9, 0.7);
  }
  cut(m, row(-66, 66, 11, diamond(FLOOR + 147, 10)), 0.8, 0.8);
  const way = m.ctx.createRadialGradient(0, FLOOR + 44, 2, 0, FLOOR + 50, 104);
  way.addColorStop(0, lit ? '#fffbe6' : '#eeb766');
  way.addColorStop(0.4, lit ? '#ffd981' : '#a9662a');
  way.addColorStop(1, lit ? '#d98424' : '#3a1d10');
  fill(m, box(-31, FLOOR, 31, FLOOR + 112), way);
  if (!m.gold) toran(m, -31, 31, FLOOR + 112, 34);
}

/** What is laid at a time: a stone in the middle, or one on each side of it; `x0` and `x1` right of the middle. */
export interface Laying {
  plane: Plane;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}
/** Every stone, in the order they are laid: a course from the middle out, a course on a course. */
export const LAYINGS: readonly Laying[] = (() => {
  const all: Laying[] = [];
  const course = (plane: Plane, y0: number, y1: number, xs: readonly number[]): void => {
    for (let i = 1; i < xs.length; i++) all.push({ plane, y0, y1, x0: xs[i - 1] ?? 0, x1: xs[i] ?? 0 });
  };
  const courses = (plane: Plane, ys: readonly number[], xs: (i: number) => readonly number[]): void => {
    for (let i = 1; i < ys.length; i++) course(plane, ys[i - 1] ?? 0, ys[i] ?? 0, xs(i - 1));
  };
  courses('front', [-10, 30, 73, FLOOR], () => [0, 136, 288, 420, 552, 684, HALF]);
  courses('steps', [0, 24, 48, 72, 96, 180], () => [0, 270]);
  const pillars = [
    ...PORCH.map((x) => [x, 38] as const),
    ...WING.map((x) => [x, 22] as const),
    ...PAVILION.map((x) => [x, 32] as const),
  ];
  for (const [from, to] of [
    [0, 0.42],
    [0.42, 0.69],
    [0.69, 1],
  ] as const)
    for (const [x, half] of pillars) {
      const top = x < 262 ? PORCH_TOP : EAVE;
      course('front', mix(FLOOR, top, from), mix(FLOOR, top, to), [x - half, x + half]);
    }
  for (const { x, w, top } of BAYS)
    course('front', top - 92, top, x === 0 ? [0, 68] : [x - w / 2 + 1, x + w / 2 - 1]);
  course('front', EAVE, 342, [264, 382, 500, 616, HALF]);
  course('front', PORCH_TOP, 372, [0, 130, 290]);
  course('front', 342, 392, [290, 382, 500, 616, HALF]);
  course('front', 372, 400, [0, 130, 290]);
  courses('middle', [366, 411, 440], (i) => (i === 0 ? [0, 120, 262] : [0, 100, 210]));
  courses('middle', [366, 400, 430, 490], () => [474, 600]);
  courses('middle', [440, 486, 540, 640], (i) => (i < 2 ? [0, 66, 150] : [0, 90]));
  courses('middle', [366, 416, 462, 506, 640], () => [612, HALF]);
  courses('back', [360, 402, 444, 486, 528, 570, 612, 654, 790], (i) =>
    i < 4 ? [262, 392, 530] : [310, 480],
  );
  courses('back', [360, 400, 440, 480, 520, 560, 600, 640, 680, 720, 760, NECK + 1], (i) =>
    i < 4 ? [0, 76, 160, 262] : i < 8 ? [0, 66, 170] : [0, 60, 120],
  );
  return all;
})();

/** Something of the building drawn for `k` pixels to a measure, as far as `half` to each side and up to `top`. */
export function drawn(
  k: number,
  half: number,
  top: number,
  draw: (m: Mason) => void,
  gold = false,
): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 2 * Math.ceil(half * k);
  c.height = Math.ceil((top + 12) * k);
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.setTransform(k, 0, 0, -k, c.width / 2, Math.round(top * k));
    ctx.lineJoin = 'round';
    draw({ ctx, gold, k });
  }
  return c;
}
