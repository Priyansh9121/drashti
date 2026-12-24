import { FACES } from './crystal-cut';
import { FINE, formOf, ROOM_AT } from './forms';
import { type Box, END_MS, type ShowFrame } from './frame';
import {
  between,
  type Cell,
  cells,
  fontOf,
  glow,
  greatBox,
  LABEL_FOOT,
  labelled,
  lastSecond,
  mix,
  picture,
  resting,
  smooth,
  unit,
  wideOf,
} from './kit';
import { fadeSides, shadeInto, shines, throwsBack } from './matter';

/*
 * What Crystal shows at each moment (crystal.ts, alpha.31), and its plain way for a computer without a graphics chip: the
 * same block, panes and cut digits from pictures made once; the lights go through them as soft lights are laid there.
 */

/** The line of light takes so long to cut a digit. */
export const CUT_MS = 340;

/** Where the block stands: its middle, and half of it each way. */
export interface Block {
  x: number;
  y: number;
  a: number;
  b: number;
}
/** A digit cut into it: what was there before, how long ago it changed, and how far it is seen. */
interface Digit {
  cell: Cell;
  was: string;
  since: number;
  seen: number;
}
export interface Scene {
  at: Block;
  /** The block it is, or is becoming: pictures of it are made in that size alone, and laid in the other. */
  own: Block;
  /** How far apart the two lights are (1: outside the block, 0: both in its middle), and how strong. */
  light: number;
  strong: number;
  /** How dark the flat of it is, for words to be read there; how much its faces have of the room's light. */
  dark: number;
  rest: number;
  /** How much of the full light it throws back at the end, and how far its `i`th face is lit. */
  flash: number;
  lit: (i: number) => number;
  digits: Digit[];
}

/** The faces round it, from its top right round: which way each looks, how far it is from the middle in half heights. */
export function facesOf({ a, b }: Block): [x: number, y: number, far: number][] {
  const wide = a / b;
  const corner = 0.3;
  // Its sides are two faces each, that meet a little further out in the middle.
  const lean = 0.13;
  const [s, c] = [Math.sin(lean), Math.cos(lean)];
  const h = Math.SQRT1_2;
  const slant = (wide - lean * (1 - corner) + 1 - corner) * h;
  return [
    [0, -1, 1],
    [h, -h, slant],
    [c, -s, c * wide],
    [c, s, c * wide],
    [h, h, slant],
    [0, 1, 1],
    [-h, h, slant],
    [-c, s, c * wide],
    [-c, -s, c * wide],
    [-h, -h, slant],
  ];
}
/** Half the block's height, and how far it goes past the digits at either hand, in heights of a digit's place. */
const TALL = 0.72;
const PAST = 0.44;
/** A block round these digits. */
function blockOf(f: ShowFrame, all: readonly Cell[]): Block {
  const [first, last] = [all[0], all[all.length - 1]];
  if (!first || !last) return { x: f.w / 2, y: f.h / 2, a: 0.3 * f.w, b: 0.2 * f.h };
  const b = TALL * first.h;
  const a = (last.x + last.w - first.x) / 2 + PAST * first.h;
  return { x: (first.x + last.x + last.w) / 2, y: first.y + first.h / 2, a: Math.max(a, 1.12 * b), b };
}
/** These characters in a block clear of the picture's edges and of a label, no taller than `most`. */
function fitted(f: ShowFrame, text: string, was: string, since: number, most: number): Cell[] {
  const { numbers } = f;
  const [top, foot] = [f.h * (labelled(f) ? LABEL_FOOT + 0.005 : 0.05), 0.95 * f.h];
  const across = Array.from(text).reduce((sum, ch) => sum + wideOf(ch), 2 * PAST);
  const h = Math.min(most, (foot - top) / (2 * TALL), (0.9 * f.w) / across);
  const y = Math.min(foot - TALL * h, Math.max(top + TALL * h, numbers.y + numbers.h / 2));
  return cells({ ...f, text, was, since }, { ...numbers, y: y - h / 2, h });
}
/** The time in its block. */
export const crystalRow = (f: ShowFrame, text = f.text): Cell[] =>
  fitted(f, text, f.was, f.since, f.numbers.h);
