import type { Box, DrawShow, ShowFrame } from '../frame';
import {
  type Alone,
  between,
  cells,
  chance,
  clear,
  fontOf,
  fromUnderLabel,
  glow,
  light,
  type Metal,
  metalFill,
  metalFor,
  mix,
  picture,
  put,
  quiet,
  settle,
  smooth,
  tone,
  underLabel,
  unit,
} from '../kit';

/*
 * Ring of light (alpha.31): the inside of a jewelled watch, turned to the hall. Ten rings of gold and sapphire stand at
 * their own tilts round the time, each drawn flat in its own plane (one transform), its far half behind the numbers and
 * its near half before their plane, never over them. In the last ten seconds they swing face on, one a second, like a
 * gyroscope locking; at zero a wave of light runs out through them and they open into a golden rosette.
 */

const TURN = Math.PI * 2;
const TOP = -Math.PI / 2;
const SAPPHIRE = '#2f63e0';
/** The light on the dial. */
const DIAL_BLUE = '#3a66e8';
/** Its own gold: warm in its shadows, so they are never green or grey. */
const GOLD: Metal = ['#fff6d0', '#f6c348', '#ffe9ad', '#d8881c', '#8f4c0c'];
/** The same gold in the shade, and the bronze of the wheels far behind. */
const DUSK: Metal = ['#e0ab62', '#a9661a', '#cf9550', '#7c400c', '#3c1903'];
const BRONZE: Metal = ['#f0a765', '#a85a22', '#d98a4a', '#7a3a10', '#3d1806'];

type Kind = 'ticks' | 'arc' | 'wire' | 'gems' | 'gear' | 'glass';
interface Ring {
  kind: Kind;
  /** Its radius while it hangs free, once it is locked, and in the rosette (shares of the scene's own radii). */
  free: number;
  lock: number;
  end: number;
  /** Its width, in the scene's units. */
  wide: number;
  /** Which way its axis lies, how far it leans (below 0: its near half is the upper one), and its own turning. */
  axis: number;
  lean: number;
  turn: number;
}
/** From the inside out, in the order in which they lock. */
const RINGS: readonly Ring[] = [
  { kind: 'ticks', free: 1.05, lock: 1, end: 0.85, wide: 40, axis: 0, lean: 1, turn: 0 },
  { kind: 'arc', free: 1.135, lock: 1.125, end: 0.95, wide: 20, axis: 0, lean: 1, turn: 0 },
  { kind: 'wire', free: 1.2, lock: 1.215, end: 1.03, wide: 7, axis: 0, lean: 1, turn: 0.22 },
  { kind: 'glass', free: 1.27, lock: 1.33, end: 1.33, wide: 44, axis: 0.21, lean: -1.12, turn: 0.1 },
  { kind: 'gems', free: 1.36, lock: 1.5, end: 1.5, wide: 30, axis: 0.21, lean: -1.12, turn: 0.1 },
  { kind: 'wire', free: 1.44, lock: 1.65, end: 1.65, wide: 6, axis: -0.24, lean: 1.13, turn: -0.3 },
  { kind: 'gear', free: 1.53, lock: 1.84, end: 1.84, wide: 34, axis: -0.24, lean: 1.13, turn: -0.12 },
  { kind: 'glass', free: 1.66, lock: 2.08, end: 2.08, wide: 40, axis: 0.1, lean: -1.2, turn: 0.07 },
  { kind: 'gems', free: 1.76, lock: 2.3, end: 2.3, wide: 26, axis: 0.1, lean: -1.2, turn: 0.07 },
  { kind: 'wire', free: 1.86, lock: 2.5, end: 2.5, wide: 7, axis: -0.1, lean: 1.2, turn: 0.18 },
];

interface Scene {
  f: ShowFrame;
  x: number;
  y: number;
  /** One unit of the drawing: a pixel of a full HD picture. */
  u: number;
  /** The free rings' radius and the locked ones', and how far the free ones lean. */
  free: number;
  lock: number;
  lean: number;
  metal: Metal;
  /** The same metal in the shade, for what is behind. */
  dim: Metal;
  /** The colour of molten light, and of its glow in the air. */
  hot: string;
  ember: string;
  /** Seconds the machine has turned: quicker in the last minute, quicker still in the last ten seconds. */
  run: number;
}

const shade = ([a, b, c, d, e]: Metal, by: number): Metal => [
  tone(a, by),
  tone(b, by),
  tone(c, by),
  tone(d, by),
  tone(e, by),
];

function sceneOf(f: ShowFrame): Scene {
  const own = f.warn ?? f.color;
  const metal = metalFor(f, GOLD);
  const x = f.numbers.x + f.numbers.w / 2;
  const y = f.numbers.y + f.numbers.h / 2;
  const up = Math.min(y, f.h - y);
  const across = Math.min(x, f.w - x);
  const last = f.left === null ? 0 : (60_000 - Math.max(0, Math.min(60_000, f.left))) / 1000;
  const ten = Math.max(0, last - 50);
  return {
    f,
    x,
    y,
    u: Math.min(up, across) / 497,
    free: Math.min(0.92 * across, 1.24 * up),
    lock: 0.72 * Math.min(up, across),
    // Wide rings on a wide picture, nearly round ones on a tall one.
    lean: Math.acos(Math.min(0.94, Math.max(0.6, (1.15 * up) / across))),
    metal,
    dim: own === null ? DUSK : shade(metal, -0.4),
    hot: own ?? '#ffa62b',
    ember: own ?? '#ff7a14',
    run: f.t / 1000 + (last * last) / 60 + ten * ten * 0.3,
  };
}

/** A ring where it is now: its two axes on the screen, its depth, and how much light is in it. */
interface Placed {
  ring: Ring;
  r: number;
  ax: number;
  ay: number;
  bx: number;
  by: number;
  /** Where a unit of its thickness goes on the screen. */
  dx: number;
  dy: number;
  /** Above 0: its lower half is the near one; 0: it faces us. */
  tilt: number;
  heat: number;
  /** Where the light falls on it: up and to the left, wandering a little. */
  lit: number;
}

/** From leaning (1) through face on, a little past it and back: how a ring falls into line. */
const swing = (p: number): number => (1 - p) ** 2 * Math.cos(p * Math.PI * 1.5);

