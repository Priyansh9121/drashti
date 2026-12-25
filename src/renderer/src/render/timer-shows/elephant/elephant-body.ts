import { ART, type Layer, MARKS, PLACES } from './elephant-art';
import { mix, picture, unit } from '../kit';

/*
 * Elephant's bath, the elephant (alpha.31): his parts are pictures seen by one camera under one light; here they are laid
 * together as a pose asks. All in units, a tub about eight of them wide, from the floor's middle under it, y downwards.
 * His trunk is no picture: it is drawn along a curve, each slice of it lit as a ring of the same skin is where it goes the
 * same way, so it can bend anywhere and a gulp can be seen going up it.
 */

export type Point = readonly [x: number, y: number];
/** One of his pictures, moved, turned about its own point and stretched. */
export function part(
  ctx: CanvasRenderingContext2D,
  name: Layer,
  x = 0,
  y = 0,
  turn = 0,
  sx = 1,
  sy = sx,
): void {
  const at = PLACES[name];
  ctx.save();
  ctx.translate(at.px + x, at.py + y);
  if (turn !== 0) ctx.rotate(turn);
  if (sx !== 1 || sy !== 1) ctx.scale(sx, sy);
  ctx.drawImage(ART[name], at.x - at.px, at.y - at.py, at.w, at.h);
  ctx.restore();
}

/** The trunk's slices, one row for every five degrees it can go in. */
const TURNS = 72;
const WIDE = 64;
const slices = (): HTMLCanvasElement =>
  picture('elephant trunk', WIDE, TURNS * 4, (c) => {
    const { ring } = PLACES;
    // The ring is 2.6 units from its middle to the middle of its own thickness, which is half a unit each way.
    const scale = WIDE / 1.0;
    for (let i = 0; i < TURNS; i++) {
      c.save();
      c.beginPath();
      c.rect(0, i * 4, WIDE, 4);
      c.clip();
      c.translate(WIDE / 2, i * 4 + 2);
      c.scale(scale, scale);
      c.translate(-2.6, 0);
      c.rotate(Math.PI / 2 - (i / TURNS) * 2 * Math.PI);
      c.drawImage(ART.ring, ring.x - ring.px, ring.y - ring.py, ring.w, ring.h);
      c.restore();
    }
  });

