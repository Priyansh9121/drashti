import { type Box, type DrawShow, END_MS, type ShowFrame } from '../frame';
import {
  between,
  cells,
  chance,
  clear,
  glow,
  LABEL_FOOT,
  labelled,
  land,
  lay,
  type Metal,
  METALS,
  metalFor,
  mix,
  picture,
  rises,
  settle,
  smooth,
  type Strike,
  struck,
  tone,
  unit,
} from '../kit';
import { shadeInto, tint } from './matter';

/*
 * The old film: a cinema's leader as a precious thing. Warm paper light between two running film edges, a golden hand
 * that goes round once a second, numbers in dark lacquer rimmed with gold. In the last ten seconds each number is pulled
 * into the gate; at zero the film runs out in a curl of ribbon, the beam opens and a golden star stands. The light of the
 * paper never swings: the hand wipes one second dark and the next one light, so no part of it changes more than once.
 */

const TURN = 2 * Math.PI;

/** What stands where: the film's edges, the paper between them, the leader's circle and the numbers' room. */
interface Gate {
  edge: number;
  paper: Box;
  x: number;
  y: number;
  r: number;
}
function gateOf(f: ShowFrame): Gate {
  const { w, h } = f;
  const edge = Math.min(w * 0.085, h * 0.15);
  const wide = w - 2.1 * edge;
  const tall = Math.min(h * 1.04, wide * 1.3);
  const y = f.numbers.y + f.numbers.h / 2;
  return {
    edge,
    paper: { x: (w - wide) / 2, y: y - tall / 2, w: wide, h: tall },
    x: w / 2,
    y,
    r: Math.min(wide, tall, h * 0.94) * 0.46,
  };
}

/** A soft picture worked out point by point: `at` gives its colour and how much it covers, from -1 to 1 each way. */
function soft(
  name: string,
  w: number,
  h: number,
  at: (x: number, y: number, n: number) => readonly [number, number, number, number],
): HTMLCanvasElement {
  return picture(name, w, h, (ctx) => {
    shadeInto(ctx, (x, y, out) => {
      const [r, g, b, a] = at((x / w) * 2 - 1, (y / h) * 2 - 1, y * w + x);
      tint(out, r, g, b);
      out[3] = 255 * unit(a);
    });
  });
}

/** Ivory paper with light behind it: brightest a little above its middle, browned to its round edge, then nothing. */
const paperOf = () =>
  soft('film paper', 420, 260, (x, y, n) => {
    const out = (Math.abs(x) ** 2.4 + Math.abs(y) ** 2.4) ** (1 / 2.4);
    const dim = smooth(unit(Math.hypot(x * 0.8 + 0.1, y * 0.8 + 0.16)));
    const burnt = smooth(between(out, 0.5, 1));
    const fibre = 5 * (chance(n, 1) - 0.5) + 5 * (chance(Math.floor(n / 5), 2) - 0.5);
    return [
      mix(mix(255, 236, dim), 168, burnt) + fibre,
      mix(mix(238, 204, dim), 88, burnt) + fibre,
      mix(mix(198, 138, dim), 18, burnt ** 0.6) + fibre,
      1 - smooth(between(out, 0.66, 1)),
    ];
  });

/** What is left of its light as it goes out: embers, so it never turns grey. */
const emberOf = () =>
  soft('film ember', 160, 100, (x, y) => {
    const far = Math.hypot(x, y);
    return [255, 150 - 70 * far, 36, 0.75 * (1 - smooth(unit(far)))];
  });

/** Rays all round a point, uneven as light through dust is. */
const raysOf = () =>
  soft('film rays', 360, 360, (x, y) => {
    const round = Math.atan2(y, x);
    const far = Math.hypot(x, y);
    const ray =
      0.5 +
      0.22 * Math.sin(round * 9 + 1) +
      0.18 * Math.sin(round * 14 + 2.6) +
      0.14 * Math.sin(round * 23 + 0.4);
    const a = unit(ray) ** 1.7 * (1 - smooth(unit(far))) * 0.85 + 0.5 * Math.exp(-far * far * 26);
    return [255, 176 + 60 * (1 - far) ** 2, 62 + 120 * (1 - far) ** 3, a];
  });

/** The projector's beam, from beyond the upper right to the paper. */
const beamOf = () =>
  soft('film beam', 240, 240, (x, y) => {
    const [dx, dy] = [1.15 - x, y + 1.25];
    const side = (Math.atan2(dy, dx) - 0.8) / 0.42;
    const far = Math.hypot(dx, dy) / 2.9;
    const streak = 0.8 + 0.2 * Math.sin(side * 13) * Math.sin(side * 5 + 1);
    const edge = unit(6 * (1 - Math.max(Math.abs(x), Math.abs(y))));
    return [255, 200, 104, 0.8 * Math.exp(-((side * 1.5) ** 2)) * streak * (1 - far) ** 0.7 * edge];
  });

