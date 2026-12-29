import { art } from '../art';
import type { Box, DrawShow, ShowFrame } from '../frame';
import { chance, labelled, mix, picture, resting, settle, smooth, unit } from '../kit';
import { layOn, oneChip } from '../one-chip';
import { drawQuiet, drawTime } from '../others/carved';
import earth from '../rendered-pictures/space/earth.webp';
import ground from '../rendered-pictures/space/ground.webp';
import height from '../rendered-pictures/space/height.webp';
import still from '../rendered-pictures/space/still.webp';
import { type Flight, Ground } from './space-gl';

/*
 * Space flight (alpha.32; the owner, 25 Dec: a flight through space, "extremely realistic"): low over the craters of the
 * Moon, the time in the black over them, while the Earth rises beside it as the time falls. At zero we climb away from the
 * Moon towards it. Ours alone: no ship, no name and no letters of any film.
 */
const chip = oneChip('space', () => new Ground());
const ART = art('space', { ground, height, earth, still }, chip, ['earth', 'still']);

/** The Earth: its middle, in shares of the picture, and its half width in heights of it. */
interface Globe {
  x: number;
  y: number;
  r: number;
}
/** Of the Earth's picture this much is the Earth, from the middle to its side. */
const DISC = 0.4785;
/** Where the horizon stands, as a share of the height, and how high over the ground we fly. */
const HORIZON = 0.655;
const HIGH = 0.15;
/** So much of the ground passes in a millisecond. */
const SPEED = 0.085 / 1000;
const LAST = 10_000;
const hush = '#04050a';

/** What is seen at a moment: where we are over the Moon, and where the Earth stands. */
export function spaceView(f: ShowFrame): { flight: Flight; globe: Globe } {
  const past = resting(f.past ?? 0);
  const last = f.left === null ? 0 : unit(1 - f.left / LAST);
  const climb = f.past === null ? 0 : smooth(unit(past / 2400));
  // A timer with no end has the Earth half risen.
  const risen = f.left === null ? 0.6 : smooth(unit(1 - f.share));
  const sway = f.t / 23_000;
  // Where no time stays the Earth comes to the middle.
  const middle = f.text === '' ? climb : 0;
  return {
    flight: {
      along: SPEED * (f.t + 5000 * last * last * last) + 0.1 * climb,
      aside: 0.3 + 0.1 * Math.sin(sway * Math.PI * 2),
      high: mix(HIGH, 0.5, climb),
      horizon: mix(HORIZON, 0.86, climb),
      bank: -0.012 * Math.cos(sway * Math.PI * 2) * (1 - climb),
    },
    globe: {
      x: mix(0.865, 0.5, middle),
      y: mix(mix(HORIZON + 0.1, 0.33, risen), 0.46, middle),
      r: mix(0.135, mix(0.165, 0.33, middle), settle(climb)),
    },
  };
}

/** The time stands in the black over the Moon. */
export const spaceTime = (f: ShowFrame): Box => ({
  x: f.w * 0.23,
  // Under a label's lowest line, where one stands.
  y: f.h * (labelled(f) ? 0.27 : 0.21),
  w: f.w * 0.54,
  h: f.h * 0.25,
});

const sky = (): HTMLCanvasElement =>
  picture('space sky', 1920, 1080, (c, w, h) => {
    c.fillStyle = '#000';
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 460; i++) {
      const strong = chance(i, 13) ** 6;
      c.globalAlpha = 0.14 + 0.76 * strong;
      c.fillStyle = chance(i, 14) > 0.5 ? '#fff0dc' : '#d5e4ff';
      c.beginPath();
      c.arc(chance(i, 11) * w, chance(i, 12) * h, 0.5 + 1.1 * strong, 0, Math.PI * 2);
      c.fill();
    }
  });

export const space: DrawShow = (ctx, f) => {
  const { flight, globe } = spaceView(f);
  const k = Math.max(f.w / 1920, f.h / 1080) * 1.03;
  ctx.save();
  ctx.translate(f.w / 2, f.h / 2);
  ctx.rotate(flight.bank);
  ctx.drawImage(sky(), -960 * k, -540 * k, 1920 * k, 1080 * k);
  const side = (globe.r * f.h) / DISC;
  ctx.drawImage(ART.earth, (globe.x - 0.5) * f.w - side / 2, (globe.y - 0.5) * f.h - side / 2, side, side);
  ctx.restore();
  const own = chip.here();
  if (own?.draw(f.w, f.h, flight)) layOn(ctx, own.canvas, f.w, f.h);
  else {
    // The same ground, standing still: it only sinks as we climb.
    const w = Math.max(f.w, (f.h * 16) / 9);
    const h = (w * ART.still.height) / ART.still.width;
    ctx.drawImage(ART.still, (f.w - w) / 2, f.h - h + (flight.horizon - HORIZON) * f.h, w, h);
  }
  if (f.message) drawQuiet(ctx, f, hush, 0.92 * smooth(unit((f.past ?? 0) / 700)));
  const time = spaceTime(f);
  const alone = { ...time, y: time.y - time.h * 0.1, h: time.h * 1.3 };
  drawTime(ctx, f, time, alone, { hush, quiet: 0, from: 0.92, to: 1.06 });
};
