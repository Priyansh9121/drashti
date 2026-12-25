import type { Box, DrawShow, ShowFrame } from '../frame';
import {
  bench,
  between,
  cells,
  chance,
  clear,
  fontOf,
  glow,
  lastSecond,
  mix,
  picture,
  put,
  quiet,
  settle,
  smooth,
  tone,
  unit,
} from '../kit';

/*
 * Neon (alpha.31): a sign of bent glass tubes on a brick wall over a wet floor. Each numeral is one tube: gas runs along
 * the new one as the old one dims. Round it a frame of short tubes tells the time left, light chasing along it. In the
 * last ten seconds an outline lights round the number each second and goes out towards us, until ten stand like a
 * tunnel; at zero light races out through them and a firework draws itself in tubes. Light here only runs, grows and
 * dims: nothing flickers.
 */

const TURN = Math.PI * 2;
const TOP = -Math.PI / 2;
const SAFFRON = '#ff7a12';
const GOLD = '#ffbe1e';
const WHITE = '#fff0da';
const SAPPHIRE = '#2a74ff';
const RED = '#ff4a26';
/** What the yellow and the white gas throw on the dark: warmer than they are, or it would look green and grey. */
const THROWN: Partial<Record<string, string>> = { [GOLD]: '#ff9612', [WHITE]: '#ffb066' };

/** The tube's thickness, as a share of a numeral's height. */
const THICK = 0.1;
/** How long the gas takes along a new numeral, and the old one to go dark (ms). */
const RUN_MS = 190;
/** The old number is gone before the new one is strong: they are muddled for a twentieth of a second at most. */
const DIM_MS = 110;

type Point = readonly [number, number];
/** One tube: its bends, 1 high, and how long it is. */
interface Bent {
  points: readonly Point[];
  length: number;
  path: Path2D;
}
type Bend =
  | readonly ['line', number, number]
  | readonly ['arc', number, number, number, number, number, number]
  | readonly ['curve', number, number, number, number, number, number];

/** The numerals as a sign maker bends them: one stroke each, 0.56 wide and 1 high (arcs in degrees). */
const NUMERALS: Partial<Record<string, readonly Bend[]>> = {
  '0': [
    ['arc', 0.28, 0.28, 0.27, 0.28, -80, 0],
    ['arc', 0.28, 0.72, 0.27, 0.28, 0, 180],
    ['arc', 0.28, 0.28, 0.27, 0.28, 180, 268],
  ],
  '1': [
    ['line', 0.09, 0.22],
    ['line', 0.33, 0],
    ['line', 0.33, 1],
  ],
  '2': [
    ['arc', 0.28, 0.28, 0.265, 0.28, 188, 392],
    ['line', 0.02, 1],
    ['line', 0.56, 1],
  ],
  '3': [
    ['arc', 0.27, 0.24, 0.24, 0.24, 205, 450],
    ['arc', 0.27, 0.74, 0.28, 0.26, 270, 512],
  ],
  '4': [
    ['line', 0.43, 1],
    ['line', 0.43, 0],
    ['line', 0, 0.7],
    ['line', 0.58, 0.7],
  ],
  '5': [
    ['line', 0.51, 0],
    ['line', 0.09, 0],
    ['line', 0.05, 0.47],
    ['arc', 0.27, 0.69, 0.285, 0.31, 222, 502],
  ],
  '6': [
    ['line', 0.45, 0],
    ['curve', 0.19, 0.16, 0, 0.42, 0, 0.7],
    ['arc', 0.28, 0.7, 0.28, 0.3, 180, -178],
  ],
  '7': [
    ['line', 0, 0],
    ['line', 0.56, 0],
    ['line', 0.2, 1],
  ],
  '8': [
    ['arc', 0.28, 0.24, 0.235, 0.24, 90, 450],
    ['arc', 0.28, 0.74, 0.28, 0.26, 270, -88],
  ],
  '9': [
    ['line', 0.11, 1],
    ['curve', 0.37, 0.84, 0.56, 0.58, 0.56, 0.3],
    ['arc', 0.28, 0.3, 0.28, 0.3, 0, -358],
  ],
  '-': [
    ['line', 0.1, 0.5],
    ['line', 0.46, 0.5],
  ],
};

const bent = new Map<string, Bent>();
/** A numeral's tube; null for a character that no tube is bent for. */
function bend(ch: string): Bent | null {
  const made = bent.get(ch);
  if (made) return made;
  const of = NUMERALS[ch];
  if (!of) return null;
  const points: Point[] = [];
  for (const b of of) {
    if (b[0] === 'line') points.push([b[1], b[2]]);
    else if (b[0] === 'arc') {
      const [, x, y, rx, ry, from, to] = b;
      for (let i = 0; i <= 40; i++) {
        const a = (mix(from, to, i / 40) * Math.PI) / 180;
        points.push([x + Math.cos(a) * rx, y + Math.sin(a) * ry]);
      }
    } else {
      const [x0, y0] = points.at(-1) ?? [0, 0];
      const [, x1, y1, x2, y2, x3, y3] = b;
      for (let i = 1; i <= 24; i++) {
        const q = i / 24;
        const [a, c, d, e] = [(1 - q) ** 3, 3 * q * (1 - q) ** 2, 3 * q * q * (1 - q), q ** 3];
        points.push([a * x0 + c * x1 + d * x2 + e * x3, a * y0 + c * y1 + d * y2 + e * y3]);
      }
    }
  }
  const path = new Path2D();
  let length = 0;
  points.forEach(([x, y], i) => {
    path.lineTo(x, y);
    const [px, py] = points[i - 1] ?? [x, y];
    length += Math.hypot(x - px, y - py);
  });
  const tube = { points, length, path };
  bent.set(ch, tube);
  return tube;
}

/** Strokes what is set up, `wide` across, in a colour. */
type Stroke = (wide: number, style: string | CanvasGradient) => void;
const stroker =
  (ctx: CanvasRenderingContext2D, path?: Path2D): Stroke =>
  (wide, style) => {
    ctx.lineWidth = wide;
    ctx.strokeStyle = style;
    if (path) ctx.stroke(path);
    else ctx.stroke();
  };

