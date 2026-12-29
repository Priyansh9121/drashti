import { art } from '../art';
import type { Box, DrawShow, ShowFrame } from '../frame';
import { clear, labelled, mix, quietLabel, smooth, unit } from '../kit';
import { layOn, oneChip } from '../one-chip';
import { drawQuiet, drawTime } from '../others/carved';
import cast from '../rendered-pictures/popcorn/cast.webp';
import heap from '../rendered-pictures/popcorn/heap.webp';
import room from '../rendered-pictures/popcorn/room.webp';
import still from '../rendered-pictures/popcorn/still.webp';
import tops from '../rendered-pictures/popcorn/tops.webp';
import { type Place, play } from './popcorn-acts';
import { CAST, TOPS } from './popcorn-cast';
import { Popcorn } from './popcorn-gl';
import { ROOM } from './popcorn-shaders';
import type { Kitchen, Tops } from './popcorn-stage';

/*
 * Popcorn, for children (alpha.31; rendered anew as a real kitchen in alpha.32): corn kernels sit in a copper pot as in a
 * bath and can hardly wait to fly. The lid hops on their heads and is slapped down again, and now and then one pops and
 * cannot believe how fluffy it is. Each of the last ten seconds one flies out with a trick of its own; at zero the lid goes,
 * and all pop but one, who has slept through everything.
 */
const chip = oneChip('popcorn', () => new Popcorn());
const ART = art('popcorn', { room, cast, heap, tops, still }, chip, ['tops', 'still']);

/** What lies behind words that come. */
const hush = '#0d0805';

/**
 * What is seen of the kitchen: all of it on a 16:9 screen, the numbers on its dark wall at the left and the pot at the
 * right. On a narrower one, and under a label, the wall goes on above it; on a wide one more is seen at its sides. In a
 * tall picture the numbers stand over the pot.
 */
export function popcornPlace(f: ShowFrame): Place {
  const shape = f.w / f.h;
  const under = labelled(f);
  if (shape < 1.2) {
    // As wide as the pot and the sleeper need, or higher, where the numbers would have no room above them.
    const w = Math.max(1230, (ROOM[1] + (under ? 900 : 520)) * shape);
    const h = w / shape;
    const seen = { x: 1310 - w / 2, y: ROOM[1] - h, w, h };
    const top = seen.y + h * (under ? 0.27 : 0.06);
    const low = 20;
    const box = { x: seen.x + w * 0.05, y: top, w: w * 0.9, h: low - top };
    return {
      seen,
      tall: true,
      size: 0.78,
      row: TALL_ROW,
      alone: box,
      time: { ...box, y: top + box.h * 0.08, h: box.h * 0.8 },
    };
  }
  // Never less than the row on the table needs; on a wide screen what is over goes to both sides, where it is dark.
  const h = Math.max(
    under ? 1260 : mix(ROOM[1], 1040, unit((shape - 1.8) / 1.4)),
    (under ? ROOM[0] : 1916) / shape,
  );
  const w = h * shape;
  const seen = { x: 2080 + Math.max(0, w - (under ? ROOM[0] : 1920)) * 0.3 - w, y: ROOM[1] - h, w, h };
  const left = under ? 100 : 216;
  const [top, foot] = under ? [seen.y + h * 0.275, 560] : [Math.max(74, seen.y + 78), 432 - seen.y * 0.4];
  const box = { x: left, y: shape < 1.7 && !under ? mix(top, seen.y + 80, 0.5) : top, w: 1010 - left, h: 0 };
  box.h = foot - box.y;
  const alone = under ? box : { ...box, y: box.y - 32, h: box.h + 50 };
  return { seen, time: box, alone, tall: false, size: 0.98, row: WIDE_ROW };
}
/** The row on the table: the two who talk, then where they land who come with 10, 9, 7, 6 (two) and 2. */
const WIDE_ROW = [
  [236, 1012],
  [352, 1040],
  [1268, 1050],
  [474, 1008],
  [752, 1046],
  [612, 1030],
  [1398, 1036],
  [1536, 1052],
] as const;
const TALL_ROW = [
  [742, 1050],
  [1872, 1050],
  [1262, 1052],
  [1362, 1040],
  [826, 1062],
  [1464, 1052],
  [1566, 1042],
  [1668, 1054],
] as const;

