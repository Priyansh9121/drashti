import { FINE, formOf, ROOM_AT } from './forms';
import type { Box, ShowFrame } from './frame';
import {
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
  underLabel,
  wideOf,
} from './kit';
import { fadeSides, shadeInto } from './matter';
import { studioPicture, throwsBack } from './mercury-metal';

/*
 * Where everything of Mercury stands (mercury.ts, alpha.31), and its plain way for a computer without a graphics chip:
 * the same metal in the same studio, worked out once for each character and kept as pictures. A digit melts down on the
 * glass there and the next one stands up from it.
 */

/** The glass begins a little under the digits' feet. */
export const footOf = (cell: Box): number => cell.y + 0.912 * cell.h;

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
    const x = f.w * (0.05 + 0.9 * ((own * 0.618) % 1));
    const home = row.reduce((best, { x: from, w }) => {
      const middle = from + w / 2;
      return Math.abs(middle - x) < Math.abs(best - x) ? middle : best;
    }, Infinity);
    const e = smooth(q);
    const y = mix(foot + f.h * mix(-0.022, 0.15, near), foot, e);
    return [{ x: mix(x, home, e), y, r, wide: 1 + 0.35 * Math.sin(Math.PI * q) }];
  });
}

/** Zero, `t` ms on: the last number, how far it is drawn together to a ball, the ball a mirror, and that lit. */
export interface End {
  cell: Cell;
  foot: number;
  middle: { x: number; y: number };
  /** How large the ball is, and how far it, or the mirror, reaches each way now. */
  r: number;
  wide: number;
  high: number;
  t: number;
  gathers: number;
  opens: number;
  lit: number;
  /** The time on the mirror, and how far it has risen. */
  time: Cell[];
  rises: number;
}
export function endOf(ctx: CanvasRenderingContext2D, f: ShowFrame, past: number): End {
  const t = resting(past);
  const { numbers } = f;
  const [cell = { ...numbers, ch: '1', was: '', changed: false }] = alone(ctx, f, 1, Infinity);
  const middle = { x: numbers.x + numbers.w / 2, y: numbers.y + numbers.h / 2 };
  const foot = footOf(cell);
  const gathers = between(t, 0, 520);
  const opens = smooth(between(t, 1250, 2150));
  // Drawn together it rings a little, wide and high by turns.
  const rings =
    0.09 * Math.exp(-Math.max(0, t - 430) / 210) * Math.cos((t - 430) / 62) * smooth(between(t, 200, 430));
  const r = 0.185 * f.h * mix(0.25, 1, smooth(gathers));
  const flat = Math.min(0.26 * f.h, 0.4 * numbers.w, foot - middle.y - 0.045 * f.h);
  const wide = mix(r * (1 + rings), 0.47 * numbers.w, opens);
  const high = mix(r * (1 - rings), flat, opens);
  const box = { x: middle.x - 0.72 * wide, y: middle.y - 0.78 * high, w: 1.44 * wide, h: 1.56 * high };
  return {
    ...{ cell, foot, middle, r, wide, high, t, gathers, opens },
    lit: smooth(between(t, 1500, 2500)),
    time: f.text === '' ? [] : cells(f, box),
    rises: settle(between(t, 1700, 2450)),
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
  for (let k = 0; k < 3; k++) {
    const on = 4 * (j * w + i) + k;
    const row = (from: number): number => mix(at[from] ?? 0, at[from + 4] ?? 0, a);
    out[k] = 255 * (1 - Math.exp(-1.55 * mix(row(on), row(on + 4 * w), b) * (tint[k] ?? 1))) ** 0.4545;
  }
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
    wideOf(ch) * h + room,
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
    fadeSides(ctx, w, h, 0.13 * w);
  });

/** A character standing on the glass, `up` of its height (1: all). */
function stand(
  ctx: CanvasRenderingContext2D,
  f: ShowFrame,
  cell: Cell,
  ch: string,
  up: number,
  mirrors = true,
): void {
  if (up <= 0.01) return;
  const made = cast(f, ch, cell.h);
  const room = ROOM * cell.h;
  const [x, w, h] = [cell.x - room, wideOf(ch) * cell.h + 2 * room, cell.h + 2 * room];
  const foot = footOf(cell);
  const over = foot - cell.y + room;
  ctx.drawImage(made, x, foot - over * up, w, h * up);
  if (mirrors) ctx.drawImage(mirrored(made, over / h), x, foot, w, over * up);
}