/** Burning gas in a tube `d` thick: its colour at the glass, nearly white in the middle, light in the air round it. */
function gas(ctx: CanvasRenderingContext2D, stroke: Stroke, d: number, hue: string, a = 1, air = 1): void {
  ctx.lineCap = ctx.lineJoin = 'round';
  if (air > 0) {
    ctx.globalCompositeOperation = 'lighter';
    for (const k of [8, 6.4, 5, 3.9, 3, 2.3, 1.7]) stroke(d * k, clear(THROWN[hue] ?? hue, 0.042 * a * air));
    ctx.globalCompositeOperation = 'source-over';
  }
  // Low gas is deep in colour, never milky: its white middle goes first.
  stroke(d, clear(hue, a ** 0.7));
  stroke(d * 0.66, clear(tone(hue, 0.42), a ** 1.6));
  stroke(d * 0.36, clear(tone(hue, 0.9), a ** 2.4));
}

/** A tube with no light in it: grey glass, a thin shine along its upper left. */
function glass(ctx: CanvasRenderingContext2D, stroke: Stroke, d: number, a = 1): void {
  ctx.lineCap = ctx.lineJoin = 'round';
  stroke(d, `rgba(10, 12, 18, ${String(0.8 * a)})`);
  stroke(d * 0.82, `rgba(58, 66, 84, ${String(0.7 * a)})`);
  stroke(d * 0.5, `rgba(26, 30, 42, ${String(0.85 * a)})`);
}

/** Room round a numeral in its picture, for its light, as a share of its height. */
const ROOM = 0.55;
/** What a numeral's picture shows: its dark tube, its burning one, that with a second tube round it, or its light alone. */
type Side = 'dark' | 'lit' | 'ringed' | 'air';

/** The colon and the point: small round lamps; a clock's letters: in the look's own font. */
function small(ctx: CanvasRenderingContext2D, f: ShowFrame, ch: string, s: number, side: Side, hue: string) {
  const dark = side === 'dark';
  if (side === 'air') {
    for (const y of [0.28, 0.74]) glow(ctx, hue, 0.28 * s, y * s, 0.42 * s, 0.6);
    return;
  }
  if (ch !== ':' && ch !== '.') {
    ctx.font = fontOf(f, s * 1.1);
    ctx.fillStyle = dark ? '#2a303d' : tone(hue, 0.7);
    put(ctx, ch, { x: 0, y: 0, w: 0.56 * s, h: s });
    return;
  }
  for (const y of ch === ':' ? [0.28, 0.74] : [1])
    for (const [k, colour] of [
      [1.1, dark ? '#2a303d' : hue],
      [0.78, dark ? '#171b25' : tone(hue, 0.45)],
      [0.46, dark ? '#1d222d' : tone(hue, 0.9)],
    ] as const) {
      ctx.fillStyle = colour;
      ctx.beginPath();
      ctx.arc(0.28 * s, y * s, s * THICK * k, 0, TURN);
      ctx.fill();
    }
}

/** One numeral's picture, `size` from its top bend to its lowest: made once, its soft light too. */
const numeral = (f: ShowFrame, ch: string, size: number, side: Side, hue: string): HTMLCanvasElement => {
  const s = Math.round(size);
  const name = `neon ${ch} ${String(s)} ${side} ${side === 'dark' ? '' : hue}`;
  return picture(name, s * (0.56 + 2 * ROOM), s * (1 + 2 * ROOM), (ctx, w, h) => {
    ctx.translate(ROOM * s, ROOM * s);
    const tube = bend(ch);
    if (!tube) {
      small(ctx, f, ch, s, side, hue);
      return;
    }
    ctx.scale(s, s);
    ctx.lineCap = ctx.lineJoin = 'round';
    const stroke = stroker(ctx, tube.path);
    if (side === 'dark') {
      ctx.shadowColor = 'rgba(0, 0, 0, 0.8)';
      ctx.shadowBlur = s * 0.03;
      ctx.shadowOffsetX = ctx.shadowOffsetY = s * 0.03;
      stroke(THICK, 'rgba(10, 12, 18, 0.9)');
      ctx.shadowColor = 'transparent';
      glass(ctx, stroke, THICK);
      ctx.translate(-THICK * 0.24, -THICK * 0.24);
      stroke(THICK * 0.1, 'rgba(214, 228, 255, 0.4)');
      return;
    }
    if (side === 'air') {
      // Three soft shadows of the tube, the tube itself out of the picture.
      ctx.shadowOffsetX = 4 * w;
      ctx.translate((-4 * w) / s, 0);
      for (const [blur, a] of [
        [0.5, 0.7],
        [0.22, 0.6],
        [0.08, 0.75],
      ] as const) {
        ctx.shadowColor = clear(hue, a);
        ctx.shadowBlur = blur * s;
        stroke(THICK * 1.3, hue);
      }
      return;
    }
    if (side === 'ringed') {
      // A thin second tube along its outline: a broad stroke, its inside taken out again.
      const line = document.createElement('canvas');
      line.width = w;
      line.height = h;
      const c = line.getContext('2d');
      if (!c) return;
      c.setTransform(ctx.getTransform());
      c.lineCap = c.lineJoin = 'round';
      const edge = stroker(c, tube.path);
      const out = THICK * 2.5;
      edge(out + THICK * 0.26, SAPPHIRE);
      edge(out + THICK * 0.11, tone(SAPPHIRE, 0.8));
      edge(out - THICK * 0.11, SAPPHIRE);
      c.globalCompositeOperation = 'destination-out';
      edge(out - THICK * 0.26, '#000000');
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.shadowColor = SAPPHIRE;
      ctx.shadowBlur = s * 0.08;
      ctx.drawImage(line, 0, 0);
      ctx.drawImage(line, 0, 0);
      ctx.restore();
    }
    gas(ctx, stroke, THICK, hue, 1, 0);
    // The glass over it: a thin shine, the metal clips that hold it, its two capped ends.
    ctx.save();
    ctx.translate(-THICK * 0.27, -THICK * 0.27);
    stroke(THICK * 0.08, 'rgba(255, 255, 255, 0.8)');
    ctx.restore();
    const { points } = tube;
    for (const q of [0, 0.36, 0.7, 1]) {
      const i = Math.round(q * (points.length - 2));
      const [a, b] = [points[i] ?? [0, 0], points[i + 1] ?? [0, 0]];
      const [x, y] = q === 1 ? b : a;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.atan2(b[1] - a[1], b[0] - a[0]));
      const g = ctx.createLinearGradient(0, -THICK * 0.7, 0, THICK * 0.7);
      g.addColorStop(0, '#fff0d8');
      g.addColorStop(0.35, '#96836a');
      g.addColorStop(1, '#2a2119');
      ctx.fillStyle = g;
      const long = q % 1 === 0 ? 0.034 : 0.014;
      ctx.fillRect(-long / 2, -THICK * 0.56, long, THICK * 1.12);
      ctx.restore();
    }
  });
};