/** The film's grain, light and dark specks, 256 px square. */
const grainOf = () =>
  soft('film grain', 256, 256, (_x, _y, n) => {
    const v = chance(n, 5) - 0.5;
    return v > 0 ? [255, 246, 220, v * 0.3] : [40, 18, 4, -v * 0.36];
  });

/** One film edge bends away above and below, as over a drum: its shine, its gold line, its shade. */
const edgeOf = (metal: Metal, w: number, h: number) =>
  picture(
    `film edge|${metal.join()}|${String(Math.round(w))}|${String(Math.round(h))}`,
    w,
    h,
    (ctx, wide, tall) => {
      const base = ctx.createLinearGradient(0, 0, wide, 0);
      ['#2a170a', '#5b3515', '#301a0b', '#1c0f06', '#3c2310', '#170b04'].forEach((ink, i) => {
        base.addColorStop(i / 5, ink);
      });
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, wide, tall);
      for (const x of [0.02, 0.965]) {
        ctx.fillStyle = metal[1];
        ctx.fillRect(x * wide, 0, Math.max(1, wide * 0.018), tall);
      }
      const shine = ctx.createLinearGradient(0, 0, 0, tall);
      const lights = [0, 0, 0.1, 0.34, 0.12, 0, 0, 0.06, 0.16, 0.05, 0];
      lights.forEach((a, i) => {
        shine.addColorStop(i / 10, `rgba(255, 218, 150, ${String(a)})`);
      });
      ctx.fillStyle = shine;
      ctx.fillRect(0, 0, wide, tall);
      ctx.globalCompositeOperation = 'destination-in';
      const ends = ctx.createLinearGradient(0, 0, 0, tall);
      [0, 0.75, 1, 1, 1, 0.75, 0].forEach((a, i) => {
        ends.addColorStop(i / 6, `rgba(0, 0, 0, ${String(a)})`);
      });
      ctx.fillStyle = ends;
      ctx.fillRect(0, 0, wide, tall);
    },
  );

