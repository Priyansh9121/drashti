import { art } from '../art';
import { type Box, type DrawShow, END_MS, type ShowFrame } from '../frame';
import {
  between,
  type Cell,
  cells,
  clear,
  glow,
  labelled,
  lastSecond,
  type Metal,
  metalFor,
  mix,
  picture,
  quiet,
  quietLabel,
  resting,
  settle,
  sheen,
  smooth,
  sparkle,
  unit,
} from '../kit';
import { softEdges } from '../others/matter';
import balanceFile from '../rendered-pictures/watch/balance.webp';
import bridgeFile from '../rendered-pictures/watch/bridge.webp';
import cageFile from '../rendered-pictures/watch/cage.webp';
import cocksFile from '../rendered-pictures/watch/cocks.webp';
import dialFile from '../rendered-pictures/watch/dial.webp';
import flankFile from '../rendered-pictures/watch/flank.webp';
import goldFile from '../rendered-pictures/watch/gold.webp';
import roseFile from '../rendered-pictures/watch/rose.webp';
import steelFile from '../rendered-pictures/watch/steel.webp';
import { satin } from '../parts/satin';
import { BEAT, half, type Part, shown, TRAINS, turnOf, WHEELS } from './watch-train';

/*
 * Grand watch (alpha.31): the open movement of a master's watch, close up. Its wheels have true teeth: they mesh, and
 * turn at the ratios of their teeth, all driven by one beat of six ticks a second; so does the hand of the seconds, whose
 * wheel stands under it. A thread of gold light grows round the dial with the time that is over. In the last ten seconds
 * the whole movement holds its breath and makes one clean jump a second; at zero both hands meet at twelve, the thread
 * closes, a light runs once round the bezel, and the watch stands still.
 *
 * The parts are our own, rendered in Blender with one light from the upper left. A wheel looks the same after each of
 * its spokes, so a few pictures over one spoke hold every place it can stand in with the light where it is: the nearest
 * is turned by what is missing, and hands over to the next.
 */

const ART = art('watch', {
  flank: flankFile,
  cocks: cocksFile,
  dial: dialFile,
  gold: goldFile,
  steel: steelFile,
  rose: roseFile,
  cage: cageFile,
  balance: balanceFile,
  bridge: bridgeFile,
});

const TURN = 2 * Math.PI;
const TOP = -Math.PI / 2;
/** The movement round the watch: its picture is 3.56 by 2 units, the middle at 0. */
const FLANK = { w: 3.56, h: 2 };
/** Where its arms stand in their picture: a piece from each side. */
const COCKS = 0.3;
/** The dial in its radii: its picture's half width, the wheel of the seconds, the light's groove, and the cage at six. */
const DIAL = { half: 1.07, wheel: 0.7, inner: 0.772, groove: 0.872, bezel: 0.955 };
const CAGE = { y: 0.6, r: 0.285, rim: 0.322 };

const NUMERALS: Metal = ['#fffaf0', '#f6dda6', '#fff1cc', '#d9a650', '#80501a'];
const HAND: Metal = ['#fff2c8', '#efc067', '#ffe1a0', '#a96a24', '#4e2a0a'];
const STEEL: Metal = ['#ffffff', '#ccd2dc', '#eef1f6', '#7f8796', '#2c313c'];
const LIGHT = '#ffc76a';

interface Scene {
  f: ShowFrame;
  /** The dial: its middle and its radius. */
  x: number;
  y: number;
  r: number;
  /** Seconds to twelve, as the movement shows them: in ticks. */
  sec: number;
  /** How far into the last minute it is, 0 to 1: its light grows with it. */
  minute: number;
  /** The end's own time, which comes to rest. */
  past: number | null;
}

function sceneOf(f: ShowFrame): Scene {
  const under = labelled(f);
  return {
    f,
    x: f.w / 2,
    y: f.h * (under ? 0.626 : 0.5),
    r: Math.min(f.w * 0.47, f.h * (under ? 0.36 : 0.485)),
    sec: shown(f),
    minute: f.left === null ? 0 : smooth(1 - between(f.left, 10_000, 60_000)),
    past: f.past === null ? null : resting(f.past),
  };
}

