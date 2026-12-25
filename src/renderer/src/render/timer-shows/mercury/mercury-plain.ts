import { FINE, formOf, ROOM_AT } from '../parts/forms';
import type { Box, ShowFrame } from '../frame';
import {
  acrossOf,
  between,
  type Cell,
  cells,
  chance,
  fontOf,
  greatBox,
  lastSecond,
  mix,
  picture,
  resting,
  settle,
  smooth,
  stoodFor,
  underLabel,
} from '../kit';
import { fadeSides, shadeInto, shines, throwsBack } from '../others/matter';
import { FOOT, studioPicture } from './mercury-metal';

/*
 * Where everything of Mercury stands (mercury.ts, alpha.31), and its plain way for a computer without a graphics chip:
 * the same metal in the same studio, worked out once for each character and kept as pictures. A digit melts down on the
 * glass there and the next one stands up from it.
 */

/** The glass begins a little under the digits' feet. */
export const footOf = (cell: Box): number => cell.y + FOOT * cell.h;

/** The number of one of the last ten seconds, alone and large. */
export function alone(ctx: CanvasRenderingContext2D, f: ShowFrame, n: number, since: number): Cell[] {
  const box = greatBox(f);
  const { y, h } = underLabel(ctx, f, { y: box.y + box.h / 2, h: box.h }, 0.02, 1.02);
  return cells({ ...f, text: String(n), was: String(n + 1), since }, { ...box, y: y - h / 2, h });
}

/** The drops that lie about on the glass, and how long each takes to run home. */
const LIE = 15;
const RUNS_MS = 1300;
/** From the back to the front, by chance. */
const BACK = [...Array(LIE).keys()].sort((a, b) => chance(a, 21) - chance(b, 21));
/** A drop on the glass: where it touches it, how large it is, and how much longer as it runs. */
interface Lies {
  x: number;
  y: number;
  r: number;
  wide: number;
}
/** Those that have not run home yet: one after another as the time goes, the last before the last ten seconds. */
export function lying(f: ShowFrame, foot: number, row: readonly Cell[]): Lies[] {
  const whole = f.left === null ? 0 : f.left / Math.max(f.share, 1e-6);
  return BACK.flatMap((own, i) => {
    const near = Math.sqrt((i + 0.5) / LIE);
    const goes = 11_500 + (Math.max(whole, 12_000) - 11_500) * ((own + 0.4) / LIE);
    const q = f.left === null ? 0 : between(goes - f.left, 0, RUNS_MS);
    const r =
      f.h * mix(0.007, 0.017, near) * mix(0.75, 1.25, chance(own, 22)) * (1 - smooth(between(q, 0.8, 1)));
    if (r < 0.5) return [];
    const x = f.w * (0.07 + 0.86 * ((own * 0.618) % 1));
    const home = row.reduce((best, { x: from, w }) => {
      const middle = from + w / 2;
      return Math.abs(middle - x) < Math.abs(best - x) ? middle : best;
    }, Infinity);
    const e = smooth(q);
    const y = mix(foot + f.h * mix(-0.022, 0.15, near), foot, e);
    return [{ x: mix(x, home, e), y, r, wide: 1 + 0.35 * Math.sin(Math.PI * q) }];
  });
}

/** What strays or runs from a digit that changes is home after so long. */
export const HOME_MS = 900;
/** A drop that runs along the glass from a digit that changes to the next number: how large, and how far on its way. */
export interface Sent {
  x: number;
  r: number;
  e: number;
  /** The character it is with now, and runs together with. */
  by: Cell;
}
const SENT = 3;
const WAY_MS = 560;
/** Those under way `since` ms after a change. One digit alone sends them out to both sides, and they come back. */
export function sentBy(row: readonly Cell[], since: number): Sent[] {
  if (since >= HOME_MS) return [];
  const all = row.filter(({ ch }) => ch !== ':');
  const middle = ({ x, w }: Cell): number => x + w / 2;
  const past = ({ x, w }: Cell, at: number): number => Math.max(x - at, at - x - w);
  return all.flatMap((cell, at) => {
    if (!cell.changed || cell.was === '') return [];
    const to = all[at - 1] ?? all[at + 1];
    return [...Array(SENT).keys()].flatMap((i): Sent[] => {
      const q = between(since, 40 + 90 * i, 40 + 90 * i + WAY_MS);
      const r = cell.h * mix(0.019, 0.034, chance(i + 3 * at, 41)) * Math.min(1, 9 * Math.min(q, 1.04 - q));
      if (q <= 0 || q >= 1 || r <= 0) return [];
      const e = smooth(q);
      if (to) {
        const x = mix(middle(cell), middle(to), e);
        return [{ x, r, e, by: row.reduce((a, b) => (past(b, x) < past(a, x) ? b : a)) }];
      }
      const out = (i === 1 ? -1 : 1) * (0.95 - 0.2 * i) * Math.sin(Math.PI * q);
      return [{ x: middle(cell) + out * cell.h, r, e: 0, by: cell }];
    });
  });
}

