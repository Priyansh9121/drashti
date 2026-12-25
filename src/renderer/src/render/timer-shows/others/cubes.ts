import { type Box, type DrawShow, END_MS, type ShowFrame } from '../frame';
import {
  between,
  type Cell,
  chance,
  clear,
  fromUnderLabel,
  glow,
  greatBox,
  LABEL_FOOT,
  labelled,
  land,
  lastSecond,
  picture,
  type Metal,
  metalFill,
  metalFor,
  mix,
  rays,
  RICH_GOLD,
  settle,
  sheen,
  bench,
  smooth,
  sparkle,
  unit,
} from '../kit';

/*
 * Glass cubes (alpha.31): each character on a heavy block of sapphire glass with polished gold edges, in true
 * perspective: the corners are worked out in space and every face is laid on in thin strips. A change tumbles its block
 * a quarter turn towards the hall. One great cube counts the last ten seconds; at zero it breaks into its shards, and
 * they come together again as the facets of a jewel.
 */

/** A point or a way in space: right, down, towards the hall. */
type V = readonly [x: number, y: number, z: number];
const add = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dot = (a: V, b: V): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const times = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];
const blend = (a: V, b: V, p: number): V => [mix(a[0], b[0], p), mix(a[1], b[1], p), mix(a[2], b[2], p)];
const one = (a: V): V => {
  const d = Math.hypot(...a) || 1;
  return [a[0] / d, a[1] / d, a[2] / d];
};
const across = (a: V, b: V): V => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
/** Tipped towards the hall by `tip` from lying on its back, then turned by `yaw`. */
const turned = ([x, y, z]: V, yaw: number, tip: number): V => {
  const [u, v] = [y * Math.cos(tip) - z * Math.sin(tip), y * Math.sin(tip) + z * Math.cos(tip)];
  return [x * Math.cos(yaw) + v * Math.sin(yaw), u, v * Math.cos(yaw) - x * Math.sin(yaw)];
};
/** The light: from the upper left, before them. */
const LIGHT = one([-0.5, -0.75, 0.55]);

const SAPPHIRE: Metal = ['#cfe1ff', '#3d7bf2', '#9cc2ff', '#1a45b4', '#081741'];

/** Where the hall sees it from: a little above, `far` away; `x`, `y` on the canvas is the middle of what is looked at. */
interface Eye {
  x: number;
  y: number;
  far: number;
}
const DOWN = 0.17;
const [LOW, OVER] = [Math.sin(DOWN), Math.cos(DOWN)];
type Seen = readonly [x: number, y: number, near: number, size: number];
const see = (eye: Eye, [x, y, z]: V): Seen => {
  const near = z * OVER - y * LOW;
  const size = eye.far / Math.max(eye.far * 0.12, eye.far - near);
  return [eye.x + x * size, eye.y + (y * OVER + z * LOW) * size, near, size];
};
const faces = (eye: Eye, at: V, out: V): boolean =>
  dot(out, add([0, -eye.far * LOW, eye.far * OVER], at, -1)) > 0;

const trace = (ctx: CanvasRenderingContext2D, line: readonly Seen[]): void => {
  ctx.beginPath();
  for (const [x, y] of line) ctx.lineTo(x, y);
  ctx.closePath();
};

type Side = readonly [out: V, right: V, down: V];
/** The six faces: the way out, right on it, down on it. */
const FACES: readonly [Side, ...Side[]] = [
  [
    [0, 0, 1],
    [1, 0, 0],
    [0, 1, 0],
  ],
  [
    [0, 1, 0],
    [1, 0, 0],
    [0, 0, -1],
  ],
  [
    [-1, 0, 0],
    [0, 0, 1],
    [0, 1, 0],
  ],
  [
    [0, -1, 0],
    [1, 0, 0],
    [0, 0, 1],
  ],
  [
    [1, 0, 0],
    [0, 0, -1],
    [0, 1, 0],
  ],
  [
    [0, 0, -1],
    [-1, 0, 0],
    [0, 1, 0],
  ],
];
const [FRONT, UNDER, LEFT] = [0, 1, 2];
const SIGNS = [-1, 1] as const;
const CORNERS: readonly V[] = SIGNS.flatMap((x) => SIGNS.flatMap((y) => SIGNS.map((z): V => [x, y, z])));

/** One block as it stands. */
interface Block {
  at: V;
  /** Half its width, its height and its depth. */
  half: V;
  yaw: number;
  tip: number;
  /** What stands on its faces, by the face's number. */
  says: Partial<Record<number, string>>;
  /** How tall its characters' pictures are made (px): the same while it grows or shrinks, so they are made once. */
  sharp: number;
  /** Moves the light on it. */
  n: number;
  /** How far it has come to breaking, 0 to 1: gold runs through its glass, and light behind that. */
  breaks?: number;
}