/** A box of the picture, on the screen. */
const placed = (f: ShowFrame, seen: Box, box: Box): Box => {
  const k = f.w / seen.w;
  return { x: (box.x - seen.x) * k, y: (box.y - seen.y) * k, w: box.w * k, h: box.h * k };
};
/** Where its time stands. */
export const popcornTime = (f: ShowFrame): Box => {
  const p = popcornPlace(f);
  return placed(f, p.seen, p.time);
};

/** One for every frame, written anew in each. */
const now: Kitchen = {
  seen: { x: 0, y: 0, w: 1, h: 1 },
  time: { x: 0, y: 0, w: 1, h: 1 },
  seconds: 0,
  heat: 0,
  fire: 1,
  dusk: 0,
  steep: 0,
  hides: 1,
  grown: 0,
};

export const popcorn: DrawShow = (ctx, f) => {
  const p = popcornPlace(f);
  const k = f.w / p.seen.w;
  const own = chip.here();
  /** Those on the numbers, kept until the numbers stand. */
  const later: (() => void)[] = [];
  const up: Tops = {
    top: (_, pose, x, y, size, turn, squash, there) => {
      if (there <= 0) return;
      later.push(() => {
        const [, , w, h, fx, fy] = CAST[pose];
        ctx.save();
        ctx.globalAlpha = unit(there);
        ctx.translate((x - p.seen.x) * k, (y - p.seen.y) * k);
        ctx.rotate(turn);
        ctx.scale(size * k * (1 + squash), size * k * (1 - squash));
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(ART.tops, TOPS[pose], 0, w, h, -fx, -fy, w, h);
        ctx.restore();
      });
    },
  };
  own?.begin();
  if (own) play(own, up, f, p, now);
  if (own?.draw(f.w, f.h, now)) layOn(ctx, own.canvas, f.w, f.h);
  else {
    later.length = 0;
    atRest(ctx, f, placed(f, p.seen, { x: 0, y: 0, w: ROOM[0], h: ROOM[1] }));
  }
  quietLabel(ctx, f, 0.85);
  if (f.message) drawQuiet(ctx, f, hush, 0.9 * smooth(unit((f.past ?? 0) / 700)));
  drawTime(ctx, f, placed(f, p.seen, p.time), placed(f, p.seen, p.alone), {
    hush,
    quiet: 0,
    from: 1.14,
    to: 0.8,
  });
  for (const draw of later) draw();
  if (own) snores(ctx, f, p, k);
};

/** The little z's over the sleeper, while he sleeps. */
function snores(ctx: CanvasRenderingContext2D, f: ShowFrame, p: Place, k: number): void {
  const there = f.past === null ? 1 : 1 - unit(f.past / 300);
  if (there <= 0) return;
  ctx.save();
  ctx.strokeStyle = '#f4e6cf';
  ctx.lineJoin = ctx.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    const age = (f.t / 2600 + i / 3) % 1;
    const s = (7 + 13 * age) * k;
    const x = (1078 + 40 * age + 14 * Math.sin(age * 9 + i) - p.seen.x) * k;
    const y = (752 - 130 * age - p.seen.y) * k;
    ctx.lineWidth = 5 * k;
    ctx.globalAlpha = Math.sin(age * Math.PI) * 0.75 * there;
    ctx.beginPath();
    ctx.moveTo(x - s, y - s);
    ctx.lineTo(x + s, y - s);
    ctx.lineTo(x - s, y + s);
    ctx.lineTo(x + s, y + s);
    ctx.stroke();
  }
  ctx.restore();
}

/** Without a chip: the bath at rest, and the kitchen going on into the dark above it and at its sides. */
function atRest(ctx: CanvasRenderingContext2D, f: ShowFrame, at: Box): void {
  const { still } = ART;
  ctx.fillStyle = '#17110c';
  ctx.fillRect(0, 0, f.w, f.h);
  if (at.y > 0) ctx.drawImage(still, 0, 0, still.width, 2, at.x, 0, at.w, at.y + 1);
  ctx.drawImage(still, at.x, at.y, at.w, at.h);
  const dark = (x: number, y: number, toX: number, toY: number, a: number): void => {
    const g = ctx.createLinearGradient(x, y, toX, toY);
    g.addColorStop(0, clear('#17110c', a));
    g.addColorStop(1, clear('#17110c', 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, f.w, f.h);
  };
  if (at.y > 0) dark(0, at.y * 0.55, 0, at.y + at.h * 0.25, 0.8);
  if (at.x > 0) dark(at.x, 0, at.x + at.w * 0.2, 0, 1);
  if (at.x + at.w < f.w) dark(at.x + at.w, 0, at.x + at.w * 0.8, 0, 1);
}
