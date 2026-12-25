import { digitsSoon, drawTurning, layAsItGoes } from '../others/carved';
import { flame, flameAt, flameOf, flames } from '../parts/flames';
import type { Box, DrawShow, ShowFrame } from '../frame';
import {
  acrossOf,
  cells,
  chance,
  fontOf,
  glow,
  LABEL_FOOT,
  labelled,
  light,
  mix,
  picture,
  put,
  quiet,
  remembered,
  resting,
  settle,
  sheet,
  smooth,
  tone,
  unit,
} from '../kit';
import { ALIGHT, FREE, type Ink, INKS, type Polar, RINGS, type Shape, SHAPES } from './rangoli-design';
import { type Floor, grainFor, stone, strew } from './rangoli-powder';
import { ART } from './rangoli-things';
import { soon } from '../store';

/*
 * The rangoli (alpha.31): on dark polished stone a great rangoli grows ring by ring about the time, in powder that falls
 * in fine streams, one for every fold of the ring, so that it is whole and even at every moment. The whole time is spread
 * over it: at half the time half of it lies there. In the last ten seconds the diyas round its rim are lit, one with each;
 * at zero it glows once from its middle outwards, and petals come down and settle on it.
 */

/** The last ten seconds are the diyas': all of the powder lies by then. */
const LAST = 10_000;
const DIYAS = 10;
/** How far out they stand. */
const RIM = 1.13;
const TURN = 2 * Math.PI;

/** Where the floor lies: under a label, or the whole picture's, as wide as there is room. */
function floorOf(f: ShowFrame): Floor {
  const { w, h } = f;
  const [top, foot] = labelled(f) ? [(LABEL_FOOT + 0.06) * h, 1.01 * h] : [0.11 * h, 0.95 * h];
  const size = Math.min(0.75 * h, 0.4 * w);
  const away = 7;
  let [slant, low, sum] = [0.6, 0.8, 2];
  // How low the eye looks and how much larger the near side is go with each other.
  for (let i = 0; i < 4; i++) {
    sum = away / (away + RIM * low) + away / (away - RIM * low);
    slant = Math.min(0.94, (foot - top) / (RIM * sum * size));
    low = Math.sqrt(1 - slant ** 2);
  }
  // In a tall picture it is no deeper than round: in the middle of its room.
  const from = (top + foot) / 2 - (RIM * sum * size * slant) / 2;
  const cy = from + RIM * size * slant * (away / (away + RIM * low));
  return { w, h, cx: w / 2, cy, size, slant, away, low };
}
/** A point of the design on the floor, seen from above it but nearer and farther; `near`: how much larger it is there. */
function onFloor({ size, away, low }: Floor, r: number, a: number): [x: number, y: number, near: number] {
  const deep = r * Math.cos(a);
  const near = away / (away + deep * low);
  return [size * r * Math.sin(a) * near, -size * deep * near, near];
}
/** The same as the eye sees it, on the canvas. */
const onScreen = (p: Floor, r: number, a: number): [x: number, y: number, near: number] => {
  const [x, y, near] = onFloor(p, r, a);
  return [p.cx + x, p.cy + y * p.slant, near];
};

/** In the empty middle, as large as the time fits there. */
const within = (f: ShowFrame, most: number): Box => {
  const p = floorOf(f);
  const wide = (acrossOf(f.text) + 0.02 * f.text.length) / 2;
  const [high, low] = [onScreen(p, FREE, 0)[1], onScreen(p, FREE, Math.PI)[1]];
  // An oval so wide and so deep; the digits are 0.8 of their place's height.
  const h = Math.min(f.numbers.h * most, 0.93 / Math.hypot(wide / (p.size * FREE), 0.82 / (low - high)));
  return { x: f.numbers.x, y: (high + low) / 2 - h / 2, w: f.numbers.w, h };
};
/** Where its time stands. */
export const rangoliTime = (f: ShowFrame): Box => within(f, 0.8);