/** A smooth curve through a few points, as many steps of one length. */
function along(points: readonly Point[], steps: number): { at: Point[]; far: number } {
  const n = points.length - 1;
  const dense: Point[] = [];
  const p = (i: number): Point => points[Math.max(0, Math.min(n, i))] ?? [0, 0];
  for (let i = 0; i < n; i++)
    for (let k = 0; k < 14; k++) {
      const t = k / 14;
      const [a, b, c, d] = [p(i - 1), p(i), p(i + 1), p(i + 2)];
      const one = (j: 0 | 1) =>
        0.5 *
        (2 * b[j] +
          (c[j] - a[j]) * t +
          (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t +
          (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t);
      dense.push([one(0), one(1)]);
    }
  dense.push(p(n));
  const far = [0];
  for (let i = 1; i < dense.length; i++) {
    const [a, b] = [dense[i - 1] ?? [0, 0], dense[i] ?? [0, 0]];
    far.push((far[i - 1] ?? 0) + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const whole = far.at(-1) ?? 0;
  const at: Point[] = [];
  let k = 0;
  for (let i = 0; i <= steps; i++) {
    const want = (whole * i) / steps;
    while (k < far.length - 2 && (far[k + 1] ?? 0) < want) k++;
    const [a, b] = [dense[k] ?? [0, 0], dense[k + 1] ?? [0, 0]];
    const q = unit((want - (far[k] ?? 0)) / Math.max(1e-6, (far[k + 1] ?? 0) - (far[k] ?? 0)));
    at.push([mix(a[0], b[0], q), mix(a[1], b[1], q)]);
  }
  return { at, far: whole };
}

/** Where the trunk ends, and which way it points there. */
export interface Tip {
  x: number;
  y: number;
  turn: number;
}
/** His trunk along `points`; `gulps` are swellings on their way in it, 0 at its root to 1 at its tip, and how thick. */
export function trunk(
  ctx: CanvasRenderingContext2D,
  points: readonly Point[],
  gulps: readonly (readonly [at: number, thick: number])[],
  fat = 1,
  fine = 110,
): Tip {
  const { at, far } = along(points, fine);
  const rows = slices();
  const half = (far / fine) * 0.5 + 0.022;
  const thick = (s: number) =>
    (mix(0.5, 0.27, s ** 0.75) + 0.05 * Math.exp(-(((s - 1) / 0.06) ** 2))) * fat +
    gulps.reduce((sum, [g, much]) => sum + much * Math.exp(-(((s - g) / 0.085) ** 2)), 0);
  const heading = (i: number) => {
    const [a, b] = [at[Math.max(0, i - 1)] ?? [0, 0], at[Math.min(fine, i + 1)] ?? [0, 0]];
    return Math.atan2(b[1] - a[1], b[0] - a[0]);
  };
  const alpha = ctx.globalAlpha;
  for (let i = 0; i <= fine; i++) {
    const s = i / fine;
    const [x, y] = at[i] ?? [0, 0];
    const turn = heading(i);
    const r = thick(s);
    const row = Math.round(((turn / (2 * Math.PI) + 2) % 1) * TURNS) % TURNS;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(turn - Math.PI / 2);
    // Out of his face softly, with no seam.
    ctx.globalAlpha = alpha * unit((i + 1) / 9);
    ctx.drawImage(rows, 0, row * 4 + 1, WIDE, 2, -r, -half, 2 * r, 2 * half);
    ctx.restore();
  }
  // The folds in its skin, bent round it, over all of it.
  ctx.lineCap = 'round';
  for (let s = 0.12; s < 0.95; s += 0.055) {
    const i = Math.round(s * fine);
    const [x, y] = at[i] ?? [0, 0];
    const r = thick(s);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(heading(i) - Math.PI / 2);
    for (const [ink, wide, down] of [
      ['rgba(20, 24, 40, 0.3)', 0.05, 0],
      ['rgba(236, 242, 255, 0.16)', 0.035, 0.045],
    ] as const) {
      ctx.lineWidth = wide;
      ctx.strokeStyle = ink;
      ctx.beginPath();
      ctx.moveTo(-r * 0.9, down - 0.03);
      ctx.quadraticCurveTo(0, down + r * 0.36, r * 0.9, down - 0.03);
      ctx.stroke();
    }
    ctx.restore();
  }
  const [x, y] = at[fine] ?? [0, 0];
  const turn = heading(fine);
  const r = thick(1);
  const { tip } = PLACES;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(turn - Math.PI / 2);
  ctx.scale((2.05 * r) / tip.w, (2.05 * r) / tip.w);
  ctx.drawImage(ART.tip, -tip.w / 2, -tip.h * 0.42, tip.w, tip.h);
  ctx.restore();
  return { x, y, turn };
}

export type Lids = 'open' | 'half' | 'shut' | 'glad';
const LIDS = { open: 'lidOpen', half: 'lidHalf', shut: 'lidShut', glad: 'lidGlad' } as const satisfies Record<
  Lids,
  Layer
>;
/** How his head is held and what is on his face. */
export interface Face {
  /** How full he is, 0 to 1. */
  fill: number;
  x: number;
  y: number;
  turn: number;
  /** His head squashed (below 1: flatter and wider). */
  tall: number;
  /** Each ear turned out of its place, and how wide open. */
  ears: readonly [number, number];
  open: number;
  /** Where he looks, -1 to 1 each way, and how wide his eyes are (1: as ever). */
  look: Point;
  cross: number;
  wide: number;
  lids: Lids;
  /** His brows: how far up, and how worried (their inner ends up). */
  brow: Point;
  mouth: 'none' | 'wide' | 'round';
}

/** His head: the two pictures of how full it is that lie on each side of it, each drawn as large as he is now. */
function filled(ctx: CanvasRenderingContext2D, fill: number, tall: number) {
  const at = unit(fill) * 3;
  const low = Math.min(2, Math.floor(at)) as 0 | 1 | 2;
  const p = at - low;
  const [a, b] = [`head${String(low)}`, `head${String(low + 1)}`] as [Layer, Layer];
  const [A, B] = [PLACES[a], PLACES[b]];
  const [w, h] = [mix(A.w, B.w, p), mix(A.h, B.h, p)];
  const alpha = ctx.globalAlpha;
  if (p < 1) part(ctx, a, 0, 0, 0, w / A.w / Math.sqrt(tall), (h / A.h) * tall);
  if (p > 0) {
    ctx.globalAlpha = alpha * p;
    part(ctx, b, 0, 0, 0, w / B.w / Math.sqrt(tall), (h / B.h) * tall);
    ctx.globalAlpha = alpha;
  }
}
/** His shoulders, `out` over the bath's side (0 to 1). No more of him is ever seen: the rim and the steam hide it. */
export function torso(ctx: CanvasRenderingContext2D, out: number, breath: number): void {
  const { px, py } = PLACES.body;
  ctx.save();
  // Nothing of him below the rim, beside the bath neither.
  ctx.beginPath();
  ctx.rect(-9, -12, 18, 12 + MARKS.rimEnd[1] + 0.1);
  ctx.clip();
  ctx.translate(px + 0.95 * out, py + 2);
  ctx.rotate(0.2 * out);
  ctx.scale(1 + breath * 0.5, 1 + breath);
  ctx.translate(-px, -py - 2);
  part(ctx, 'body');
  ctx.restore();
}

const iris = (): HTMLCanvasElement =>
  picture('elephant iris', 128, 128, (c) => {
    const disc = (r: number, ink: string | CanvasGradient, x = 64, y = 64) => {
      c.fillStyle = ink;
      c.beginPath();
      c.arc(x, y, r, 0, 2 * Math.PI);
      c.fill();
    };
    const g = c.createRadialGradient(64, 78, 6, 64, 64, 60);
    g.addColorStop(0, '#c98a3c');
    g.addColorStop(0.55, '#7d4716');
    g.addColorStop(0.92, '#2c1505');
    g.addColorStop(1, '#170a02');
    disc(62, g);
    disc(39, '#07060a');
    disc(15, 'rgba(255, 255, 255, 0.97)', 44, 42);
    disc(7, 'rgba(255, 255, 255, 0.75)', 84, 86);
  });

/** His head with all that is on it but the trunk. Everything after it in the frame can stand in the head's own place. */
export function face(ctx: CanvasRenderingContext2D, how: Face): void {
  const { px, py } = PLACES.head0;
  ctx.save();
  ctx.translate(px + how.x, py + how.y);
  ctx.rotate(how.turn);
  ctx.translate(-px, -py);
  part(ctx, 'earL', 0, 0, how.ears[0], how.open, 1);
  part(ctx, 'earR', 0, 0, how.ears[1], how.open, 1);
  filled(ctx, how.fill, how.tall);
  if (how.mouth !== 'none') part(ctx, how.mouth === 'wide' ? 'mouthWide' : 'mouthRound', 0, how.fill * 0.18);
  const eyes = PLACES.eyes;
  const mid = (MARKS.eyeL[1] + MARKS.eyeR[1]) / 2;
  ctx.translate(0, mid);
  ctx.scale(how.wide, how.wide);
  ctx.translate(0, -mid);
  ctx.drawImage(ART.eyes, eyes.x, eyes.y, eyes.w, eyes.h);
  if (how.lids !== 'shut' && how.lids !== 'glad')
    [MARKS.eyeL, MARKS.eyeR].forEach(([x, y], i) => {
      const look = how.look[0] + how.cross * (i === 0 ? 1 : -1);
      const far = Math.max(1, Math.hypot(look, how.look[1]));
      const [dx, dy] = [look / far, how.look[1] / far];
      // Rounder than flat: turned away it is narrower. Smaller in wide eyes.
      const r = 0.35 * mix(1, 0.72, unit((how.wide - 1) / 0.35));
      const [rx, ry] = [r * (1 - 0.14 * Math.abs(dx)), r * (1 - 0.14 * Math.abs(dy))];
      ctx.drawImage(iris(), x + dx * 0.18 - rx, y + dy * 0.18 - ry, 2 * rx, 2 * ry);
    });
  // Wide eyes: the lid goes up out of the way.
  part(ctx, LIDS[how.lids], 0, how.lids === 'open' ? -0.1 - 0.55 * Math.max(0, how.wide - 1) : 0);
  for (const [side, [x, y]] of [
    [-1, MARKS.eyeL],
    [1, MARKS.eyeR],
  ] as const) {
    const { brow } = PLACES;
    ctx.save();
    ctx.translate(x + side * 0.04, y - 0.78 - 0.2 * how.brow[0]);
    ctx.rotate(side * (0.12 + 0.42 * how.brow[1]));
    ctx.drawImage(ART.brow, -brow.w / 2, -brow.h / 2, brow.w, brow.h);
    ctx.restore();
  }
  ctx.restore();
}

/** A point of his head at rest, where it is now. */
export function onHead(how: Face, x: number, y: number): Point {
  const { px, py } = PLACES.head0;
  const [dx, dy] = [x - px, y - py];
  const [c, s] = [Math.cos(how.turn), Math.sin(how.turn)];
  return [px + how.x + dx * c - dy * s, py + how.y + dx * s + dy * c];
}