/** Where a row of the time stands: a little above the middle, so that the cage is seen under it. */
function rowOf(s: Scene, text: string, alone: boolean): Box {
  // As large as the operator asks, within what leaves the cage and the hands in sight.
  const asked = Math.min(alone ? 1 : 1.12, Math.max(0.6, s.f.numbers.h / s.f.h / 0.46));
  const h = s.r * asked * (alone ? (text.length > 1 ? 0.92 : 1.06) : 0.72);
  const w = s.f.w * 0.8;
  return { x: s.x - w / 2, y: s.y - s.r * 0.07 - h / 2, w, h };
}
/** Between two numerals, a share of their height: each stands in a well of its own. */
export const GAP = 0.07;
/** Where its time stands: on its bridge. */
export const watchTime = (f: ShowFrame): Box => rowOf(sceneOf(f), f.text, false);

/** A part turned by `angle`, its middle at 0: the light stays where it is. */
function turned(ctx: CanvasRenderingContext2D, part: Part, angle: number, size: number): void {
  const { spokes, views } = WHEELS[part];
  const one = TURN / spokes / views;
  const at = (((angle / one) % views) + views) % views;
  const k = Math.floor(at);
  const p = at - k;
  const high = ART[part].height;
  const lay = (view: number, turn: number, a: number): void => {
    if (a <= 0) return;
    ctx.save();
    ctx.rotate(turn);
    ctx.globalAlpha = a;
    ctx.drawImage(ART[part], (view % views) * high, 0, high, high, -size, -size, 2 * size, 2 * size);
    ctx.restore();
  };
  const next = smooth(between(p, 0.3, 0.7));
  if (next < 1) lay(k, p * one, 1);
  lay(k + 1, (p - 1) * one, next);
}

/** The movement on both sides of the watch: plates, wheels that mesh, and the arms that hold them. */
function flanks(ctx: CanvasRenderingContext2D, s: Scene): void {
  const { w, h } = s.f;
  const tall = h > w;
  const u = tall ? Math.max(h / FLANK.w, w / FLANK.h) : Math.max(w / FLANK.w, h / FLANK.h);
  ctx.save();
  ctx.translate(w / 2, h / 2);
  if (tall) ctx.rotate(Math.PI / 2);
  const [wide, high] = [FLANK.w * u, FLANK.h * u];
  const plate = picture(`watch flank ${String(Math.round(wide))}`, wide, high, (on, a, b) => {
    on.drawImage(ART.flank, 0, 0, a, b);
  });
  // On whole pixels: laid down as it is.
  const [a, b] = tall ? [h / 2, w / 2] : [w / 2, h / 2];
  ctx.drawImage(plate, Math.round(a - plate.width / 2) - a, Math.round(b - plate.height / 2) - b);
  for (const one of TRAINS) {
    ctx.save();
    ctx.translate(one.x * u, one.y * u);
    turned(ctx, one.part, turnOf(one, s.sec), half(one.part) * u);
    ctx.restore();
  }
  const { width, height } = ART.cocks;
  ctx.drawImage(ART.cocks, 0, 0, width / 2, height, -wide / 2, -high / 2, wide * COCKS, high);
  ctx.drawImage(
    ART.cocks,
    width / 2,
    0,
    width / 2,
    height,
    wide * (0.5 - COCKS),
    -high / 2,
    wide * COCKS,
    high,
  );
  ctx.restore();
}