type Point = readonly [x: number, y: number];
/** One of a part's folds: its shape, and the way a stream goes along it. */
interface Fold {
  path: Path2D;
  points: readonly Point[];
  lengths: readonly number[];
}
/** A part of the design on this floor: from when to when it is strewn (0 to 1), and its folds. */
interface Laid {
  shape: Shape;
  from: number;
  to: number;
  whole: Path2D;
  folds: readonly Fold[];
}
/** As many streams as fall at once: where a part has more folds, each goes from one to the next. */
const STREAMS = 16;
const trace = (path: Path2D, points: readonly Point[], closes: boolean): void => {
  points.forEach(([x, y], i) => {
    if (i === 0) path.moveTo(x, y);
    else path.lineTo(x, y);
  });
  if (closes) path.closePath();
};
const placed = (p: Floor, path: readonly Polar[], about: number): Point[] =>
  path.map(([r, a]): Point => {
    const [x, y] = onFloor(p, r, a + about);
    return [x, y];
  });
/** A piece of a ring, `share` of a fold long from where it begins. */
function sector(from: number, to: number, folds: number, share: number): Polar[] {
  const steps = Math.max(2, Math.ceil(12 * share));
  const side = (r: number): Polar[] =>
    Array.from({ length: steps + 1 }, (_, i) => [r, (TURN / folds) * ((share * i) / steps - 0.5)]);
  return [...side(from), ...side(to).reverse()];
}

const sizeOf = (path: readonly Polar[]): number =>
  Math.abs(
    path.reduce((sum, [r, a], i) => {
      const [r1, a1] = path[(i + 1) % path.length] ?? [r, a];
      return sum + (r * r1 * Math.sin(a - a1)) / 2;
    }, 0),
  );
/** How long a part takes: its lines' length, its fields' size, its dots' number, once for all its folds together. */
function workOf(shape: Shape): number {
  switch (shape.kind) {
    case 'line':
      return shape.path.reduce((sum, [r, a], i) => {
        const [r0, a0] = shape.path[i - 1] ?? [r, a];
        return sum + Math.hypot(r - r0, r * (a - a0));
      }, 0.05);
    case 'field':
      return 0.05 + 42 * shape.paths.reduce((sum, path, i) => sum + sizeOf(path) * (i === 0 ? 1 : -1), 0);
    case 'band':
      return 0.05 + (42 * Math.PI * (shape.to ** 2 - shape.from ** 2)) / shape.folds;
    case 'dots':
      return 0.03 + 0.03 * shape.at.length;
  }
}
const nameOf = (p: Floor): string => `rangoli ${[p.w, p.h, p.cy, p.size, p.slant].join()}`;
const floors = remembered<readonly Laid[]>(6);
const laid = (p: Floor): readonly Laid[] =>
  floors(nameOf(p), () => {
    const works = SHAPES.map(workOf);
    const all = works.reduce((sum, own) => sum + own, 0);
    let done = 0;
    return SHAPES.map((shape, i) => {
      const from = done / all;
      done += works[i] ?? 0;
      const whole = new Path2D();
      const paths =
        shape.kind === 'line'
          ? [shape.path]
          : shape.kind === 'field'
            ? shape.paths
            : shape.kind === 'band'
              ? [sector(shape.from, shape.to, shape.folds, 1)]
              : [];
      const folds = Array.from({ length: shape.folds }, (_, fold) => {
        const about = (fold / shape.folds) * TURN;
        const path = new Path2D();
        const [points = []] = paths.map((one) => {
          const own = placed(p, one, about);
          trace(path, own, shape.kind !== 'line');
          return own;
        });
        let length = 0;
        const lengths = points.map(([x, y], k) => {
          const [x0, y0] = points[k - 1] ?? [x, y];
          return (length += Math.hypot(x - x0, y - y0));
        });
        if (shape.kind === 'dots') for (const dot of shape.at) drop(path, p, dot, about, shape.size, 0);
        whole.addPath(path);
        return { path, points, lengths };
      });
      return { shape, from, to: done / all, whole, folds };
    });
  });