/** Zero, `t` ms on: the last number, how far it is drawn together to a ball, and that ball a line on the glass. */
export interface End {
  cell: Cell;
  foot: number;
  /** Where the ball, or the line, has its middle now, and how far it reaches each way. */
  middle: { x: number; y: number };
  wide: number;
  high: number;
  t: number;
  gathers: number;
  lit: number;
  /** Half as long as the line is in the end. */
  longest: number;
  /** The time that stands up from the line, and how far it has. */
  time: Cell[];
  rises: number;
}
/** Half as long as the line is: past the time at either hand, and clear of the picture's sides. */
const lineIn = (f: ShowFrame, row: readonly Cell[]): number =>
  Math.min(0.45 * f.w, Math.max(0.4 * f.w, 0.5 * row.reduce((sum, { w }) => sum + w, 0) + 0.12 * f.h));
export function endOf(ctx: CanvasRenderingContext2D, f: ShowFrame, past: number): End {
  const t = resting(past);
  const { numbers } = f;
  const [cell = { ...numbers, ch: '1', was: '', changed: false }] = alone(ctx, f, 1, Infinity);
  const foot = footOf(cell);
  const gathers = between(t, 0, 520);
  // Drawn together it rings a little, wide and high by turns.
  const rings =
    0.09 * Math.exp(-Math.max(0, t - 430) / 210) * Math.cos((t - 430) / 62) * smooth(between(t, 200, 430));
  // Where a message comes, the ball is small, low, and a line sooner: nothing of it stays behind the words.
  const [large, sooner] = f.message ? [0.105, 540] : [0.185, 0];
  const r = large * f.h * mix(0.25, 1, smooth(gathers));
  const row = f.text === '' ? [] : cells(f);
  const longest = lineIn(f, row);
  // It falls, longer as it goes, and runs out along the glass until it is a line.
  const later = t + sooner;
  const falls = between(later, 1080, 1400) ** 2;
  const goes = between(later, 1400, 2150);
  const long = 0.14 * Math.sin(Math.PI * falls);
  const wide = mix(r * (1 + rings - long), longest, 1 - (1 - goes) ** 3);
  const high = goes > 0 ? mix((r * r) / wide, 0.0105 * f.h, smooth(goes)) : r * (1 - rings + long);
  const from = f.message ? foot - 1.3 * r : Math.min(numbers.y + numbers.h / 2, foot - 1.2 * r);
  const down = foot - Math.max(...row.map(footOf));
  return {
    ...{ cell, foot, wide, high, t, gathers, longest },
    middle: { x: numbers.x + numbers.w / 2, y: mix(from, foot - high, falls) },
    lit: smooth(between(later, 1500, 2300)),
    time: row.map((one) => ({ ...one, y: one.y + down })),
    rises: settle(between(later, 1620, 2350)),
  };
}

/** Pictures are worked out no larger than this, and laid larger where they are to be. */
const MOST = 420;
const ROOM = ROOM_AT / FINE;

/** What the studio shows a surface that looks to the right (`x`) and down (`y`), as a picture's red, green and blue. */
function shows(tint: readonly number[], x: number, y: number, out: number[]): void {
  const { w, at } = studioPicture();
  const [u, v] = [(x * 0.485 + 0.5) * w - 0.5, (y * 0.485 + 0.5) * w - 0.5];
  const [i, j] = [Math.floor(u), Math.floor(v)];
  const [a, b] = [u - i, v - j];
  const light = (k: number): number => {
    const on = 4 * (j * w + i) + k;
    const row = (from: number): number => mix(at[from] ?? 0, at[from + 4] ?? 0, a);
    return mix(row(on), row(on + 4 * w), b);
  };
  const shown = (k: number): number => (1 - Math.exp(-1.55 * light(k))) ** 0.4545;
  const own = shines(shown(1));
  for (let k = 0; k < 3; k++) out[k] = 255 * shown(k) * mix(tint[k] ?? 1, 1, own);
}