/** The number of one of the last ten seconds, alone. */
const alone = (f: ShowFrame, n: number, since: number): Cell[] =>
  fitted(f, String(n), String(n + 1), since, 0.86 * greatBox(f).h);
/** From one block to another, `p` of the way. */
const from = (a: Block, b: Block, p: number): Block => ({
  x: mix(a.x, b.x, p),
  y: mix(a.y, b.y, p),
  a: mix(a.a, b.a, p),
  b: mix(a.b, b.b, p),
});

function endOf(f: ShowFrame, past: number): Scene {
  const t = resting(past);
  const row = crystalRow(f);
  const wide = blockOf(f, row.length > 0 ? row : crystalRow(f, '0:00'));
  const one = alone(f, 1, Infinity);
  // Short, for the hall is dark: under a third of a second, and never full white (crystal-cut.ts).
  const flash = smooth(between(t, 0, 110)) * (1 - smooth(between(t, 130, 320)));
  const calm = smooth(between(t, 500, 2000));
  const goes = 1 - smooth(between(t, 20, 200));
  const comes = smooth(between(t, 950, 1600));
  const small = blockOf(f, one);
  const opens = smooth(between(t, 420, 1250));
  return {
    at: from(small, wide, opens),
    own: opens < 0.5 ? small : wide,
    light: mix(0, 0.55, calm),
    strong: mix(1, 0.75, calm) + flash,
    dark: f.message ? calm : 0,
    rest: mix(0.5, 1, calm),
    flash,
    lit: () => mix(0.62, 0.22, calm),
    digits: [
      ...one.map((cell) => ({ cell, was: '', since: Infinity, seen: goes })),
      ...row.map((cell) => ({
        cell,
        was: past >= END_MS && cell.changed ? cell.was : '',
        since: f.since,
        seen: comes,
      })),
    ].filter(({ seen }) => seen > 0),
  };
}

export function sceneOf(f: ShowFrame): Scene {
  if (f.past !== null) return endOf(f, f.past);
  const n = lastSecond(f);
  const since = n === null ? f.since : 1000 * n - (f.left ?? 0);
  const all = n === null ? crystalRow(f) : alone(f, n, since);
  const own = blockOf(f, all);
  // It draws together round the number that stands alone, and again as that has one digit.
  const before = n === 10 ? crystalRow(f) : n === 9 ? alone(f, 10, Infinity) : [];
  const drawn = Number.isFinite(f.since) ? smooth(between(since, 0, 650)) : 1;
  const comes = smooth(between(since, 0, 350));
  return {
    at: before.length > 0 && drawn < 1 ? from(blockOf(f, before), own, drawn) : own,
    own,
    light: f.left === null ? 0.72 : mix(0.06, 1, f.share),
    strong: 1,
    dark: 0,
    rest: n === null ? 1 : n === 10 ? mix(1, 0.45, drawn) : 0.45,
    flash: 0,
    // The face of this second lights up as its number comes, brighter for a moment; those before it stay lit.
    lit: (i) =>
      n === null || i > 10 - n
        ? 0
        : i < 10 - n
          ? 0.62
          : comes * (0.62 + 0.38 * (1 - smooth(between(since, 350, 1000)))),
    digits: all.map((cell) => ({ cell, was: cell.changed ? cell.was : '', since, seen: 1 })),
  };
}

// ---- without a graphics chip ------------------------------------------------------------------------------------------

/** What lies about in a studio, by how far round one looks: two hard lamps, a soft one, the dark (crystal-cut.ts). */
function lamps(a: number): number {
  const v = a - Math.floor(a);
  const lies = (x: number, y: number, by: number): number =>
    smooth(between(v, x, x + 0.04)) * (1 - smooth(between(v, y, y + 0.05))) * by;
  return lies(0, 0.09, 1) + lies(0.33, 0.37, 0.55) + lies(0.55, 0.72, 0.22);
}
/** Light as a picture has it. */
const seen = (v: number): number => 255 * (1 - Math.exp(-1.4 * Math.max(0, v))) ** 0.4545;
const COLD = [0.6, 0.81, 1.14] as const;
const WARM = [1.2, 0.83, 0.46] as const;
const WHITE = [0.94, 0.97, 1] as const;
/** So much white, cold and warm light, as a colour. */
const ink = (white: number, cold = 0, warm = 0): string =>
  `rgb(${WHITE.map((v, i) => Math.round(seen(v * white + (COLD[i] ?? 0) * cold + (WARM[i] ?? 0) * warm))).join(', ')})`;