/** One dot, `more` pixels larger than it is. */
function drop(path: Path2D, p: Floor, [r, a]: Polar, about: number, size: number, more: number): void {
  const [x, y, near] = onFloor(p, r, a + about);
  const wide = size * p.size * near + more;
  path.moveTo(x + wide, y);
  path.arc(x, y, wide, 0, TURN);
}
/** The canvas as the floor lies: a circle drawn on it is seen as the oval it is. */
const asFloor = (ctx: CanvasRenderingContext2D, p: Floor): void => {
  ctx.transform(1, 0, 0, p.slant, p.cx, p.cy);
  ctx.lineCap = ctx.lineJoin = 'round';
};
const HEIGHTS = { line: '#e8e8e8', dots: '#ffffff', field: '#787878', band: '#787878' } as const;
/** The colour of a part, on the canvas as the floor lies: where it goes over into another, along the rings. */
function inkOf(ctx: CanvasRenderingContext2D, p: Floor, shape: Shape, inks = INKS): CanvasGradient | string {
  if (shape.kind !== 'field' || !shape.into) return inks[shape.ink];
  const far = shape.paths.flat().map(([r]) => r);
  const [from, to] = [Math.min(...far), Math.max(...far)];
  const g = ctx.createRadialGradient(0, nearer(p, from), from * p.size, 0, nearer(p, to), to * p.size);
  g.addColorStop(0.15, inks[shape.ink]);
  g.addColorStop(0.95, inks[shape.into]);
  return g;
}
/** Every part of it, plain: what is strewn first lies uppermost. `ink`: what a part is drawn in. */
function parts(on: CanvasRenderingContext2D, p: Floor, ink: (shape: Shape) => CanvasGradient | string): void {
  asFloor(on, p);
  for (const { shape, whole } of laid(p).slice().reverse()) {
    on.fillStyle = on.strokeStyle = ink(shape);
    if (shape.kind === 'line') {
      on.lineWidth = Math.max(0.8, shape.wide * p.size);
      on.stroke(whole);
    } else on.fill(whole, 'evenodd');
  }
}
/** All of its powder, with nothing under it. */
const powderOf = (p: Floor): HTMLCanvasElement =>
  picture(`${nameOf(p)} whole`, p.w, p.h, (ctx, w, h) => {
    const made = strew(`${nameOf(p)} strewn`, w, h, grainFor(h), (on, heights) => {
      if (heights) {
        on.fillStyle = '#000';
        on.fillRect(0, 0, w, h);
      }
      parts(on, p, (shape) => (heights ? HEIGHTS[shape.kind] : inkOf(on, p, shape)));
    });
    ctx.drawImage(made, 0, 0);
  });
/** The same grains, alight. */
const alight = (p: Floor): HTMLCanvasElement =>
  picture(`${nameOf(p)} alight`, p.w, p.h, (ctx) => {
    ctx.drawImage(powderOf(p), 0, 0);
    ctx.globalCompositeOperation = 'source-atop';
    ctx.globalAlpha = 0.75;
    parts(ctx, p, (shape) => inkOf(ctx, p, shape, ALIGHT));
  });
/** The powder as an ink: whatever is drawn with it has the grains that lie there. */
function powderInk(ctx: CanvasRenderingContext2D, p: Floor, made = powderOf(p)): CanvasPattern | string {
  // It covers all that is drawn, and never comes again: 'repeat' is what the warm-up has made (first-kinds.ts).
  const ink = ctx.createPattern(made, 'repeat');
  ink?.setTransform(new DOMMatrix([1, 0, 0, 1 / p.slant, -p.cx, -p.cy / p.slant]));
  return ink ?? INKS.saffron;
}

/** A ring is seen as a circle too, but its middle lies nearer the larger it is: so far down on the floor. */
const nearer = (p: Floor, r: number): number => (p.size * r ** 2 * p.low) / p.away;

/**
 * Lays `q` (0 to 1) of a part down in `ink`, on the canvas as the floor lies, its shade on the stone first; and says where
 * its streams come down on the canvas.
 */