/** The colour that its pictures are kept by. */
const inkOf = (f: ShowFrame): string => f.warn ?? f.color ?? '';
/** A character in the metal, with the room round it that its form has. */
function cast(f: ShowFrame, ch: string, tall: number): HTMLCanvasElement {
  const h = Math.min(MOST, Math.round(tall));
  const tint = throwsBack(f);
  const { w: across, at } = formOf(f, ch);
  const room = 2 * ROOM * h;
  return picture(
    `mercury|${f.font}|${ch}|${String(h)}|${inkOf(f)}`,
    acrossOf(ch) * h + room,
    h + room,
    (ctx, w, high) => {
      shadeInto(ctx, (px, py, out) => {
        const [u, v] = [((px + 0.5) / h) * FINE - 0.5, ((py + 0.5) / h) * FINE - 0.5];
        const [i, j] = [Math.floor(u), Math.floor(v)];
        if (i < 0 || j < 0 || i > across - 2 || 4 * ((j + 1) * across + i + 2) > at.length) return;
        const [a, b] = [u - i, v - j];
        const four = (k: number): number => {
          const on = 4 * (j * across + i) + k;
          const under = on + 4 * across;
          return mix(mix(at[on] ?? 0, at[on + 4] ?? 0, a), mix(at[under] ?? 0, at[under + 4] ?? 0, a), b);
        };
        const [right, down, u2] = [four(0), four(1), four(2)];
        const solid = (u2 / Math.max(Math.hypot(right, down), 0.03)) * h + 0.5;
        if (solid <= 0) return;
        const up = 2 * Math.sqrt(Math.max(0, u2)) + 0.004;
        const far = Math.hypot(right, down, up);
        shows(tint, -right / far, -down / far, out);
        out[3] = 255 * Math.min(1, solid);
      });
      // A dark line behind its edge, so that it is seen before anything bright.
      ctx.globalCompositeOperation = 'destination-over';
      ctx.font = fontOf(f, h);
      ctx.textAlign = 'center';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 0.012 * h;
      ctx.strokeStyle = ctx.fillStyle = '#17171b';
      ctx.strokeText(ch, w / 2, high / 2 + h * 1.12 * 0.357);
      ctx.fillText(ch, w / 2, high / 2 + h * 1.12 * 0.357);
    },
  );
}
const ball = (f: ShowFrame, r: number): HTMLCanvasElement => {
  const tint = throwsBack(f);
  const own = Math.max(4, Math.round(r));
  return picture(`mercury ball|${String(own)}|${inkOf(f)}`, 2 * own + 4, 2 * own + 4, (ctx) => {
    shadeInto(ctx, (px, py, out) => {
      const [x, y] = [(px - own - 1.5) / own, (py - own - 1.5) / own];
      const far = Math.hypot(x, y);
      const solid = (1 - far) * own + 0.5;
      if (solid <= 0) return;
      shows(tint, x / Math.max(1, far), y / Math.max(1, far), out);
      out[3] = 255 * Math.min(1, solid);
    });
  });
};
/** What the glass shows of a picture that stands on it at `foot` (a share of its height): upside down, and soon gone. */
const mirrored = (of: HTMLCanvasElement, foot: number): HTMLCanvasElement => {
  const high = foot * of.height;
  // Half as many points: glass is never quite clean.
  return picture(`under ${of.id}`, of.width / 2, high / 2, (ctx, w, h) => {
    ctx.save();
    ctx.scale(1, -1);
    ctx.drawImage(of, 0, 0, of.width, high, 0, -h, w, h);
    ctx.restore();
    const goes = ctx.createLinearGradient(0, 0, 0, h);
    for (const [at, a] of [
      [0, 0.42],
      [0.25, 0.2],
      [0.6, 0.05],
      [1, 0],
    ] as const)
      goes.addColorStop(at, `rgba(0, 0, 0, ${String(a)})`);
    ctx.globalCompositeOperation = 'destination-in';
    ctx.fillStyle = goes;
    ctx.fillRect(0, 0, w, h);
  });
};

/** The black glass and the line of light where it ends. */
const glass = (f: ShowFrame, foot: number): HTMLCanvasElement =>
  picture(`mercury glass|${[f.w, f.h, Math.round(foot)].join()}`, f.w / 2, f.h / 2, (ctx, w, h) => {
    const line = foot / 2 - 0.05 * h;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.97)';
    ctx.fillRect(0, 0, w, h);
    for (const [high, a] of [
      [0.16, 0.05],
      [0.07, 0.07],
      [0.022, 0.14],
      [0.004, 0.75],
    ] as const) {
      const light = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      for (let i = 0; i <= 6; i++)
        light.addColorStop(i / 6, `rgba(255, 206, 146, ${String(a * (1 - i / 6) ** 2)})`);
      ctx.setTransform(0.48 * w, 0, 0, high * h, w / 2, line);
      ctx.fillStyle = light;
      ctx.fillRect(-1, -1, 2, 2);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    fadeSides(ctx, w, h, 0.13 * w);
  });

