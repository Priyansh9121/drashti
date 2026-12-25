import { art } from '../art';
import { clear, picture, RICH_GOLD } from '../kit';
import border from '../rendered-pictures/garland/border.webp';
import jasmine from '../rendered-pictures/garland/jasmine.webp';
import leaf from '../rendered-pictures/garland/leaf.webp';
import lotus from '../rendered-pictures/garland/lotus.webp';
import orange from '../rendered-pictures/garland/orange.webp';
import petals from '../rendered-pictures/garland/petals.webp';
import rose from '../rendered-pictures/garland/rose.webp';
import silk from '../rendered-pictures/garland/silk.webp';
import yellow from '../rendered-pictures/garland/yellow.webp';

/**
 * The garland's pictures (alpha.31), our own: silk, its woven border, and each flower as it turns, from facing us to seen
 * from its side.
 */
export const ART = art('garland', { border, jasmine, leaf, lotus, orange, petals, rose, silk, yellow });

type Ctx = CanvasRenderingContext2D;
/** The flowers' sheets: so many beside each other, and how many in all. */
const SHEETS = {
  orange: [4, 8],
  yellow: [4, 8],
  jasmine: [4, 8],
  rose: [4, 8],
  lotus: [5, 10],
  leaf: [2, 2],
  petals: [4, 8],
} as const;
export type Flower = keyof typeof SHEETS;

/** A flower's pictures at the size it is drawn at: `cell` px each. */
export interface Sheet {
  from: HTMLCanvasElement;
  cell: number;
  across: number;
  many: number;
}
/** They are made as small as they are drawn, `size` px a flower: large ones made small in every frame would glitter. */
export function sheetOf(name: Flower, size: number): Sheet {
  const [across, many] = SHEETS[name];
  const { width } = ART[name];
  // In steps, so that a panel dragged wider makes few of them.
  const cell = Math.max(1, Math.min(Math.round(width / across), Math.ceil(size / 12) * 12));
  const key = `garland ${name} ${String(cell)} ${String(width)}`;
  const from = picture(key, cell * across, cell * Math.ceil(many / across), (on, w, h) => {
    on.imageSmoothingQuality = 'high';
    on.drawImage(ART[name], 0, 0, w, h);
  });
  return { from, cell, across, many };
}

/** One flower, `size` px wide, turned by `turn`; `side`: from facing us (0) to seen from its side (1). */
export function lay(
  ctx: Ctx,
  { from, cell, across, many }: Sheet,
  at: { x: number; y: number; size: number; turn: number; side: number; flip?: boolean },
): void {
  const { x, y, size, turn, side, flip = false } = at;
  const pose = side * (many - 1);
  const first = Math.min(many - 1, Math.floor(pose));
  const seen = ctx.globalAlpha;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(turn);
  if (flip) ctx.scale(-1, 1);
  const one = (n: number): void => {
    ctx.drawImage(
      from,
      (n % across) * cell,
      Math.floor(n / across) * cell,
      cell,
      cell,
      -size / 2,
      -size / 2,
      size,
      size,
    );
  };
  one(first);
  // Between two of its pictures the next lies over it, as strong as it is near.
  if (pose - first > 0.03 && first + 1 < many) {
    ctx.globalAlpha = seen * (pose - first);
    one(first + 1);
  }
  ctx.restore();
}
/** A soft round of one colour, the same all through: a shade, or a light with no lamp in it. */
export const pool = (ink: string): HTMLCanvasElement =>
  picture(`garland pool ${ink}`, 128, 128, (ctx) => {
    const round = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (let i = 0; i <= 8; i++)
      round.addColorStop(i / 8, clear(ink, (0.5 + 0.5 * Math.cos((Math.PI * i) / 8)) ** 1.2));
    ctx.fillStyle = round;
    ctx.fillRect(0, 0, 128, 128);
  });
/** The shade (`pool`) a flower throws on what is behind it. */
export function shade(ctx: Ctx, dark: HTMLCanvasElement, x: number, y: number, r: number, a: number): void {
  const seen = ctx.globalAlpha;
  ctx.globalAlpha = seen * a;
  ctx.drawImage(dark, x - r, y - r, 2 * r, 2 * r);
  ctx.globalAlpha = seen;
}