function lay(
  ctx: CanvasRenderingContext2D,
  p: Floor,
  { shape, whole, folds }: Laid,
  q: number,
  ink: CanvasPattern | string,
): Point[] {
  const about = (fold: number): number => (fold / shape.folds) * TURN;
  const off = 0.0042 * p.size;
  // Which of the folds that a stream goes over in turn it is at, and how much of that lies there.
  const turns = Math.ceil(shape.folds / STREAMS);
  const turn = Math.min(turns - 1, Math.floor(q * turns));
  const part = q * turns - turn;
  const now = q >= 1 ? [] : folds.map((_, fold) => fold).filter((fold) => fold % turns === turn);
  const drawn = q >= 1 ? whole : new Path2D();
  if (q < 1)
    folds.forEach(({ path }, fold) => {
      if (fold % turns < turn) drawn.addPath(path);
    });
  /** Every stream at the same place of its fold. */
  const each = (r: number, a: number): Point[] =>
    now.map((fold): Point => {
      const [x, y] = onScreen(p, r, a + about(fold));
      return [x, y];
    });
  const shaded = (draw: () => void): void => {
    ctx.fillStyle = ctx.strokeStyle = 'rgba(0, 0, 0, 0.42)';
    ctx.translate(off, off);
    draw();
    ctx.translate(-off, -off);
    ctx.fillStyle = ctx.strokeStyle = ink;
    draw();
  };
  ctx.fillStyle = ink;
  switch (shape.kind) {
    case 'line': {
      const lands: Point[] = [];
      for (const fold of now) {
        const { points, lengths } = folds[fold] ?? { points: [], lengths: [] };
        const long = (lengths.at(-1) ?? 0) * part;
        const next = Math.max(
          1,
          lengths.findIndex((l) => l >= long),
        );
        const [[x0, y0], [x1, y1]] = [points[next - 1] ?? [0, 0], points[next] ?? [0, 0]];
        const [l0, l1] = [lengths[next - 1] ?? 0, lengths[next] ?? 0];
        const on = l1 > l0 ? unit((long - l0) / (l1 - l0)) : 1;
        const end: Point = [mix(x0, x1, on), mix(y0, y1, on)];
        trace(drawn, [...points.slice(0, next), end], false);
        lands.push([p.cx + end[0], p.cy + end[1] * p.slant]);
      }
      ctx.lineWidth = shape.wide * p.size + 2.4;
      shaded(() => {
        ctx.stroke(drawn);
      });
      return lands;
    }
    case 'field': {
      ctx.fill(drawn, 'evenodd');
      if (now.length === 0) return [];
      // From its inner end outwards, the stream going to and fro across it.
      const [first = []] = shape.paths;
      const far = first.map(([r]) => r);
      const front = mix(Math.min(...far), Math.max(...far), part);
      const own = new Path2D();
      for (const fold of now) own.addPath(folds[fold]?.path ?? new Path2D());
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, nearer(p, front), front * p.size, 0, TURN);
      ctx.clip();
      ctx.fill(own, 'evenodd');
      ctx.restore();
      const edges = first.flatMap(([r, a], i) => {
        const [r0, a0] = first[i - 1] ?? first.at(-1) ?? [r, a];
        return (r0 - front) * (r - front) <= 0 && r !== r0 ? [mix(a0, a, (front - r0) / (r - r0))] : [];
      });
      const swing = 0.5 + 0.4 * Math.sin(part * 9 * Math.PI);
      return each(front, edges.length > 0 ? mix(Math.min(...edges), Math.max(...edges), swing) : 0);
    }
    case 'band': {
      const piece = sector(shape.from, shape.to, shape.folds, part);
      for (const fold of now) trace(drawn, placed(p, piece, about(fold)), true);
      ctx.fill(drawn);
      const swing = 0.5 + 0.35 * Math.sin(part * 11 * Math.PI);
      return each(mix(shape.from, shape.to, swing), (part - 0.5) * (TURN / shape.folds));
    }
    case 'dots': {
      const many = shape.at.length;
      const last = Math.min(many - 1, Math.floor(part * many));
      for (const fold of now)
        shape.at.slice(0, last + 1).forEach((dot, i) => {
          const grown = i < last ? 1 : Math.sqrt(unit((part * many - last) * 1.25));
          drop(drawn, p, dot, about(fold), shape.size * grown, 0.8);
        });
      shaded(() => {
        ctx.fill(drawn);
      });
      const [r, a] = shape.at[last] ?? [1, 0];
      return each(r, a);
    }
  }
}