function place(s: Scene, ring: Ring, i: number): Placed {
  const { left, past } = s.f;
  // Since its own second began, the innermost at ten.
  const since = left === null ? -Infinity : (10 - i) * 1000 - left;
  const p = between(since, 0, 850);
  const wind = Math.sin(Math.PI * between(since, -380, 120)) * 0.13;
  const sway = i < 3 ? 0.03 : 0.08;
  const free = 1 + wind + sway * Math.sin(s.run / 4.1 + ring.axis * 20);
  const axis = (ring.axis + sway * Math.sin(s.run / 5.3 + ring.axis * 31)) * (1 - smooth(p));
  const tilt = p >= 1 ? 0 : s.lean * ring.lean * free * swing(p);
  let r = mix(ring.free * s.free, ring.lock * s.lock, smooth(unit(p * 1.7)));
  let heat = between(since, 0, 260) * Math.exp(-Math.max(0, since - 260) / 420);
  // Every beat goes through those that are in line.
  if (p > 0 && past === null) r *= 1 + 0.02 * Math.exp(-s.f.since / 170);
  if (past !== null) {
    const at = past - 60 - ring.lock * 230;
    heat = between(at, -160, 60) * Math.exp(-Math.max(0, at) / 520);
    r = mix(r, ring.end * s.lock, settle((past - 250) / 1100));
  }
  const [c, n] = [Math.cos(axis), Math.sin(axis)];
  const [k, z] = [Math.cos(tilt), Math.sin(tilt)];
  const lit = -2.5 - ring.axis + 0.45 * Math.sin(s.f.t / 3700 + ring.free * 9) + tilt * 0.35;
  return {
    ring,
    r,
    ax: c,
    ay: n,
    bx: -n * k,
    by: c * k,
    dx: -n * z,
    dy: c * z,
    tilt,
    heat: heat < 0.02 ? 0 : heat,
    lit,
  };
}

/** A colour on its way to another, both "#rrggbb". */
function blend(a: string, b: string, p: number): string {
  const [from, to] = [parseInt(a.slice(1), 16), parseInt(b.slice(1), 16)];
  const part = (by: number) => Math.round(mix((from >> by) & 255, (to >> by) & 255, p));
  return `rgb(${String(part(16))}, ${String(part(8))}, ${String(part(0))})`;
}

/** A lathe-turned metal's light: two bright fans across from each other, round the ring's middle, dusky far behind. */
const FANS = [1, 0, 1, 3, 4, 3, 1, 2, 1, 3, 4, 3, 1] as const;
const FANS_AT = [0, 0.06, 0.13, 0.22, 0.33, 0.42, 0.48, 0.54, 0.6, 0.7, 0.8, 0.92, 1] as const;
function sheen(ctx: CanvasRenderingContext2D, s: Scene, angle: number, tilt: number): CanvasGradient {
  const g = ctx.createConicGradient(angle % TURN, 0, 0);
  FANS.forEach((of, i) => {
    const at = FANS_AT[i] ?? 1;
    const far = unit(-Math.sin(angle + at * TURN) * tilt * 1.3);
    g.addColorStop(at, blend(s.metal[of], s.dim[of], far));
  });
  return g;
}

/** Sapphire glass: deep, with light standing in it on two sides. */
function glassy(ctx: CanvasRenderingContext2D, angle: number, a: number): CanvasGradient {
  const g = ctx.createConicGradient(angle % TURN, 0, 0);
  const round: [number, string, number][] = [
    [0, '#4d82ff', 0.85],
    [0.05, '#e6efff', 1],
    [0.11, '#4d82ff', 0.85],
    [0.25, '#1a44c4', 0.7],
    [0.42, '#10309a', 0.6],
    [0.53, '#9dbeff', 0.9],
    [0.6, '#2f63e0', 0.75],
    [0.8, '#10309a', 0.62],
    [1, '#4d82ff', 0.85],
  ];
  for (const [at, colour, strong] of round) g.addColorStop(at, clear(colour, strong * a));
  return g;
}

/** Light that runs: brightest at `head`, falling away behind it over `tail` of the round. */
function trail(ctx: CanvasRenderingContext2D, colour: string, head: number, tail: number, a: number) {
  const g = ctx.createConicGradient(head % TURN, 0, 0);
  g.addColorStop(0, clear(colour, 0));
  g.addColorStop(1 - tail, clear(colour, 0));
  g.addColorStop(1 - tail * 0.4, clear(colour, a * 0.28));
  g.addColorStop(1, clear(colour, a));
  return g;
}

/** The half of a ring that is drawn: from 0 to half a turn (its lower half on the screen), the other, or all of it. */
type Half = 0 | 1 | 'all';

/** Arcs of one ring in its own plane, only as much of them as this half has. */
function pen(ctx: CanvasRenderingContext2D, half: Half) {
  // Never a whole circle at once: two halves are half as dear.
  const halves = half === 'all' ? [0, 1] : [half];
  return (
    r: number,
    wide: number,
    style: string | CanvasGradient,
    from = 0,
    to = TURN,
    dash?: readonly [number, number],
  ): void => {
    ctx.strokeStyle = style;
    ctx.lineWidth = wide;
    if (dash) ctx.setLineDash([dash[0] * r, dash[1] * r]);
    ctx.beginPath();
    for (const h of halves)
      for (let k = -2; k <= 2; k++) {
        const a = Math.max(from + k * TURN, h * Math.PI - 0.001);
        const b = Math.min(to + k * TURN, (h + 1) * Math.PI + 0.001);
        if (b <= a) continue;
        ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        ctx.arc(0, 0, r, a, b);
        if (!dash) continue;
        ctx.lineDashOffset = (a - from - k * TURN) * r;
        ctx.stroke();
        ctx.beginPath();
      }
    if (dash) ctx.setLineDash([]);
    else ctx.stroke();
  };
}

/** How many of the minute's sixty marks still have their light; filling again as a new minute begins. */
function marksLit(f: ShowFrame): number {
  if (f.left === null) return 60;
  const s = Math.ceil(Math.max(0, f.left) / 1000);
  if (s === 0) return 0;
  const lit = ((s - 1) % 60) + 1;
  return lit === 60 ? Math.max(1, Math.round(60 * settle(f.since / 700))) : lit;
}