/** The film's edges, left and right, run on by `ran` holes; `end`: how far down its last end has come, 0 to 1. */
function edges(
  ctx: CanvasRenderingContext2D,
  f: ShowFrame,
  gate: Gate,
  metal: Metal,
  ran: number,
  end: number,
) {
  if (end >= 1) return;
  const { h, w } = f;
  const made = edgeOf(metal, gate.edge, h);
  const top = end * h * 1.05;
  const pitch = 0.17;
  const drum = h * 0.56;
  ctx.save();
  if (end > 0) {
    ctx.beginPath();
    ctx.rect(0, top, w, h);
    ctx.clip();
  }
  for (const side of [0, 1]) {
    const x = side === 0 ? gate.edge * 0.12 : w - gate.edge * 1.12;
    ctx.drawImage(made, x, 0);
    const holes = new Path2D();
    const marks = new Path2D();
    const first = Math.floor(ran);
    for (let i = -9; i <= 9; i++) {
      const round = (i + ran - first) * pitch;
      const flat = Math.cos(round);
      if (Math.abs(round) > 1.4) continue;
      const y = h / 2 + drum * Math.sin(round);
      const tall = drum * pitch * 0.52 * flat;
      const wide = gate.edge * 0.4;
      const left = x + gate.edge * (side === 0 ? 0.14 : 0.46);
      holes.roundRect(left, y - tall / 2, wide, tall, Math.min(tall / 2, gate.edge * 0.09));
      // The maker's marks along the picture's side: a small arrow, then bars.
      const n = i - first;
      const at = x + gate.edge * (side === 0 ? 0.72 : 0.18);
      const m = gate.edge * 0.1;
      if (((n % 5) + 5) % 5 === 0) {
        marks.moveTo(at, y - m * flat);
        marks.lineTo(at + m * 1.3, y);
        marks.lineTo(at, y + m * flat);
      } else if (((n % 5) + 5) % 5 < 4) {
        for (let bar = 0; bar < 3; bar++)
          if (chance(n * 3 + bar, 9) > 0.35)
            marks.rect(
              at,
              y + (bar - 1) * m * 1.5 * flat - m * 0.3,
              m * (0.7 + 0.8 * chance(n + bar, 8)),
              m * 0.6 * flat,
            );
      }
    }
    const light = ctx.createLinearGradient(0, 0, 0, h);
    ['rgba(255, 214, 140, 0)', '#f6cf86', '#fff1cc', '#ffe3aa', '#e8b765', 'rgba(230, 170, 90, 0)'].forEach(
      (ink, i) => {
        light.addColorStop(i / 5, ink);
      },
    );
    ctx.fillStyle = light;
    ctx.fill(holes);
    ctx.lineWidth = Math.max(1, gate.edge * 0.022);
    ctx.strokeStyle = 'rgba(20, 8, 0, 0.65)';
    ctx.stroke(holes);
    ctx.fillStyle = '#d98a2b';
    ctx.globalAlpha = 0.8;
    ctx.fill(marks);
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}

/** The leader's lines, made once: a cross, two circles, sixty strokes round them; dark ink with gold beside it. */
const linesOf = (r: number, wide: number, metal: Metal) =>
  picture(
    `film lines|${String(Math.round(r))}|${String(Math.round(wide))}|${metal.join()}`,
    wide,
    r * 2.3,
    (ctx, w, h) => {
      ctx.translate(w / 2, h / 2);
      const thin = Math.max(1, r * 0.009);
      const draw = (ink: string, by: number, path: () => void) => {
        ctx.strokeStyle = ink;
        ctx.lineWidth = thin;
        ctx.save();
        ctx.translate(by, by);
        ctx.beginPath();
        path();
        ctx.stroke();
        ctx.restore();
      };
      const pale = clear(tone(metal[0], 0.3), 0.9);
      const cross = () => {
        ctx.moveTo(-w / 2, 0);
        ctx.lineTo(w / 2, 0);
        ctx.moveTo(0, -h / 2);
        ctx.lineTo(0, h / 2);
      };
      const inner = () => {
        ctx.arc(0, 0, r * 0.86, 0, TURN);
      };
      draw(pale, thin * 0.9, cross);
      draw('rgba(58, 30, 8, 0.78)', 0, cross);
      // The cross ends softly, before the paper does.
      ctx.globalCompositeOperation = 'destination-in';
      const ends = ctx.createRadialGradient(0, 0, r * 0.9, 0, 0, r * 1.12);
      ends.addColorStop(0, '#000000');
      ends.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.save();
      ctx.scale(Math.max(1, (w / 2 / r) * 0.72), 1);
      ctx.fillStyle = ends;
      ctx.fillRect(-w, -h, 2 * w, 2 * h);
      ctx.restore();
      ctx.globalCompositeOperation = 'source-over';
      draw(pale, thin * 0.9, inner);
      draw('rgba(58, 30, 8, 0.78)', 0, inner);
      // The outer circle is a ring of gold, round in itself: dark at its edges, light along its upper left.
      const ring = (wide: number, ink: string | CanvasGradient, by = 0) => {
        ctx.beginPath();
        ctx.arc(by * r, by * r, r, 0, TURN);
        ctx.lineWidth = wide * r;
        ctx.strokeStyle = ink;
        ctx.stroke();
      };
      ring(0.05, 'rgba(110, 50, 4, 0.28)', 0.014);
      ring(0.04, tone(metal[4], -0.45));
      const round = ctx.createLinearGradient(-r * 0.7, -r * 0.7, r * 0.7, r * 0.7);
      [metal[0], metal[1], metal[3], metal[0], metal[3], metal[4]].forEach((ink, i) => {
        round.addColorStop(i / 5, ink);
      });
      ring(0.029, round);
      ring(0.007, clear(metal[0], 0.85), -0.003);
    },
  );

/** The hand, pointing up from its middle: a long blade of gold, a bright edge, a round boss. */
const handOf = (r: number, metal: Metal) =>
  picture(`film hand|${String(Math.round(r))}|${metal.join()}`, r * 0.3, r * 1.3, (ctx, w, h) => {
    ctx.translate(w / 2, h - w / 2);
    const long = r * 1.02;
    const half = r * 0.032;
    ctx.fillStyle = 'rgba(40, 18, 2, 0.35)';
    ctx.beginPath();
    ctx.moveTo(half * 2.6, 0);
    ctx.lineTo(half * 1.6, -long);
    ctx.lineTo(-half, 0);
    ctx.fill();
    for (const [side, ink] of [
      [-1, metal[0]],
      [1, metal[4]],
    ] as const) {
      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.moveTo(0, -long);
      ctx.lineTo(side * half, -long * 0.9);
      ctx.lineTo(side * half * 1.5, 0);
      ctx.lineTo(0, 0);
      ctx.fill();
    }
    const boss = ctx.createRadialGradient(-r * 0.02, -r * 0.025, 0, 0, 0, r * 0.085);
    metal.forEach((ink, i) => {
      boss.addColorStop([0, 0.4, 0.5, 0.75, 1][i] ?? 1, ink);
    });
    ctx.fillStyle = boss;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.085, 0, TURN);
    ctx.fill();
  });

const LACQUER: Strike = { shade: 'rgba(122, 56, 6, 0.042)', rim: 0.05, gloss: 0.36 };
/** The numbers' lacquer: near black, or the operator's own colour made deep enough to read on the paper. */
function inkFor(f: ShowFrame): Metal {
  const c = f.warn ?? f.color;
  if (c === null) return ['#4d2b10', '#241206', '#351c0a', '#160a03', '#080301'];
  return [tone(c, -0.3), tone(c, -0.52), tone(c, -0.4), tone(c, -0.64), tone(c, -0.78)];
}