/** How a lamp is turned, and where it stands: from beside the far middle to the right, all round. */
const turned = (i: number): number => ((i + 0.5) / DIYAS) * TURN;
/** Their pictures: one for each, turned as it stands there, unlit; and below it the light of its own flame alone. */
const LAMP = { w: 160, h: 120, middle: 0.62, wide: 0.14 } as const;
function lampOf(ctx: CanvasRenderingContext2D, p: Floor, i: number, lit: boolean): void {
  const [x, y, near] = onScreen(p, RIM, turned(i));
  const wide = LAMP.wide * p.size * near;
  const tall = (wide * LAMP.h) / LAMP.w;
  const from = lit ? LAMP.h : 0;
  ctx.drawImage(
    ART.things,
    i * LAMP.w,
    from,
    LAMP.w,
    LAMP.h,
    x - wide / 2,
    y - tall * LAMP.middle,
    wide,
    tall,
  );
}

const shadow = (): HTMLCanvasElement =>
  picture('rangoli shadow', 64, 64, (ctx) => {
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(0, 0, 0, 0.9)');
    g.addColorStop(0.45, 'rgba(0, 0, 0, 0.55)');
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  });
const grounds = remembered<HTMLCanvasElement>(2);
/** The floor with so many rings on it, the plan of the others in thin chalk, and the lamps, unlit. */
const ground = (p: Floor, rings: number): HTMLCanvasElement =>
  grounds(`${nameOf(p)} ${String(rings)}`, () => {
    const parts = laid(p);
    const bare = stone(p);
    powderOf(p);
    const [c, ctx] = sheet(p.w, p.h);
    if (!ctx) return c;
    ctx.drawImage(bare, 0, 0);
    ctx.save();
    asFloor(ctx, p);
    ctx.strokeStyle = 'rgba(255, 246, 228, 0.25)';
    ctx.lineWidth = Math.max(0.6, 0.0021 * p.size);
    for (const { shape, whole } of parts) if (shape.ring >= rings && shape.kind !== 'band') ctx.stroke(whole);
    const ink = powderInk(ctx, p);
    for (const part of parts) if (part.shape.ring < rings) lay(ctx, p, part, 1, ink);
    ctx.restore();
    // Its colours stand by, in the two near corners of the floor.
    for (const side of [-1, 1]) {
      const [x, y, near] = onScreen(p, 1.24, side * 0.75 * Math.PI);
      const wide = 0.306 * p.size * near;
      ctx.globalAlpha = 0.8;
      ctx.drawImage(shadow(), x - wide * 0.52, y - wide * 0.2, wide * 1.2, wide * 0.58);
      ctx.globalAlpha = 1;
      ctx.drawImage(ART.bowls, side < 0 ? 0 : 480, 0, 480, 480, x - wide / 2, y - wide / 2, wide, wide);
    }
    // A soft shade under each lamp, away from the light.
    for (let i = 0; i < DIYAS; i++) {
      const [x, y, near] = onScreen(p, RIM, turned(i));
      const wide = 0.075 * p.size * near;
      ctx.globalAlpha = 0.85;
      ctx.drawImage(shadow(), x - wide * 0.8, y - wide * 0.34, wide * 2, wide * 0.98);
      ctx.globalAlpha = 1;
      lampOf(ctx, p, i, false);
    }
    return c;
  });

/** A fine stream of powder, as sand runs in a glass: faint where it leaves the hand, a little looser where it comes down. */
const stream = (ink: Ink): HTMLCanvasElement =>
  picture(`stream ${ink}`, 32, 256, (ctx, w, h) => {
    for (let i = 0; i < 2400; i++) {
      const down = chance(i, 71) ** 0.75;
      // Most of it close to the middle.
      const aside = chance(i, 72) + chance(i, 73) + chance(i, 77) - 1.5;
      ctx.fillStyle = tone(INKS[ink], (chance(i, 74) - 0.35) * 0.6);
      ctx.globalAlpha = smooth(unit(down * 1.15)) * (0.12 + 0.4 * chance(i, 75));
      ctx.fillRect(w / 2 + aside * mix(3.4, 5.6, down ** 3) - 0.6, h * down, 1.2, 2 + 9 * chance(i, 76));
    }
  });