/** Where the running light is on its round: over the top as a second changes, sooner back as the end comes. */
function runner(f: ShowFrame): number {
  if (f.left === null) return TOP + (f.t / 4000) * TURN;
  const lap = f.left > 60_000 ? 4000 : f.left > 10_000 ? 2000 : 1000;
  return TOP - (Math.max(0, f.left) / lap) * TURN;
}

/**
 * One ring, or its far or near half. Without a graphics chip a stroke with a round gradient costs six flat ones: only
 * what is wide enough for its light to be seen going round has one, and nothing that another then covers.
 */
function drawRing(ctx: CanvasRenderingContext2D, s: Scene, p: Placed, half: Half): void {
  const { ring, r } = p;
  const { u, f } = s;
  const { kind } = ring;
  const { metal } = s;
  const { lit } = p;
  const wide = ring.wide * u;
  const line = pen(ctx, half);
  const on = (deep: number) => {
    ctx.setTransform(p.ax, p.ay, p.bx, p.by, s.x + p.dx * deep, s.y + p.dy * deep);
  };
  const turned = s.run * ring.turn;
  if (p.tilt !== 0 && kind !== 'glass') {
    // Its thickness, under it.
    const deep = (kind === 'wire' ? 5 : 18) * u;
    for (const d of [1, 0.5]) {
      on(deep * d);
      line(r, wide, tone(metal[4], d === 1 ? -0.6 : -0.3));
    }
  }
  on(0);
  if (kind === 'glass') {
    line(r, wide, glassy(ctx, lit + 0.4, 0.8));
    line(r + wide * 0.2, wide * 0.26, glassy(ctx, lit + 2.4, 0.55));
    line(r - wide / 2, 2.4 * u, 'rgba(98, 140, 246, 0.7)');
    line(r + wide / 2, 3 * u, 'rgba(112, 154, 255, 0.66)');
  } else if (kind === 'wire') line(r, wide, sheen(ctx, s, lit, p.tilt));
  else {
    // Its bevels, lit from the other side than the metal between them; in most a channel lies there instead.
    line(r, wide, sheen(ctx, s, lit + Math.PI * 0.92, p.tilt));
    if (kind === 'gear') line(r, wide * 0.72, sheen(ctx, s, lit, p.tilt));
  }
  if (kind === 'ticks') {
    // Engraved: a dark dash for every second, a light in those still to come.
    const step = TURN / 60;
    const n = marksLit(f);
    line(r, wide * 0.66, tone(metal[4], -0.72));
    line(r, wide * 0.46, tone(metal[4], -0.1), TOP + 0.3 * step, TOP + TURN, [step * 0.4, step * 0.6]);
    if (n > 0) {
      const to = TOP + n * step;
      line(r, wide * 0.62, clear(s.hot, 0.35), TOP + 0.2 * step, to, [step * 0.6, step * 0.4]);
      line(r, wide * 0.46, '#fff0c9', TOP + 0.3 * step, to, [step * 0.4, step * 0.6]);
    }
    const gone = Math.exp(-f.since / 260);
    if (n < 60 && gone > 0.02) {
      const at = TOP + (n + 0.5) * step;
      line(r, wide * 0.8, clear(s.hot, gone), at - 0.3 * step, at + 0.3 * step);
    }
  } else if (kind === 'arc') {
    line(r, wide * 0.6, tone(metal[4], -0.75));
  } else if (kind === 'gems') {
    const step = TURN / 48;
    const from = turned % TURN;
    line(r, wide * 0.7, tone(metal[4], -0.6));
    line(r, wide * 0.6, glassy(ctx, lit + 0.2, 1.3), from, from + TURN, [step * 0.76, step * 0.24]);
    line(r + wide * 0.13, wide * 0.18, 'rgba(120, 160, 255, 0.55)', from + step * 0.08, from + TURN, [
      step * 0.58,
      step * 0.42,
    ]);
  } else if (kind === 'gear') {
    const step = TURN / 72;
    const from = turned % TURN;
    line(r + wide * 0.68, wide * 0.4, sheen(ctx, s, lit, p.tilt), from, from + TURN, [
      step * 0.5,
      step * 0.5,
    ]);
    line(r, wide * 0.3, tone(metal[4], -0.5), from, from + TURN, [step * 4.4, step * 1.6]);
    line(r - wide * 0.13, 1.6 * u, clear(metal[0], 0.7), from, from + TURN, [step * 4.4, step * 1.6]);
  }
  // Light in the metal: when it locks, and when the wave runs through.
  if (p.heat > 0) {
    ctx.globalCompositeOperation = 'lighter';
    const light = kind === 'glass' ? '#8fb4ff' : s.hot;
    line(r, wide * 0.9, clear(light, 0.5 * p.heat));
    line(r, wide + 14 * u, clear(light, 0.14 * p.heat));
    line(r, wide + 34 * u, clear(light, 0.08 * p.heat));
    ctx.globalCompositeOperation = 'source-over';
  }
  if (kind === 'arc') molten(ctx, s, p, line);
}

/** The time left, as molten light in its channel, light running along it to its head, and the comet on its round. */
function molten(ctx: CanvasRenderingContext2D, s: Scene, p: Placed, line: ReturnType<typeof pen>): void {
  const { f, u, hot } = s;
  const wide = p.ring.wide * u;
  ctx.globalCompositeOperation = 'lighter';
  // At the end it fills its channel again, and stays: a calm light round the middle.
  const full = f.past === null ? f.share : smooth(between(f.past, 300, 1200));
  if (full > 0) {
    const to = TOP + TURN * full;
    const g = ctx.createConicGradient(TOP, 0, 0);
    g.addColorStop(0, tone(hot, f.past === null ? -0.5 : 0.1));
    g.addColorStop(Math.max(0.001, full * 0.6), tone(hot, 0));
    g.addColorStop(Math.max(0.002, full), tone(hot, f.past === null ? 0.45 : 0.1));
    const soft = ctx.createConicGradient(TOP, 0, 0);
    soft.addColorStop(0, clear(hot, f.past === null ? 0 : 0.16));
    soft.addColorStop(Math.max(0.001, full * 0.3), clear(hot, 0.16));
    line(p.r, wide * 2.3, soft, TOP, to);
    line(p.r, wide * 0.7, g, TOP, to);
    line(p.r, wide * 0.2, 'rgba(255, 246, 220, 0.75)', TOP, to);
  }
  if (f.past === null || f.past < 500) {
    const a = 1 - between(f.past ?? 0, 0, 500);
    const head = runner(f);
    const tail = f.left !== null && f.left <= 10_000 ? 0.62 : 0.45;
    line(p.r, wide * 2.6, trail(ctx, hot, head, tail * 0.7, 0.24 * a));
    line(p.r, wide * 0.6, trail(ctx, '#fff0c9', head, tail, a));
  }
  ctx.globalCompositeOperation = 'source-over';
}