/** What lies over the flanks, so that the watch and its time come first: a shade, deeper towards the edges. */
const shade = (w: number, h: number, x: number, y: number, r: number): HTMLCanvasElement =>
  picture(`watch shade ${[w, h, y, r].map(Math.round).join()}`, w / 4, h / 4, (ctx, a, b) => {
    ctx.scale(a / w, b / h);
    const g = ctx.createRadialGradient(x, y, r * 0.9, x, y, Math.hypot(w, h) * 0.56);
    g.addColorStop(0, 'rgba(10, 7, 9, 0.10)');
    g.addColorStop(0.5, 'rgba(10, 7, 9, 0.38)');
    g.addColorStop(1, 'rgba(8, 6, 9, 0.84)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });

/** The turning cage at six: the balance swings in it on its spring, six times a second. */
function cage(ctx: CanvasRenderingContext2D, s: Scene): void {
  const { f, r, past } = s;
  const ticks = (f.left ?? f.counted ?? f.t) / 1000;
  const swing = 2 * Math.sin(ticks * BEAT * Math.PI) * (past === null ? 1 : 1 - smooth(unit(past / 2200)));
  ctx.save();
  ctx.translate(s.x, s.y + CAGE.y * r);
  ctx.save();
  ctx.rotate(swing);
  const wide = CAGE.r * 0.9 * r;
  ctx.drawImage(ART.balance, -wide, -wide, 2 * wide, 2 * wide);
  ctx.restore();
  // The spring breathes as the balance winds it.
  ctx.beginPath();
  for (let i = 0; i <= 120; i++) {
    const p = i / 120;
    const a = 1.2 + p * 5 * TURN + swing * (1 - p);
    const far = r * CAGE.r * mix(0.12, 0.5, p ** 0.9);
    ctx.lineTo(far * Math.cos(a), far * Math.sin(a));
  }
  ctx.strokeStyle = '#86a4e8';
  ctx.lineWidth = Math.max(0.6, r * 0.0042);
  ctx.stroke();
  turned(ctx, 'cage', (s.sec / 60) * TURN * 2, CAGE.r * 1.02 * r);
  ctx.restore();
}

/** One hand, widest at `belly`: two long faces that meet in a ridge, each as bright as it is turned to the light. */
function hand(
  ctx: CanvasRenderingContext2D,
  s: Scene,
  turn: number,
  long: number,
  wide: number,
  belly: number,
  metal: Metal,
): void {
  const { r } = s;
  const [ux, uy] = [Math.sin(turn), -Math.cos(turn)];
  const at = (far: number, side: number, by = 0): [number, number] => [
    s.x + (ux * far - uy * side) * r + by,
    s.y + (uy * far + ux * side) * r + by,
  ];
  /** One face; or, moved `by` a little, both as one. */
  const outline = (side: number, by = 0): void => {
    ctx.beginPath();
    ctx.moveTo(...at(0, 0, by));
    ctx.lineTo(...at(0, wide * 0.4 * side, by));
    ctx.lineTo(...at(belly, wide * side, by));
    ctx.lineTo(...at(long, 0, by));
    if (by) {
      ctx.lineTo(...at(belly, -wide * side, by));
      ctx.lineTo(...at(0, -wide * 0.4 * side, by));
    }
    ctx.closePath();
  };
  ctx.fillStyle = 'rgba(2, 4, 12, 0.5)';
  outline(1, r * 0.016);
  ctx.fill();
  for (const side of [1, -1]) {
    // Its face looks away from the ridge: (-uy, ux) times its side. The light comes from the upper left.
    const lit = (uy * side * 0.6 - ux * side * 0.8) * 0.5 + 0.5;
    ctx.fillStyle = sheen(metal, 0.12 + 0.86 * lit);
    outline(side);
    ctx.fill();
  }
  // The ridge itself catches the light, and the edges are cut clean.
  ctx.strokeStyle = 'rgba(8, 10, 20, 0.7)';
  ctx.lineWidth = Math.max(0.5, r * 0.0035);
  outline(1, 0.001);
  ctx.stroke();
  ctx.strokeStyle = sheen(metal, 1);
  ctx.beginPath();
  ctx.moveTo(...at(0, 0));
  ctx.lineTo(...at(long * 0.985, 0));
  ctx.stroke();
}

/** The thread of light round the blue ring: as much of it as the time that is over. */
function thread(ctx: CanvasRenderingContext2D, s: Scene, pulse: number): void {
  const { f, x, y, r, past } = s;
  const over = past !== null ? 1 : f.left === null ? 0 : 1 - f.share;
  if (over <= 0) return;
  ctx.save();
  // It goes behind the cage at six.
  ctx.beginPath();
  ctx.rect(x - 2 * r, y - 2 * r, 4 * r, 4 * r);
  ctx.arc(x, y + CAGE.y * r, CAGE.rim * r, 0, TURN);
  ctx.clip('evenodd');
  ctx.globalCompositeOperation = 'screen';
  // Bright in its middle, and softly less to either side.
  const grown = s.minute + 0.5 * pulse;
  const band = 0.06 * r;
  const g = ctx.createRadialGradient(x, y, DIAL.groove * r - band, x, y, DIAL.groove * r + band);
  for (let i = -8; i <= 8; i++) {
    const far = Math.abs(i) / 8;
    const soft = (0.34 + 0.16 * grown) * (1 - far) ** 2 + (far < 0.13 ? 0.62 : far < 0.3 ? 0.1 : 0);
    g.addColorStop((i + 8) / 16, clear(LIGHT, unit(soft)));
  }
  ctx.strokeStyle = g;
  ctx.lineWidth = 2 * band;
  ctx.beginPath();
  ctx.arc(x, y, DIAL.groove * r, TOP, TOP + TURN * over);
  ctx.stroke();
  const at = TOP + TURN * over;
  if (past === null)
    glow(
      ctx,
      LIGHT,
      x + Math.cos(at) * DIAL.groove * r,
      y + Math.sin(at) * DIAL.groove * r,
      r * (0.1 + 0.05 * grown),
    );
  ctx.restore();
}

/** The minute a count up has counted to, or a clock shows; a countdown's goes with its seconds. */
function minuteOf(f: ShowFrame): number | null {
  if (f.left !== null) return null;
  if (f.counted !== null) return f.counted / 60_000;
  return Number(/:(\d\d)/u.exec(f.text)?.[1] ?? 0);
}

/** The dial, all that turns in it, the light of the time that is over, and the hands. */
function dial(ctx: CanvasRenderingContext2D, s: Scene, pulse: number): void {
  const { f, x, y, r } = s;
  const wide = DIAL.half * r;
  const face = picture(`watch dial ${String(Math.round(r))}`, 2 * wide, 2 * wide, (on, a, b) => {
    on.imageSmoothingQuality = 'high';
    on.drawImage(ART.dial, 0, 0, a, b);
  });
  ctx.drawImage(face, Math.round(x - face.width / 2), Math.round(y - face.height / 2));
  ctx.save();
  // Under the chapter ring, and under the cage's black mirror.
  ctx.beginPath();
  ctx.arc(x, y, DIAL.inner * r, 0, TURN);
  ctx.arc(x, y + CAGE.y * r, CAGE.rim * r, 0, TURN);
  ctx.clip('evenodd');
  ctx.translate(x, y);
  turned(ctx, 'gold', -(s.sec / 60) * TURN, ((DIAL.wheel * half('gold')) / 0.6) * r);
  ctx.restore();
  thread(ctx, s, pulse);
  cage(ctx, s);
  // The ruby in the cage is lit by each of the last ticks.
  if (pulse > 0.01) glow(ctx, '#ff4a2a', x, y + CAGE.y * r, r * 0.13, 0.85 * pulse);
  hand(ctx, s, ((minuteOf(f) ?? -s.sec / 60) / 60) * TURN, 0.72, 0.05, 0.4, HAND);
  const sweep = (-s.sec / 60) * TURN;
  hand(ctx, s, sweep, 0.868, 0.044, 0.62, STEEL);
  // Each of the last ticks gleams at its point.
  if (pulse > 0.01)
    glow(ctx, LIGHT, x + Math.sin(sweep) * 0.85 * r, y - Math.cos(sweep) * 0.85 * r, r * 0.2, pulse);
}

/** Where the light on the bezel is at zero: it runs once round from twelve; and how strong it is. */
const runOf = (past: number): { head: number; run: number; strong: number } => {
  const run = smooth(between(past, 60, 1650));
  return {
    head: TOP + TURN * run,
    run,
    strong: smooth(unit(past / 180)) * (1 - smooth(between(past, 1500, 2700))),
  };
};
/** The bezel's own light: it warms through the last minute; at zero a light runs once round it, and stays on it. */
function bezel(ctx: CanvasRenderingContext2D, s: Scene, pulse: number): void {
  const { x, y, r } = s;
  const { head, run, strong } = runOf(s.past ?? 0);
  const warm =
    0.2 * s.minute + 0.14 * pulse + (s.past === null ? 0 : 0.2 * smooth(between(s.past, 700, 2600)));
  if (warm <= 0.004 && strong <= 0) return;
  const g = ctx.createConicGradient(head - TURN, x, y);
  g.addColorStop(0, clear('#fff0d2', warm));
  g.addColorStop(Math.max(0.001, 1 - 0.6 * unit(run * 1.6)), clear('#fff0d2', warm));
  g.addColorStop(0.985, clear('#fffaf0', Math.max(warm, strong)));
  g.addColorStop(1, clear('#fff0d2', warm));
  ctx.strokeStyle = g;
  ctx.lineWidth = r * 0.088;
  ctx.beginPath();
  ctx.arc(x, y, r * DIAL.bezel, 0, TURN);
  // The metal's own light, more of it: it keeps its flutes and its colour.
  ctx.globalCompositeOperation = 'overlay';
  ctx.stroke();
  ctx.globalAlpha = 0.45;
  ctx.globalCompositeOperation = 'screen';
  ctx.stroke();
  ctx.globalAlpha = 1;
  if (strong > 0.01) {
    const [a, b] = [x + Math.cos(head) * r * DIAL.bezel, y + Math.sin(head) * r * DIAL.bezel];
    glow(ctx, LIGHT, a, b, r * 0.55, strong);
    const star = r * 0.3 * strong;
    ctx.drawImage(sparkle(), a - star, b - star, 2 * star, 2 * star);
  }
  ctx.globalCompositeOperation = 'source-over';
}

/** The bridge the numerals stand on, `box` large: its two ends as they are, its middle as long as it is wanted. */
function bridge(ctx: CanvasRenderingContext2D, box: Box, a: number): void {
  if (a <= 0) return;
  const { width, height } = ART.bridge;
  const end = height * 0.27;
  const wide = Math.min(box.w / 2, (box.h * end) / height);
  ctx.globalAlpha = a;
  const under = Math.min(box.h * 0.16, box.w * 0.085);
  ctx.drawImage(cast(), box.x - under * 0.7, box.y - under * 0.5, box.w + under * 1.9, box.h + under * 1.9);
  ctx.drawImage(ART.bridge, 0, 0, end, height, box.x, box.y, wide, box.h);
  ctx.drawImage(ART.bridge, width - end, 0, end, height, box.x + box.w - wide, box.y, wide, box.h);
  const [from, to] = [box.x + wide - 0.5, box.x + box.w - wide + 0.5];
  if (to > from) ctx.drawImage(ART.bridge, end, 0, width - 2 * end, height, from, box.y, to - from, box.h);
  ctx.globalAlpha = 1;
}
/** The shadow a bridge throws, soft at its edges. */
const cast = (): HTMLCanvasElement =>
  picture('watch cast', 256, 128, (ctx, w, h) => {
    ctx.fillStyle = 'rgba(2, 3, 10, 0.085)';
    for (let i = 1; i <= 18; i++) {
      ctx.beginPath();
      ctx.roundRect(i, i, w - 2 * i, h - 2 * i, 20);
      ctx.fill();
    }
  });
/** What a numeral stands in: black enamel, let into the bridge, the light on its lower edge. */
const well = (wide: number, high: number): HTMLCanvasElement =>
  picture(`watch well ${String(Math.round(wide))} ${String(Math.round(high))}`, wide, high, (ctx, w, h) => {
    const e = Math.max(1, h * 0.014);
    const round = h * 0.075;
    const line = ctx.createLinearGradient(0, 0, w * 0.4, h);
    line.addColorStop(0, '#5a3710');
    line.addColorStop(0.5, '#c08a3c');
    line.addColorStop(1, '#ffe7ae');
    ctx.fillStyle = line;
    ctx.beginPath();
    ctx.roundRect(0, 0, w, h, round);
    ctx.fill();
    const black = ctx.createLinearGradient(0, 0, 0, h);
    black.addColorStop(0, '#020308');
    black.addColorStop(0.16, '#070a14');
    black.addColorStop(1, '#121829');
    ctx.fillStyle = black;
    ctx.beginPath();
    ctx.roundRect(e, e, w - 2 * e, h - 2 * e, Math.max(0, round - e));
    ctx.fill();
  });

/** The bridge under a row, and a well for each numeral; one well for a second alone. */
interface Row {
  cells: Cell[];
  plate: Box;
}
function row(s: Scene, text: string, was: string, alone: boolean): Row {
  const found = cells({ ...s.f, text, was }, rowOf(s, text, alone), GAP);
  const [first, last] = [found[0], found.at(-1)];
  if (!first || !last) return { cells: [], plate: { x: s.x, y: s.y, w: 0, h: 0 } };
  const side = first.h * (alone ? 0.2 : 0.25);
  const h = first.h * (alone ? 1.06 : 1.19);
  return {
    cells: found,
    plate: {
      x: first.x - side,
      y: first.y + first.h / 2 - h / 2,
      w: last.x + last.w - first.x + 2 * side,
      h,
    },
  };
}
const blend = (a: Box, b: Box, p: number): Box => ({
  x: mix(a.x, b.x, p),
  y: mix(a.y, b.y, p),
  w: mix(a.w, b.w, p),
  h: mix(a.h, b.h, p),
});

/** Numerals in a well, `come` of their way in from above, where they push out what stood there. */
function roll(
  ctx: CanvasRenderingContext2D,
  s: Scene,
  box: Box,
  come: number,
  now: Cell[],
  was: Cell[],
): void {
  const metal = metalFor(s.f, NUMERALS);
  const write = (cell: Cell, dy: number): void => {
    const pic = satin(ctx, s.f, metal, cell.ch, cell.h);
    const [x, y] = [cell.x + (cell.w - pic.width) / 2, cell.y + (cell.h - pic.height) / 2];
    ctx.drawImage(pic, Math.round(x), Math.round(y + dy));
  };
  if (come < 1) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(box.x, box.y + box.h * 0.02, box.w, box.h * 0.96);
    ctx.clip();
    was.forEach((cell) => {
      write(cell, come * box.h);
    });
  }
  now.forEach((cell) => {
    write(cell, (come - 1) * box.h);
  });
  if (come < 1) ctx.restore();
}
/** A row of the time, each numeral in its well; those that change roll in, `come` of their way. */
function numerals(ctx: CanvasRenderingContext2D, s: Scene, now: Row, come: number, a = 1): void {
  if (a <= 0) return;
  const h = now.plate.h * 0.81;
  const y = now.plate.y + (now.plate.h - h) / 2;
  ctx.globalAlpha = a;
  for (const cell of now.cells) {
    const box = { x: cell.x - cell.h * 0.024, y, w: cell.w + cell.h * 0.048, h };
    if (/\d/u.test(cell.ch)) ctx.drawImage(well(box.w, h), Math.round(box.x), Math.round(y));
    roll(ctx, s, box, cell.changed ? come : 1, [cell], cell.was ? [{ ...cell, ch: cell.was }] : []);
  }
  ctx.globalAlpha = 1;
}
/** One second alone in its one well, on a bridge as large as `plate` is just now. */
function second(
  ctx: CanvasRenderingContext2D,
  s: Scene,
  plate: Box,
  come: number,
  now: Row,
  was: Cell[],
  a = 1,
): void {
  if (a <= 0) return;
  const edge = plate.h * 0.075;
  const box = { x: plate.x + edge, y: plate.y + edge, w: plate.w - 2 * edge, h: plate.h - 2 * edge };
  ctx.globalAlpha = a;
  const black = well(now.plate.w - 0.15 * now.plate.h, now.plate.h * 0.85);
  ctx.drawImage(black, Math.round(box.x), Math.round(box.y), Math.round(box.w), Math.round(box.h));
  roll(ctx, s, box, come, now.cells, was);
  ctx.globalAlpha = 1;
}

/** The time on its bridge. */
function time(ctx: CanvasRenderingContext2D, s: Scene): void {
  const { f } = s;
  if (f.past !== null) {
    // From the last second alone back to the whole time; or away, for a message.
    const one = row(s, '1', '', true);
    const p = smooth(unit(f.past / 260));
    const all = f.text === '' ? null : row(s, f.text, f.text, false);
    const plate = all ? blend(one.plate, all.plate, p) : one.plate;
    bridge(ctx, plate, all ? 1 : 1 - p);
    second(ctx, s, plate, 1, one, [], all ? 1 - smooth(unit(f.past / 130)) : 1 - p);
    if (all) numerals(ctx, s, all, 1, smooth(between(f.past, 70, 230)));
    return;
  }
  const n = lastSecond(f);
  const come = settle(unit(f.since / 230));
  if (n === null) {
    const all = row(s, f.text, f.was, false);
    // One numeral fewer: the bridge draws in to it.
    const before = f.was.length === f.text.length ? all : row(s, f.was, f.was, false);
    bridge(ctx, blend(before.plate, all.plate, come), 1);
    numerals(ctx, s, all, come);
    return;
  }
  const now = row(s, String(n), '', true);
  const before = n === 10 ? row(s, f.was, f.was, false) : row(s, String(n + 1), '', true);
  const plate = blend(before.plate, now.plate, come);
  bridge(ctx, plate, 1);
  if (n < 10) {
    second(ctx, s, plate, come, now, before.cells);
    return;
  }
  numerals(ctx, s, before, 1, 1 - smooth(unit(f.since / 100)));
  second(ctx, s, plate, 1, now, [], smooth(between(f.since, 25, 120)));
}

/** Grand watch: a movement whose wheels mesh, hands that meet at twelve, a light round its bezel. */
export const watch: DrawShow = (ctx, f) => {
  const s = sceneOf(f);
  const { w, h } = f;
  const { past } = s;
  const last = f.left !== null && f.left <= 10_000 && past === null;
  const pulse = last && Number.isFinite(f.since) ? unit(f.since / 60) * Math.exp(-f.since / 320) : 0;
  const day = past === null ? 0 : smooth(between(past, 300, END_MS - 600));

  flanks(ctx, s);
  // The light wanders over the metal as if the watch were turned a little in the hand.
  const way = f.t / 11_000;
  ctx.globalCompositeOperation = 'overlay';
  glow(
    ctx,
    '#ffc692',
    s.x - 1.4 * s.r * Math.cos(way),
    s.y - 0.45 * s.r * Math.cos(1.7 * way),
    1.5 * s.r,
    0.6,
  );
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1 - 0.35 * day * (f.message ? 0 : 1);
  ctx.drawImage(shade(w, h, s.x, s.y, s.r), 0, 0, w, h);
  ctx.globalAlpha = 1;
  if (last) {
    // The movement steps back behind its last seconds.
    ctx.fillStyle = clear('#04060e', 0.34 * smooth(between(f.left ?? 0, 10_000, 9_400)));
    ctx.fillRect(0, 0, w, h);
  }
  // A warm light from behind the watch: it grows through the last minute, and fills the movement at zero.
  const warm = (0.3 * s.minute + 0.25 * day) * (f.message ? 0.5 : 1);
  ctx.globalCompositeOperation = 'screen';
  if (warm > 0) glow(ctx, '#e8963a', s.x, s.y, s.r * 2.1, warm);
  if (past !== null && !f.message) {
    // The light that runs round the bezel falls on the wheels as it goes by.
    const { head, strong } = runOf(past);
    glow(ctx, '#ffb457', s.x + Math.cos(head) * s.r, s.y + Math.sin(head) * s.r, s.r * 1.35, 0.6 * strong);
  }
  ctx.globalCompositeOperation = 'source-over';
  quietLabel(ctx, f, 0.8);
  dial(ctx, s, pulse);
  bezel(ctx, s, pulse);
  if (f.message && f.past !== null) quiet(ctx, f, smooth(unit(f.past / 450)));
  time(ctx, s);
  softEdges(ctx, w, h);
};