/** The mirror at the end: dark over its middle, bright round its edge, and the ring of light round that. */
const mirror = (f: ShowFrame, wide: number, high: number): HTMLCanvasElement =>
  picture(
    `mercury mirror|${[wide, high].map(Math.round).join()}|${inkOf(f)}`,
    2.3 * wide,
    2.7 * high,
    (ctx, w, h) => {
      const round = (by: number): void => {
        ctx.beginPath();
        ctx.ellipse(w / 2, h / 2, wide + by, high + by, 0, 0, 2 * Math.PI);
      };
      const rim = 0.045 * f.h;
      for (const [thick, a] of [
        [2.4, 0.05],
        [1.5, 0.08],
        [0.8, 0.14],
        [0.35, 0.3],
        [0.12, 1],
      ] as const) {
        round(0.7 * rim);
        ctx.lineWidth = thick * rim;
        ctx.strokeStyle = `rgba(255, 224, 170, ${String(a)})`;
        ctx.stroke();
      }
      const edge = ctx.createLinearGradient(0, h / 2 - high, 0, h / 2 + high);
      const [bright, warm, low] = (
        [
          [0, -0.6],
          [0.1, 0.02],
          [0, 0.55],
        ] as const
      ).map(([x, y]) => {
        const out = [0, 0, 0];
        shows(throwsBack(f), x, y, out);
        return `rgb(${out.map(Math.round).join(', ')})`;
      });
      for (const [at, ink] of [
        [0, bright],
        [0.42, bright],
        [0.5, warm],
        [0.58, low],
        [1, low],
      ] as const)
        edge.addColorStop(at, ink ?? '#888888');
      round(0);
      ctx.fillStyle = edge;
      ctx.fill();
      const dark = ctx.createLinearGradient(0, h / 2 - high, 0, h / 2 + high);
      dark.addColorStop(0, '#585b64');
      dark.addColorStop(0.75, '#26262b');
      dark.addColorStop(1, '#4a4038');
      round(-0.4 * rim);
      ctx.fillStyle = dark;
      ctx.fill();
    },
  );

function endPlain(ctx: CanvasRenderingContext2D, f: ShowFrame, past: number): void {
  const { cell, foot, middle, r, wide, high, gathers, opens, time, rises } = endOf(ctx, f, past);
  ctx.drawImage(glass(f, foot), 0, 0, f.w, f.h);
  if (gathers < 1) {
    // The number goes into the ball as that grows.
    const size = 1 - smooth(gathers);
    const room = ROOM * cell.h;
    const [w, h] = [cell.w + 2 * room, cell.h + 2 * room];
    const [x, y] = [mix(middle.x, cell.x + cell.w / 2, size), mix(middle.y, cell.y + cell.h / 2, size)];
    if (size > 0.01)
      ctx.drawImage(cast(f, '1', cell.h), x - (w * size) / 2, y - (h * size) / 2, w * size, h * size);
  }
  if (opens < 1) {
    const made = ball(f, 0.185 * f.h);
    const own = gathers < 1 ? r * smooth(gathers) : r;
    const [a, b] = [(wide / r) * own, (high / r) * own];
    if (a > 1) ctx.drawImage(made, middle.x - a, middle.y - b, 2 * a, 2 * b);
  }
  if (opens > 0) {
    const [w, h] = [0.47 * f.numbers.w, endOf(ctx, f, 1e9).high];
    ctx.globalAlpha = smooth(between(opens, 0, 0.6));
    ctx.drawImage(mirror(f, w, h), middle.x - 1.15 * wide, middle.y - 1.35 * high, 2.3 * wide, 2.7 * high);
    ctx.globalAlpha = 1;
  }
  for (const one of time) stand(ctx, f, one, one.ch, rises, false);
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
  const since = n === null ? f.since : 1000 * n - (f.left ?? 0);
  const now = n === null ? cells(f) : alone(ctx, f, n, since);
  const foot = Math.max(...now.map(footOf));
  ctx.drawImage(glass(f, foot), 0, 0, f.w, f.h);
  for (const { x, y, r, wide } of lying(f, foot, now)) {
    ctx.drawImage(ball(f, 0.02 * f.h), x - wide * r, y - 1.72 * r, 2 * wide * r, 1.72 * r);
  }
  const p = between(since, 0, TURN_MS);
  for (const cell of now) {
    const turns = cell.changed && cell.was !== '' && p < 1;
    if (turns && p < 0.4) stand(ctx, f, cell, cell.was, 1 - smooth(p / 0.4));
    else stand(ctx, f, cell, cell.ch, turns ? settle((p - 0.4) / 0.6) : 1);
  }
}
