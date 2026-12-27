import type { DrawShow, ShowFrame } from '../frame';
import {
  glow,
  greatBox,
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
import { DOOR, HIGH, lamp, leaves, marble, WIDE } from './gate-parts';

/*
 * The mandir's doors (alpha.32; the owner, 26 Dec: "diya to light up, then … open the gates of akshardham", "an opening …
 * in slides animations, and in timers"): closed doors of carved teak and gold in their marble, by the light of one diya
 * that grows while the time falls. In the last ten seconds there is light behind them, a thread between the two leaves; at
 * zero they open, and it comes out over the threshold. gate-parts.ts has the parts.
 */

/** How long the doors take to open after zero, and how far, ms and radians. */
const OPENS = { from: 160, long: 2340, wide: (84 * Math.PI) / 180 };

/** The light within: brightest in its heart, amber towards the walls. No yellow, and little light laid over it: a shadow on that would be olive. */
const within = (): HTMLCanvasElement =>
  picture('gate within', 270, 194, (c, w, h) => {
    c.scale(1, h / w);
    const g = c.createRadialGradient(w / 2, w * 0.6, 0, w / 2, w * 0.6, w * 0.66);
    for (const [at, ink] of [
      [0, '#ffead4'],
      [0.24, '#ffcd9c'],
      [0.52, '#ec9c56'],
      [0.8, '#a85a22'],
      [1, '#69340f'],
    ] as const)
      g.addColorStop(at, ink);
    c.fillStyle = g;
    c.fillRect(0, 0, w, w);
  });
/** The night the one flame leaves: least about the diya, most in the corners. */
const night = (): HTMLCanvasElement =>
  picture('gate night', 192, 108, (c, w, h) => {
    const g = c.createRadialGradient(w / 2, h * 0.86, 0, w / 2, h * 0.86, w * 0.62);
    g.addColorStop(0, 'rgba(12, 5, 2, 0.55)');
    g.addColorStop(0.45, 'rgba(10, 5, 4, 0.82)');
    g.addColorStop(1, 'rgba(5, 4, 8, 1)');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
  });

export const gate: DrawShow = (ctx, f) => {
  const past = resting(f.past ?? 0);
  const done = f.past !== null;
  const open = done ? smooth(unit((past - OPENS.from) / OPENS.long)) : 0;
  // It fills the picture whatever its shape, its threshold always seen.
  const k = Math.max(f.w / WIDE, f.h / HIGH);
  const [left, top] = [Math.round((f.w - WIDE * k) / 2), Math.round(f.h - HIGH * k)];
  const [w, h] = [WIDE * k, HIGH * k];
  const door = { x: DOOR.x * k, y: DOOR.y * k, w: DOOR.w * k, h: DOOR.h * k };
  ctx.save();
  ctx.translate(left, top);
  if (open > 0) {
    ctx.drawImage(within(), door.x, door.y, door.w, door.h);
    marble(ctx, k, 1, true);
  }
  leaves(ctx, k, open * OPENS.wide);
  marble(ctx, k, smooth(unit(open * 1.6)), false);

  // Night, less of it as the time falls; none once the doors are open.
  const grown = f.left === null ? 0.7 : 1 - f.share;
  ctx.globalAlpha = mix(0.86, 0.6, grown) * (1 - smooth(unit(open * 1.3)));
  ctx.drawImage(night(), 0, 0, w, h);
  ctx.globalAlpha = 1;

  // The light that waits behind them: a thread between the leaves, wider with each of the last ten seconds.
  ctx.globalCompositeOperation = 'lighter';
  const waits = f.left === null ? 0 : done ? 1 : unit(1 - f.left / 10_000);
  const thread = waits * (1 - smooth(unit(open * 6)));
  if (thread > 0) {
    ctx.globalAlpha = unit(thread * 1.6);
    ctx.fillStyle = '#ffe2a6';
    const wide = mix(1, 5, waits) * k;
    ctx.fillRect(w / 2 - wide / 2, door.y, wide, door.h * 0.985);
    ctx.globalAlpha = 0.5 * thread;
    ctx.drawImage(ray(), w / 2 - 90 * k * waits, door.y, 180 * k * waits, door.h);
    ctx.globalAlpha = 1;
  }
  // Out over the threshold, more as they part and then at rest.
  if (open > 0)
    glow(
      ctx,
      '#ff9450',
      w / 2,
      door.y + door.h * 0.62,
      w * mix(0.2, 0.46, open),
      0.5 * smooth(unit(open * 2)) - 0.36 * open,
    );
  ctx.globalCompositeOperation = 'source-over';
  const [x, y] = lamp(ctx, k, f.t);
  ctx.globalCompositeOperation = 'lighter';
  glow(ctx, '#ff9a3c', x, y, 210 * k, (0.5 + 0.03 * Math.sin(f.t / 190)) * mix(1, 0.1, open));
  ctx.restore();

  if (f.message) drawQuiet(ctx, f, '#4c1a08', 0.92 * smooth(unit(past / 700)));
  numbers(ctx, f);
};

/** Light on both sides of the thread, gone at its edges. */
const ray = (): HTMLCanvasElement =>
  picture('gate ray', 64, 4, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, 'rgba(255, 176, 84, 0)');
    g.addColorStop(0.5, 'rgba(255, 190, 104, 1)');
    g.addColorStop(1, 'rgba(255, 176, 84, 0)');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
  });

/** The time before the doors; at zero the last number goes with them, and one that stays comes back on a quiet ground. */
function numbers(ctx: CanvasRenderingContext2D, f: ShowFrame): void {
  const metal = metalFor(f, METALS.gold);
  const arrive = (come: number) => ({
    dy: 0.05 * (1 - settle(come)),
    alpha: smooth(unit(come * 3.2 - 0.3)),
    scale: mix(1.05, 1, settle(come)),
  });
  const leave = (p: number) => ({ dy: -0.03 * p, alpha: 1 - smooth(p), scale: 1 });
  if (f.past !== null && f.text !== '')
    drawQuiet(ctx, f, '#4c1a08', 0.92 * smooth(unit((f.past - 500) / 700)));
  // The number that stands alone, clear of a label whatever its font.
  const great = greatBox(f);
  const { y, h } = underLabel(ctx, f, { y: great.y + great.h / 2, h: great.h }, 0.04, 1.05);
  layAsItGoes(
    f,
    f.numbers,
    { ...great, y: y - h / 2, h },
    f.message ? 240 : 420,
    (one, box, strength, out) => {
      ctx.globalAlpha = strength;
      drawCarved(ctx, one, { ...box, y: box.y - box.h * 0.05 * out }, metal, arrive, leave, 0);
      ctx.globalAlpha = 1;
    },
  );
}