/** A point of a ring on the screen, and whether it is on the near side. */
function onRing(s: Scene, p: Placed, angle: number, r = p.r) {
  const [c, n] = [Math.cos(angle) * r, Math.sin(angle) * r];
  return { x: s.x + c * p.ax + n * p.bx, y: s.y + c * p.ay + n * p.by, near: n * p.tilt >= 0 };
}

/** A small wheel of the works, seen flat: `teeth` round it, spokes, a ruby or a sapphire for its bearing. */
const wheel = (metal: Metal, teeth: number, ruby: boolean): HTMLCanvasElement =>
  picture(`ring wheel ${metal.join()} ${String(teeth)} ${String(ruby)}`, 160, 160, (ctx) => {
    ctx.translate(80, 80);
    const g = ctx.createLinearGradient(-60, -60, 60, 60);
    metal.forEach((colour, i) => {
      g.addColorStop(i / 4, colour);
    });
    ctx.fillStyle = ctx.strokeStyle = g;
    ctx.beginPath();
    for (let i = 0; i < teeth * 4; i++) {
      const a = ((i - 0.5) / (teeth * 4)) * TURN;
      const r = i % 4 < 2 ? 76 : 64;
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.arc(0, 0, 46, 0, TURN, true);
    ctx.fill('evenodd');
    ctx.lineWidth = 9;
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos((i / 5) * TURN) * 50, Math.sin((i / 5) * TURN) * 50);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, TURN);
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = clear(metal[0], 0.8);
    ctx.beginPath();
    ctx.arc(0, 0, 47, 0, TURN);
    ctx.stroke();
    ctx.translate(-80, -80);
    ctx.drawImage(jewel(ruby ? '#d8203a' : SAPPHIRE), 64, 64, 32, 32);
  });

/** A round polished stone, or a ball of metal. */
const jewel = (colour: string): HTMLCanvasElement =>
  picture(`ring jewel ${colour}`, 64, 64, (ctx) => {
    const g = ctx.createRadialGradient(24, 20, 1, 32, 32, 31);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.16, tone(colour, 0.65));
    g.addColorStop(0.5, colour);
    g.addColorStop(0.85, tone(colour, -0.65));
    g.addColorStop(1, tone(colour, -0.1));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(32, 32, 31, 0, TURN);
    ctx.fill();
  });