type Corner = [x: number, y: number];
/** The block's corners `deep` in from its edge (in half heights): each where one face ends and the next begins. */
function corners(faces: readonly (readonly [number, number, number])[], deep: number): Corner[] {
  return faces.map(([x2, y2, far2], i) => {
    const [x1, y1, far1] = faces[(i + FACES - 1) % FACES] ?? [0, 0, 0];
    const by = x1 * y2 - x2 * y1;
    const [a, b] = [far1 - deep, far2 - deep];
    return [(a * y2 - b * y1) / by, (x1 * b - x2 * a) / by];
  });
}
const DOWN = [0, 0.05, 0.12, 0.21] as const;

/** The block as it stands in the room, or as it is with all of its faces lit. */
function blockPicture(at: Block, bright: boolean): HTMLCanvasElement {
  const { a, b } = { a: Math.round(at.a), b: Math.round(at.b) };
  return picture(`crystal block|${[a, b, bright].join()}`, 2.12 * a, 2.12 * b, (ctx, w, h) => {
    const faces = facesOf({ ...at, a, b });
    ctx.setTransform(b, 0, 0, b, w / 2, h / 2);
    ctx.lineJoin = 'round';
    // From its edge to the flat of it, and on down the steps of its back.
    const steps = [...DOWN, ...[1, 2, 3, 4].map((i) => 0.21 + i / 5.2)].filter((deep) => deep < 0.98);
    for (const [tier, deep] of steps.entries()) {
      const out = corners(faces, deep);
      const next = steps[tier + 1];
      const inner = next === undefined ? out.map((): Corner => [0, 0]) : corners(faces, next);
      faces.forEach(([x, y], i) => {
        const j = (i + 1) % FACES;
        const four = [out[i], out[j], inner[j], inner[i]] as [Corner, Corner, Corner, Corner];
        const [[ax, ay], [bx, by]] = four;
        const round = 0.37 * x + 0.61 * y;
        const over = smooth(between(-0.3 * x - 0.95 * y, 0.2, 1));
        const g = ctx.createLinearGradient(ax, ay, bx, by);
        for (let k = 0; k <= 12; k++) {
          const px = mix(ax, bx, k / 12);
          const along = mix(ay, by, k / 12) * x - px * y;
          const [cold, warm] = [-1, 1].map((side) =>
            Math.exp(-(((px * b) / a - side * 0.6) ** 2) / 0.16),
          ) as [number, number];
          const one = lamps(1.3 * round + tier * 0.29 + along * 0.17);
          const two = lamps(1.7 * round - tier * 0.37 - along * 0.29);
          const [much, some] = tier < 3 ? [0.22 + 1.05 * over, 0.05 + 1.25 * two] : [0.05, 0.02 + 0.2 * two];
          const lit = bright ? (tier < 3 ? 0.7 + 0.8 * one : 0.12 + 0.8 * one + 0.4 * two) : 0;
          g.addColorStop(k / 12, ink(0.005 + much * one + 0.8 * lit, cold * some, warm * some + 0.4 * lit));
        }
        ctx.beginPath();
        for (const [cx, cy] of four) ctx.lineTo(cx, cy);
        ctx.closePath();
        ctx.fillStyle = ctx.strokeStyle = g;
        ctx.lineWidth = 1 / b;
        ctx.stroke();
        ctx.fill();
      });
    }
    // Its edges.
    for (const [deep, much] of [
      [0.004, 0.75],
      [0.05, 0.6],
      [0.12, 0.25],
      [0.21, 0.5],
      [0.4, 0.09],
      [0.6, 0.06],
    ] as const) {
      ctx.beginPath();
      for (const [x, y] of corners(faces, deep)) ctx.lineTo(x, y);
      ctx.closePath();
      ctx.lineWidth = Math.max(1.4 / b, 0.008);
      ctx.strokeStyle = `rgba(240, 247, 255, ${String(much)})`;
      ctx.stroke();
    }
  });
}