/** The leader on its paper: the wiped tone, the lines, the hand. `turn` is how far round the hand is, 0 to 1. */
function leader(
  ctx: CanvasRenderingContext2D,
  f: ShowFrame,
  gate: Gate,
  metal: Metal,
  turn: number,
  dark: boolean,
): void {
  const { x, y, r } = gate;
  const up = -TURN / 4;
  const at = up + TURN * turn;
  ctx.beginPath();
  ctx.moveTo(x, y);
  if (dark) ctx.arc(x, y, r, up, at);
  else ctx.arc(x, y, r, at, up + TURN);
  ctx.closePath();
  ctx.fillStyle = 'rgba(134, 84, 8, 0.27)';
  ctx.fill();
  // Close behind the hand its shade is deeper, and goes on past the top without a join.
  const trail = ctx.createConicGradient(at, x, y);
  trail.addColorStop(0, 'rgba(110, 56, 6, 0)');
  trail.addColorStop(0.76, 'rgba(110, 56, 6, 0)');
  trail.addColorStop(1, 'rgba(110, 56, 6, 0.32)');
  ctx.fillStyle = trail;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TURN);
  ctx.fill();
  const lines = linesOf(r, gate.paper.w, metal);
  ctx.drawImage(lines, x - lines.width / 2, y - lines.height / 2);
  // Sixty strokes round the circle: in the last minute each second turns one to gold.
  const gone = f.left === null ? 0 : unit(1 - f.left / 60_000) * 60;
  for (const gold of [false, true]) {
    ctx.beginPath();
    for (let i = 0; i < 60; i++) {
      if (i < gone !== gold) continue;
      const a = up + (TURN * i) / 60;
      const [from, to] = [r * (i % 5 === 0 ? 0.885 : 0.91), r * 0.975];
      ctx.moveTo(x + from * Math.cos(a), y + from * Math.sin(a));
      ctx.lineTo(x + to * Math.cos(a), y + to * Math.sin(a));
    }
    ctx.lineWidth = r * (gold ? 0.034 : 0.012);
    ctx.strokeStyle = gold ? '#7a4708' : 'rgba(58, 30, 8, 0.7)';
    ctx.stroke();
    if (gold) {
      ctx.lineWidth = r * 0.02;
      ctx.strokeStyle = metal[1];
      ctx.stroke();
    }
  }
  const hand = handOf(r, metal);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(TURN * turn);
  ctx.drawImage(hand, -hand.width / 2, hand.width / 2 - hand.height);
  ctx.restore();
}

