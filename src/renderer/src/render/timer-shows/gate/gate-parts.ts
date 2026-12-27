import { art } from '../art';
import { picture } from '../kit';
import closed from '../rendered-pictures/gate/closed.webp';
import diya from '../rendered-pictures/gate/diya.webp';
import flame from '../rendered-pictures/gate/flame.webp';
import leaf from '../rendered-pictures/gate/leaf.webp';
import open from '../rendered-pictures/gate/open.webp';

/*
 * The parts of the mandir's gate (alpha.32), rendered in Blender from the scene of the opening's film, with wider doors:
 * the marble by the diya's light and by the light from within, one leaf seen straight on, the diya on its stand, its flame.
 * All places are pixels of the whole picture, 1920 by 1080.
 */
const ART = art('gate', { closed, open, leaf, diya, flame });
export const WIDE = 1920;
export const HIGH = 1080;
/** The opening, its threshold too: a leaf fills half of it. */
export const DOOR = { x: 420, y: 182, w: 1080, h: 777 };
/** The height of the eye, and how far it is from the doors. */
const EYE = { y: 705, far: 2185 };
/** Where the diya and its flame were cut from. */
const CUT = { diya: { x: 733, y: 770, w: 454, h: 310 }, flame: { x: 936, y: 658, w: 48, h: 128 } };
/** The diya stands lower and smaller than it was rendered, clear of the time: its size, and how far down. */
const NEAR = { size: 0.74, down: 66 };
/** Upright strips a turning leaf is laid in: each a step of a pixel or two at the most. */
const STRIPS = 36;

/** At the size it is seen, `k` pixels a pixel, made once. */
const sized = (name: keyof typeof ART, w: number, h: number, k: number): HTMLCanvasElement =>
  picture(`gate ${name} ${k.toFixed(3)}`, w * k, h * k, (c, wide, high) => {
    c.imageSmoothingQuality = 'high';
    c.drawImage(ART[name], 0, 0, wide, high);
  });

/** The marble, `lit` from within 0 to 1: within the opening it is the floor and the lintel behind the doors. */
export function marble(ctx: CanvasRenderingContext2D, k: number, lit: number, within: boolean): void {
  const { x, y, w, h } = DOOR;
  const own = (): void => {
    ctx.drawImage(sized('open', WIDE, HIGH, k), 0, 0);
  };
  if (!within) ctx.drawImage(sized('closed', WIDE, HIGH, k), 0, 0);
  if (lit <= 0) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x * k, y * k, w * k, (h - 12) * k);
  if (!within) {
    ctx.rect(0, 0, WIDE * k, HIGH * k);
    ctx.globalAlpha = lit;
  }
  ctx.clip('evenodd');
  own();
  ctx.restore();
}

/** Both leaves, turned inwards by `turn` (radians): the light from within runs over their carving as they turn to it. */
export function leaves(ctx: CanvasRenderingContext2D, k: number, turn: number): void {
  const [long, tall] = [DOOR.w / 2, DOOR.h];
  const own = sized('leaf', long, tall, k);
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  const strips = turn === 0 ? 1 : STRIPS;
  for (const side of [1, -1]) {
    ctx.save();
    ctx.translate((WIDE / 2) * k, 0);
    ctx.scale(side, 1);
    for (const [mode, strong] of [
      ['source-over', 1],
      ['lighter', 0.8 * sin],
    ] as const) {
      if (strong <= 0) continue;
      ctx.globalCompositeOperation = mode;
      ctx.globalAlpha = strong;
      for (let i = 0; i < strips; i++) {
        const at = (part: number): [number, number] => {
          const near = EYE.far / (EYE.far + long * part * sin);
          return [(long * part * cos - long) * near, near];
        };
        const [[from], [, near], [to]] = [at(i / strips), at((i + 0.5) / strips), at((i + 1) / strips)];
        ctx.drawImage(
          own,
          (own.width * i) / strips,
          0,
          own.width / strips,
          own.height,
          from * k,
          (EYE.y + (DOOR.y - EYE.y) * near) * k,
          (to - from) * k + (strips > 1 && mode === 'source-over' ? 0.7 : 0),
          tall * near * k,
        );
      }
    }
    ctx.restore();
  }
}

/** Where a place of the diya's picture is seen. */
const near = (x: number, y: number): [number, number] => [
  WIDE / 2 + (x - WIDE / 2) * NEAR.size,
  HIGH + (y - HIGH) * NEAR.size + NEAR.down,
];
/** The diya at the foot of the gate, its flame restless by `t` (ms); returns the flame's heart. */
export function lamp(ctx: CanvasRenderingContext2D, k: number, t: number): [number, number] {
  const size = NEAR.size * k;
  const one = CUT.diya;
  const [x, y] = near(one.x, one.y);
  ctx.drawImage(sized('diya', one.w, one.h, size), x * k, y * k);
  const f = CUT.flame;
  const [cx, foot] = near(f.x + f.w / 2, f.y + f.h);
  const lick = 1 + 0.05 * Math.sin(t / 150) * Math.sin(t / 233 + 1);
  ctx.save();
  ctx.translate(cx * k, foot * k);
  ctx.transform(1, 0, 0.05 * Math.sin(t / 610), 1, 0, 0);
  ctx.drawImage(
    sized('flame', f.w, f.h, size),
    (-f.w / 2) * size,
    -f.h * size * lick,
    f.w * size,
    f.h * size * lick,
  );
  ctx.restore();
  return [cx * k, (foot - 0.42 * f.h * NEAR.size) * k];
}