/** The room round a digit's picture, as a share of its height. */
const ROOM = ROOM_AT / FINE;
/** Pictures of digits are worked out no larger than this, and laid larger where they are to be. */
const MOST = 420;
/** A digit cut into the block: two walls down to a sharp foot, the light on the one across from it. */
function cut(f: ShowFrame, ch: string, tall: number): HTMLCanvasElement {
  const h = Math.min(MOST, Math.round(tall));
  const colour = throwsBack(f);
  const { w: across, at } = formOf(f, ch);
  const room = 2 * ROOM * h;
  const name = `crystal|${f.font}|${ch}|${String(h)}|${f.warn ?? f.color ?? ''}`;
  return picture(name, wideOf(ch) * h + room, h + room, (ctx, w, high) => {
    const deep = (u: number, v: number): number => {
      const [i, j] = [Math.floor(u), Math.floor(v)];
      const [a, b] = [u - i, v - j];
      const point = (x: number, y: number): number => at[4 * (y * across + x) + 3] ?? -1;
      return mix(mix(point(i, j), point(i + 1, j), a), mix(point(i, j + 1), point(i + 1, j + 1), a), b);
    };
    const thin = Math.max(1.2 / h, 0.0042);
    shadeInto(ctx, (px, py, out) => {
      const [u, v] = [((px + 0.5) / h) * FINE - 0.5, ((py + 0.5) / h) * FINE - 0.5];
      if (u < 2 || v < 2 || u > across - 4 || v * across * 4 > at.length - 16 * across) return;
      const d = deep(u, v);
      const solid = d * h + 0.5;
      if (solid <= 0) return;
      let [x, y] = [deep(u + 1.7, v) - deep(u - 1.7, v), deep(u, v + 1.7) - deep(u, v - 1.7)];
      const steep = Math.hypot(x, y) * (FINE / 3.4);
      const far = Math.max(Math.hypot(x, y), 1e-5);
      [x, y] = [x / far, y / far];
      // As crystal-cut.ts has it: the lower wall in the light, the upper one in its own shade.
      const low = -(0.44 * x + 0.9 * y);
      const lit = smooth(between(low, -0.12, 0.42));
      const edge = 1 - unit(d / 0.085);
      const bent = 0.3 + 0.25 * edge;
      const strips = lamps(0.41 * (px / h + bent * x) + 0.3 * (py / h + bent * y) + 0.1);
      const line = 0.22 * smooth(between(steep, 0.9, 0.5)) * smooth(between(d, 0.02, 0.05));
      const rim = Math.exp(-(((d - 0.8 * thin) / thin) ** 2)) * mix(0.16, 1, lit);
      const light =
        lit * (mix(0.5, 1.75, edge * edge) + 0.55 * strips) * (0.6 + 0.5 * Math.max(low, 0)) + line + rim;
      const dark = (1 - lit) * (0.014 + 0.07 * (1 - edge) + 0.24 * strips * (1 - 0.85 * edge));
      const shown = (k: number): number =>
        seen(light * mix(WHITE[k] ?? 1, WARM[k] ?? 1, 0.12) + dark * mix(COLD[k] ?? 1, 1, 0.3));
      const own = shines(shown(1) / 255);
      for (let k = 0; k < 3; k++) out[k] = shown(k) * mix(colour[k] ?? 1, 1, own);
      out[3] = 255 * Math.min(1, solid);
    });
    // Dark behind it: the cut goes down into the block.
    ctx.globalCompositeOperation = 'destination-over';
    ctx.font = fontOf(f, h);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#0a0b0e';
    ctx.fillText(ch, w / 2, high / 2 + h * 1.12 * 0.357);
  });
}