/** Each of the last ten sends a ring of gold out over the paper. */
function pulse(ctx: CanvasRenderingContext2D, gate: Gate, since: number, loud: number, metal: Metal): void {
  for (const late of [0, 130]) {
    const p = settle((since - late) / 800);
    if (p <= 0 || p >= 1) continue;
    ctx.globalAlpha = (1 - p) * (0.55 + 0.45 * loud);
    ctx.lineWidth = gate.r * 0.05 * (1 - p) + 1;
    ctx.strokeStyle = late === 0 ? metal[3] : metal[1];
    ctx.beginPath();
    ctx.arc(gate.x, gate.y, gate.r * (1 + (0.35 + 0.4 * loud) * p), 0, TURN);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

/** What age has left on the film: grain that moves, two or three scratches that wander, warm light leaking in. */
function age(ctx: CanvasRenderingContext2D, f: ShowFrame, gate: Gate, rise: number): void {
  const { paper } = gate;
  ctx.save();
  ctx.globalCompositeOperation = 'source-atop';
  // Light that leaks in at the paper's sides, slowly up and down it; more of it as the end comes near.
  for (const side of [-1, 1]) {
    const y = gate.y + paper.h * 0.32 * Math.sin(f.t / 5200 + side * 1.4);
    const r = paper.h * (0.42 + 0.06 * Math.sin(f.t / 3700 + side));
    glow(ctx, '#ff8c1e', gate.x + side * paper.w * 0.43, y, r, 0.32 + 0.4 * rise);
  }
  const fill = ctx.createPattern(grainOf(), 'repeat');
  const step = Math.floor(f.t / 80);
  if (fill) {
    const size = Math.max(1, f.h / 700);
    fill.setTransform(new DOMMatrix([size, 0, 0, size, 256 * chance(step, 11), 256 * chance(step, 12)]));
    ctx.fillStyle = fill;
    ctx.fillRect(paper.x, Math.max(0, paper.y), paper.w, Math.min(f.h, paper.h));
  }
  for (let i = 0; i < 3; i++) {
    const wander =
      Math.sin(f.t / (7000 + 3100 * i) + i * 2.1) * 0.13 + Math.sin(f.t / (2900 + 700 * i) + i) * 0.012;
    const x = paper.x + paper.w * ([0.2, 0.77, 0.34][i] ?? 0.5) + paper.w * wander;
    const lean = f.h * 0.01 * Math.sin(f.t / 2300 + i * 3);
    for (const [ink, by] of [
      ['rgba(74, 38, 8, 0.4)', 0],
      ['rgba(255, 250, 230, 0.5)', 1],
    ] as const) {
      ctx.strokeStyle = ink;
      ctx.lineWidth = Math.max(0.7, f.h * 0.0014);
      ctx.beginPath();
      ctx.moveTo(x + by * ctx.lineWidth * 1.4, 0);
      ctx.quadraticCurveTo(
        x + lean + by * ctx.lineWidth * 1.4,
        f.h / 2,
        x - lean + by * ctx.lineWidth * 1.4,
        f.h,
      );
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** Where its time stands. */
export function filmTime(f: ShowFrame): Box {
  const { paper, x } = gateOf(f);
  const w = paper.w * 0.81;
  return { ...f.numbers, x: x - w / 2, w };
}

/** The time in lacquer: a character that changes is pulled down into its place as a frame is. */
function time(
  ctx: CanvasRenderingContext2D,
  f: ShowFrame,
  box: Box,
  face: Metal,
  rim: Metal,
  how?: Strike,
): void {
  for (const cell of cells(f, box)) {
    const p = cell.changed ? unit(f.since / 280) : 1;
    if (p >= 1) {
      lay(ctx, struck(f, cell, face, rim, how), cell);
      continue;
    }
    const down = cell.h * 1.24;
    const at = land(p);
    ctx.save();
    ctx.beginPath();
    ctx.rect(cell.x - cell.h * 0.1, cell.y - cell.h * 0.12, cell.w + cell.h * 0.2, down);
    ctx.clip();
    if (cell.was.trim() !== '')
      lay(ctx, struck(f, { ...cell, ch: cell.was }, face, rim, how), { ...cell, y: cell.y + down * at });
    lay(ctx, struck(f, cell, face, rim, how), { ...cell, y: cell.y - down * (1 - at) });
    ctx.restore();
  }
}

/** How high a number stands under a label, as a share of the height. */
const UNDER_LABEL = 0.268;
/** How long one of the last ten is pulled, and how much it grows in its second. */
const [PULL_MS, GROWS] = [300, 0.03];

/**
 * One of the last ten, as tall as the circle, or as there is room under a label: pulled into the gate, a little askew, and
 * then it stands. The one before is gone in 80 ms: the two lie over each other for two frames at most.
 */
function single(ctx: CanvasRenderingContext2D, f: ShowFrame, gate: Gate, n: number, since: number): void {
  const [face, rim] = [inkFor(f), metalFor(f)];
  const under = labelled(f);
  const room = under
    ? (gate.y - f.h * UNDER_LABEL) / ((rises(ctx, f) + LACQUER.rim / 2) * (1 + GROWS))
    : Infinity;
  const tall = Math.min(gate.r * 1.86, f.h * 0.88, room);
  const box = { x: gate.x - gate.paper.w * 0.46, y: gate.y - tall / 2, w: gate.paper.w * 0.92, h: tall };
  const show = (value: number, by: number, size: number, a: number) => {
    if (a <= 0) return;
    ctx.globalAlpha = a;
    for (const cell of cells({ ...f, text: String(value), was: '' }, box))
      lay(ctx, struck(f, cell, face, rim, LACQUER), { ...cell, y: cell.y + by }, size);
    ctx.globalAlpha = 1;
  };
  const at = land(since / PULL_MS);
  if (n < 10) show(n + 1, tall * 0.7 * settle(since / 220), 1.03, 1 - smooth(unit(since / 80)));
  if (n > 0)
    show(
      n,
      -tall * (under ? 0.2 : 0.3) * (1 - at),
      1 + GROWS * smooth(unit(since / 1000)),
      smooth(between(since, 10, 85)),
    );
}

/** The way the film falls at the end, seen from above: a long wave, then a curl wound close. In shares of a height. */
const FALL = (() => {
  const points: { x: number; z: number; round: number }[] = [];
  const steps = 200;
  let [x, z] = [0, 0];
  for (let i = 0; i <= steps; i++) {
    const s = i / steps;
    const q = between(s, 0.42, 1);
    const round = 0.8 * Math.sin(s * 11) * (1 - q) + 15 * q ** 1.45;
    points.push({ x, z, round });
    x += (Math.cos(round) * 3.4) / steps;
    z += (Math.sin(round) * 3.4) / steps;
  }
  return points;
})();

/** The film run out of the gate: `p` 0 to 1 it comes, waves and lies still, standing on its edge in a curl. */
function ribbon(ctx: CanvasRenderingContext2D, f: ShowFrame, gate: Gate, p: number, metal: Metal): void {
  const size = Math.min(f.h, f.w * 0.62);
  const wide = size * 0.115;
  const [x0, y0] = [f.w / 2 - size * 1.02, Math.min(f.h * 0.77, gate.y + size * 0.4)];
  const head = settle(p * 1.06) * (FALL.length - 1);
  const calm = 1 - settle(p);
  // Its pictures run on smoothly, never from one piece to the next: `ran` whole pieces, and `part` of one.
  const ran = Math.floor(26 * settle(p));
  const part = 26 * settle(p) - ran;
  const at = (i: number) => {
    const point = FALL[i] ?? { x: 0, z: 0, round: 0 };
    const near = 1 + 0.55 * point.z;
    // It waves as it comes, less and less towards the curl, which holds its shape.
    const wave = calm * (1 - between(i, 70, 125)) * size * 0.16 * Math.sin(i * 0.09 - p * 9);
    return {
      ...point,
      x: x0 + point.x * size * (1 - 0.05 * calm),
      y: y0 + point.z * size * 0.36 + wave,
      half: (wide * near) / 2,
      lean:
        0.06 * Math.sin(i * 0.05 + 1) + 0.25 * calm * (1 - between(i, 70, 125)) * Math.sin(i * 0.07 + p * 5),
    };
  };
  const pieces = Array.from({ length: Math.floor(head) }, (_, i) => i).sort(
    (a, b) => (FALL[a]?.z ?? 0) - (FALL[b]?.z ?? 0),
  );
  const quad = (
    a: ReturnType<typeof at>,
    b: ReturnType<typeof at>,
    from: number,
    to: number,
    s0 = 0,
    s1 = 1,
  ) => {
    const spot = (k: number, v: number) => {
      const [x, y, half, lean] = [
        mix(a.x, b.x, k),
        mix(a.y, b.y, k),
        mix(a.half, b.half, k),
        mix(a.lean, b.lean, k),
      ];
      return [x + v * half * lean, y + v * half] as const;
    };
    ctx.beginPath();
    ctx.moveTo(...spot(s0, from));
    ctx.lineTo(...spot(s1, from));
    ctx.lineTo(...spot(s1, to));
    ctx.lineTo(...spot(s0, to));
    ctx.closePath();
  };
  for (const i of pieces) {
    const [a, b] = [at(i), at(i + 1)];
    // Lit from the upper left: a side turned that way shines, one turned away is nearly black.
    const face = Math.sin(a.round - 0.9);
    const shine = Math.max(0, face) ** 3 + 0.7 * Math.max(0, -face) ** 6;
    ctx.fillStyle = tone('#4a2a10', face > 0 ? 0.32 * shine : -0.35 + 0.5 * shine);
    quad(a, b, -1, 1, -0.06, 1.06);
    ctx.fill();
    const n = i + ran;
    ctx.fillStyle = tone('#d99f45', shine > 0.35 ? (shine - 0.35) * 0.95 : (shine - 0.35) * 1.25);
    const [here, next] = [n % 6 !== 0, (n + 1) % 6 !== 0];
    if (here || next) {
      quad(a, b, -0.5, 0.5, here ? -0.04 : 1 - part, next ? 1.04 : 1 - part);
      ctx.fill();
    }
    ctx.fillStyle = '#ffe6ac';
    // A hole may lie over the join of two pieces: this one draws its own share of it.
    for (const from of [0.25 - part, 1.25 - part]) {
      const [s0, s1] = [Math.max(0, from), Math.min(1, from + 0.53)];
      if (s1 <= s0) continue;
      for (const v of [-0.78, 0.78]) {
        quad(a, b, v - 0.12, v + 0.12, s0, s1);
        ctx.fill();
      }
    }
    ctx.fillStyle = metal[1];
    for (const v of [-0.98, 0.98]) {
      quad(a, b, v - 0.03, v + 0.03, -0.05, 1.05);
      ctx.fill();
    }
  }
}

/** A star of gold with ten faces, each lit by where it leans, made once. */
const starOf = (r: number, metal: Metal) =>
  picture(`film star|${String(Math.round(r))}|${metal.join()}`, r * 2.3, r * 2.3, (ctx, w) => {
    ctx.translate(w / 2, w / 2);
    const tip = (i: number, size = 1) => {
      const a = -TURN / 4 + (TURN * i) / 10;
      const far = (i % 2 === 0 ? r : r * 0.44) * size;
      return [far * Math.cos(a), far * Math.sin(a)] as const;
    };
    const outline = (size: number) => {
      ctx.beginPath();
      for (let i = 0; i < 10; i++) ctx.lineTo(...tip(i, size));
      ctx.closePath();
    };
    ctx.lineJoin = 'round';
    ctx.strokeStyle = tone(metal[4], -0.5);
    ctx.lineWidth = r * 0.09;
    outline(0.97);
    ctx.stroke();
    for (let i = 0; i < 10; i++) {
      const a = -TURN / 4 + (TURN * (i + 0.5)) / 10 + (i % 2 === 0 ? 0.62 : -0.62);
      const lit = 0.5 + 0.5 * Math.cos(a - (-TURN * 3) / 8);
      const [near, far] = [tip(i), tip(i + 1)];
      const face = ctx.createLinearGradient(0, 0, ...(i % 2 === 0 ? near : far));
      const ink =
        lit > 0.5
          ? tone(metal[1], (lit - 0.5) * 1.5)
          : tone(lit > 0.25 ? metal[3] : metal[4], (lit - 0.35) * 0.5);
      face.addColorStop(0, tone(ink, 0.25));
      face.addColorStop(0.5, ink);
      face.addColorStop(1, tone(ink, lit > 0.5 ? 0.35 : -0.25));
      ctx.fillStyle = face;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(...near);
      ctx.lineTo(...far);
      ctx.closePath();
      ctx.fill();
    }
    outline(1);
    ctx.lineWidth = r * 0.025;
    ctx.strokeStyle = metal[0];
    ctx.stroke();
  });

/** Where the time stands at the end: lower than before, under the star. */
function lowOf(f: ShowFrame, gate: Gate): Box {
  const { y, h } = f.numbers;
  const w = gate.paper.w * 0.81;
  return { x: gate.x - w / 2, y: y + h * 0.2, w, h: h * 0.72 };
}
/** The star's middle and how far its points reach: over the time, and as large as there is room under a label. */
function starIn(ctx: CanvasRenderingContext2D, f: ShowFrame, gate: Gate): { y: number; r: number } {
  const r = Math.min(f.w, f.h) * 0.115;
  if (!labelled(f)) return { y: f.h * (f.w > f.h ? 0.285 : 0.24), r };
  const low = lowOf(f, gate);
  // As tall as the digits of any time are there.
  const digits = cells({ ...f, text: '0:00' }, low)[0]?.h ?? low.h;
  const [from, to] = [f.h * LABEL_FOOT, low.y + low.h / 2 - rises(ctx, f) * digits];
  // From its upper point to its lower two, and a little more as it lands.
  const tall = 1.81 * 1.12;
  const own = Math.min(r, (to - from) / tall);
  return { y: (from + to + (1 - 0.81) * own) / 2, r: own };
}

/** The end: the beam opens to a whole sun of rays, the film falls, the star comes to its place. */
function finale(ctx: CanvasRenderingContext2D, f: ShowFrame, gate: Gate, past: number, metal: Metal): void {
  const { y, r } = starIn(ctx, f, gate);
  const top = { x: gate.x, y };
  const open = smooth(between(past, 250, 1500));
  const size = Math.max(f.w, f.h) * 0.78;
  // First a narrow shaft, then it opens to both sides until it is a whole sun.
  ctx.save();
  ctx.translate(top.x, top.y);
  ctx.scale(mix(0.05, 1, open), 1);
  ctx.rotate(0.12 * settle(past / END_MS) + f.t / 60_000);
  ctx.globalAlpha = settle(past / 700) * mix(1, 0.72, smooth(between(past, 1500, END_MS)));
  ctx.drawImage(raysOf(), -size, -size, 2 * size, 2 * size);
  ctx.restore();
  ribbon(ctx, f, gate, between(past, 350, 2500), metal);
  const come = land(between(past, 800, 1700));
  if (come > 0) {
    const made = starOf(r, metal);
    const spin = Math.cos((1 - settle(between(past, 800, 2300))) * TURN * 1.5);
    glow(ctx, metal[1], top.x, top.y, r * 2.2 * come, 0.7);
    ctx.save();
    ctx.translate(top.x, top.y);
    ctx.scale(come * (Math.abs(spin) < 0.1 ? 0.1 : spin), come);
    ctx.drawImage(made, -made.width / 2, -made.height / 2);
    ctx.restore();
  }
}

/** Gold dust in the beam: it hangs and wanders where the light is, off the paper more than on it. */
function dust(ctx: CanvasRenderingContext2D, f: ShowFrame, gate: Gate, rise: number): void {
  for (let i = 0; i < 56 + 30 * rise; i++) {
    const deep = 0.5 + chance(i, 20);
    const x = (chance(i, 21) - (f.t / 80_000) * deep + 2000) % 1;
    const y = (chance(i, 22) + (f.t / 60_000) * deep + 0.012 * Math.sin(f.t / 1500 + i)) % 1;
    const off = Math.hypot((x - 0.5) * 2.1, (y - 0.5) * 1.5);
    const seen =
      unit((off - 0.62) * 3) * Math.sin(Math.PI * unit(x)) ** 0.3 * Math.sin(Math.PI * unit(y)) ** 0.5;
    const twinkle = 0.5 + 0.5 * Math.sin(f.t / (600 + 700 * chance(i, 23)) + i * 2.4);
    glow(ctx, '#ffd98a', x * f.w, y * f.h, gate.edge * (0.04 + 0.1 * chance(i, 24) * deep), seen * twinkle);
  }
}

export const film: DrawShow = (ctx, f) => {
  const gate = gateOf(f);
  const metal = f.color === null ? METALS.gold : metalFor({ ...f, warn: null });
  const { left } = f;
  const past = f.past === null ? null : Math.min(f.past, END_MS);
  // The film's own clock: its whole seconds are those of the time, so the hand is at the top as the number changes.
  const runs = f.counted ?? (Number.isFinite(f.since) ? f.since : f.t);
  const clock = left === null ? runs : 360_000_000 - left;
  const turn = past === null ? (clock % 1000) / 1000 : 1;
  const second = Math.floor(clock / 1000) - (past === null ? 0 : 1);
  const rise = left === null ? 0 : between(left, 60_000, 10_000);
  const last = past === null && left !== null && left <= 10_000;
  const n = left === null ? 0 : Math.ceil(left / 1000);
  // Started, paused or drawn once, its number stands: come long since, and nothing of the one before it.
  const since = Math.min(past ?? f.since, 1000);

  // The edges run on, quicker in the last minute, and in the last ten seconds a pull with each number.
  const quick = left === null ? 0 : Math.max(0, 60_000 - left);
  const pulls = left === null || left > 10_000 ? 0 : 10 - Math.max(0, n) + settle(since / 340);
  const ran = (left === null ? (f.counted ?? f.t) : -left) * 0.0009 + 3e-8 * quick * quick + 2 * pulls + 9000;

  // The paper's light goes, sooner where a message comes white upon it.
  const paper = past === null ? 1 : 1 - smooth(f.message ? between(past, 60, 420) : between(past, 150, 600));
  if (past !== null) {
    const ember = smooth(unit(past / 300)) * (1 - smooth(between(past, 500, 2300)));
    ctx.globalAlpha = ember;
    if (ember > 0) ctx.drawImage(emberOf(), gate.paper.x, gate.paper.y, gate.paper.w, gate.paper.h);
    ctx.globalAlpha = 1;
    finale(ctx, f, gate, past, metal);
  }
  ctx.globalAlpha = (0.75 + 0.25 * rise) * (past === null ? 1 : 0.4 + 0.6 * paper);
  ctx.drawImage(beamOf(), f.w * 0.3, -f.h * 0.05, f.w * 0.72, f.h * 0.95);
  ctx.globalAlpha = 1;
  edges(ctx, f, gate, metal, ran, past === null ? 0 : between(past, 150, 1150) ** 2);

  if (paper > 0) {
    ctx.save();
    // The gate is never quite still, and each of the last ten numbers sets it a little askew.
    const askew = last ? Math.exp(-since / 190) * Math.cos(since / 62) * (n % 2 === 0 ? 1 : -1) : 0;
    ctx.translate(gate.x, gate.y);
    ctx.rotate(0.022 * askew + 0.0012 * Math.sin(f.t / 1900));
    ctx.translate(f.h * 0.0012 * Math.sin(f.t / 830), f.h * (0.0014 * Math.sin(f.t / 1130) + 0.008 * askew));
    ctx.translate(-gate.x, -gate.y);
    const { paper: at } = gate;
    ctx.globalAlpha = paper;
    ctx.drawImage(paperOf(), at.x, at.y, at.w, at.h);
    const closing = past === null ? 1 : 1 - settle(past / 700);
    if (closing > 0.02) {
      ctx.globalAlpha = paper * Math.min(1, closing * 2);
      ctx.translate(gate.x, gate.y);
      ctx.scale(closing, closing);
      ctx.translate(-gate.x, -gate.y);
      leader(ctx, f, gate, metal, turn, second % 2 === 0);
    }
    if (last) pulse(ctx, gate, since, 1 - n / 11, metal);
    ctx.restore();
    age(ctx, f, gate, rise);
    if (last || (past !== null && past < 120)) {
      ctx.save();
      if (labelled(f) && since < PULL_MS) {
        // It is pulled in from behind the label's foot, never over the words.
        ctx.beginPath();
        ctx.rect(0, f.h * LABEL_FOOT, f.w, f.h);
        ctx.clip();
      }
      ctx.translate(gate.x, gate.y);
      ctx.rotate(0.03 * askew);
      ctx.translate(-gate.x, -gate.y);
      single(ctx, f, gate, past === null ? n : 0, past ?? since);
      ctx.restore();
    }
  }
  dust(ctx, f, gate, rise);

  const box = filmTime(f);
  if (last && n === 10 && f.since < 80) {
    // The time that stood there leaves as each number after it does.
    ctx.globalAlpha = 1 - smooth(f.since / 80);
    const low = { ...box, y: box.y + box.h * 0.7 * settle(f.since / 220) };
    time(ctx, { ...f, text: f.was }, low, inkFor(f), metalFor(f), LACQUER);
    ctx.globalAlpha = 1;
  }
  if (past === null) {
    if (!last) time(ctx, f, box, inkFor(f), metalFor(f), LACQUER);
  } else if (f.text !== '') {
    ctx.globalAlpha = smooth(between(past, 1000, 1400));
    const gold = metalFor(f);
    time(ctx, { ...f, since: Infinity }, lowOf(f, gate), gold, gold);
    ctx.globalAlpha = 1;
  }
};