interface Scene {
  f: ShowFrame;
  x: number;
  y: number;
  /** One unit of the drawing: a pixel of a full HD picture. */
  u: number;
  /** From the middle to the nearest edge above or below, and at the sides. */
  up: number;
  across: number;
  /** The frame of small tubes: half its width and half its height. */
  a: number;
  b: number;
  /** Where the wall stands on the floor. */
  floor: number;
  /** How far the firework's rays go. */
  reach: number;
  hue: string;
  /** What runs, in seconds that stop with the timer: light goes round and arrives as each second changes. */
  beat: number;
}

/** The largest numeral a time may have beside the widest others: the frame keeps its size as the time gets shorter. */
const capOf = (s: Pick<Scene, 'f' | 'up' | 'across'>): number =>
  Math.min(s.f.numbers.h * 0.9, Math.min(0.74 * s.across, 1.08 * s.up) / 1.05);

function sceneOf(f: ShowFrame): Scene {
  const x = f.numbers.x + f.numbers.w / 2;
  const y = f.numbers.y + f.numbers.h / 2;
  const up = Math.min(y, f.h - y);
  const across = Math.min(x, f.w - x);
  const u = Math.min(up, across) / 497;
  const cap = capOf({ f, up, across });
  return {
    f,
    x,
    y,
    u,
    up,
    across,
    a: cap * 1.05 + 56 * u,
    b: cap * 0.45 + 58 * u,
    floor: y + Math.min(up * 0.76, cap * 0.45 + 172 * u),
    reach: 0.96 * Math.min(up, 0.97 * across),
    hue: f.warn ?? f.color ?? SAFFRON,
    beat: f.left === null ? (f.counted ?? f.t) / 1000 : -Math.max(0, f.left) / 1000,
  };
}

/** The brick wall in the light of the tubes, the wet floor's edge under it, all fading to nothing at the sides. */
const wall = (s: Scene, light: string, sides: boolean): HTMLCanvasElement => {
  const { f, x, y, u, floor, across, up } = s;
  const by = Math.min(1, 1100 / f.w);
  // On a whole pixel, so the two sides' light meets without a line.
  const seam = Math.round(x * by) / by;
  const name = `neon wall ${String(f.w)} ${String(f.h)} ${String(Math.round(y))} ${light} ${String(sides)}`;
  return picture(name, f.w * by, f.h * by, (ctx) => {
    ctx.scale(by, by);
    ctx.fillStyle = '#4a4440';
    ctx.fillRect(0, 0, f.w, f.h);
    const [long, high] = [156 * u, 58 * u];
    for (let row = 0; row * high < f.h; row++)
      for (let i = -1; i * long < f.w; i++) {
        const n = row * 97 + i;
        const [bx, top] = [(i + (row % 2) / 2) * long + 3 * u, row * high + 3 * u];
        const [w, h] = [long - 6 * u, high - 6 * u];
        // Grey where the light is blue: blue on red brick would be purple.
        ctx.fillStyle = tone(sides ? '#b8c0c8' : '#dcb098', -0.6 * chance(n, 1));
        ctx.fillRect(bx, top, w, h);
        for (let k = 0; k < 9; k++) {
          ctx.fillStyle = `rgba(${chance(n, 10 + k) < 0.5 ? '0, 0, 0' : '255, 235, 220'}, 0.13)`;
          const size = (3 + 14 * chance(n, 20 + k)) * u;
          ctx.fillRect(
            bx + chance(n, 30 + k) * (w - size),
            top + chance(n, 40 + k) * (h - size / 2),
            size,
            size / 2,
          );
        }
        ctx.fillStyle = 'rgba(255, 240, 225, 0.4)';
        ctx.fillRect(bx, top, w, 2.5 * u);
        ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
        ctx.fillRect(bx, top + h - 4 * u, w, 4 * u);
      }
    // The tubes' light on it: strong where they hang, nothing far off.
    const shine = (at: number, r: number, tall: number) => {
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
      g.addColorStop(0, tone(light, sides ? 0 : 0.3));
      g.addColorStop(0.35, tone(light, -0.36));
      g.addColorStop(0.7, tone(light, -0.76));
      g.addColorStop(1, tone(light, -0.95));
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      ctx.translate(at, y);
      ctx.scale(1, tall);
      ctx.fillStyle = g;
      ctx.fillRect(-2 * f.w, (-2 * f.h) / tall, 4 * f.w, (4 * f.h) / tall);
      ctx.restore();
    };
    if (sides) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, seam, f.h);
      ctx.clip();
      shine(x - across * 0.9, across * 0.56, 1.3);
      ctx.restore();
      ctx.beginPath();
      ctx.rect(seam, 0, f.w - seam, f.h);
      ctx.save();
      ctx.clip();
      shine(x + across * 0.9, across * 0.56, 1.3);
      ctx.restore();
    } else shine(x, across * 0.98, Math.min(1.2, (up * 1.7) / across));
    // The floor: dark and wet, what stands above it is seen in it.
    const wet = ctx.createLinearGradient(0, floor - 26 * u, 0, f.h);
    wet.addColorStop(0, 'rgba(2, 3, 7, 0)');
    wet.addColorStop(0.14, 'rgba(2, 3, 7, 0.96)');
    wet.addColorStop(1, 'rgba(4, 6, 12, 0.9)');
    ctx.fillStyle = wet;
    ctx.fillRect(0, floor - 26 * u, f.w, f.h);
    // Nothing at the edges, so there is no box round the sign.
    ctx.globalCompositeOperation = 'destination-in';
    ctx.translate(f.w / 2, f.h / 2);
    ctx.scale(f.w / 2, f.h / 2);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1.12);
    g.addColorStop(0.62, 'rgba(0, 0, 0, 1)');
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(-1, -1, 2, 2);
  });
};