/** Upright round rods of glass, dark where they meet: a part of them is laid over a light. */
const rods = (w: number, h: number): HTMLCanvasElement =>
  picture(`crystal rods|${[w, h].map(Math.round).join()}`, w, h, (ctx, wide, high) => {
    const one = 0.0235 * high;
    for (let x = 0; x < wide; x += one) {
      const g = ctx.createLinearGradient(x, 0, x + one, 0);
      for (const [at, a] of [
        [0, 0.85],
        [0.2, 0.3],
        [0.55, 0.12],
        [0.85, 0.5],
        [1, 0.9],
      ] as const)
        g.addColorStop(at, `rgba(2, 3, 5, ${String(a)})`);
      ctx.fillStyle = g;
      ctx.fillRect(x, 0, one, high);
      ctx.fillStyle = 'rgba(235, 243, 255, 0.12)';
      ctx.fillRect(x + 0.24 * one, 0, Math.max(1, 0.05 * one), high);
    }
    const goes = ctx.createLinearGradient(0, 0, 0, high);
    goes.addColorStop(0, 'rgba(0, 0, 0, 1)');
    goes.addColorStop(0.4, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = goes;
    ctx.fillRect(0, 0, wide, high);
  });
/** The velvet behind the block in its folds, or that it stands on. */
const velvet = (f: ShowFrame, hangs: boolean): HTMLCanvasElement =>
  picture(`crystal velvet|${[f.w, f.h, hangs].join()}`, f.w / 2, f.h / 2, (ctx, w, h) => {
    ctx.fillStyle = 'rgb(9, 10, 13)';
    ctx.fillRect(0, 0, w, h);
    if (hangs) {
      const folds = ctx.createLinearGradient(0, 0, w, 0);
      for (let i = 0; i <= 60; i++) {
        const x = (i / 60) * 1.8;
        const fold = 0.5 + 0.5 * Math.sin(x * 47 + 1.7 * Math.sin(x * 17) + 0.8 * Math.sin(x * 6.1 + 2));
        folds.addColorStop(i / 60, `rgba(150, 158, 172, ${String(0.12 * fold ** 3)})`);
      }
      ctx.fillStyle = folds;
      ctx.fillRect(0, 0, w, h);
      const dark = ctx.createLinearGradient(0, 0, 0, 0.6 * h);
      dark.addColorStop(0, 'rgba(4, 5, 7, 0.9)');
      dark.addColorStop(1, 'rgba(4, 5, 7, 0)');
      ctx.fillStyle = dark;
      ctx.fillRect(0, 0, w, h);
    }
    fadeSides(ctx, w, h, 0.13 * w);
  });

const LIGHTS = ['#a9cdf7', '#f7cf92'] as const;

function room(ctx: CanvasRenderingContext2D, f: ShowFrame, { at, light, strong }: Scene): void {
  const foot = at.y + at.b;
  ctx.drawImage(velvet(f, true), 0, 0, f.w, f.h);
  ctx.drawImage(velvet(f, false), 0, foot, f.w, f.h);
  const side = 0.03 * f.w;
  const wide = Math.min(0.5 * f.w, Math.max(8, Math.round(at.x - at.a + 0.05 * f.h - side)));
  LIGHTS.forEach((hex, i) => {
    const x = i === 0 ? side : f.w - side - wide;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, f.w, foot);
    ctx.clip();
    const near = mix(0.95, 0.16, light) * wide;
    const middle = at.y - 0.25 * at.b;
    ctx.translate(i === 0 ? x + near : x + wide - near, middle);
    ctx.scale(1, 2.4);
    glow(ctx, hex, 0, 0, Math.min(0.2 * f.h, near + 0.01 * f.w), unit(0.75 * strong));
    ctx.restore();
    // The rods over it, fewer of them towards the block: they go over into the dark.
    const made = rods(0.5 * f.w, f.h);
    const from = i === 0 ? 0 : 0.5 * f.w - wide;
    const strips = 8;
    const strip = Math.min(wide / 2, 0.24 * f.h) / strips;
    const rest = wide - strips * strip;
    const part = (at: number, across: number): void => {
      const over = i === 0 ? at : wide - at - across;
      ctx.drawImage(made, from + over, 0, across, foot, x + over, 0, across, foot);
    };
    part(0, rest);
    for (let k = 0; k < strips; k++) {
      ctx.globalAlpha = 1 - (k + 1) / (strips + 1);
      part(rest + k * strip, strip);
    }
    ctx.globalAlpha = 1;
    // What the block lets through on the velvet.
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, foot, f.w, f.h - foot);
    ctx.clip();
    ctx.translate(at.x + (i === 0 ? -1 : 1) * mix(0.05, 0.6, light) * at.a, foot);
    ctx.scale(1, 0.3);
    glow(ctx, hex, 0, 0, 0.8 * at.a, unit(0.42 * strong));
    ctx.restore();
  });
}

