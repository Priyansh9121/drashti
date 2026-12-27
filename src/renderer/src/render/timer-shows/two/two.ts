import { art } from '../art';
import type { Box, DrawShow, ShowFrame } from '../frame';
import {
  chance,
  glow,
  METALS,
  metalFor,
  mix,
  picture,
  resting,
  settle,
  smooth,
  underLabel,
  unit,
} from '../kit';
import { drawCarved, drawQuiet, layAsItGoes } from '../others/carved';
import dawn from '../rendered-pictures/two/dawn.webp';
import morning from '../rendered-pictures/two/morning.webp';
import night from '../rendered-pictures/two/night.webp';

/*
 * Two worlds (alpha.32; the owner, 25 Dec): two Earths, one hanging over the other, with the time in the dark between
 * them. Below, India by the lights of its towns; above, the sea with the sun on its clouds. While the time falls they draw
 * near and morning comes over India; at zero they touch, and the sun comes out between them.
 */
const ART = art('two', { dawn, morning, night });

/** The pictures: how wide the part a hall sees is, where a world is highest, and how round it is there. */
const PICTURE = { wide: 2200, seen: 1920, top: 157, round: 3012 };
/** How far each turns on its way, radians. */
const TURN = 0.026;
/** How far apart they are at first, and for the last numbers, in heights. */
const FAR = 0.47;
const NEAR = 0.37;

/** The time stands small in the dark between them, for the worlds are what is seen; a number that stands alone, larger. */
export const twoTime = (f: ShowFrame): Box => {
  const h = f.h * 0.2;
  return { x: f.w * 0.1, y: f.numbers.y + f.numbers.h / 2 - h / 2, w: f.w * 0.8, h };
};
const ALONE = 1.4;

/** How far apart the two are, in heights, how far on the morning is, and how strong the light between them, 0 to 1. */
export function twoWorlds(f: ShowFrame): { apart: number; morning: number; light: number } {
  const past = resting(f.past ?? 0);
  const last = f.left === null ? 0 : smooth(unit(1 - f.left / 10_000));
  const way = f.left === null ? 0 : 1 - f.share;
  // They touch where no time stays between them, the sun beside them.
  const met = f.text === '' ? 0 : NEAR * 0.92;
  const close = f.past === null ? 0 : settle(unit((past - 60) / 1100));
  const shine =
    f.past === null ? 0 : smooth(unit((past - 220) / 420)) * mix(1, 0.72, smooth(unit((past - 700) / 1700)));
  return {
    apart: mix(mix(FAR, NEAR, Math.max(way * 0.7, last)), met, close),
    morning: f.left === null ? 0.25 : smooth(unit(way * 1.02)),
    light: shine,
  };
}

const sky = (): HTMLCanvasElement =>
  picture('two worlds sky', 1920, 1080, (c, w, h) => {
    c.fillStyle = '#000';
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 420; i++) {
      const strong = chance(i, 3) ** 5;
      c.globalAlpha = 0.16 + 0.8 * strong;
      c.fillStyle = chance(i, 4) > 0.5 ? '#ffe9d2' : '#d5e4ff';
      c.beginPath();
      c.arc(chance(i, 1) * w, chance(i, 2) * h, 0.5 + 1.1 * strong, 0, Math.PI * 2);
      c.fill();
    }
  });

export const two: DrawShow = (ctx, f) => {
  const { apart, morning: day, light } = twoWorlds(f);
  const k = Math.max(f.w / PICTURE.seen, f.h / 1080);
  const mid = f.numbers.y + f.numbers.h / 2;
  const way = f.left === null ? 0.5 + 0.5 * Math.sin(f.t / 90_000) : 1 - f.share;
  const turn = mix(-TURN, TURN, way) + 0.002 * Math.sin(f.t / 9000);
  ctx.drawImage(sky(), (f.w - 1920 * k) / 2, (f.h - 1080 * k) / 2, 1920 * k, 1080 * k);

  const put = (above: boolean, draw: () => void) => {
    ctx.save();
    ctx.translate(f.w / 2, mid + ((above ? -1 : 1) * apart * f.h) / 2);
    ctx.scale(k, above ? -k : k);
    ctx.translate(0, PICTURE.round);
    ctx.rotate(turn);
    draw();
    ctx.restore();
  };
  // No star shines through a world. Then each world's own light, and where the airs of the two touch, both.
  for (const above of [false, true])
    put(above, () => {
      ctx.fillStyle = '#000';
      ctx.beginPath();
      ctx.arc(0, 0, PICTURE.round - 6, 0, Math.PI * 2);
      ctx.fill();
    });
  ctx.globalCompositeOperation = 'lighter';
  const lay = (one: ImageBitmap, strong: number) => {
    if (strong <= 0) return;
    ctx.globalAlpha = strong;
    ctx.drawImage(one, -PICTURE.wide / 2, -PICTURE.round - PICTURE.top);
  };
  put(false, () => {
    lay(ART.night, 1 - day);
    lay(ART.morning, day);
  });
  put(true, () => {
    lay(ART.dawn, 1);
  });
  ctx.globalAlpha = 1;

  // The sun comes out between them, at the side their mornings are on.
  if (light > 0) {
    const [x, r] = [f.w * 0.955, f.h * mix(0.3, 0.62, light)];
    glow(ctx, '#ff9a4c', x, mid, r, 0.62 * light);
    glow(ctx, '#ffe6c4', x, mid, r * 0.24, 0.95 * light);
    ctx.save();
    ctx.translate(x, mid);
    ctx.scale(7, 1);
    glow(ctx, '#ffcf9a', 0, 0, r * 0.055, 0.5 * light);
    ctx.restore();
  }
  ctx.globalCompositeOperation = 'source-over';
  if (f.message) drawQuiet(ctx, f, '#050810', 0.92 * smooth(unit((f.past ?? 0) / 700)));
  numbers(ctx, f);
};

function numbers(ctx: CanvasRenderingContext2D, f: ShowFrame): void {
  const metal = metalFor(f, METALS.gold);
  const arrive = (come: number) => ({
    dy: 0,
    alpha: smooth(unit(come * 3.2 - 0.3)),
    scale: mix(0.92, 1, settle(come)),
  });
  const leave = (p: number) => ({ dy: 0, alpha: 1 - smooth(p), scale: mix(1, 1.06, p) });
  if (f.past !== null && f.text !== '')
    drawQuiet(ctx, f, '#050810', 0.8 * smooth(unit((f.past - 450) / 500)));
  const time = twoTime(f);
  const { y, h } = underLabel(ctx, f, { y: time.y + time.h / 2, h: time.h * ALONE }, 0.04, 1.05);
  layAsItGoes(f, time, { ...time, y: y - h / 2, h }, f.message ? 240 : 420, (one, box, strength) => {
    ctx.globalAlpha = strength;
    drawCarved(ctx, one, box, metal, arrive, leave, 0);
    ctx.globalAlpha = 1;
  });
}