/** A frame round the middle as one tube, from the middle of its foot; `p` of it lit, the gas climbing both sides. */
function hoop(ctx: CanvasRenderingContext2D, a: number, b: number, r: number, p = 1): void {
  ctx.beginPath();
  ctx.moveTo(0, b);
  ctx.arcTo(-a, b, -a, 0, r);
  ctx.arcTo(-a, -b, 0, -b, r);
  ctx.arcTo(a, -b, a, 0, r);
  ctx.arcTo(a, b, 0, b, r);
  ctx.closePath();
  if (p >= 1) return;
  const round = 4 * (a + b) - (8 - TURN) * r;
  ctx.setLineDash([(p * round) / 2, (1 - p) * round, (p * round) / 2, 0]);
}

/** A point of that frame `d` along it, clockwise from the middle of its top. */
function onHoop(a: number, b: number, r: number, d: number): Point {
  const [w, h, q] = [a - r, b - r, (Math.PI / 2) * r];
  let left = d;
  for (const [long, x, y, dx, dy] of [
    [w, 0, -b, 1, 0],
    [-1, w, -h, 0, 0],
    [2 * h, a, -h, 0, 1],
    [-1, w, h, 1, 0],
    [2 * w, w, b, -1, 0],
    [-1, -w, h, 2, 0],
    [2 * h, -a, h, 0, -1],
    [-1, -w, -h, 3, 0],
    [w, -w, -b, 1, 0],
  ] as const) {
    if (long >= 0) {
      if (left <= long) return [x + dx * left, y + dy * left];
      left -= long;
    } else {
      if (left <= q) {
        const at = TOP + (dx * Math.PI) / 2 + left / r;
        return [x + Math.cos(at) * r, y + Math.sin(at) * r];
      }
      left -= q;
    }
  }
  return [0, -b];
}

/** Light running round the middle: `many` heads, the first at `head`, each with a tail behind it. */
function chase(
  ctx: CanvasRenderingContext2D,
  colour: string,
  head: number,
  many: number,
  tail: number,
  a: number,
) {
  const g = ctx.createConicGradient(head % TURN, 0, 0);
  for (let k = 0; k < many; k++) {
    g.addColorStop(k / many, clear(colour, k === 0 ? 0 : a * 0.02));
    g.addColorStop((k + 1 - tail) / many, clear(colour, 0));
    g.addColorStop((k + 1 - tail * 0.4) / many, clear(colour, a * 0.4));
    g.addColorStop((k + 0.92) / many, clear(colour, a));
    g.addColorStop((k + 1) / many, clear(colour, 0));
  }
  return g;
}