const lay = (ctx: CanvasRenderingContext2D, made: HTMLCanvasElement, { x, y, a, b }: Block): void => {
  ctx.drawImage(made, x - 1.06 * a, y - 1.06 * b, 2.12 * a, 2.12 * b);
};
const layCut = (ctx: CanvasRenderingContext2D, f: ShowFrame, { x, y, h }: Box, ch: string): void => {
  const rim = ROOM * h;
  ctx.drawImage(cut(f, ch, h), x - rim, y - rim, wideOf(ch) * h + 2 * rim, h + 2 * rim);
};
/** The part of the picture above or below `y`. */
function half(
  ctx: CanvasRenderingContext2D,
  f: ShowFrame,
  y: number,
  above: boolean,
  draw: () => void,
): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, above ? 0 : y, f.w, above ? y : f.h - y);
  ctx.clip();
  draw();
  ctx.restore();
}

/** The whole picture without a graphics chip. */
export function crystalPlain(ctx: CanvasRenderingContext2D, f: ShowFrame, own: Scene): void {
  room(ctx, f, own);
  const { at, light, strong, flash, digits } = own;
  const [plain, bright] = [false, true].map((lit) => blockPicture(own.own, lit)) as [
    HTMLCanvasElement,
    HTMLCanvasElement,
  ];
  lay(ctx, plain, at);
  // The two lights in it.
  ctx.save();
  ctx.beginPath();
  const round = facesOf(at);
  for (const [x, y] of corners(round, 0)) ctx.lineTo(at.x + x * at.b, at.y + y * at.b);
  ctx.closePath();
  ctx.clip();
  LIGHTS.forEach((hex, i) => {
    const x = at.x + (i === 0 ? -1 : 1) * mix(0.05, 0.92, light) * at.a;
    glow(ctx, hex, x, at.y, 1.1 * at.b, 0.22 * unit(strong) * (1 - own.dark));
  });
  ctx.restore();
  const [out, inner] = [0, 0.21].map((deep) => corners(round, deep)) as [Corner[], Corner[]];
  for (let i = 0; i < FACES; i++) {
    const lit = own.lit(i);
    if (lit <= 0.01) continue;
    const j = (i + 1) % FACES;
    ctx.save();
    ctx.beginPath();
    for (const [x, y] of [out[i], out[j], inner[j], inner[i]] as Corner[])
      ctx.lineTo(at.x + x * at.b, at.y + y * at.b);
    ctx.closePath();
    ctx.clip();
    ctx.globalAlpha = unit(lit);
    lay(ctx, bright, at);
    ctx.restore();
  }
  if (flash > 0) {
    ctx.globalAlpha = 0.8 * unit(flash) * (1 - own.dark);
    lay(ctx, bright, at);
    ctx.globalAlpha = 1;
  }
  for (const { cell, was, since, seen: a } of digits) {
    const p = was === '' || was === cell.ch ? 1 : unit(since / CUT_MS);
    ctx.globalAlpha = a;
    if (p >= 1) layCut(ctx, f, cell, cell.ch);
    else {
      const line = cell.y + mix(0.06, 0.94, smooth(p)) * cell.h;
      half(ctx, f, line, true, () => {
        layCut(ctx, f, cell, cell.ch);
      });
      half(ctx, f, line, false, () => {
        layCut(ctx, f, cell, was);
      });
      ctx.save();
      ctx.translate(cell.x + cell.w / 2, line);
      ctx.scale(1, 0.05);
      glow(ctx, '#fff0d8', 0, 0, 0.6 * cell.h, 1);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }
}