/** A face's picture laid on it: `a` its upper left corner, right and down its sides. */
function lay(
  ctx: CanvasRenderingContext2D,
  eye: Eye,
  picture: HTMLCanvasElement,
  a: V,
  right: V,
  down: V,
): void {
  const { width, height } = picture;
  const deep = (v: V) => Math.abs(v[2] * OVER - v[1] * LOW);
  // Strips along the side that runs away from the hall: in each the size hardly changes.
  const rows = deep(down) >= deep(right);
  const [along, thin] = rows ? [right, down] : [down, right];
  const full = rows ? height : width;
  const n = Math.max(3, Math.ceil((26 * deep(thin)) / Math.hypot(...thin)));
  for (let i = 0; i < n; i++) {
    const [p, q] = [i / n, (i + 1) / n];
    const mid = add(a, thin, (p + q) / 2);
    const [s, e] = [see(eye, mid), see(eye, add(mid, along))];
    const [u, v] = [see(eye, add(add(a, along, 0.5), thin, p)), see(eye, add(add(a, along, 0.5), thin, q))];
    const [lx, ly] = [e[0] - s[0], e[1] - s[1]];
    const [tx, ty] = [v[0] - u[0], v[1] - u[1]];
    const [x, y] = [(u[0] + v[0] - lx - tx) / 2, (u[1] + v[1] - ly - ty) / 2];
    const from = p * full;
    const wide = full / n;
    // Each a little over the next, so no seam shows.
    const more = i < n - 1 ? Math.min(1, full - from - wide) : 0;
    if (rows) {
      ctx.setTransform(lx / width, ly / width, tx / wide, ty / wide, x, y);
      ctx.drawImage(picture, 0, from, width, wide + more, 0, 0, width, wide + more);
    } else {
      ctx.setTransform(tx / wide, ty / wide, lx / height, ly / height, x, y);
      ctx.drawImage(picture, from, 0, wide + more, height, 0, 0, wide + more, height);
    }
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

/** The glass of a face: deep blue, light gathered at the corner across from the light, a fine gold line let in. */
const glassFace = (metal: Metal): HTMLCanvasElement =>
  picture(`glass ${metal[1]}`, 420, 480, (ctx) => {
    const [w, h] = [420, 480];
    const base = ctx.createLinearGradient(0, 0, w, h);
    ['#1b479f', '#0d2768', '#07153f', '#0a1f5c', '#164099'].forEach((c, i) => {
      base.addColorStop(i / 4, c);
    });
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    for (const [x, y, r, c, a] of [
      [w * 0.86, h * 0.88, h * 0.6, '#5f9bff', 0.75],
      [w * 0.14, h * 0.1, h * 0.42, '#7fb0ff', 0.45],
      [w * 0.5, h * 0.5, h * 0.5, '#040b26', 0.55],
    ] as const) {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, clear(c, a));
      g.addColorStop(1, clear(c, 0));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
    // The room in it: broad slanting lights.
    for (const [x, wide, a] of [
      [0.02, 0.16, 0.13],
      [0.24, 0.05, 0.1],
      [0.72, 0.22, 0.06],
    ] as const) {
      ctx.fillStyle = `rgba(205, 225, 255, ${String(a)})`;
      ctx.beginPath();
      ctx.moveTo(w * (x + 0.3), 0);
      ctx.lineTo(w * (x + wide + 0.3), 0);
      ctx.lineTo(w * (x + wide - 0.3), h);
      ctx.lineTo(w * (x - 0.3), h);
      ctx.fill();
    }
    ctx.lineWidth = 3;
    for (const [off, v] of [
      [1.6, 0.05],
      [0, 0.62],
    ] as const) {
      ctx.strokeStyle = sheen(metal, v);
      ctx.strokeRect(w * 0.06 + off, h * 0.052 + off, w * 0.88, h * 0.896);
    }
  });

/** The size of the font on a face 1 high, and how tall most fonts' digits are there, or a little more. */
const [WRITTEN, TALL] = [1.17, 0.84];
/**
 * How far below the middle of a face its digits have their foot, how tall they are, and how much of that they have: as
 * most fonts' stand, or, where they are taller (Libre Baskerville, Oswald), in the middle and as tall as most, whole
 * within the glass's gold line.
 */
function digitsOn(ctx: CanvasRenderingContext2D, font: string): { foot: number; fit: number; tall: number } {
  ctx.font = `800 100px ${font}`;
  const tall = (ctx.measureText('0123456789').actualBoundingBoxAscent / 100) * WRITTEN;
  return tall < TALL + 0.02
    ? { foot: 0.357 * WRITTEN, fit: 1, tall }
    : { foot: tall / 2, fit: TALL / tall, tall };
}
/** A character in raised gold, on nothing: `wide` by `tall` pixels of a face. */
function goldOn(f: ShowFrame, metal: Metal, ch: string, wide: number, tall: number): HTMLCanvasElement {
  const [w, h] = [Math.round(wide), Math.round(tall)];
  const font = `800 ${String(Math.round(h * WRITTEN))}px ${f.font}`;
  // Drawn again once its font has come.
  const name = `gold ${ch} ${String(w)} ${String(h)} ${metal[1]} ${font} ${String(document.fonts.check(font, ch))}`;
  return picture(name, w, h, (ctx) => {
    const { foot, fit } = /[\d:]/u.test(ch) ? digitsOn(ctx, f.font) : { foot: 0.36, fit: 1 };
    ctx.font = font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    const size = Math.min(fit, (w * 0.9) / Math.max(1, ctx.measureText(ch).width));
    const high = Math.min(fit, Math.max(size, 0.72));
    const put = (off: number) => {
      ctx.save();
      ctx.translate(w / 2 + off, h / 2 + off + h * foot * high);
      ctx.scale(size, high);
      ctx.fillText(ch, 0, 0);
      ctx.restore();
    };
    // Its shadow on the glass, its thickness, its lit edge, its face.
    ctx.shadowColor = 'rgba(0, 3, 16, 0.85)';
    ctx.shadowBlur = h * 0.05;
    ctx.shadowOffsetX = ctx.shadowOffsetY = h * 0.02;
    ctx.fillStyle = sheen(metal, 0.05);
    put(h * 0.016);
    ctx.shadowColor = 'transparent';
    const deep = Math.max(3, Math.round(h * 0.02));
    for (let i = deep; i > 0; i--) {
      ctx.fillStyle = sheen(metal, mix(0.34, 0.1, i / deep));
      put(i);
    }
    ctx.fillStyle = sheen(metal, 1);
    put(-h * 0.0055);
    const over = document.createElement('canvas').getContext('2d');
    if (!over) return;
    over.canvas.width = w;
    over.canvas.height = h;
    over.font = font;
    over.textAlign = 'center';
    over.save();
    over.translate(w / 2, h / 2 + h * foot * high);
    over.scale(size, high);
    // Its foot stays gold; a colon's dots each stand alone, so no dot is all foot.
    over.fillStyle = metalFill(over, metal, -h * 0.85, h * (ch === ':' ? 1.5 : 1.04));
    over.fillText(ch, 0, 0);
    // Its edge is cut on a slant: light above and left, dark below and right.
    over.globalCompositeOperation = 'source-atop';
    over.lineJoin = 'round';
    over.lineWidth = h * 0.036;
    const cut = over.createLinearGradient(-w * 0.3, -h * 0.78, w * 0.3, 0);
    [0.98, 0.8, 0.5, 0.26, 0.12].forEach((v, i) => {
      cut.addColorStop(i / 4, sheen(metal, v));
    });
    over.strokeStyle = cut;
    over.strokeText(ch, 0, 0);
    over.restore();
    ctx.drawImage(over.canvas, 0, 0);
  });
}

type Flat = readonly [x: number, y: number];
/** The pieces each face breaks into, from -1 to 1 across and down it: every place goes to the seed nearest to it. */
const SHARDS = [FRONT, 3, LEFT, 4, UNDER, 5].flatMap((face, nth) => {
  const many = nth < 3 ? 10 : 9;
  const seeds = Array.from({ length: many }, (_, i): Flat => {
    const a = i * 2.4 + face;
    const r = Math.sqrt((i + 0.5) / many) * 1.05;
    return [
      r * Math.cos(a) + 0.24 * (chance(i, face) - 0.5),
      r * Math.sin(a) + 0.24 * (chance(i, face + 9) - 0.5),
    ];
  });
  return seeds.map((seed) => {
    let line: Flat[] = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ];
    for (const other of seeds) {
      if (other === seed) continue;
      const [nx, ny] = [other[0] - seed[0], other[1] - seed[1]];
      const half = (other[0] ** 2 + other[1] ** 2 - seed[0] ** 2 - seed[1] ** 2) / 2;
      const beyond = ([x, y]: Flat) => x * nx + y * ny - half;
      line = line.flatMap((p, i): Flat[] => {
        const q = line[(i + 1) % line.length] ?? p;
        const [a, b] = [beyond(p), beyond(q)];
        const cut: Flat = [mix(p[0], q[0], a / (a - b)), mix(p[1], q[1], a / (a - b))];
        return a <= 0 ? (b > 0 ? [p, cut] : [p]) : b <= 0 ? [cut] : [];
      });
    }
    return { face, line };
  });
});

/** A brilliant's 57 facets, its table towards us: the table, then what lies round it, then its point behind. */
const FACETS: readonly (readonly V[])[] = (() => {
  const on = (eighths: number, r: number, z: number): V => {
    const a = (eighths * Math.PI) / 4 + Math.PI / 8;
    return [r * Math.cos(a), r * Math.sin(a), z];
  };
  const round = Array.from({ length: 8 }, (_, i) => i);
  const T = (i: number) => on(i, 0.66, 0.32);
  const S = (i: number) => on(i + 0.5, 0.82, 0.19);
  const G = (i: number) => on(i, 1, 0.03);
  const L = (i: number) => on(i, 1, -0.03);
  const P = (i: number) => on(i + 0.5, 0.42, -0.52);
  const point: V = [0, 0, -0.86];
  return [
    round.map(T),
    ...round.map((i) => [T(i), S(i), G(i), S(i - 1)]),
    ...round.map((i) => [T(i), T(i + 1), S(i)]),
    ...round.flatMap((i) => [
      [S(i), G(i + 0.5), G(i)],
      [S(i), G(i + 1), G(i + 0.5)],
    ]),
    ...round.map((i) => [L(i), P(i), point, P(i - 1)]),
    ...round.flatMap((i) => [
      [P(i), L(i), L(i + 0.5)],
      [P(i), L(i + 0.5), L(i + 1)],
    ]),
  ];
})();
/** As many points all round a shape, its corners among them, so one can become another. */
const EDGE = 24;
const around = (line: readonly V[]): V[] =>
  Array.from({ length: EDGE }, (_, k) => {
    const at = (k * line.length) / EDGE;
    const i = Math.floor(at + 1e-6);
    const p = line[i] ?? [0, 0, 0];
    // A corner falls on a point only where the points share out evenly: elsewhere the nearest one is moved to it.
    const near = Math.round((i * EDGE) / line.length) === k ? 0 : at - i;
    return blend(p, line[(i + 1) % line.length] ?? p, near);
  });
const middleOf = (line: readonly V[]): V =>
  line.reduce<V>((sum, p) => add(sum, p, 1 / line.length), [0, 0, 0]);
/** Turned by `a` about the way `k`. */
const spun = (v: V, k: V, a: number): V => {
  const c = Math.cos(a);
  return add(add(times(v, c), across(k, v), Math.sin(a)), k, dot(k, v) * (1 - c));
};

/** The jewel as it stands: its middle, half its width, how it is turned. */
interface Gem {
  at: V;
  r: number;
  yaw: number;
  tip: number;
}
/** Zero: the great cube's shards fly out slowly past the hall, turning in the light, and close up as a jewel. */
function shatter(
  ctx: CanvasRenderingContext2D,
  metal: Metal,
  eye: Eye,
  side: number,
  past: number,
  yaw: number,
  gem: Gem,
  message: boolean,
): void {
  const s = past / 1000;
  const out = (1 - Math.exp(-s / 0.62) + 0.12 * s) * (message ? 1.6 : 1);
  const shape = smooth(between(past, 900, 2000));
  const pieces = SHARDS.map((shard, k) => {
    const [o, right, down] = FACES[shard.face] ?? FACES[0];
    const line = around(
      shard.line.map(([u, v]) =>
        add([0, 0, -side / 2], turned(times(add(add(o, right, u), down, v), side / 2), yaw, 0)),
      ),
    );
    const facet = around(
      (FACETS[k] ?? []).map((v) => add(gem.at, turned(times(v, gem.r), gem.yaw, gem.tip))),
    );
    const [home, goal] = [middleOf(line), middleOf(facet)];
    const late = 300 * chance(k, 41);
    const back = smooth(between(past, 1350 + late, 2300 + late));
    const stray: V = [1.3 * (chance(k, 42) - 0.5), chance(k, 43) - 0.62, 0.9 * chance(k, 44)];
    const go = one(add(one(add(home, [0, 0, side / 2])), stray));
    const at = blend(add(home, go, side * mix(0.4, 1.7, chance(k, 45)) * out), goal, back);
    const about = one([chance(k, 46) - 0.5, chance(k, 47) - 0.5, chance(k, 48) - 0.5]);
    const spin = mix(1.6, 4.5, chance(k, 49)) * out * (1 - back);
    const local = line.map((p, i) =>
      spun(blend(add(p, home, -1), add(facet[i] ?? goal, goal, -1), shape), about, spin),
    );
    const [a, b, c] = [local[0] ?? home, local[8] ?? home, local[16] ?? home];
    const face = one(across(add(b, a, -1), add(c, a, -1)));
    // In the jewel a facet looks away from its middle.
    const inward = dot(face, add(goal, gem.at, -1)) < 0 && shape > 0.5;
    return { k, at, local, face: inward ? times(face, -1) : face, near: see(eye, at)[2], set: back };
  });
  pieces.sort((a, b) => a.near - b.near);
  ctx.lineJoin = 'round';
  for (const { k, at, local, face, set } of pieces) {
    const looks = faces(eye, at, face);
    const up = looks ? face : times(face, -1);
    const line = local.map((p) => see(eye, add(at, p)));
    const [p, q] = [line[0], line[EDGE / 2]];
    if (!p || !q) continue;
    const lit = Math.max(0, dot(up, LIGHT));
    // It is thick: its gold edge seen a little from the side.
    if (set < 1)
      for (const deep of [1, 0.5]) {
        trace(
          ctx,
          local.map((v) => see(eye, add(add(at, v), up, -side * 0.02 * deep * (1 - set)))),
        );
        ctx.strokeStyle = sheen(metal, mix(0.3, 0.14, deep));
        ctx.lineWidth = side * 0.013 * p[3];
        ctx.stroke();
      }
    // A cut stone throws the light about: each facet its own, and it changes as it turns.
    const fire = (looks ? 0.4 : 0.3) + 0.34 * Math.sin(dot(up, [5, 7, 2]) * 2.6 + k * 1.9) + 0.25 * lit ** 6;
    const v = mix(0.18 + 0.34 * lit + 0.14 * lit ** 10, fire, set);
    // The table is clear: what is behind it is seen, darkened, so the time on it stays easy to read.
    const table = k === 0 ? set : 0;
    const glass = ctx.createLinearGradient(p[0], p[1], q[0], q[1]);
    for (const [at, more] of [
      [0, 0.16],
      [0.34, 0],
      [0.42, 0.24],
      [0.5, 0.18],
      [0.53, 0.02],
      [1, -0.14],
    ] as const)
      glass.addColorStop(at, sheen(SAPPHIRE, mix(v + more, 0.12, smooth(unit(table * 1.6)))));
    trace(ctx, line);
    ctx.globalAlpha = mix(mix(message ? 0.5 : 0.82, 1, set), 0.72, table);
    ctx.fillStyle = glass;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = sheen(metal, 0.32 + 0.45 * lit + 0.3 * lit ** 8);
    ctx.lineWidth = side * mix(0.011, 0.005, set) * p[3];
    ctx.stroke();
  }
}

/** Flecks of gold and glass thrown from the floor or from the middle: each turns, and flashes as it does. */
function flecks(
  ctx: CanvasRenderingContext2D,
  metal: Metal,
  many: number,
  s: number,
  salt: number,
  start: (k: number) => Flat,
  throwing: Flat,
  fall: number,
  size: number,
): void {
  for (let k = 0; k < many; k++) {
    const n = salt * 200 + k;
    const a = Math.PI * 2 * chance(n, 60);
    const drag = 1 - Math.exp(-s * 2.2);
    const [x0, y0] = start(k);
    const far = mix(0.25, 1, chance(n, 61));
    const x = x0 + (Math.cos(a) * throwing[0] * far * drag) / 2.2;
    const y = y0 + ((Math.sin(a) - 0.45) * throwing[1] * far * drag) / 2.2 + fall * s * s;
    const r = size * mix(0.4, 1.4, chance(n, 62) ** 2);
    const turn = s * mix(3, 9, chance(n, 63)) + n;
    ctx.fillStyle = sheen(k % 3 === 0 ? SAPPHIRE : metal, 0.5 + 0.5 * Math.sin(turn * 1.4));
    ctx.beginPath();
    for (let i = 0; i < 3; i++) {
      const b = turn + i * 2.1;
      ctx.lineTo(x + r * Math.cos(b), y + r * Math.sin(b) * Math.cos(turn * 0.8));
    }
    ctx.fill();
  }
}

/** One block: glass, what is seen through it, its characters, the light over it, its gold edges. */
function block(ctx: CanvasRenderingContext2D, f: ShowFrame, metal: Metal, eye: Eye, b: Block): void {
  const { half } = b;
  const bevel = Math.min(...half) * BEVEL;
  const way = (v: V) => turned(v, b.yaw, b.tip);
  const place = (v: V) => add(b.at, way(v));
  /** The corner `c` where the face across axis `k` ends. */
  const end = (c: V, k: number): V =>
    [0, 1, 2].map((i) => (c[i] ?? 0) * ((half[i] ?? 0) - (i === k ? 0 : bevel))) as unknown as V;
  const seen = CORNERS.map((c) => [0, 1, 2].map((k) => see(eye, place(end(c, k)))));
  const at = (c: number, k: number): Seen => seen[c]?.[k] ?? [0, 0, 0, 1];

  const sides = FACES.map(([out, right, down], n) => {
    const reach = (v: V) => Math.abs(dot(v, half)) - bevel;
    const [r, d] = [reach(right), reach(down)];
    const start = add(add([out[0] * half[0], out[1] * half[1], out[2] * half[2]], right, -r), down, -d);
    const o = way(out);
    return {
      n,
      out: o,
      start: place(start),
      right: way([right[0] * 2 * r, right[1] * 2 * r, right[2] * 2 * r]),
      down: way([down[0] * 2 * d, down[1] * 2 * d, down[2] * 2 * d]),
      front: faces(eye, place([out[0] * half[0], out[1] * half[1], out[2] * half[2]]), o),
    };
  });
  const shown = sides.filter((s) => s.front);
  const outline = (s: (typeof sides)[number]) =>
    [s.start, add(s.start, s.right), add(add(s.start, s.right), s.down), add(s.start, s.down)].map((v) =>
      see(eye, v),
    );

  const glass = glassFace(metal);
  for (const s of shown) lay(ctx, eye, glass, s.start, s.right, s.down);
  // Through the glass: its far edges, and light in its middle.
  const middle = see(eye, b.at);
  const tall = half[1] * 2;
  const breaks = b.breaks ?? 0;
  glow(ctx, '#2f6df0', middle[0], middle[1], tall * 0.62, 0.42);
  if (breaks > 0) glow(ctx, metal[3], middle[0], middle[1], tall * 0.66, 0.6 * breaks);
  ctx.strokeStyle = 'rgba(150, 190, 255, 0.3)';
  ctx.lineWidth = Math.max(1, tall * 0.006);
  for (const s of sides)
    if (!s.front) {
      trace(ctx, outline(s));
      ctx.stroke();
    }
  if (breaks > 0)
    for (const s of shown)
      SHARDS.forEach((shard, i) => {
        if (shard.face !== s.n || chance(i, 40) > breaks) return;
        const on = ([u, v]: Flat) => add(add(s.start, s.right, (u + 1) / 2), s.down, (v + 1) / 2);
        trace(
          ctx,
          shard.line.map((p) => see(eye, on(p))),
        );
        for (const [wide, a, v] of [
          [0.016, 0.28, 0.6],
          [0.005, 0.95, 0.9],
        ] as const) {
          ctx.globalAlpha = a;
          ctx.strokeStyle = sheen(metal, v);
          ctx.lineWidth = tall * wide;
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      });
  for (const s of shown) {
    const ch = b.says[s.n];
    if (ch === undefined) continue;
    const high = Math.max(24, Math.min(680, Math.round(b.sharp)));
    lay(ctx, eye, goldOn(f, metal, ch, (high * half[0]) / half[1], high), s.start, s.right, s.down);
  }
  for (const s of shown) {
    const lit = dot(s.out, LIGHT);
    const line = outline(s);
    trace(ctx, line);
    ctx.fillStyle =
      lit > 0.5
        ? `rgba(190, 215, 255, ${String((lit - 0.5) * 0.35)})`
        : `rgba(1, 4, 18, ${String(unit(0.5 - lit) * 0.72)})`;
    ctx.fill();
    // A gloss that slides over it as it turns.
    const [p, q] = [line[0] ?? middle, line[2] ?? middle];
    const gloss = ctx.createLinearGradient(p[0], p[1], q[0], q[1]);
    const run = ((((f.t * 0.00009 + b.n * 0.17 + b.yaw * 0.9 + b.tip * 0.6) % 1.8) + 1.8) % 1.8) - 0.4;
    for (const [off, a] of [
      [-0.16, 0],
      [-0.05, 0.2],
      [0.02, 0.24],
      [0.05, 0],
      [0.09, 0.1],
      [0.14, 0],
    ] as const)
      gloss.addColorStop(
        unit(run + off),
        `rgba(225, 238, 255, ${String(run + off <= 0 || run + off >= 1 ? 0 : a)})`,
      );
    ctx.fillStyle = gloss;
    ctx.fill();
  }

  // The gold: every edge a slanted band of it, every corner a small face, each as bright as it is turned.
  const gold = (out: V): number => {
    const e = Math.max(0, dot(out, LIGHT));
    return 0.17 + 0.46 * e + 0.42 * e ** 6 + 0.12 * Math.max(0, out[1]);
  };
  const glint = ((f.t * 0.00022 + b.n * 0.31) % 2.4) - 0.3;
  CORNERS.forEach((c, i) => {
    for (const k of [0, 1, 2]) {
      const other = i + 4 / 2 ** k;
      if (c[k] !== -1) continue;
      const [p, q] = [0, 1, 2].filter((axis) => axis !== k) as [number, number];
      const out = one([0, 1, 2].map((axis) => (axis === k ? 0 : (c[axis] ?? 0))) as unknown as V);
      const o = way(out);
      if (!faces(eye, place([out[0] * half[0], out[1] * half[1], out[2] * half[2]]), o)) continue;
      const [a, z] = [at(i, p), at(other, p)];
      trace(ctx, [a, at(i, q), at(other, q), z]);
      const v = gold(o);
      const shine = ctx.createLinearGradient(a[0], a[1], z[0], z[1]);
      shine.addColorStop(0, sheen(metal, v * 0.9));
      shine.addColorStop(unit(glint - 0.13), sheen(metal, v));
      shine.addColorStop(unit(glint), sheen(metal, v + 0.34));
      shine.addColorStop(unit(glint + 0.1), sheen(metal, v));
      shine.addColorStop(1, sheen(metal, v * 0.8));
      ctx.fillStyle = ctx.strokeStyle = shine;
      ctx.lineWidth = 0.7;
      ctx.fill();
      ctx.stroke();
    }
    const o = way(one(c));
    if (!faces(eye, place([c[0] * half[0], c[1] * half[1], c[2] * half[2]]), o)) return;
    trace(ctx, [at(i, 0), at(i, 1), at(i, 2)]);
    ctx.fillStyle = sheen(metal, gold(o) + 0.14);
    ctx.fill();
  });
}

/** Where on the canvas its two upper corners before us are, and the lower right one. */
const cornersOf = (eye: Eye, b: Block): Flat[] =>
  (
    [
      [-1, -1, 1],
      [1, -1, 1],
      [1, 1, 1],
    ] as const
  ).map((c) => {
    const [x, y] = see(
      eye,
      add(b.at, turned([c[0] * b.half[0], c[1] * b.half[1], c[2] * b.half[2]], b.yaw, b.tip)),
    );
    return [x, y];
  });

/** A character's place in the row. */
interface Stand {
  ch: string;
  x: number;
  wide: number;
  tall: number;
}
const wideOf = (ch: string): number =>
  /\d/u.test(ch) ? 0.86 : ch === ':' ? 0.36 : ch.trim() === '' ? 0.12 : 0.6;
const GAP = 0.075;
function rowOf(text: string, box: Box): Stand[] {
  const chars = Array.from(text);
  const all = chars.reduce((sum, ch) => sum + wideOf(ch), 0) + GAP * (chars.length - 1);
  const tall = Math.min(box.h * 0.93, box.w / all / 1.03);
  let x = (-all * tall) / 2;
  return chars.map((ch) => {
    const wide = wideOf(ch) * tall;
    x += wide + GAP * tall;
    return { ch, x: x - GAP * tall - wide / 2, wide, tall };
  });
}

/** The floor a row of cubes so `tall` stands on. */
const under = ({ numbers: n }: ShowFrame, tall: number): number => n.y + n.h / 2 + tall * 0.53;
/** What of a face its bevels leave, of the smaller half of its cube. */
const BEVEL = 0.13;
/** Where its time stands: the row's near faces lie in the picture itself, as large as they are. */
export function cubesTime(f: ShowFrame): Cell[] {
  return rowOf(f.text, f.numbers).map(({ ch, x, wide, tall }) => {
    const h = ((tall - BEVEL * Math.min(wide, tall)) * WRITTEN) / 1.12;
    const y = Math.min(under(f, tall), f.h * 0.9) - (tall / 2) * OVER;
    return { ch, was: '', changed: false, x: f.w / 2 + x - wide / 2, y: y - h / 2, w: wide, h };
  });
}

const QUARTER = Math.PI / 2;
/** How far a block's middle is over the floor as it rolls: it comes nearer too, so it seems to lift half as much. */
const over = (half: V, tip: number): number =>
  half[1] + 0.45 * (half[1] * (Math.abs(Math.cos(tip)) - 1) + half[2] * Math.abs(Math.sin(tip)));

/**
 * How large the great cube is under a label, of the `size` it has: as large, or, where the number on its front would come
 * over the label's foot as it rolls, as much smaller as keeps it there. `placed` is the cube of a size, on the floor.
 */
function clearOf(
  ctx: CanvasRenderingContext2D,
  f: ShowFrame,
  eye: Eye,
  size: number,
  placed: (size: number) => Pick<Block, 'at' | 'half' | 'yaw' | 'tip'>,
): number {
  if (!labelled(f)) return size;
  const digits = digitsOn(ctx, f.font);
  const up = (digits.tall - digits.foot) * digits.fit;
  const foot = f.h * LABEL_FOOT;
  const top = (of: number): number => {
    const { at, half, yaw, tip } = placed(of);
    return Math.min(
      ...[-0.3, 0, 0.3].map((x) => see(eye, add(at, turned([x * of, -up * of, half[2]], yaw, tip)))[1]),
    );
  };
  const floor = top(0);
  let own = size;
  // Nearly in proportion: what is nearer is a little larger.
  for (let i = 0; i < 3; i++) {
    const high = top(own);
    if (high < foot) own *= (floor - foot) / (floor - high);
  }
  return own;
}

/**
 * How far a time that counts on below zero has come out of the jewel, 0 to 1: small in it while the end plays, and after
 * that back in its usual row, to be read from the back.
 */
function backOf({ text, since, left, past }: ShowFrame): number {
  if (past === null || past < END_MS || !/[1-9]/u.test(text)) return 0;
  return Number.isFinite(since) ? smooth(between(-(left ?? 0) - END_MS, 0, 900)) : 1;
}

export const cubes: DrawShow = (ctx, f) => {
  const { w, h, t, since } = f;
  const metal = metalFor(f, RICH_GOLD);
  const second = lastSecond(f);
  const late = f.left === null ? 0 : between(60_000 - f.left, 0, 50_000);
  const past = f.past ?? 0;
  const box = greatBox(f);
  const n = f.numbers;
  const side = Math.min(box.h * 0.9, box.w * 0.8);
  // How much of the last ten seconds' one great cube there is: it comes together from the row.
  const come = second === null ? 0 : second === 10 ? smooth(unit(since / 340)) : 1;
  const now = rowOf(f.text, n);
  const before = rowOf(f.was === '' ? f.text : f.was, n);
  const p = Number.isFinite(since) ? settle(since / 420) : 1;
  const back = backOf(f);
  // How much of the row is one with the great cube, or with the jewel.
  const shut = f.past === null ? come : 1 - back;
  // A row of one cube fewer stands taller: it grows to that as they roll.
  const [one, was] = [now[0]?.tall ?? side, before[0]?.tall];
  const row = second === null && (f.past === null || back > 0) ? mix(was ?? one, one, p) : one;
  const tall = mix(row, side, second === null && f.past === null ? 0 : come);
  const floor = Math.min(mix(under(f, tall), box.y + box.h, shut), h * 0.9);
  const eye: Eye = { x: w / 2, y: floor - (tall / 2) * OVER, far: tall * 5 };

  // The air: deep blue, rays turning slowly in it, stronger to the end.
  const beat = second === null || since > 1000 ? 0 : 1 - settle(since / 900);
  const burst =
    f.past === null
      ? 0
      : smooth(between(past, 0, 320)) * (1 - 0.75 * smooth(between(past, 500, 2600))) * (1 - back);
  const reach = Math.min(w * 0.52, h * 0.9);
  // The light goes with the jewel as it closes up.
  const jewel = f.message ? h * 0.76 : n.y + n.h / 2;
  const core = f.past === null ? eye.y : mix(eye.y, jewel, smooth(between(past, 900, 2300)) * (1 - back));
  const air = ctx.createRadialGradient(w / 2, core, 0, w / 2, core, reach);
  air.addColorStop(0, `rgba(38, 92, 220, ${String((0.36 + 0.12 * late + 0.06 * beat) * (1 - 0.7 * burst))})`);
  air.addColorStop(0.5, `rgba(20, 52, 150, ${String((0.15 + 0.08 * late) * (1 - 0.7 * burst))})`);
  air.addColorStop(1, 'rgba(10, 30, 100, 0)');
  ctx.fillStyle = air;
  ctx.fillRect(0, 0, w, h);
  for (const [of, turn, a] of [
    [SAPPHIRE, 0.00005, (0.3 + 0.2 * late) * (1 - 0.7 * burst)],
    [metal, -0.00007, 0.14 * late + 0.1 * beat + 0.5 * burst],
  ] as const) {
    ctx.save();
    ctx.translate(w / 2, core);
    ctx.rotate((t * turn) % (2 * Math.PI));
    ctx.globalAlpha = unit(a);
    ctx.drawImage(rays(of), -reach, -reach, 2 * reach, 2 * reach);
    ctx.restore();
  }
  // Light lies on the floor under them.
  ctx.save();
  ctx.translate(w / 2, floor + tall * 0.05);
  ctx.scale(1, 0.13);
  glow(ctx, '#2f6df0', 0, 0, w * 0.42, 0.5);
  glow(ctx, metal[3], 0, 0, w * 0.3, 0.1 + 0.3 * late + 0.35 * beat);
  ctx.restore();
  if (second !== null && since > 300 && since < 1000) {
    // The great cube lands: a ring runs out over the floor.
    const run = settle((since - 300) / 700);
    const r = side * mix(0.5, 1.35, run);
    ctx.beginPath();
    ctx.ellipse(w / 2, floor + tall * 0.03, r, r * 0.13, 0, 0, 7);
    for (const [wide, a] of [
      [0.022, 0.25],
      [0.006, 0.8],
    ] as const) {
      ctx.strokeStyle = clear(metal[0], a * (1 - run) ** 1.4);
      ctx.lineWidth = Math.max(1, h * wide);
      ctx.stroke();
    }
  }

  const shines: Flat[] = [];
  const stage = bench('cubes', w, h);
  if (!stage) return;
  if (f.past === null || back > 0) {
    if (shut < 1) {
      const more = before.length - now.length;
      // One character fewer: what leaves in front rolls over with the others, to an empty face, and is gone.
      const first = now[0];
      const leaving = p < 1 && first ? before.slice(0, Math.max(0, more)) : [];
      const all = [
        ...leaving.map((from) => ({
          from,
          to: { ...from, ch: '', x: (first?.x ?? 0) - tall, wide: 0, tall: 0 },
          i: -1,
        })),
        ...now.map((to, i) => ({ from: (p < 1 ? before[more + i] : undefined) ?? to, to, i })),
      ];
      const blocks: Block[] = all.flatMap(({ from, to, i }) => {
        if (from.ch.trim() === '' || (to.ch.trim() === '' && i >= 0) || shut > 0.97) return [];
        const [wide, high] = [
          mix(from.wide, to.wide, p) * (1 - shut),
          mix(from.tall, to.tall, p) * (1 - shut),
        ];
        const half: V = [wide / 2, high / 2, high / 2];
        const changes = from.ch !== to.ch && since < 700;
        const last = i === now.length - 1 && f.left !== null && Number.isFinite(since);
        // It draws back a little before it goes, rolls over, and rocks once as it lands.
        const lean = last ? 0.07 * smooth(between(since, 820, 1000)) : 0;
        const tip = changes
          ? QUARTER * (1 - land(since / 430)) + 0.07 * (last ? 1 - unit(since / 60) : 0)
          : -lean;
        const turnAt = t - i * 150;
        const turn = ((turnAt % 7600) + 7600) % 7600;
        const look =
          0.34 *
          Math.sin(Math.PI * between(turn, 0, 1700)) ** 2 *
          (Math.floor(turnAt / 7600) % 2 === 0 ? 1 : -1);
        const yaw = look + 0.05 * Math.sin(t * 0.0009 + i * 0.8);
        const x = mix(from.x, to.x, p) * (1 - shut);
        return [
          {
            at: [x, tall / 2 - over(half, tip), -half[2]],
            half,
            yaw,
            tip,
            says: { [FRONT]: to.ch, [UNDER]: from.ch },
            n: i,
            sharp: to.tall || from.tall,
          },
        ];
      });
      blocks.sort((a, b) => Math.abs(b.at[0]) - Math.abs(a.at[0]));
      for (const b of blocks) {
        block(stage, f, metal, eye, b);
        if (b.tip === 0 || Math.abs(b.tip) < 0.1) shines.push(...cornersOf(eye, b));
      }
    }
    if (second !== null) {
      const turnsUp = second % 2 === 1;
      const go = QUARTER * (1 - land(since / 440));
      // On its edge it is a little farther off, or it would roll through the label over it.
      const size = side * mix(0.1, 1, come) * (turnsUp ? 1 - 0.12 * Math.sin(2 * Math.abs(go)) : 1);
      const swing = 0.16 * Math.sin(t * 0.0013);
      const placed = (of: number): Pick<Block, 'at' | 'half' | 'yaw' | 'tip'> => {
        const half: V = [of / 2, of / 2, of / 2];
        return {
          at: [0, tall / 2 - over(half, turnsUp ? go : 0), -half[2]],
          half,
          yaw: swing + (turnsUp ? 0 : go),
          tip: turnsUp ? go : 0,
        };
      };
      const cube: Block = {
        ...placed(clearOf(ctx, f, eye, size, placed)),
        says: {
          [FRONT]: String(second),
          // One that stands has no number before it on its side.
          ...(Number.isFinite(since) && { [turnsUp ? UNDER : LEFT]: String(second + 1) }),
        },
        n: 3,
        sharp: side,
        breaks: second > 3 ? 0 : (3 - second + settle(since / 700)) / 3,
      };
      block(stage, f, metal, eye, cube);
      if (since > 450) shines.push(...cornersOf(eye, cube));
    }
  }

  if (f.past !== null && back < 1) {
    // It breaks, and closes up as a jewel: behind the time, or below a message. It dwindles as the time comes out of it.
    const { message } = f;
    const r = Math.min(h * (message ? 0.16 : 0.35), w * 0.4) * (1 - back) ** 2;
    const rock = Math.sin(past * 0.0011 + 0.6);
    const gem: Gem = {
      at: [0, (jewel - eye.y) / OVER, 0],
      r,
      yaw: mix(1.6, 0, settle(between(past, 1000, 2900))) + 0.14 * rock,
      tip: message ? 1.42 : 0.16 + 0.05 * rock,
    };
    // Light comes out of the middle as it opens.
    glow(ctx, metal[1], w / 2, eye.y, side * mix(0.5, 1.25, settle(past / 900)), 0.85 * burst);
    const middleAt = (): Flat => [w / 2, eye.y];
    const fly = past / 1000;
    if (past < 2600) {
      stage.globalAlpha = 1 - smooth(between(past, 1500, 2600));
      flecks(stage, metal, 110, fly, 7, middleAt, [w * 1.1, h * 1.25], h * 0.05, h * 0.013);
      stage.globalAlpha = 1;
    }
    shatter(stage, metal, eye, side, past, 0.16 * Math.sin((t - past) * 0.0013), gem, message);
    if (past < 340) {
      // The last number comes on towards the hall, and is gone.
      const size = side * mix(0.93, 1.45, past / 340);
      stage.globalAlpha = (1 - past / 340) ** 1.3;
      fromUnderLabel(stage, f, () => {
        stage.drawImage(goldOn(f, metal, '1', 680, 680), w / 2 - size / 2, eye.y - size / 2, size, size);
      });
      stage.globalAlpha = 1;
    }
    if (past > 2500 && back === 0)
      for (const a of [0.4, 2, 3.5, 4.4, 5.6]) {
        const [x, y] = see(eye, add(gem.at, turned([r * Math.cos(a), r * Math.sin(a), 0], gem.yaw, gem.tip)));
        shines.push([x, y]);
      }
    const shows = between(past, 2350, 2750) * (1 - unit(back * 3));
    if (f.text !== '' && shows > 0) {
      const picture = goldOn(f, metal, f.text, 460, 200);
      const size = ((r * 1.2) / 460) * mix(1.25, 1, settle(shows));
      const [x, y] = see(eye, add(gem.at, turned([0, 0, 0.32 * r], gem.yaw, gem.tip)));
      stage.globalAlpha = shows;
      stage.drawImage(picture, x - 230 * size, y - 100 * size, 460 * size, 200 * size);
      stage.globalAlpha = 1;
    }
  }

  // The floor: dark and polished, what stands on it seen in it.
  const low = bench('cubes floor', Math.ceil(w / 2), Math.ceil(h / 2));
  if (low) {
    low.setTransform(0.5, 0, 0, -0.5, 0, floor);
    low.drawImage(stage.canvas, 0, 0);
    low.setTransform(0.5, 0, 0, 0.5, 0, 0);
    low.globalCompositeOperation = 'destination-in';
    const fade = low.createLinearGradient(0, floor, 0, Math.min(h, floor + tall * 0.55));
    fade.addColorStop(0, 'rgba(0, 0, 0, 0.5)');
    fade.addColorStop(1, 'rgba(0, 0, 0, 0)');
    low.fillStyle = fade;
    low.fillRect(0, 0, w, h);
    ctx.drawImage(low.canvas, 0, floor / 2, w / 2, (h - floor) / 2, 0, floor, w, h - floor);
  }
  ctx.drawImage(stage.canvas, 0, 0);
  // What a block throws up as it lands: more each second of the last ten, a little in the last minute.
  const last = now[now.length - 1];
  const lands = second === null ? Math.round(12 * late) : 12 + 4 * (10 - second);
  if (f.past === null && last && lands > 0 && since > 300 && since < 1200) {
    const [x, wide] = second === null ? [w / 2 + last.x, last.wide * 0.55] : [w / 2, side * 0.62];
    const at = (k: number): Flat => [x + wide * (k % 2 === 0 ? 1 : -1), floor];
    const far = second === null ? 0.5 : 1;
    ctx.globalAlpha = 1 - between(since, 800, 1200);
    const salt = second ?? Math.ceil((f.left ?? 0) / 1000);
    flecks(
      ctx,
      metal,
      lands,
      (since - 300) / 1000,
      salt,
      at,
      [w * 0.34 * far, h * 0.4 * far],
      h * 0.55,
      h * 0.009,
    );
    ctx.globalAlpha = 1;
  }
  // Now and then an edge catches the light.
  for (let k = 0; k < 3; k++) {
    const every = 2300 + k * 700;
    const round = Math.floor(t / every);
    const q = (t % every) / 900;
    const [x, y] = shines[Math.floor(chance(round, 70 + k) * shines.length)] ?? [0, 0];
    if (q >= 1 || shines.length === 0) continue;
    const r = tall * 0.24 * Math.sin(Math.PI * q);
    ctx.drawImage(sparkle(), x - r, y - r, 2 * r, 2 * r);
  }
};