/** What travels on the rings: wheels rolling round the toothed one, stones on the thin ones. */
function travellers(ctx: CanvasRenderingContext2D, s: Scene, rings: readonly Placed[], near: boolean): void {
  rings.forEach((p, k) => {
    if (p.ring.kind === 'gear') {
      for (let i = 0; i < 4; i++) {
        const size = (i % 2 === 0 ? 62 : 44) * s.u;
        const out = p.r + p.ring.wide * s.u * 0.78 + size * 0.9;
        const angle = s.run * 0.07 + (i / 4) * TURN + 0.4;
        const at = onRing(s, p, angle, out);
        if (at.near !== near) continue;
        const spin = (angle * 9) % TURN;
        const metal = near ? s.metal : s.dim;
        for (const d of [8 * s.u, 0]) {
          ctx.setTransform(p.ax, p.ay, p.bx, p.by, at.x + p.dx * d, at.y + p.dy * d);
          ctx.rotate(spin);
          const m = d > 0 ? shade(s.dim, -0.6) : metal;
          ctx.drawImage(wheel(m, i % 2 === 0 ? 18 : 13, i === 1), -size, -size, 2 * size, 2 * size);
        }
      }
    } else if (p.ring.kind === 'wire') {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      for (let i = 0; i < 3; i++) {
        const at = onRing(s, p, s.run * p.ring.turn + (i / 3) * TURN + k);
        if (at.near !== near) continue;
        const size = (i === 0 ? 17 : 11) * s.u;
        const colour = i === 0 ? SAPPHIRE : i === 1 ? s.metal[1] : k === 5 ? '#d8203a' : s.metal[1];
        ctx.drawImage(jewel(colour), at.x - size, at.y - size, 2 * size, 2 * size);
      }
    }
  });
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

/** The dial: dark blue enamel over engine-turned lines, dark enough for the numbers over any picture, softly lit. */
const dial = (metal: Metal): HTMLCanvasElement =>
  picture(`ring dial ${metal.join()}`, 900, 900, (ctx) => {
    ctx.translate(450, 450);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 450);
    g.addColorStop(0, 'rgba(8, 16, 44, 0.92)');
    g.addColorStop(0.7, 'rgba(6, 12, 34, 0.9)');
    g.addColorStop(1, 'rgba(3, 6, 18, 0.95)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 450, 0, TURN);
    ctx.fill();
    ctx.lineWidth = 1.6;
    for (let k = 0; k < 120; k++) {
      const way = k % 2 === 0 ? 1 : -1;
      const g = ctx.createRadialGradient(0, 0, 40, 0, 0, 450);
      g.addColorStop(0, clear(way > 0 ? metal[1] : '#7fa2ff', 0));
      g.addColorStop(1, clear(way > 0 ? metal[1] : '#7fa2ff', 0.3));
      ctx.strokeStyle = g;
      ctx.beginPath();
      for (let i = 0; i <= 60; i++) {
        const q = i / 60;
        const a = (k / 120) * TURN + way * 0.9 * q + 0.05 * Math.sin(q * 26);
        ctx.lineTo(Math.cos(a) * (40 + 410 * q), Math.sin(a) * (40 + 410 * q));
      }
      ctx.stroke();
    }
    // A fan of light stands on it as on brushed steel.
    const fan = ctx.createConicGradient(0.6, 0, 0);
    for (let i = 0; i <= 8; i++)
      fan.addColorStop(i / 8, clear('#9fc0ff', [0.02, 0.12, 0.02, 0.06][i % 4] ?? 0));
    ctx.fillStyle = fan;
    ctx.beginPath();
    ctx.arc(0, 0, 450, 0, TURN);
    ctx.fill();
    glow(ctx, DIAL_BLUE, 0, 0, 455, 0.16);
  });

/** A character cut from thick polished metal, lit from above: its side, its bevel, its face. */
const numeral = (f: ShowFrame, metal: Metal, ch: string, h: number): HTMLCanvasElement => {
  const size = Math.round(h);
  return picture(
    `ring ${ch} ${String(size)} ${metal.join()} ${f.font}`,
    size * 0.96,
    size * 1.3,
    (ctx, w, tall) => {
      const cell: Box = { x: 0, y: 0, w, h: tall };
      const at = { ...cell, y: (tall - size) / 2, h: size };
      ctx.font = fontOf(f, size);
      ctx.lineJoin = 'round';
      // The dark it stands on.
      ctx.shadowColor = 'rgba(0, 0, 0, 0.9)';
      ctx.shadowBlur = size * 0.07;
      ctx.fillStyle = '#000000';
      put(ctx, ch, at);
      ctx.shadowColor = 'transparent';
      const deep = Math.max(2, Math.round(size * 0.045));
      for (let d = deep; d > 0; d--) {
        ctx.fillStyle = tone(metal[4], mix(-0.15, -0.72, d / deep));
        put(ctx, ch, { ...at, y: at.y + d });
      }
      ctx.fillStyle = metalFill(
        ctx,
        [metal[0], '#ffffff', metal[1], metal[3], metal[4]],
        size * 0.2,
        size * 0.95,
      );
      put(ctx, ch, at);
      // The face: the same, cut in by the bevel.
      const face = document.createElement('canvas');
      face.width = w;
      face.height = tall;
      const inner = face.getContext('2d');
      if (!inner) return;
      inner.font = ctx.font;
      inner.lineJoin = 'round';
      inner.fillStyle = metalFill(inner, metal, size * 0.24, size * 0.84);
      put(inner, ch, at);
      inner.globalCompositeOperation = 'destination-out';
      inner.lineWidth = size * 0.028;
      inner.strokeText(ch, w / 2, at.y + size / 2 + size * 1.12 * 0.357);
      ctx.drawImage(face, 0, 0);
    },
  );
};

const rowOf = (s: Scene, { y, h }: Alone): Box => ({ x: s.x - 5 * h, y: y - h / 2, w: 10 * h, h });
/** One time (or one number alone) where it stands in the rings, `scale` of its size. */
function numerals(
  ctx: CanvasRenderingContext2D,
  s: Scene,
  text: string,
  stand: Alone,
  look: { alpha: number; scale: number; only?: (i: number) => boolean },
): void {
  const { f, metal } = s;
  ctx.globalAlpha = look.alpha;
  cells({ ...f, text }, rowOf(s, stand)).forEach((cell, i) => {
    if (look.only && !look.only(i)) return;
    const pic = numeral(f, metal, cell.ch, stand.h);
    const [w, tall] = [pic.width * look.scale, pic.height * look.scale];
    const [x, y] = [cell.x + cell.w / 2 - w / 2, cell.y + cell.h / 2 - tall / 2];
    // Standing, on whole pixels: laid down as it is, not drawn anew.
    if (Math.abs(look.scale - 1) < 0.001) ctx.drawImage(pic, Math.round(x), Math.round(y));
    else ctx.drawImage(pic, x, y, w, tall);
  });
  ctx.globalAlpha = 1;
}

/** The largest a text can stand inside the free rings (a leaning oval), or the locked ones (round). */
function tall(s: Scene, text: string, alone: boolean): number {
  const wide = Array.from(text).reduce((sum, ch) => sum + (/\d/u.test(ch) ? 0.62 : 0.3), 0) / 2 - 0.03;
  if (alone) return (0.94 * s.lock) / Math.hypot(wide, 0.42);
  const flat = Math.cos(s.lean);
  const [c, n] = [Math.cos(0.06), Math.sin(0.06)];
  const reach = Math.hypot(wide * c - 0.4 * n, (0.4 * c + wide * n) / flat);
  return Math.min((0.97 * s.free) / Math.max(reach, wide), s.f.numbers.h);
}

/** Where its time stands. */
export function ringTime(f: ShowFrame): Box {
  const s = sceneOf(f);
  return rowOf(s, { y: s.y, h: tall(s, f.text, false) });
}

/** Where a text stands: in the middle of the rings, and one of the last ten no higher than a label's foot. */
function standOf(ctx: CanvasRenderingContext2D, s: Scene, text: string, alone: boolean): Alone {
  const own = { y: s.y, h: tall(s, text, alone) };
  return alone ? underLabel(ctx, s.f, own) : own;
}

function numbers(ctx: CanvasRenderingContext2D, s: Scene): void {
  const { f } = s;
  const { past } = f;
  if (past !== null) {
    // The last second goes first, under a message too, and only then does the time stand there again.
    const goes = f.message ? 150 : 280;
    if (past < goes)
      fromUnderLabel(ctx, f, () => {
        numerals(ctx, s, '1', standOf(ctx, s, '1', true), {
          alpha: 1 - smooth(past / goes),
          scale: 1 + past / 1400,
        });
      });
    if (f.text === '') return;
    const h = Math.min(tall(s, f.text, true) * 0.8, f.numbers.h);
    const p = between(past, 260, 700);
    numerals(ctx, s, f.text, { y: s.y, h }, { alpha: smooth(p), scale: mix(0.86, 1, settle(p)) });
    return;
  }
  const second = f.left !== null && f.left <= 10_000 ? Math.ceil(f.left / 1000) : null;
  const text = second === null ? f.text : String(second);
  const was = second === null ? f.was : second === 10 ? f.was : String(second + 1);
  const stand = standOf(ctx, s, text, second !== null);
  const p = f.since / (second === null ? 300 : 380);
  const [now, then] = [Array.from(text), Array.from(was)];
  const whole = second !== null || now.length !== then.length;
  const same = (i: number) => !whole && now[i] === then[i];
  // Hand over hand: the two lie over each other for two frames, never longer.
  if (f.since < 90)
    numerals(ctx, s, was, standOf(ctx, s, was, second !== null && second < 10), {
      alpha: 1 - smooth(between(f.since, 12, 90)),
      scale: 1 - p * 0.6,
      only: (i) => !same(i),
    });
  const come = smooth(between(f.since, 5, 80));
  if (!whole) numerals(ctx, s, text, stand, { alpha: 1, scale: 1, only: same });
  const comes = () => {
    numerals(ctx, s, text, stand, {
      alpha: come,
      scale: 1 + (second === null ? 0.14 : 0.32) * (1 - settle(p)),
      only: (i) => !same(i),
    });
  };
  if (second !== null && p < 1) fromUnderLabel(ctx, f, comes);
  else comes();
  // A light passes over the metal every few seconds.
  const pass = ((f.t + 2600) % 5200) / 1500;
  if (pass < 1) {
    const { y, h } = stand;
    const w = h * 2.6;
    const x = s.x - w + pass * 2 * w;
    const g = ctx.createLinearGradient(x - h * 0.3, y - h * 0.1, x + h * 0.3, y + h * 0.1);
    g.addColorStop(0, 'rgba(255, 255, 255, 0)');
    g.addColorStop(0.5, 'rgba(255, 255, 255, 0.7)');
    g.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = g;
    ctx.font = fontOf(f, h);
    cells({ ...f, text }, { x: s.x - 5 * h, y: y - h / 2, w: 10 * h, h }).forEach((cell, i) => {
      ctx.globalAlpha = same(i) ? 1 : come;
      put(ctx, cell.ch, cell);
    });
    ctx.globalAlpha = 1;
  }
}

/** A petal of the rosette, its foot at the bottom, lit from the left: beaten gold, or sapphire enamel in gold. */
const petal = (metal: Metal, enamel: boolean): HTMLCanvasElement =>
  picture(`ring petal ${metal.join()} ${String(enamel)}`, 220, 420, (ctx) => {
    ctx.translate(110, 0);
    const half = (side: number, k = 1, top = 10) => {
      ctx.beginPath();
      ctx.moveTo(0, 416);
      ctx.bezierCurveTo(side * 66 * k, 340, side * 122 * k, 170, 0, top);
    };
    const [light, body, , low, foot] = metal;
    for (const side of [1, -1]) {
      half(side);
      ctx.shadowColor = 'rgba(20, 6, 0, 0.75)';
      ctx.shadowBlur = 12;
      const g = ctx.createLinearGradient(0, 416, 0, 0);
      const by = side < 0 ? 0 : -0.3;
      const of = enamel ? ['#050d33', '#0f2f9c', '#2f6bff', '#9cc0ff'] : [tone(foot, -0.7), low, body, light];
      of.forEach((colour, n) => {
        g.addColorStop([0, 0.36, 0.74, 1][n] ?? 1, tone(colour, by));
      });
      ctx.fillStyle = g;
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = enamel ? clear(body, 0.75) : clear(foot, 0.55);
      ctx.lineWidth = 2.5;
      for (const k of [0.36, 0.68]) {
        half(side, k, 60);
        ctx.stroke();
      }
      half(side);
      ctx.strokeStyle = side < 0 ? light : body;
      ctx.lineWidth = 6;
      ctx.stroke();
    }
    ctx.drawImage(jewel(enamel ? body : '#d8203a'), -13, 84, 26, 26);
  });

/** Soft beams from the middle, fading to nothing at their ends. */
const beams = (hot: string): HTMLCanvasElement =>
  picture(`ring beams ${hot}`, 512, 512, (ctx) => {
    ctx.translate(256, 256);
    for (let i = 0; i < 28; i++) {
      const g = ctx.createRadialGradient(0, 0, 40, 0, 0, 256);
      g.addColorStop(0, clear(tone(hot, 0.5), 0.34));
      g.addColorStop(1, clear(hot, 0));
      ctx.fillStyle = g;
      const a = (i / 28) * TURN + chance(i, 3) * 0.12;
      const half = 0.02 + 0.055 * chance(i, 4);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, 256, a - half, a + half);
      ctx.fill();
    }
  });