const PIECES = 60;
/** The frame of small tubes: as many burn as there is time left, and light chases round them. */
function marquee(ctx: CanvasRenderingContext2D, s: Scene, last: number): void {
  const { a, b, u, f } = s;
  const r = 74 * u;
  const piece = (4 * (a + b) - (8 - TURN) * r) / PIECES;
  const burning = f.share * PIECES;
  const some = (from: number, to: number) => {
    ctx.beginPath();
    for (let i = from; i < to; i++)
      for (let k = 0; k <= 4; k++) {
        const [x, y] = onHoop(a, b, r, (i + 0.17 + (0.66 * k) / 4) * piece);
        if (k === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
  };
  const stroke = stroker(ctx);
  const d = 13 * u;
  some(0, PIECES);
  glass(ctx, stroke, d);
  some(0, Math.floor(burning));
  gas(ctx, stroke, d, GOLD, 0.62);
  ctx.globalCompositeOperation = 'lighter';
  const head = TOP + s.beat * TURN * 0.25;
  const many = last > 0 ? 6 : 4;
  stroke(d * 4.4, chase(ctx, GOLD, head, many, 0.7, 0.12));
  stroke(d * 2.2, chase(ctx, GOLD, head, many, 0.7, 0.2));
  stroke(d * 0.95, chase(ctx, GOLD, head, many, 0.7, 0.8));
  stroke(d * 0.5, chase(ctx, '#fffaf0', head, many, 0.5, 1));
  ctx.globalCompositeOperation = 'source-over';
  // The one that is going out.
  some(Math.floor(burning), Math.ceil(burning));
  gas(ctx, stroke, d, GOLD, 0.62 * (burning % 1));
}

/** Arrows of tube that point at the time, a light running in along them to arrive with each second. */
function arrows(ctx: CanvasRenderingContext2D, s: Scene, last: number): void {
  const { a, b, u, across, up, beat } = s;
  // At the sides of a wide picture, above on a tall one: the floor is below.
  const beside = across - a > up - b;
  const from = (beside ? a : b) + 128 * u;
  const many = Math.min(5, Math.floor(((beside ? across : up * 0.96) - from) / (56 * u)));
  // One alone would only look lost.
  if (many < 2) return;
  const pulses = last > 0 ? 2 : 1;
  // From the outermost in to the first as the second runs out.
  const at = (1 - ((((beat * pulses) % 1) + 1) % 1)) * (many + 1.4) - 0.7;
  for (let k = 0; k < many; k++) {
    const out = from + k * 56 * u;
    const [w, h] = [30 * u, (58 + k * 15) * u];
    ctx.beginPath();
    for (const side of beside ? [-1, 1] : [-1])
      for (const [i, p] of [-1, 0, 1].entries()) {
        const along = side * (out + (p === 0 ? 0 : w));
        const over = p * h;
        if (i === 0) ctx.moveTo(beside ? along : over, beside ? over : along);
        else ctx.lineTo(beside ? along : over, beside ? over : along);
      }
    const stroke = stroker(ctx);
    glass(ctx, stroke, 13 * u);
    const lit = 0.3 + 0.7 * Math.exp(-((k - at) ** 2) / 0.9);
    gas(ctx, stroke, 13 * u, k >= 3 ? SAPPHIRE : s.hue, lit);
  }
}

/** Small stars of tube on the wall round the sign, each breathing in its own time: from the middle, and how large. */
const STARS = [
  [-0.8, -0.66, 46, GOLD],
  [-0.5, -0.8, 26, SAPPHIRE],
  [-0.9, 0.52, 30, SAFFRON],
  [0.84, -0.6, 34, SAFFRON],
  [0.56, -0.8, 24, SAPPHIRE],
  [0.8, 0.6, 44, GOLD],
] as const;
function star(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, hue: string, a: number): void {
  ctx.beginPath();
  for (let k = 0; k <= 16; k++) {
    const turn = (k / 16) * TURN;
    const out = r * (k % 2 === 1 ? 0.3 : k % 4 === 0 ? 1 : 0.55);
    ctx.lineTo(x + Math.cos(turn) * out, y + Math.sin(turn) * out);
  }
  gas(ctx, stroker(ctx), r * 0.17, hue, a, 1.3);
}

/** The sign as it hangs: its frame, the outlines that join it in the last minute, its arrows. `a` as it goes dark. */
function sign(ctx: CanvasRenderingContext2D, s: Scene, last: number, a: number): void {
  const { u, f } = s;
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.globalAlpha = a;
  const stroke = stroker(ctx);
  // One in sapphire always; gold from the last minute, the sign's own colour from half a minute.
  for (const [i, from, hue] of [
    [0, Infinity, SAPPHIRE],
    [1, 60_000, GOLD],
    [2, 30_000, s.hue],
  ] as const) {
    const [w, h, r] = [s.a + (36 + 34 * i) * u, s.b + (36 + 34 * i) * u, (100 + 30 * i) * u];
    if (f.left === null && i > 0) continue;
    hoop(ctx, w, h, r);
    // Its dark tube is seen some seconds before.
    const hung = i === 0 ? 1 : between(from + 8000 - (f.left ?? 0), 0, 1500);
    if (hung > 0) glass(ctx, stroke, 10 * u, hung);
    const p = i === 0 ? 1 : smooth(between(from - (f.left ?? 0), 0, 900));
    if (p <= 0) continue;
    hoop(ctx, w, h, r, p);
    gas(ctx, stroke, 10 * u, hue, 0.72 + 0.12 * Math.sin(f.t / 1100 + i * 2));
    ctx.setLineDash([]);
    if (p < 1) continue;
    ctx.globalCompositeOperation = 'lighter';
    const way = i % 2 === 0 ? -1 : 1;
    stroke(6 * u, chase(ctx, '#ffffff', (way * f.t) / (2600 - 700 * last), 2, 0.5, 0.75));
    ctx.globalCompositeOperation = 'source-over';
  }
  for (const [i, [x, y, size, tint]] of STARS.entries())
    star(ctx, x * s.across, y * s.up, size * u, tint, 0.62 + 0.38 * Math.sin(f.t / 1200 + i * 1.7));
  marquee(ctx, s, last);
  arrows(ctx, s, last);
  ctx.restore();
}

const FRAMES = [SAFFRON, SAPPHIRE, GOLD, WHITE, SAFFRON, SAPPHIRE, GOLD, WHITE, SAPPHIRE, RED] as const;
/** How much larger each frame of the tunnel is than the one behind it. */
const STEP = 1.105;

/** The tunnel's farthest frame, round the number: half its width and height. */
const mouth = (s: Scene): Point => {
  const b = 0.59 * s.up;
  return [Math.max(0.45 * s.across, Math.min(0.7 * s.across, 0.78 * b)), b];
};

/**
 * The tunnel of the last ten seconds, `e` seconds into it: each second a frame lights round the number and all the
 * others come one step nearer, quick on the beat and drifting on. `past`: light races out through them, and they go by.
 */
function tunnel(ctx: CanvasRenderingContext2D, s: Scene, e: number, past: number | null): void {
  const { f, u } = s;
  const [a, b] = mouth(s);
  const gone = past === null ? 0 : 13 * between(past, 120, 1150) ** 2;
  // The far end comes towards us with the last frame: no edge of it is left standing on the wall.
  const open = STEP ** gone;
  // It sways a little, the near frames most: that is what makes it deep.
  const [sx, sy] = [Math.sin(f.t / 1500) * 54 * u, Math.sin(f.t / 2100 + 1) * 24 * u];
  const stroke = stroker(ctx);
  const deep = Math.min(1, e / 0.7) * (past === null ? 1 : 1 - smooth(between(past, 150, 750)));
  if (deep > 0) {
    // Its dark sides: the wall is seen only at its far end, where the number hangs.
    const far = Math.hypot(f.w, f.h) / 2;
    const g = ctx.createRadialGradient(
      s.x,
      s.y,
      Math.min(0.9 * far, Math.min(a, b) * 0.8 * open),
      s.x,
      s.y,
      far,
    );
    g.addColorStop(0, `rgba(7, 9, 20, ${String(0.86 * deep)})`);
    g.addColorStop(0.75, `rgba(4, 6, 14, ${String(0.62 * deep)})`);
    g.addColorStop(1, 'rgba(4, 6, 14, 0)');
    const slip = (open - 1) / 1.6;
    ctx.setTransform(1, 0, 0, 1, s.x + sx * slip, s.y + sy * slip);
    hoop(ctx, a * open, b * open, 60 * u * open);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.rect(0, 0, f.w, f.h);
    ctx.fillStyle = g;
    ctx.fill('evenodd');
    // Its edges, from the far end to us, and the light that streams along them, faster as the end comes.
    const [round, many] = [4 * (a + b) - (8 - TURN) * 60 * u, 36];
    const out = STEP ** 16;
    ctx.beginPath();
    for (let i = 0; i < many; i++) {
      const [x, y] = onHoop(a, b, 60 * u, ((i + 0.5) / many) * round);
      ctx.moveTo(s.x + x * open + sx * slip, s.y + y * open + sy * slip);
      ctx.lineTo(s.x + x * out + (sx * (out - 1)) / 1.6, s.y + y * out + (sy * (out - 1)) / 1.6);
    }
    const run = e * 0.45 + e * e * 0.035 + gone * 0.25;
    const rays = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, far);
    for (let k = 0; k < 4; k++) {
      const r = (b * STEP ** (13 * ((k / 4 + run) % 1))) / far;
      for (const [at, light] of [
        [r * 0.8, 0.12],
        [r * 0.99, 0.95],
        [r * 1.06, 0.12],
      ] as const)
        if (at < 1) rays.addColorStop(at, clear('#8db6ff', light * deep));
    }
    ctx.globalCompositeOperation = 'lighter';
    stroke(8 * u, clear(SAPPHIRE, 0.07 * deep));
    stroke(2.6 * u, rays);
    ctx.globalCompositeOperation = 'source-over';
  }
  // Small in a corner the frames lie close together: the wave is softer there.
  const force = f.w < 800 ? 0.45 : 1;
  for (let i = 0; i < Math.min(10, Math.ceil(e)); i++) {
    const age = e - i;
    const part = age % 1;
    const k = Math.floor(age) + 0.6 * settle(part * 2.2) + 0.4 * part + gone;
    const big = STEP ** k;
    const near = (big - 1) / 1.6;
    const [w, h] = [a * big, b * big];
    if (w > f.w && h > f.h) continue;
    const p = smooth(between(age, 0, 0.42));
    const wave = past === null ? 0 : force * Math.exp(-(((past / 70 - (10 - i)) / 2.2) ** 2));
    const fresh = Math.exp(-age * 2.6);
    // Every beat runs out through them all, from the number to us.
    const pulse = past === null ? Math.exp(-(((f.since / 55 - Math.floor(age)) / 1.7) ** 2)) : 0;
    const lit =
      unit(0.72 + 0.28 * fresh + 0.28 * pulse + 0.5 * wave) *
      (past === null ? 1 : 1 - between(past, 700, 1150));
    if (lit <= 0) continue;
    ctx.setTransform(1, 0, 0, 1, s.x + sx * near, s.y + sy * near);
    const d = 9 * u * big ** 1.35 * (1 + 0.5 * wave);
    hoop(ctx, w, h, 60 * u * big);
    if (p < 1) glass(ctx, stroke, d, 1 - p);
    hoop(ctx, w, h, 60 * u * big, p);
    gas(ctx, stroke, d, FRAMES[i] ?? GOLD, lit, 1 + 0.4 * wave + 0.6 * pulse);
    ctx.setLineDash([]);
    if (p < 1 || past !== null) continue;
    ctx.globalCompositeOperation = 'lighter';
    stroke(d * 0.6, chase(ctx, '#ffffff', ((i % 2 === 0 ? 1 : -1) * f.t) / 700 + i, 2, 0.45, 0.8));
    ctx.globalCompositeOperation = 'source-over';
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

/** Lays a numeral's picture with its upper left at `x`, `y`, `large` times the `size` it was made at. */
function hang(
  ctx: CanvasRenderingContext2D,
  made: HTMLCanvasElement,
  x: number,
  y: number,
  size: number,
  large: number,
): void {
  const room = ROOM * Math.round(size) * large;
  // As it was made, pixel for pixel, where it stands.
  if (large === 1) ctx.drawImage(made, x - room, y - room);
  else ctx.drawImage(made, x - room, y - room, made.width * large, made.height * large);
}

/**
 * One character, its old gas dying as the new runs in: `since` its change (Infinity: it stands). `stands`: the height its
 * place settles to; its pictures are made once, for that, and scaled until then, since a new one in each frame is dear.
 */
function tubes(
  ctx: CanvasRenderingContext2D,
  s: Scene,
  cell: Box,
  ch: string,
  was: string,
  side: Side,
  since: number,
  stands = cell.h,
) {
  const { f, hue } = s;
  const [size, made] = [cell.h * 0.9, stands * 0.9];
  const [x, y] = [cell.x + cell.w / 2 - 0.28 * size, cell.y + (cell.h - size) / 2];
  const lay = (of: string, kind: Side, a: number) => {
    if (a <= 0 || of === '') return;
    ctx.globalAlpha = a;
    ctx.globalCompositeOperation = kind === 'air' ? 'lighter' : 'source-over';
    hang(ctx, numeral(f, of, made, kind, hue), x, y, made, size / made);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  };
  const digit = /\d/u.test(ch);
  // Every numeral's tube hangs there, dark; the eight's holds nearly all of the others'.
  if (digit && side === 'lit' && f.past === null) lay('8', 'dark', 0.42);
  const p = settle(since / RUN_MS);
  const old = 1 - unit(since / DIM_MS);
  if (since < DIM_MS) {
    lay(was, 'air', old * old * 0.3);
    lay(was, side, old * old * 0.8);
  }
  const alive = 0.94 + 0.06 * Math.sin(f.t / 900);
  lay(ch, 'air', p * alive * (side === 'ringed' ? 1 : 0.85));
  const tube = bend(ch);
  if (p < 1 && tube) {
    // The gas on its way along the tube, a bright head before it.
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(size, size);
    ctx.setLineDash([p * tube.length, 2 * tube.length]);
    gas(ctx, stroker(ctx, tube.path), THICK, hue, 1, 0);
    ctx.restore();
    const [hx, hy] = tube.points[Math.round(p * (tube.points.length - 1))] ?? [0, 0];
    glow(ctx, '#ffffff', x + hx * size, y + hy * size, size * 0.16, 0.9 * (1 - p));
  }
  lay(ch, side, tube ? between(since, RUN_MS * 0.5, RUN_MS * 1.2) : p);
}

const wide = (text: string): number =>
  Array.from(text).reduce((sum, ch) => sum + (/\d/u.test(ch) ? 0.62 : 0.3), 0) / 2;
const middleOf = (s: Scene, h: number): Box => ({ x: s.x - 5 * h, y: s.y - h / 2, w: 10 * h, h });
const timeIn = (s: Scene, text: string): Box =>
  middleOf(s, Math.min(capOf(s), (s.a - 56 * s.u) / wide(text)));
/** Where its time stands. */
export const neonTime = (f: ShowFrame): Box => timeIn(sceneOf(f), f.text);

function numbers(ctx: CanvasRenderingContext2D, s: Scene): void {
  const { f } = s;
  if (f.text === '') return;
  const middle = (h: number): Box => middleOf(s, h);
  const [a, b] = mouth(s);
  const alone = (n: number) => Math.min((0.82 * b) / 0.45, (0.84 * a) / (n > 9 ? 0.72 : 0.44));
  const second = lastSecond(f);
  if (second !== null) {
    const h = alone(second);
    // They come a little large and settle: every second a beat.
    const box = middle(h * (1 + 0.09 * (1 - settle(f.since / 260))));
    const was = second === 10 ? '' : String(second + 1);
    const list = cells({ ...f, text: String(second), was }, box, second > 9 ? 0.12 : 0);
    if (second === 10 && f.since < DIM_MS)
      for (const c of cells({ ...f, text: f.was }, timeIn(s, f.was)))
        tubes(ctx, s, c, '', c.ch, 'lit', f.since);
    list.forEach((c, i) => {
      // The nine comes where the ten stood, not in the place of its nought.
      const old = second === 9 ? '' : i === 0 ? was : '';
      tubes(ctx, s, c, c.ch, old, 'ringed', f.since, h);
    });
    if (second === 9 && f.since < DIM_MS)
      for (const c of cells({ ...f, text: '10' }, middle(alone(10)), 0.12)) {
        const dim = 0.8 * (1 - f.since / DIM_MS) ** 2;
        const size = Math.round(c.h * 0.9);
        ctx.globalAlpha = dim;
        const [x, y] = [c.x + c.w / 2 - 0.28 * size, c.y + (c.h - size) / 2];
        hang(ctx, numeral(f, c.ch, size, 'ringed', s.hue), x, y, size, 1);
        ctx.globalAlpha = 1;
      }
    return;
  }
  if (f.past !== null) {
    // The one goes dark; what the time says then lights in the firework's middle.
    if (f.past < 420)
      tubes(
        ctx,
        s,
        cells({ ...f, text: '1' }, middle(alone(1)))[0] ?? middle(0),
        '',
        '1',
        'ringed',
        f.past * 0.3,
      );
    const since = f.past < 5000 ? f.past - 950 : f.since;
    if (since > 0)
      for (const c of cells(f, middle(Math.min(0.66 * s.reach, (0.59 * s.reach) / wide(f.text)))))
        tubes(
          ctx,
          s,
          c,
          c.ch,
          f.past < 5000 || !c.changed ? '' : c.was,
          'lit',
          f.past < 5000 || c.changed ? since : Infinity,
        );
    return;
  }
  for (const c of cells(f, timeIn(s, f.text)))
    tubes(ctx, s, c, c.ch, c.was, 'lit', c.changed ? f.since : Infinity);
}

/** A firework bent from tubes, in shares of its own radius: the parts, when each begins (ms), its colour, its thickness. */
const PARTS = ['scallops', 'rays', 'short', 'willow', 'stars', 'balls'] as const;
type Part = (typeof PARTS)[number];
const shapes = new Map<string, Path2D>();
/** `open`: its middle is wide, for the time to stand in. */
function shape(part: Part, open: boolean): Path2D {
  const name = `${part} ${String(open)}`;
  const made = shapes.get(name);
  if (made) return made;
  const p = new Path2D();
  const at = (a: number, far: number): Point => {
    const r = open ? mix(0.66, 1.02, (far - 0.45) / 0.57) : far;
    return [Math.cos(a) * r, Math.sin(a) * r];
  };
  const n = 16;
  for (let i = 0; i < n; i++) {
    const a = TOP + (i / n) * TURN;
    const half = a + TURN / n / 2;
    if (part === 'scallops') {
      p.moveTo(...at(a, 0.45));
      p.quadraticCurveTo(...at(half, open ? 0.6 : 0.55), ...at(a + TURN / n, 0.45));
    } else if (part === 'rays') {
      p.moveTo(...at(a, 0.53));
      p.lineTo(...at(a, i % 2 === 0 ? 0.92 : 0.8));
    } else if (part === 'short') {
      p.moveTo(...at(half, 0.58));
      p.lineTo(...at(half, 0.7));
    } else if (part === 'willow') {
      // Falling away to both sides like a palm's leaves.
      for (const way of [-1, 1]) {
        p.moveTo(...at(half, 0.7));
        p.quadraticCurveTo(...at(half, 0.84), ...at(half + way * 0.1, 0.83));
      }
    } else if (part === 'stars') {
      if (i % 2 === 1) continue;
      const [x, y] = at(a, 1.02);
      for (let k = 0; k <= 8; k++) {
        const r = k % 2 === 0 ? 0.052 : 0.018;
        const b = a + (k / 8) * TURN;
        const to: Point = [x + Math.cos(b) * r, y + Math.sin(b) * r];
        if (k === 0) p.moveTo(...to);
        else p.lineTo(...to);
      }
    } else if (i % 2 === 1) {
      const [x, y] = at(a, 0.86);
      p.moveTo(x + 0.026, y);
      p.arc(x, y, 0.026, 0, TURN);
    }
  }
  shapes.set(name, p);
  return p;
}
const WHEN: Record<Part, readonly [from: number, long: number, thick: number]> = {
  scallops: [260, 0.32, 0.027],
  rays: [420, 0.4, 0.03],
  short: [620, 0.13, 0.024],
  willow: [760, 0.22, 0.019],
  stars: [1080, 0.45, 0.018],
  balls: [1000, 0.18, 0.022],
};

/** A firework drawing itself, `r` large: the gas runs out along its tubes, then light goes on running through them. */
function firework(
  ctx: CanvasRenderingContext2D,
  s: Scene,
  x: number,
  y: number,
  r: number,
  past: number,
  turned: boolean,
) {
  if (past <= 200) return;
  const hues: Record<Part, string> = turned
    ? { scallops: GOLD, rays: SAPPHIRE, short: WHITE, willow: GOLD, stars: s.hue, balls: s.hue }
    : { scallops: SAPPHIRE, rays: s.hue, short: WHITE, willow: GOLD, stars: GOLD, balls: SAPPHIRE };
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(r, r);
  // The light that lingers in them, running out from the middle again and again.
  const run = (s.f.t % 2600) / 2600;
  const pulse = ctx.createRadialGradient(0, 0, 0, 0, 0, 1.2);
  for (const [at, a] of [
    [run - 0.22, 0],
    [run, 0.85],
    [run + 0.05, 0],
  ] as const)
    if (at > 0 && at < 1) pulse.addColorStop(at, `rgba(255, 252, 240, ${String(a)})`);
  for (const part of PARTS) {
    const [from, long, thick] = WHEN[part];
    const p = settle(between(past, from, from + 620));
    if (p <= 0) continue;
    const stroke = stroker(ctx, shape(part, !turned));
    if (p < 1) ctx.setLineDash([p * long, 3]);
    // Bright as it comes, then it burns on.
    const lit = 0.78 + 0.22 * Math.exp(-Math.max(0, past - from - 500) / 700);
    gas(ctx, stroke, thick, hues[part], lit, 1.2);
    ctx.setLineDash([]);
    if (p < 1) continue;
    ctx.globalCompositeOperation = 'lighter';
    stroke(thick * 0.7, pulse);
    ctx.globalCompositeOperation = 'source-over';
  }
  // A small one has a star for its heart.
  if (turned) star(ctx, 0, 0, 0.26 * settle((past - 200) / 500), s.hue, 0.9);
  ctx.restore();
}

/** Sparks thrown out at zero, slowing and falling, each a short streak: drawn in three strokes, one a colour. */
function sparks(ctx: CanvasRenderingContext2D, s: Scene, past: number): void {
  const p = between(past, 180, 2100);
  if (p <= 0 || p >= 1) return;
  const at = (i: number, q: number): Point => {
    const a = chance(i, 1) * TURN;
    const r = s.reach * (0.25 + (0.5 + 1.5 * chance(i, 2)) * (1 - (1 - q) ** 3));
    return [s.x + Math.cos(a) * r, s.y + Math.sin(a) * r * 0.9 + s.up * 0.5 * q * q];
  };
  const stroke = stroker(ctx);
  ctx.lineCap = 'round';
  ctx.globalCompositeOperation = 'lighter';
  for (const [n, hue] of [GOLD, s.hue, SAPPHIRE].entries()) {
    ctx.beginPath();
    for (let i = n; i < 150; i += 3) {
      const q = Math.min(1, p * (1 + 0.5 * chance(i, 3)));
      if (q >= 1) continue;
      ctx.moveTo(...at(i, Math.max(0, q - 0.035)));
      ctx.lineTo(...at(i, q));
    }
    const a = Math.min(1, p * 12) * (1 - p) ** 0.8;
    stroke(13 * s.u, clear(hue, 0.16 * a));
    stroke(5 * s.u, clear(hue, 0.8 * a));
    stroke(2 * s.u, clear('#ffffff', 0.9 * a));
  }
  ctx.globalCompositeOperation = 'source-over';
}

/** What stands above the floor, seen in the wet: upside down, broken into ripples, going out towards us. */
function puddle(ctx: CanvasRenderingContext2D, s: Scene, a: number): void {
  const { f, floor, u } = s;
  if (a <= 0) return;
  const deep = f.h - floor;
  const seen = Math.min(floor, deep * 3);
  const [w, h] = [Math.round(f.w / 2), Math.round(seen / 2)];
  if (w < 2 || h < 2) return;
  const m = bench('neon mirror', w, h);
  if (!m) return;
  m.drawImage(ctx.canvas, 0, floor - seen, f.w, seen, 0, 0, w, h);
  const many = 18;
  const strip = deep / many;
  for (let i = 0; i < many; i++) {
    const shift = Math.sin(f.t / 620 + i * 1.9) * (1 + i * 0.7) * u;
    ctx.globalAlpha = a * (1 - i / many) ** 1.3;
    ctx.setTransform(1, 0, 0, -1, shift, floor + (i + 1) * strip);
    ctx.drawImage(m.canvas, 0, h - ((i + 1) / many) * h, w, h / many, 0, 0, f.w, strip + 0.6);
  }
  ctx.globalAlpha = 1;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

/** Neon: a sign of glass tubes, a tunnel of light, a firework that draws itself. */
export const neon: DrawShow = (ctx, f) => {
  const s = sceneOf(f);
  const { u, past, hue } = { ...s, past: f.past };
  // The end drawn small once, unseen, while there is time: its brushes are then ready at zero.
  if (past === null && f.left !== null)
    picture('neon end', 480, 270, (c, w, h) => {
      neon(c, {
        ...f,
        w,
        h,
        numbers: { x: 40, y: 70, w: 400, h: 130 },
        text: '',
        message: true,
        left: -1500,
        past: 1500,
      });
    });
  const last = f.left === null ? 0 : 1 - between(f.left, 0, 60_000);
  const e = f.left === null ? 0 : (10_000 - Math.max(0, f.left)) / 1000;
  const beat = e > 0 && past === null ? Math.exp(-f.since / 380) : 0;
  const burst =
    past === null
      ? 0
      : smooth(between(past, 150, 700)) * (0.55 + 0.45 * Math.exp(-Math.max(0, past - 700) / 800));
  // The wall: the sign's own light in the middle, sapphire at the sides.
  ctx.globalAlpha = unit(0.62 + 0.2 * last + 0.18 * beat + 0.2 * burst);
  ctx.drawImage(wall(s, hue, false), 0, 0, f.w, f.h);
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = unit(0.6 + 0.08 * Math.sin(f.t / 1700) + 0.2 * last);
  ctx.drawImage(wall(s, SAPPHIRE, true), 0, 0, f.w, f.h);
  ctx.globalAlpha = 1;
  glow(ctx, hue, s.x, s.y, (620 + 160 * last) * u, 0.16 + 0.08 * beat + 0.34 * burst);
  ctx.globalCompositeOperation = 'source-over';
  const hangs = 1 - unit(e / 0.3);
  if (hangs > 0) sign(ctx, s, last, hangs);
  if (e > 0) tunnel(ctx, s, e, past);
  if (past !== null) {
    const r = s.reach;
    // The middle is dark and calm: the time, or a message, stands in it.
    const g = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, r * 0.84);
    g.addColorStop(0, `rgba(5, 7, 16, ${String(0.82 * burst)})`);
    g.addColorStop(0.6, `rgba(5, 7, 16, ${String(0.66 * burst)})`);
    g.addColorStop(1, 'rgba(5, 7, 16, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(s.x - r, s.y - r, 2 * r, 2 * r);
    // Small ones in the room beside it, or above, one after another; clear of a message.
    const [w, h] = [s.across / s.up, s.up / s.across];
    if (Math.max(w, h) > 1.45)
      for (const [out, over, size, late] of [
        [-0.77, 0.36, 0.4, 460],
        [0.77, -0.34, 0.4, 720],
        [-0.72, -0.56, 0.24, 980],
        [0.74, 0.52, 0.24, 1200],
      ] as const) {
        // On a tall picture only above: the floor is below.
        if (h > w && out > 0) continue;
        const [x, y] = h > w ? [over, out] : [out, f.message ? (over < 0 ? -0.66 : 0.5) : over];
        const small = r * (h > w ? size * 0.8 : f.message ? 0.24 : size);
        firework(ctx, s, s.x + x * s.across, s.y + y * s.up, small, past - late, true);
      }
    sparks(ctx, s, past);
    firework(ctx, s, s.x, s.y, r, past, false);
    if (f.message) quiet(ctx, f, smooth(unit(past / 450)));
  }
  numbers(ctx, s);
  // The tunnel comes past the floor, towards us: nothing is seen in it then.
  puddle(ctx, s, 0.85 * (past === null ? hangs : between(past, 700, 1300)));
};