/** The streams that come down at `lands`, as strong as `a`: from low above the stone, never over the time or a label. */
function pour(
  ctx: CanvasRenderingContext2D,
  f: ShowFrame,
  ink: Ink,
  lands: readonly Point[],
  a: number,
): void {
  const { h, t } = f;
  const [falls, dust] = [stream(ink), light(INKS[ink])];
  const grain = Math.max(1, h / 720);
  lands.forEach(([x, y], fold) => {
    const tall = Math.min(0.13 * h, labelled(f) ? Math.max(0, y - LABEL_FOOT * h) : Infinity);
    const wide = 0.026 * h * (0.92 + 0.08 * Math.sin(t / 170 + fold));
    // Dust stands about the place where it lands.
    ctx.globalAlpha = 0.6 * a;
    ctx.drawImage(dust, x - 0.036 * h, y - 0.026 * h, 0.072 * h, 0.036 * h);
    ctx.globalAlpha = a;
    ctx.drawImage(falls, x - wide / 2, y - tall, wide, tall);
    ctx.fillStyle = tone(INKS[ink], 0.45);
    ctx.globalAlpha = 0.8 * a;
    for (let i = fold * 17; i < fold * 17 + 14; i++) {
      const down = (t / 300 + chance(i, 51)) % 1;
      const aside = (chance(i, 52) + chance(i, 53) - 1) * 0.011 * h * (0.4 + down ** 3);
      ctx.fillRect(x + aside, y - tall * 0.92 * (1 - down ** 1.7), grain, grain * 1.8);
    }
  });
  ctx.globalAlpha = 1;
}

/** A character strewn in white, with an edge of gold; in the operator's own colour where one was chosen. */
const strewn = (f: ShowFrame, ch: string, h: number): HTMLCanvasElement => {
  const own = f.warn ?? f.color;
  const [face, edge] = own === null ? ['#fdf9ef', '#eba31c'] : [tone(own, 0.45), tone(own, -0.3)];
  const id = `strewn ${ch} ${String(h)} ${f.font} ${face} ${edge}`;
  return picture(id, h * 0.94, h * 1.24, (ctx, w, tall) => {
    const at = { x: (w - h * 0.7) / 2, y: (tall - h) / 2, w: h * 0.7, h };
    const outline = (on: CanvasRenderingContext2D, wide: number, ink: string, off = 0): void => {
      on.font = fontOf(f, h);
      on.textAlign = 'center';
      on.textBaseline = 'alphabetic';
      on.lineJoin = 'round';
      on.strokeStyle = ink;
      on.lineWidth = wide * h;
      on.strokeText(ch, at.x + at.w / 2 + off, at.y + h / 2 + h * 1.12 * 0.357 + off);
    };
    const made = strew(`${id} powder`, w, tall, h / 300, (on, heights) => {
      if (heights) {
        on.fillStyle = '#000';
        on.fillRect(0, 0, w, tall);
      }
      outline(on, 0.075, heights ? '#a8a8a8' : edge);
      on.fillStyle = heights ? '#fff' : face;
      put(on, ch, at);
    });
    for (let wide = 0.17; wide > 0.06; wide -= 0.015) outline(ctx, wide, 'rgba(0, 0, 0, 0.13)', h * 0.016);
    ctx.drawImage(made, 0, 0);
  });
};
/** Grains blown from a digit that has changed, low over the stone and soon over; from the last one as it goes. */
function blown(ctx: CanvasRenderingContext2D, f: ShowFrame, box: Box, out: number): void {
  const age = out > 0 ? out : f.since / 420;
  if (age <= 0 || age >= 1) return;
  const grain = Math.max(1, f.h / 560);
  ctx.fillStyle = '#fff6e2';
  ctx.globalAlpha = 0.9 * (1 - age) ** 1.5;
  for (const cell of cells(f, box, 0.02)) {
    if (!cell.changed && out === 0) continue;
    for (let i = 0; i < 46; i++) {
      const about = chance(i, 91) * TURN;
      const far = cell.h * (0.2 + (0.16 + 0.3 * chance(i, 92)) * settle(age));
      const [x, y] = [cell.x + cell.w / 2, cell.y + cell.h * (0.52 - age * (1 - age) * 0.18)];
      ctx.fillRect(x + Math.cos(about) * far * 0.9, y + Math.sin(about) * far, grain, grain);
    }
  }
  ctx.globalAlpha = 1;
}

/** How much of it lies there: 0 to 1, whole ten seconds before the end. */
function strewnBy({ left, share }: ShowFrame): number {
  const total = left !== null && share > 0 ? left / share : 0;
  return left === null || total <= LAST ? 1 : unit(1 - (left - LAST) / (total - LAST));
}