/** A lens's star: a hard point with long thin arms. */
const star = (): HTMLCanvasElement =>
  picture('ring star', 256, 256, (ctx) => {
    ctx.translate(128, 128);
    for (const [turn, long, thin] of [
      [0, 126, 3],
      [Math.PI / 2, 96, 3],
      [Math.PI / 4, 44, 2.4],
      [-Math.PI / 4, 44, 2.4],
    ] as const) {
      ctx.save();
      ctx.rotate(turn);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, long);
      g.addColorStop(0, 'rgba(255, 255, 255, 1)');
      g.addColorStop(0.3, 'rgba(255, 240, 205, 0.5)');
      g.addColorStop(1, 'rgba(255, 226, 170, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(-long, 0);
      ctx.quadraticCurveTo(0, -thin, long, 0);
      ctx.quadraticCurveTo(0, thin, -long, 0);
      ctx.fill();
      ctx.restore();
    }
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 30);
    g.addColorStop(0, 'rgba(255, 255, 255, 1)');
    g.addColorStop(1, 'rgba(255, 230, 180, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(-30, -30, 60, 60);
  });

function glint(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, a: number): void {
  if (a <= 0.02) return;
  ctx.globalAlpha = unit(a);
  ctx.drawImage(star(), x - r, y - r, 2 * r, 2 * r);
  ctx.globalAlpha = 1;
}