/** The border's picture: a piece that comes again, and the corner beside it (blender/garland/silk.py). */
const PIECE = [256, 192] as const;
const CORNER = 1024;
/** How wide the border is woven. */
export const borderOf = (w: number, h: number): number => Math.max(5, Math.round(0.056 * Math.min(w, h)));

/** The silk with its border all round, and the two gold cords the garland hangs from. */
export const cloth = (
  w: number,
  h: number,
  ends: readonly (readonly [number, number])[],
): HTMLCanvasElement =>
  picture(`garland cloth ${String(w)} ${String(h)} ${ends.join()} ${String(ART.silk.width)}`, w, h, (ctx) => {
    const { silk: from, border: woven } = ART;
    const over = Math.max(w / from.width, h / from.height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(
      from,
      (w - from.width * over) / 2,
      (h - from.height * over) / 2,
      from.width * over,
      from.height * over,
    );
    // Dark toward its edges, and in the border's own shade.
    const round = ctx.createRadialGradient(w / 2, h * 0.42, 0, w / 2, h * 0.42, Math.hypot(w, h) * 0.56);
    round.addColorStop(0.35, 'rgba(2, 4, 14, 0)');
    round.addColorStop(1, 'rgba(2, 4, 14, 0.62)');
    ctx.fillStyle = round;
    ctx.fillRect(0, 0, w, h);
    const edge = borderOf(w, h);
    for (const [x, y] of ends) cord(ctx, x, edge * 0.5, y, Math.max(1.5, 0.0075 * h));
    for (const [turn, long, across] of [
      [0, w, h],
      [1, h, w],
      [2, w, h],
      [3, h, w],
    ] as const) {
      ctx.save();
      ctx.translate(w / 2, h / 2);
      ctx.rotate((turn * Math.PI) / 2);
      ctx.translate(-long / 2, -across / 2);
      const under = ctx.createLinearGradient(0, edge, 0, edge * 1.7);
      under.addColorStop(0, 'rgba(0, 1, 8, 0.6)');
      under.addColorStop(1, 'rgba(0, 1, 8, 0)');
      ctx.fillStyle = under;
      ctx.fillRect(edge, edge, long - 2 * edge, edge * 0.7);
      const room = long - 2 * edge;
      const many = Math.max(1, Math.round((room / edge) * (PIECE[1] / PIECE[0])));
      for (let i = 0; i < many; i++)
        ctx.drawImage(
          woven,
          (i % 4) * PIECE[0],
          0,
          PIECE[0],
          PIECE[1],
          edge + (i * room) / many,
          0,
          room / many + 0.6,
          edge,
        );
      ctx.drawImage(woven, CORNER, 0, PIECE[1], PIECE[1], 0, 0, edge, edge);
      ctx.restore();
    }
  });

/** A cord of gold, two strands about each other, from `top` down to `foot`. */
function cord(ctx: Ctx, x: number, top: number, foot: number, r: number): void {
  const [bright, body, , low, dark] = RICH_GOLD;
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(0, 1, 8, 0.45)';
  ctx.lineWidth = 2.4 * r;
  ctx.beginPath();
  ctx.moveTo(x + r, top);
  ctx.lineTo(x + r * 1.4, foot);
  ctx.stroke();
  const step = r * 1.15;
  for (let y = top; y < foot; y += step)
    for (const [ink, wide, by] of [
      [dark, 1.5, 0.35],
      [low, 1.15, 0.12],
      [body, 0.75, 0],
      [bright, 0.26, -0.18],
    ] as const) {
      ctx.strokeStyle = ink;
      ctx.lineWidth = wide * r;
      ctx.beginPath();
      ctx.moveTo(x - 0.62 * r, y + (by + 0.55) * r);
      ctx.lineTo(x + 0.62 * r, y + (by - 0.55) * r);
      ctx.stroke();
    }
}