const PETALS = 58;
/** Eight petals, side by side under the lamps. */
const PETAL = { size: 128, many: 8, from: 2 * LAMP.h } as const;
/** They come down in their own time and lie where they fall: never on the time, or before a label. */
function petals(ctx: CanvasRenderingContext2D, f: ShowFrame, p: Floor, past: number): void {
  const { h } = f;
  for (let i = 0; i < PETALS; i++) {
    const go = unit((past - 120 - 950 * chance(i, 81)) / (1050 + 350 * chance(i, 82)));
    if (go <= 0) continue;
    const out = mix(FREE + 0.045, 1.22, chance(i, 83) ** 0.8);
    const [x1, y1, near] = onScreen(p, out, TURN * ((i * 0.618) % 1));
    const high = (1 - go) ** 1.25 * h * (0.75 + 0.35 * chance(i, 84));
    const sway = Math.sin(go * (7 + 4 * chance(i, 85)) + i) * (1 - go);
    const size = p.size * near * (0.062 + 0.034 * chance(i, 86));
    if (labelled(f) && y1 - high < (LABEL_FOOT + 0.02) * h) continue;
    // Its shade meets it as it lands.
    const off = size * 0.1 + high * 0.12;
    ctx.globalAlpha = 0.6 * unit(1.3 - high / (0.35 * h)) * unit(go * 5);
    ctx.drawImage(shadow(), x1 + off - size * 0.55, y1 + off * 0.6 - size * 0.28, size * 1.1, size * 0.62);
    ctx.globalAlpha = unit(go * 6);
    ctx.save();
    ctx.translate(x1 + sway * 0.06 * h, y1 - high);
    // It turns over while it falls, and lies as flat as the floor.
    const over = mix(0.45 + 0.55 * Math.abs(Math.cos(go * 9 + i)), 1, go ** 2);
    ctx.scale(1, mix(1, p.slant + 0.18, smooth(go)) * over);
    ctx.rotate(chance(i, 87) * TURN + sway * 1.5);
    const from = (i % PETAL.many) * PETAL.size;
    ctx.drawImage(ART.things, from, PETAL.from, PETAL.size, PETAL.size, -size / 2, -size / 2, size, size);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

export const rangoli: DrawShow = (ctx, f) => {
  const { w, h } = f;
  const p = floorOf(f);
  const done = f.past !== null;
  const past = resting(f.past ?? 0);
  const lies = strewnBy(f);

  // The rings that are whole, then the parts of the one that is being strewn.
  const parts = laid(p);
  const now = lies >= 1 ? undefined : parts.find(({ to }) => to > lies);
  const ring = now ? now.shape.ring : RINGS.length;
  ctx.drawImage(ground(p, ring), 0, 0);
  if (now) {
    ctx.save();
    asFloor(ctx, p);
    const ink = powderInk(ctx, p);
    for (const part of parts) if (part.shape.ring === ring && part.to <= lies) lay(ctx, p, part, 1, ink);
    const q = unit((lies - now.from) / (now.to - now.from));
    const lands = lay(ctx, p, now, q, ink);
    ctx.restore();
    pour(ctx, f, now.shape.ink, lands, smooth(unit(q * 14)) * smooth(unit((1 - q) * 14)));
  }

  // At zero it glows once, from its middle outwards, and keeps a little of it.
  const shine = (r: number): number => {
    const at = done ? (past - 60 - 620 * unit((r - FREE) / 0.5)) / 1000 : 0;
    return at <= 0 ? 0 : smooth(unit(at / 0.42)) * (1 - 0.8 * smooth(unit((at - 0.42) / 1.25)));
  };
  if (done) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    // The bloom of its colours: itself, very small, laid large.
    const bloom = picture(`${nameOf(p)} bloom`, w / 14, h / 14, (on, sw, sh) => {
      on.imageSmoothingQuality = 'high';
      on.drawImage(alight(p), 0, 0, sw, sh);
    });
    ctx.globalAlpha = 0.3 * shine(0.72);
    ctx.drawImage(bloom, 0, 0, w, h);
    // And the powder alight, one ring after another; the dark stone between stays as it is.
    ctx.globalCompositeOperation = 'source-over';
    asFloor(ctx, p);
    ctx.fillStyle = powderInk(ctx, p, alight(p));
    RINGS.forEach((to, i) => {
      const from = RINGS[i - 1] ?? FREE - 0.02;
      const end = i === RINGS.length - 1 ? to + 0.08 : to;
      ctx.globalAlpha = shine((from + to) / 2);
      ctx.beginPath();
      ctx.arc(0, nearer(p, end), end * p.size, 0, TURN);
      ctx.arc(0, nearer(p, from), from * p.size, 0, TURN, true);
      ctx.fill();
    });
    ctx.restore();
    glow(ctx, '#ffab3d', p.cx, p.cy, p.size * 0.7, 0.3 * shine(0.5));
  }

  // The lamps, one lit with each of the last seconds: their light on the powder and the stone, and then their flames.
  const since = f.left === null ? Infinity : done ? LAST + past : LAST - f.left;
  const burning = Array.from({ length: DIYAS }, (_, i) => ({ i, age: since - i * 1000 })).filter(
    ({ age }) => age > 0,
  );
  ctx.globalCompositeOperation = 'lighter';
  for (const { i, age } of burning) {
    const [x, y, near] = onScreen(p, RIM, turned(i));
    const on = smooth(unit(age / 500)) * (1 + 0.5 * Math.exp(-(((Math.min(age, 9999) - 420) / 260) ** 2)));
    const flicker = 1 + 0.05 * Math.sin(f.t / 140 + i * 4) * Math.sin(f.t / 331 + i);
    const far = 0.4 * p.size * near;
    ctx.globalAlpha = unit(0.42 * on * flicker);
    ctx.drawImage(light('#ff8d2a'), x - far, y - far * p.slant, 2 * far, 2 * far * p.slant);
    ctx.globalAlpha = unit(on);
    lampOf(ctx, p, i, true);
  }
  for (const { i, age } of burning) {
    const [x, y, near] = onScreen(p, RIM, turned(i));
    const wide = LAMP.wide * p.size * near;
    const [fx, fy] = [
      x + Math.sin(turned(i)) * wide * 0.36,
      y - wide * (0.24 + Math.cos(turned(i)) * 0.36 * p.slant),
    ];
    const grow = unit(age / 420);
    const tall = wide * 0.66 * (settle(grow) + 0.35 * Math.sin(grow * Math.PI)) * (1 + 0.28 * shine(0.95));
    ctx.globalAlpha = 1;
    glow(ctx, '#ff9a30', fx, fy - tall * 0.4, wide * 0.8, 0.5 * settle(grow));
    // Itself in the polish, but where the bowls stand before it.
    if (i !== 3 && i !== 6) {
      ctx.save();
      ctx.translate(fx, y + wide * 0.16);
      ctx.scale(1, -1);
      ctx.globalAlpha = 0.16;
      flameOf(ctx, flameAt(i, f.t), 0, 0, tall * 1.5);
      ctx.restore();
    }
    flame(ctx, i, fx, fy, tall, f.t);
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';

  if (done) petals(ctx, f, p, past);
  if (f.message) {
    const come = smooth(unit(past / 500));
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = `rgba(6, 6, 10, ${String(0.62 * come)})`;
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'source-over';
    quiet(ctx, f, come);
  }

  // The time, strewn in white: a new digit comes down as powder, the old one is blown away.
  const arrive = (q: number) => ({
    dy: -0.05 * (1 - settle(q * 2)),
    alpha: smooth(unit(q * 3.4 - 0.1)),
    scale: 1,
  });
  const leave = (q: number) => ({ dy: 0, alpha: 1 - smooth(q), scale: 1 + 0.05 * q });
  const alone = within({ ...f, text: '10' }, 1.3);
  layAsItGoes(f, rangoliTime(f), alone, f.message ? 240 : 620, (g, box, strength, out) => {
    ctx.globalAlpha = strength;
    drawTurning(ctx, g, { box, arrive, leave }, (ch, tall) => strewn(f, ch, tall));
    ctx.globalAlpha = 1;
    blown(ctx, g, box, out);
  });
  soon(() => {
    digitsSoon(f, rangoliTime, alone, (ch, tall) => strewn(f, ch, tall));
    ground(p, Math.min(ring + 1, RINGS.length));
    flames();
  });
};