/** The rings open like an iris: three wreaths of petals swing out, one after another, round a calm middle. */
function rosette(ctx: CanvasRenderingContext2D, s: Scene, past: number, foot: number): void {
  const many = 24;
  for (const [i, long] of [
    [2, 0.6],
    [1, 0.45],
    [0, 0.29],
  ] as const) {
    const p = between(past, 240 + i * 180, 1400 + i * 220);
    if (p <= 0) continue;
    const pic = petal(s.metal, i === 1);
    const out = settle(p);
    const tallness = long * s.lock * out;
    const across = ((TURN * foot) / many) * (1.2 + i * 0.26) * mix(0.3, 1, out);
    for (let k = 0; k < many; k++) {
      const a = ((k + (i === 1 ? 0.5 : 0)) / many) * TURN;
      // One light for them all, up and to the left: a petal that hangs is turned over.
      const over = Math.cos(a) + Math.sin(a) < 0 ? -1 : 1;
      ctx.setTransform(1, 0, 0, 1, s.x, s.y);
      ctx.rotate(a + (1 - out) * 1.1);
      ctx.translate(0, -foot);
      ctx.rotate((1 - out) * 1.2);
      ctx.scale(over, 1);
      ctx.drawImage(pic, -across / 2, -tallness, across, tallness);
    }
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

/** Gold dust in the air, some of it thrown out by the wave at zero. */
function dust(ctx: CanvasRenderingContext2D, s: Scene, past: number | null): void {
  const { f, u } = s;
  for (let i = 0; i < 46; i++) {
    const depth = chance(i, 1);
    const x = (chance(i, 2) + (f.t / 90_000) * (0.4 + depth) + 0.02 * Math.sin(f.t / 2300 + i)) % 1;
    const y = 1 - ((chance(i, 3) + (f.t / 60_000) * (0.3 + depth)) % 1);
    const a = (0.25 + 0.5 * depth) * Math.sin(Math.PI * y) * (0.55 + 0.45 * Math.sin(f.t / 900 + i * 2.4));
    glow(ctx, s.hot, x * f.w, y * f.h, (4 + 9 * depth) * u, a);
  }
  if (past === null || past > 2800) return;
  for (let i = 0; i < 150; i++) {
    const p = past / (1300 + 1500 * chance(i, 5));
    if (p >= 1) continue;
    const a = chance(i, 6) * TURN;
    const r = s.lock * (0.9 + (0.5 + 2.1 * chance(i, 7)) * settle(p));
    const size = (3 + 9 * chance(i, 8)) * u;
    glow(ctx, s.hot, s.x + Math.cos(a) * r, s.y + Math.sin(a) * r + 90 * u * p * p, size, 1.2 * (1 - p));
  }
}

/** The watch's own wheels far behind, turning into each other, large and dim: where they stand, and how large. */
const WORKS = [
  [-800, -190, 250],
  [-500, -400, 130],
  [-690, 330, 170],
  [820, 230, 260],
  [540, 420, 130],
  [700, -330, 170],
] as const;

function works(ctx: CanvasRenderingContext2D, s: Scene): void {
  const pic = wheel(BRONZE, 24, false);
  ctx.globalAlpha = 0.4;
  WORKS.forEach(([a, b, size], i) => {
    // On a tall picture they stand above and below.
    const [x, y] = s.f.h > s.f.w ? [b, a] : [a, b];
    const r = size * s.u;
    ctx.setTransform(1, 0, 0, 1, s.x + x * s.u, s.y + y * s.u);
    ctx.rotate((((i % 3 === 0 ? 1 : -1) * s.run * 9) / size) % TURN);
    ctx.drawImage(pic, -r, -r, 2 * r, 2 * r);
  });
  ctx.globalAlpha = 1;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

/** A picture of the whole screen's size, made once for this scene: laid down as it is, it costs next to nothing. */
const still = (s: Scene, name: string, draw: (ctx: CanvasRenderingContext2D) => void): HTMLCanvasElement =>
  picture(`ring ${name} ${[s.f.w, s.f.h, s.x, s.y, s.u].join()} ${s.hot} ${s.ember}`, s.f.w, s.f.h, draw);
function laid(ctx: CanvasRenderingContext2D, pic: HTMLCanvasElement, a = 1, x = 0, y = 0): void {
  if (a <= 0.004) return;
  ctx.globalAlpha = unit(a);
  ctx.drawImage(pic, x, y);
  ctx.globalAlpha = 1;
}

/**
 * The dial in the innermost ring, `more` light on it. While that ring keeps its place the dial is a still picture at its
 * own size, and only its edge moves with the ring; as it swings or closes, the dial goes with it.
 */
function face(ctx: CanvasRenderingContext2D, s: Scene, p: Placed, more: number): void {
  const { left, past } = s.f;
  const r = p.r - 17 * s.u;
  const free = left === null || left > 10_400;
  if (!free && (past === null ? p.tilt !== 0 : past < 1400)) {
    ctx.setTransform(p.ax, p.ay, p.bx, p.by, s.x, s.y);
    ctx.drawImage(dial(s.metal), -r, -r, 2 * r, 2 * r);
    glow(ctx, DIAL_BLUE, 0, 0, r, more);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    return;
  }
  // A little larger than it is seen: the ring sways.
  const w =
    1.05 * (past === null ? (free ? p.ring.free * s.free : p.ring.lock * s.lock) : p.ring.end * s.lock);
  const h = w * (free ? Math.cos(s.lean) : 1);
  const pic = picture(`ring face ${[w, h].map(Math.round).join()} ${s.metal.join()}`, 2 * w, 2 * h, (c) => {
    c.drawImage(dial(s.metal), 0, 0, 2 * w, 2 * h);
  });
  const ink = ctx.createPattern(pic, 'repeat');
  if (!ink) return;
  ctx.setTransform(p.ax, p.ay, p.bx, p.by, s.x, s.y);
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TURN);
  const [x, y] = [Math.round(s.x - w), Math.round(s.y - h)];
  ctx.setTransform(1, 0, 0, 1, x, y);
  ctx.fillStyle = ink;
  ctx.fill();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const lit = picture(`ring face light ${[w, h].map(Math.round).join()}`, 2 * w, 2 * h, (c, wide, tall) => {
    c.drawImage(light(DIAL_BLUE), 0, 0, wide, tall);
  });
  laid(ctx, lit, more, x, y);
}

/**
 * The wave: a thin ring of light, `r` to its outer edge, soft on both sides. It is laid in flat strokes on each other,
 * each narrower than the last: a picture blown up to the whole screen would cost ten times as much.
 */
function wave(ctx: CanvasRenderingContext2D, s: Scene, r: number, a: number): void {
  if (a <= 0.004) return;
  ctx.setTransform(1, 0, 0, 1, s.x, s.y);
  const line = pen(ctx, 'all');
  const many = 18;
  for (let i = 0; i < many; i++) {
    const at = (i + 0.5) / many;
    const inner = at < 0.3 ? mix(0.74, 0.88, at / 0.3) : mix(0.88, 0.93, (at - 0.3) / 0.7);
    const outer = at < 0.35 ? mix(1, 0.96, at / 0.35) : mix(0.96, 0.93, (at - 0.35) / 0.65);
    const ink = at < 0.3 ? s.hot : tone(s.hot, 0.92);
    line((r * (inner + outer)) / 2, r * (outer - inner), clear(ink, (0.85 / many) * a));
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

/** Dark and soft where a label stands over the numbers: rings pass there, and petals stay. */
function hush(ctx: CanvasRenderingContext2D, f: ShowFrame, a: number): void {
  const pic = picture(`ring hush ${String(Math.round(f.h))}`, f.h * 1.24, f.h * 0.28, (c, w, h) => {
    const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
    [1, 0.94, 0.7, 0.3, 0].forEach((k, i) => {
      g.addColorStop(i / 4, `rgba(3, 6, 18, ${String(k)})`);
    });
    c.setTransform(w / 2, 0, 0, h / 2, w / 2, h / 2);
    c.fillStyle = g;
    c.fillRect(-1, -1, 2, 2);
  });
  ctx.globalCompositeOperation = 'source-atop';
  laid(ctx, pic, a, Math.round(f.w / 2 - f.h * 0.62), Math.round(-f.h * 0.035));
  ctx.globalCompositeOperation = 'source-over';
}

/** Ring of light: a jewelled watch's works, falling into line, opening into a rosette. */
export const ring: DrawShow = (ctx, f) => {
  const s = sceneOf(f);
  const { u, hot } = s;
  const { past } = f;
  const rings = RINGS.map((r, i) => place(s, r, i));
  const [first, arc, collar] = rings;
  if (!first || !arc || !collar) return;
  const last = f.left === null ? 0 : 1 - between(f.left, 0, 60_000);
  // The end drawn small once, unseen, while there is time: its pictures and its brushes are then ready at zero.
  if (past === null && f.left !== null)
    picture(`ring end ${String(f.color)}`, 480, 270, (c, w, h) => {
      ring(c, {
        ...f,
        w,
        h,
        numbers: { x: 40, y: 70, w: 400, h: 130 },
        text: '',
        message: true,
        left: -900,
        past: 900,
      });
    });
  const beats = f.left !== null && f.left <= 10_000 && past === null;
  const beat = beats ? Math.exp(-f.since / 420) : 0;
  const open = past === null ? 0 : settle((past - 200) / 1300);
  const flat = (p: Placed) => p.tilt === 0;
  // The light behind it all, warm in the middle, blue farther out; what the beats and the end add to it.
  laid(
    ctx,
    still(s, 'air', (c) => {
      glow(c, '#2a50c8', s.x, s.y, 1180 * u, 0.36);
      glow(c, s.ember, s.x, s.y, 760 * u, 0.24);
    }),
  );
  works(ctx, s);
  const embers = still(s, 'embers', (c) => {
    glow(c, s.ember, s.x, s.y, 960 * u);
  });
  laid(ctx, embers, 0.2 * last + 0.12 * beat + 0.3 * open);
  if (open > 0)
    laid(
      ctx,
      still(s, 'beams', (c) => {
        const r = 1250 * u;
        c.translate(s.x, s.y);
        c.rotate(0.3);
        c.drawImage(beams(hot), -r, -r, 2 * r, 2 * r);
      }),
      open,
    );
  // Behind: the far halves, the farthest first.
  for (const p of [...rings].reverse()) if (!flat(p)) drawRing(ctx, s, p, p.tilt > 0 ? 1 : 0);
  travellers(ctx, s, rings, false);
  face(ctx, s, first, 0.1 * last + 0.22 * beat);
  // Those in line, and the petals that open out of them.
  for (const p of rings) if (flat(p) && p.ring.lock > 1.3) drawRing(ctx, s, p, 'all');
  if (past !== null) rosette(ctx, s, past, collar.r);
  for (const p of rings) if (flat(p) && p.ring.lock <= 1.3) drawRing(ctx, s, p, 'all');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  // A wave of light runs out from every beat, and the great one from zero.
  const run = past === null ? f.since / 800 : past / 1300;
  ctx.globalCompositeOperation = 'lighter';
  if ((beats || past !== null) && run < 1)
    wave(
      ctx,
      s,
      s.lock * mix(1.1, past === null ? 2.2 : 3.4, settle(run)),
      // It swells for a moment: whole at once, it would only be there.
      (1 - run) * (beats ? 0.5 : 1) * smooth(unit((past ?? f.since) / 60)),
    );
  ctx.globalCompositeOperation = 'source-over';
  if (past !== null) {
    // One light from the upper left over all that gold.
    const over = still(s, 'end light', (c) => {
      const g = c.createLinearGradient(s.x - 500 * u, s.y - 500 * u, s.x + 500 * u, s.y + 500 * u);
      g.addColorStop(0, 'rgba(255, 238, 190, 0.24)');
      g.addColorStop(0.45, 'rgba(255, 238, 190, 0)');
      g.addColorStop(1, 'rgba(30, 8, 0, 0.5)');
      c.fillStyle = g;
      c.fillRect(0, 0, f.w, f.h);
    });
    ctx.globalCompositeOperation = 'source-atop';
    laid(ctx, over, open);
    ctx.globalCompositeOperation = 'source-over';
    if (f.message) quiet(ctx, f, smooth(unit(past / 450)));
  }
  dust(ctx, s, past);
  numbers(ctx, s);
  // Before them: the near halves, the nearest last.
  for (const p of rings) if (!flat(p)) drawRing(ctx, s, p, p.tilt > 0 ? 0 : 1);
  travellers(ctx, s, rings, true);
  // The light at the comet's head and at the arc's, and glints that wander along the metal.
  if (past === null) {
    const head = onRing(s, arc, runner(f));
    glow(ctx, hot, head.x, head.y, 70 * u, 0.9);
    glint(ctx, head.x, head.y, 95 * u, 0.9);
    const end = onRing(s, arc, TOP + TURN * f.share);
    glow(ctx, hot, end.x, end.y, 40 * u, 0.7);
  }
  rings.forEach((p, i) => {
    if (i % 3 !== 0) return;
    const at = onRing(s, p, -2.3 - p.ring.axis + 0.5 * Math.sin(f.t / 3700 + i * 9));
    const a = 0.45 + 0.4 * Math.sin(f.t / 1300 + i * 2.1) + 0.5 * p.heat;
    glint(ctx, at.x, at.y, (70 + 60 * p.heat) * u, a);
  });
  hush(ctx, f, 0.3 + 0.42 * open);
};