/** A character standing on the glass, `up` of its height (1: all). */
function stand(ctx: CanvasRenderingContext2D, f: ShowFrame, cell: Cell, ch: string, up: number): void {
  if (up <= 0.01) return;
  const made = cast(f, ch, cell.h);
  const room = ROOM * cell.h;
  const [x, w, h] = [cell.x - room, acrossOf(ch) * cell.h + 2 * room, cell.h + 2 * room];
  const foot = footOf(cell);
  const over = foot - cell.y + room;
  ctx.drawImage(made, x, foot - over * up, w, h * up);
  ctx.drawImage(mirrored(made, over / h), x, foot, w, over * up);
}

/** The line of metal at the end, bright along its upper side, and its light on the glass. */
const lineOf = (f: ShowFrame, wide: number, high: number): HTMLCanvasElement =>
  picture(
    `mercury line|${[wide, high].map(Math.round).join()}|${inkOf(f)}`,
    2 * wide,
    24 * high,
    (ctx, w, h) => {
      const light = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      for (let i = 0; i <= 6; i++)
        light.addColorStop(i / 6, `rgba(255, 206, 146, ${String(0.34 * (1 - i / 6) ** 2)})`);
      ctx.setTransform(w / 2, 0, 0, h / 2, w / 2, h / 2);
      ctx.fillStyle = light;
      ctx.fillRect(-1, -1, 2, 2);
      ctx.setTransform(1, 0, 0, 1, w / 2, h / 2);
      const metal = ctx.createLinearGradient(0, -high, 0, high);
      for (const [at, y] of [
        [0, -0.98],
        [0.25, -0.6],
        [0.48, -0.1],
        [0.56, 0.02],
        [0.7, 0.4],
        [1, 0.9],
      ] as const) {
        const out = [0, 0, 0];
        shows(throwsBack(f), 0, y, out);
        metal.addColorStop(at, `rgb(${out.map(Math.round).join(', ')})`);
      }
      ctx.beginPath();
      ctx.ellipse(0, 0, wide, high, 0, 0, 2 * Math.PI);
      ctx.fillStyle = metal;
      ctx.fill();
    },
  );

function endPlain(ctx: CanvasRenderingContext2D, f: ShowFrame, past: number): void {
  const { cell, foot, middle, wide, high, gathers, lit, longest, time, rises } = endOf(ctx, f, past);
  ctx.drawImage(glass(f, foot), 0, 0, f.w, f.h);
  if (gathers < 1) {
    // The number goes into the ball as that grows.
    const size = 1 - smooth(between(gathers, 0, 0.7));
    const room = ROOM * cell.h;
    const [w, h] = [cell.w + 2 * room, cell.h + 2 * room];
    const [x, y] = [mix(middle.x, cell.x + cell.w / 2, size), mix(middle.y, cell.y + cell.h / 2, size)];
    if (size > 0.01)
      ctx.drawImage(cast(f, '1', cell.h), x - (w * size) / 2, y - (h * size) / 2, w * size, h * size);
  }
  if (lit < 1) {
    const made = ball(f, 0.185 * f.h);
    ctx.globalAlpha = (1 - lit) * smooth(between(gathers, 0.1, 0.45));
    ctx.drawImage(made, middle.x - wide, middle.y - high, 2 * wide, 2 * high);
    ctx.globalAlpha = 1;
  }
  if (lit > 0) {
    const thin = 0.0105 * f.h;
    ctx.globalAlpha = lit;
    ctx.drawImage(lineOf(f, longest, thin), middle.x - wide, foot - 13 * thin, 2 * wide, 24 * thin);
    ctx.globalAlpha = 1;
  }
  for (const one of time) stand(ctx, f, one, one.ch, rises);
}

/** As long as a digit takes to melt and the next to stand. */
const TURN_MS = 320;
/** The whole picture without a graphics chip. */
export function mercuryPlain(ctx: CanvasRenderingContext2D, f: ShowFrame): void {
  if (f.past !== null) {
    endPlain(ctx, f, f.past);
    return;
  }
  const n = lastSecond(f);
  const since = stoodFor(f, n);
  const now = n === null ? cells(f) : alone(ctx, f, n, since);
  const foot = Math.max(...now.map(footOf));
  ctx.drawImage(glass(f, foot), 0, 0, f.w, f.h);
  for (const { x, y, r, wide } of lying(f, foot, now)) {
    ctx.drawImage(ball(f, 0.02 * f.h), x - wide * r, y - 1.72 * r, 2 * wide * r, 1.72 * r);
  }
  for (const { x, r } of sentBy(now, since))
    ctx.drawImage(ball(f, 0.02 * f.h), x - r, foot - 2 * r, 2 * r, 2 * r);
  const p = between(since, 0, TURN_MS);
  for (const cell of now) {
    const turns = cell.changed && cell.was !== '' && p < 1;
    if (turns && p < 0.4) stand(ctx, f, cell, cell.was, 1 - smooth(p / 0.4));
    else stand(ctx, f, cell, cell.ch, turns ? settle((p - 0.4) / 0.6) : 1);
  }
}
