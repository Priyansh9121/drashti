import { art } from '../art';
import { type Box, CORNER_NUMBERS, type DrawShow, type ShowFrame } from '../frame';
import { type Cell, cells, picture, smooth, unit } from '../kit';
import { drawQuiet, drawTime } from '../others/carved';
import { layOn, oneChip } from '../one-chip';
import dawn from '../rendered-pictures/universes/dawn.webp';
import dew from '../rendered-pictures/universes/dew.webp';
import globe from '../rendered-pictures/universes/globe.webp';
import near from '../rendered-pictures/universes/near.webp';
import ringed from '../rendered-pictures/universes/ringed.webp';
import sea from '../rendered-pictures/universes/sea.webp';
import spiral from '../rendered-pictures/universes/spiral.webp';
import valley from '../rendered-pictures/universes/valley.webp';
import { Drops, nothingSeen } from './drops-gl';
import { isTall, seeWorlds } from './drops-way';

/*
 * Journey through universes (alpha.32, in place of alpha.31's): a web hung with dew, and in every great drop another world.
 * We fly into one after another, up through the clouds and away from the Earth, then on, about a world a minute; in the
 * last ten seconds into a world with every number; and at zero through the last to rest, over the Earth as the sun comes up.
 * (Through the universes, the slide change, has the worlds of universes-gl.ts.)
 */
const chip = oneChip('universes', () => new Drops());
// In the order of WORLDS, then how near all is.
const ART = art('universes', { dew, sea, valley, ringed, globe, spiral, dawn, near }, chip, ['dew']);
/** What the chip is told, laid down anew in every frame. */
const seen = nothingSeen();

/** What lies behind words that come. */
const hush = '#070a18';

/** A panel in a corner, over a slide. */
const inCorner = (f: ShowFrame): boolean => Math.abs(f.numbers.h / f.h - CORNER_NUMBERS) < 1e-6;

/** The time stands left of the great drop, or under it on a tall screen, and never moves; larger where the panel is small. */
export function timeBox(f: ShowFrame): Box {
  const { w, h } = f;
  if (isTall(f)) return { x: w * 0.08, y: h * 0.785, w: w * 0.84, h: h * 0.15 };
  if (inCorner(f)) return { x: w * 0.05, y: h * 0.3, w: w * 0.56, h: h * 0.4 };
  // As much of the picture is seen as its height or its width lets: a wide screen has it larger.
  const size = Math.max(h, (w * 9) / 16);
  const tall = Math.min(0.29 * size, 0.42 * h);
  const middle = w / 2 - (0.297 + (w < 1.5 * h ? 0.02 : 0)) * size;
  const wide = Math.min(0.74 * size, 2 * (middle - 0.04 * w));
  return { x: middle - wide / 2, y: (h - tall) / 2, w: wide, h: tall };
}
/** Each of the last numbers stands there too, large. */
export function numberBox(f: ShowFrame): Box {
  const box = timeBox(f);
  const tall = Math.min(isTall(f) ? box.h * 1.15 : box.h * 1.62, 0.54 * f.h);
  return { ...box, y: box.y + (box.h - tall) / 2, h: tall };
}
export const universesTime = (f: ShowFrame): Cell[] => cells(f, timeBox(f));

/** In a corner the picture has no hard edge: it comes to nothing on every side. */
const soft = (w: number, h: number): HTMLCanvasElement =>
  picture(`universes soft ${String(w)} ${String(h)}`, w / 2, h / 2, (c, cw, ch) => {
    const edge = ch * 0.17;
    // Laid on in many thin coats, each a little further in.
    c.fillStyle = 'rgba(0, 0, 0, 0.12)';
    for (let i = 0; i <= 36; i++) {
      const in_ = (edge * i) / 36;
      c.beginPath();
      c.roundRect(in_, in_, cw - 2 * in_, ch - 2 * in_, edge * 2);
      c.fill();
    }
    c.fillStyle = '#000';
    c.fill();
  });

/** The picture at rest, as much of it as fills the screen. */
function still(ctx: CanvasRenderingContext2D, f: ShowFrame): void {
  const { width, height } = ART.dew;
  const size = Math.max(f.w / width, f.h / height);
  const [w, h] = [width * size, height * size];
  const aside = isTall(f) ? Math.min(0.4 * h, (w - f.w) / 2) : 0;
  ctx.drawImage(ART.dew, (f.w - w) / 2 - aside, (f.h - h) / 2, w, h);
}

export const universes: DrawShow = (ctx, f) => {
  const own = chip.here();
  if (own?.draw(f.w, f.h, seeWorlds(f, seen, timeBox(f)))) layOn(ctx, own.canvas, f.w, f.h);
  else still(ctx, f);
  if (inCorner(f)) {
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(soft(f.w, f.h), 0, 0, f.w, f.h);
    ctx.globalCompositeOperation = 'source-over';
  }
  if (f.message) drawQuiet(ctx, f, hush, 0.8 * smooth(unit((f.past ?? 0) / 900)));
  drawTime(ctx, f, timeBox(f), numberBox(f), { hush, quiet: 0, from: 1.1, to: 0.8 });
};
