import { art } from '../art';
import { END_MS, type DrawShow, type ShowFrame } from '../frame';
import {
  RICH_GOLD,
  between,
  type Cell,
  type Metal,
  cells,
  chance,
  clear,
  LABEL_FOOT,
  labelled,
  land,
  lastSecond,
  lay,
  light,
  metalFor,
  mix,
  picture,
  quiet,
  quietLabel,
  rays,
  resting,
  rises,
  settle,
  smooth,
  struck,
  tone,
  unit,
} from '../kit';
import { between2, dropSize, type LionPose, lionPose } from './lion-acts';
import arm from '../rendered-pictures/lion/arm.webp';
import ball from '../rendered-pictures/lion/ball.webp';
import beam from '../rendered-pictures/lion/beam.webp';
import body from '../rendered-pictures/lion/body.webp';
import brush from '../rendered-pictures/lion/brush.webp';
import cross from '../rendered-pictures/lion/cross.webp';
import cushion from '../rendered-pictures/lion/cushion.webp';
import earLeft from '../rendered-pictures/lion/ear-left.webp';
import earRight from '../rendered-pictures/lion/ear-right.webp';
import grass1 from '../rendered-pictures/lion/grass-1.webp';
import grass2 from '../rendered-pictures/lion/grass-2.webp';
import hic from '../rendered-pictures/lion/hic.webp';
import inner from '../rendered-pictures/lion/inner.webp';
import leaf0 from '../rendered-pictures/lion/leaf-0.webp';
import leaf1 from '../rendered-pictures/lion/leaf-1.webp';
import leaf2 from '../rendered-pictures/lion/leaf-2.webp';
import moon from '../rendered-pictures/lion/moon.webp';
import moth from '../rendered-pictures/lion/moth.webp';
import outer from '../rendered-pictures/lion/outer.webp';
import over from '../rendered-pictures/lion/over.webp';
import overFace from '../rendered-pictures/lion/over-face.webp';
import pawLeft from '../rendered-pictures/lion/paw-left.webp';
import pawRight from '../rendered-pictures/lion/paw-right.webp';
import peep from '../rendered-pictures/lion/peep.webp';
import puff from '../rendered-pictures/lion/puff.webp';
import roar from '../rendered-pictures/lion/roar.webp';
import scrunch from '../rendered-pictures/lion/scrunch.webp';
import shy from '../rendered-pictures/lion/shy.webp';
import sleep from '../rendered-pictures/lion/sleep.webp';
import snore from '../rendered-pictures/lion/snore.webp';
import stare from '../rendered-pictures/lion/stare.webp';
import star from '../rendered-pictures/lion/star.webp';
import startled from '../rendered-pictures/lion/startled.webp';
import wing from '../rendered-pictures/lion/wing.webp';
import yawn from '../rendered-pictures/lion/yawn.webp';
import yawning from '../rendered-pictures/lion/yawning.webp';

/*
 * “Sleepy lion” (alpha.31), for children: a lion cub asleep on his cushion with the time lying on him, a bubble at his
 * nose, and a butterfly that will not let him be. What he does when is in lion-acts.ts; here he is put together from his
 * parts, rendered from a model of our own (its script is kept with the notes of alpha.31).
 */

const ART = art('lion', {
  arm,
  ball,
  beam,
  body,
  brush,
  cross,
  cushion,
  earLeft,
  earRight,
  grass1,
  grass2,
  hic,
  inner,
  leaf0,
  leaf1,
  leaf2,
  moon,
  moth,
  outer,
  over,
  overFace,
  pawLeft,
  pawRight,
  peep,
  puff,
  roar,
  scrunch,
  shy,
  sleep,
  snore,
  star,
  stare,
  startled,
  wing,
  yawn,
  yawning,
});

/**
 * Where he lies: `u` pixels to one of the model's units (about half his face), the floor, where the time ends and how
 * tall its characters are, and how far it may be thrown up before it meets the label.
 */
interface Stage {
  u: number;
  x: number;
  floor: number;
  foot: number;
  tall: number;
  /** How much of a character's place its digit fills, up from there. */
  fills: number;
  free: number;
  /** What the time leaves at each side in the minutes. */
  side: number;
}
/** How much of a character's place its digit fills. */
const DIGIT = 0.8;
/** From the floor to where the time lies on him; and the same when we come near, for the one number lies deeper in his mane. */
const BACK = 2.58;
const NEAR_BACK = 2.46;
const CUSHION = 0.44;
/** No number stands above this: a label may be two lines, and with their shade those end at 0.26 (a number's rim stands out a little). */
const highest = (f: ShowFrame, bare: number): number => f.h * (labelled(f) ? 0.268 : bare);
function stageOf(ctx: CanvasRenderingContext2D, f: ShowFrame): Stage {
  const { w, h, numbers: n } = f;
  const label = labelled(f);
  // Under a label there is less room: less of his cushion shows.
  const shown = label ? 0.28 : CUSHION;
  const top = highest(f, 0.06);
  // What his breath lifts the time by.
  const up = label ? 0.018 * h : 0;
  // A font's own digits may be taller than most: under a label they are as tall as there is room.
  const own = label ? rises(ctx, f) + 1.12 * 0.357 : DIGIT;
  // The larger the operator wants the time, the smaller the lion.
  const room = h * mix(label ? 0.37 : 0.43, 0.32, between(n.h / h, 0.46, 0.66));
  const high = Math.min(n.h * DIGIT * 1.06, h - top - up - room);
  const digit = Math.min(high, (n.w / 2.16) * DIGIT);
  const wide = Array.from(f.text || '0:00').reduce((sum, ch) => sum + (ch === ':' ? 0.3 : 0.62), 0);
  const side = (w - Math.min(n.w, (digit / DIGIT) * wide)) / 2;
  /** He and the time together, in the middle of the room they leave. */
  const placed = (above: number, tall: number, back: number, cushion: number, most: number): Stage => {
    const u = Math.min((h - above - tall) / (back + cushion), most);
    const foot = above + tall + Math.max(0, h - above - tall - (back + CUSHION) * u) * 0.45;
    const cell = label ? Math.min(tall / DIGIT, (foot - up - h * LABEL_FOOT) / own) : tall / DIGIT;
    // Its top may come as much nearer to the label as a rim takes.
    const fills = label ? Math.max(DIGIT, own - (top - h * LABEL_FOOT) / cell) : DIGIT;
    return {
      u,
      x: w / 2,
      floor: foot + back * u,
      foot,
      tall: cell,
      fills,
      free: foot - (label ? cell * fills + top : tall + above - 0.012 * h),
      side,
    };
  };
  const far = placed(top + up, digit, BACK, shown, (w * 0.96) / 6.2);
  if (f.left === null || f.left > 10_000) return far;
  // The last ten seconds stand alone, as tall as the time before them at the least; and we come nearer to him.
  const near = placed(
    highest(f, 0.057) + up,
    Math.min(high, (n.w / 1.3) * DIGIT),
    NEAR_BACK,
    0.2,
    Math.min(far.u * 1.36, (w * 0.96) / 4.6),
  );
  const come = smooth(between(10_000 - f.left, 0, 420));
  if (!f.message || f.past === null) return between2(far, near, come);
  // A message at zero needs the middle for itself: he goes back, small, under it.
  const u = far.u * 0.86;
  return between2(near, { ...far, u, floor: far.floor + 0.02 * h }, smooth(between(f.past, 0, 350)));
}

/** A part of him, by its picture's size in units and the point of it that is laid at (x, z). */
type Part = keyof typeof ART;
function part(
  ctx: CanvasRenderingContext2D,
  name: Part,
  w: number,
  h: number,
  x: number,
  z: number,
  ax = 0.5,
  az = 0.5,
): void {
  ctx.drawImage(ART[name], x - w * ax, -z - h * az, w, h);
}

const FACES: Record<LionPose['face'], Part> = {
  beam: 'beam',
  cross: 'cross',
  hic: 'hic',
  over: 'overFace',
  peep: 'peep',
  puff: 'puff',
  roar: 'roar',
  scrunch: 'scrunch',
  shy: 'shy',
  sleep: 'sleep',
  snore: 'snore',
  stare: 'stare',
  startled: 'startled',
  yawn: 'yawn',
  yawning: 'yawning',
};

/** Soft and dark: what lies on another part throws this on it. */
const shade = (): HTMLCanvasElement =>
  picture('lion shade', 128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(70, 20, 0, 0.75)');
    g.addColorStop(0.6, 'rgba(70, 20, 0, 0.45)');
    g.addColorStop(1, 'rgba(70, 20, 0, 0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
  });

/** The bubble at his nose: clear, with a bright rim, a window's light on it and a little of the sky below. */
const bubble = (): HTMLCanvasElement =>
  picture('lion bubble', 256, 256, (c) => {
    const g = c.createRadialGradient(118, 112, 30, 128, 128, 124);
    g.addColorStop(0, 'rgba(226, 240, 255, 0.16)');
    g.addColorStop(0.62, 'rgba(196, 226, 255, 0.34)');
    g.addColorStop(0.88, 'rgba(206, 232, 255, 0.74)');
    g.addColorStop(0.95, 'rgba(255, 255, 255, 0.98)');
    // A thin blue edge, to be seen on his light face too.
    g.addColorStop(0.985, 'rgba(84, 132, 214, 0.75)');
    g.addColorStop(1, 'rgba(84, 132, 214, 0)');
    c.fillStyle = g;
    c.beginPath();
    c.arc(128, 128, 124, 0, 2 * Math.PI);
    c.fill();
    // The window it mirrors, bent round it, and that window again, small and warm, on its far side.
    c.save();
    c.translate(128, 128);
    c.rotate(-0.72);
    c.fillStyle = 'rgba(255, 255, 255, 0.96)';
    c.beginPath();
    c.ellipse(0, -72, 34, 19, 0, 0, 2 * Math.PI);
    c.fill();
    c.beginPath();
    c.ellipse(52, -66, 8, 7, 0, 0, 2 * Math.PI);
    c.fill();
    c.restore();
    c.lineCap = 'round';
    c.strokeStyle = 'rgba(255, 216, 146, 0.85)';
    c.lineWidth = 10;
    c.beginPath();
    c.arc(128, 128, 98, Math.PI * 0.1, Math.PI * 0.42);
    c.stroke();
  });

/** The tail, from behind him to his right: balls of fur along a bend that swings, the brush at its end. */
function tail(ctx: CanvasRenderingContext2D, p: LionPose): void {
  let [x, z, way] = [1.75, 0.3, 0.1];
  for (let i = 0; i < 22; i++) {
    part(ctx, 'ball', 0.46, 0.46, x, z);
    way += 0.1 + p.tail * (0.008 + 0.0048 * i);
    x += Math.cos(way) * 0.07;
    z += Math.sin(way) * 0.07;
  }
  ctx.save();
  ctx.translate(x, -z);
  ctx.rotate(Math.PI / 2 - way - 0.2 - p.tail * 0.3);
  part(ctx, 'brush', 1.1, 1.2, 0, 0, 0.5, 0.94);
  ctx.restore();
}

/** A paw held up from its shoulder, `turn` from upright. */
function raised(ctx: CanvasRenderingContext2D, side: -1 | 1, long: number, turn: number, z: number): void {
  ctx.save();
  ctx.translate(side * 1.02, -z);
  ctx.rotate(turn);
  // The model's is seen from the front: turned over for his other side.
  ctx.scale(side, long);
  part(ctx, 'arm', 1.3, 2.3, 0, 0, 0.5, 0.87);
  ctx.restore();
}

/** Mane, ears and face, about the middle of his head. */
function head(ctx: CanvasRenderingContext2D, p: LionPose): void {
  ctx.save();
  ctx.translate(p.headX, -(1.15 + p.headY));
  ctx.rotate(p.turn);
  // Squash and stretch, from the chin up.
  ctx.translate(0, 0.7);
  ctx.scale((1 + p.squash * 0.7) * p.size, (1 - p.squash) * p.size);
  ctx.translate(0, -0.7);
  for (const [name, by, turn] of [
    ['outer', p.mane, p.maneTurn],
    ['inner', mix(1, p.mane, 0.6), p.maneTurn * -0.6],
  ] as const) {
    ctx.save();
    ctx.rotate(turn);
    ctx.scale(by, by);
    part(ctx, name, 4, 4, 0, 0);
    ctx.restore();
  }
  if (p.face !== 'over')
    for (const [name, side, ear] of [
      ['earLeft', -1, p.earLeft],
      ['earRight', 1, p.earRight],
    ] as const) {
      ctx.save();
      ctx.translate(side * 0.66, -0.62);
      ctx.rotate(side * ear.turn);
      ctx.scale(1, ear.tall);
      part(ctx, name, 0.95, 0.95, side * 0.18, 0.23);
      ctx.restore();
    }
  // Every face hangs from the top of his head: one with its mouth open is longer, one with full cheeks wider.
  const face = ART[FACES[p.face]];
  const one = 2.7 / ART.sleep.width;
  ctx.drawImage(face, (-face.width * one) / 2, -1.2, face.width * one, face.height * one);
  ctx.restore();
}

/** The butterfly: two wings that beat, its body between them. */
function butterfly(ctx: CanvasRenderingContext2D, p: LionPose): void {
  const { x, z, open, turn, size } = p.moth;
  ctx.save();
  ctx.translate(x, -z);
  ctx.rotate(turn);
  ctx.scale(size, size);
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(side * Math.max(0.12, open), 1);
    part(ctx, 'wing', 1.05, 1.3, 0, 0.08, 0.071);
    ctx.restore();
  }
  part(ctx, 'moth', 0.5, 1, 0, 0.18);
  ctx.restore();
}

/** Where his nose is now, in units. */
function noseOf(p: LionPose): { x: number; z: number } {
  const down = p.over ? -0.14 : 0.14;
  return {
    x: p.headX - down * Math.sin(p.turn),
    z: 1.15 + p.headY - down * Math.cos(p.turn) - p.squash * 0.4,
  };
}

function drawBubble(ctx: CanvasRenderingContext2D, p: LionPose): void {
  const r = p.bubble.r;
  const nose = noseOf(p);
  if (r > 0.03) {
    // It hangs at one nostril and grows away from his face.
    const x = nose.x + 0.1 + r * 0.72 + p.bubble.x;
    const z = nose.z - 0.06 + r * 0.3 + p.bubble.z;
    const fat = 1 + p.bubble.wobble;
    ctx.drawImage(bubble(), x - r * fat, -z - r / fat, 2 * r * fat, (2 * r) / fat);
  }
  if (p.pop > 0 && p.pop < 1) {
    // What is left of it: a ring of drops, flying apart.
    ctx.fillStyle = `rgba(232, 244, 255, ${String(1 - p.pop)})`;
    ctx.beginPath();
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * 2 * Math.PI + 0.2;
      const far = p.popR * (0.9 + 0.75 * settle(p.pop));
      const [x, y] = [p.popX + Math.cos(a) * far, -p.popZ + Math.sin(a) * far + 0.5 * p.pop ** 2];
      const drop = 0.05 * (1.3 - p.pop) * dropSize(i);
      ctx.moveTo(x + drop, y);
      ctx.arc(x, y, drop, 0, 2 * Math.PI);
    }
    ctx.fill();
  }
}

/** One “z” of his sleep, cream with a warm edge, made once for each font. */
const zed = (f: ShowFrame): HTMLCanvasElement =>
  picture(`lion z ${f.font}`, 96, 96, (c) => {
    c.font = `800 92px ${f.font}`;
    c.textAlign = 'center';
    c.lineJoin = 'round';
    c.lineWidth = 9;
    c.strokeStyle = '#a8540d';
    c.strokeText('z', 48, 76);
    c.fillStyle = '#ffe9b8';
    c.fillText('z', 48, 76);
  });
function sleepSigns(ctx: CanvasRenderingContext2D, f: ShowFrame, p: LionPose): void {
  if (p.zeds <= 0) return;
  for (let i = 0; i < 3; i++) {
    const q = (f.t / 4200 + i / 3) % 1;
    const size = (0.3 + 0.34 * q) * mix(1, 1.35, p.loud);
    ctx.globalAlpha = p.zeds * smooth(between(q, 0, 0.15)) * (1 - smooth(between(q, 0.7, 1)));
    ctx.drawImage(
      zed(f),
      -(1.75 + 0.95 * q + 0.14 * Math.sin(q * 9 + i)) - size / 2,
      -(1.55 + 0.95 * q) - size / 2,
      size,
      size,
    );
  }
  ctx.globalAlpha = 1;
}

const CONFETTI = ['#ffd34d', '#ff9d1f', '#fff6e0', '#3f78ff', '#ffb52e'];
/** Leaves and confetti: drawn in to him with his breath, blown out by his roar, then coming down slowly. */
function whirl(ctx: CanvasRenderingContext2D, s: Stage, f: ShowFrame, past: number, front: boolean): void {
  const wide = f.w / s.u / 2;
  const high = s.floor / s.u;
  const out = between(past, 900, END_MS + 500);
  for (let i = front ? 0 : 1; i < 72; i += 2) {
    const a = chance(i, 1) * 2 * Math.PI;
    const born = 0.9 + chance(i, 2) * wide;
    let x: number;
    let z: number;
    let seen: number;
    if (past < 900) {
      // Drawn in, faster and faster.
      const q = between(past, 80 + 380 * chance(i, 3), 900);
      const far = mix(wide * (0.7 + 0.5 * chance(i, 4)), 0.7, q ** 2.2);
      const way = a + 1.6 * q;
      x = Math.cos(way) * far;
      z = 1.1 + Math.abs(Math.sin(way)) * far * 0.62;
      seen = smooth(between(q, 0, 0.3)) * (1 - between(q, 0.86, 1));
      if (i > 30) seen = 0;
    } else {
      const fly = settle(between(past, 900, 1900 + 600 * chance(i, 5)));
      const fall = Math.max(0, past - 1250) / 1000;
      const up = 0.25 + 0.75 * chance(i, 6);
      x = Math.cos(a) * born * 1.05 * fly + 0.25 * Math.sin(past / 420 + i) * out;
      // Out of his mouth, and up.
      z = 0.7 + up * (high - 0.8) * fly - 0.34 * fall * (0.6 + chance(i, 7));
      seen = between(past, 900, 960);
    }
    // Behind the words it keeps still and low.
    if (f.message) seen *= mix(0.25, 1, between(Math.abs(s.floor - z * s.u - f.h / 2) / f.h, 0.08, 0.2));
    if (seen <= 0) continue;
    const spin = past / (260 + 300 * chance(i, 8)) + 7 * chance(i, 9);
    ctx.save();
    ctx.globalAlpha = seen;
    ctx.translate(x, -z);
    ctx.rotate(spin * 0.7);
    if (i % 3 === 0) {
      const size = 0.34 + 0.2 * chance(i, 10);
      ctx.scale(Math.cos(spin) * 0.75 + 0.25 * Math.sign(Math.cos(spin) || 1), 1);
      part(ctx, i % 9 === 0 ? 'leaf2' : i % 6 === 0 ? 'leaf1' : 'leaf0', size * 0.5, size, 0, 0);
    } else {
      ctx.fillStyle = CONFETTI[i % CONFETTI.length] ?? '#ffd34d';
      const tall = 0.085 * (0.25 + 0.75 * Math.abs(Math.cos(spin * 1.3)));
      ctx.fillRect(-0.06, -tall, 0.12, 2 * tall);
    }
    ctx.restore();
  }
}

/** Bright as cream on gold: the time is told from him at the first look. */
const CREAM: Metal = ['#ffffff', '#ffe7a6', '#fffbea', '#ffc858', '#e8921c'];

const rowOn = (f: ShowFrame, s: Stage): Cell[] =>
  cells(f, { ...f.numbers, y: 0, h: s.tall }).map((cell) => ({
    ...cell,
    // Smaller ones lie on him too.
    y: s.foot - cell.h * 0.9,
  }));
/** Where his time stands. */
export const lionTime = (f: ShowFrame, ctx: CanvasRenderingContext2D): Cell[] => rowOn(f, stageOf(ctx, f));

/** The time lying on him: it goes up and down with his breath, and shivers when he snores. */
function time(ctx: CanvasRenderingContext2D, f: ShowFrame, s: Stage, p: LionPose): void {
  const face = metalFor(f, CREAM);
  const rim = metalFor(f, RICH_GOLD);
  const one = lastSecond(f);
  const strike = (cell: Cell, x: number, y: number, turn: number, tall: number, a: number): void => {
    if (a <= 0 || cell.ch.trim() === '') return;
    ctx.globalAlpha = unit(a);
    const made = struck(f, cell, face, rim);
    if (turn === 0 && tall === 1) lay(ctx, made, { ...cell, x: cell.x + x, y: cell.y + y });
    else {
      // About its foot in the middle.
      ctx.save();
      ctx.translate(cell.x + cell.w / 2 + x, cell.y + cell.h * 0.9 + y);
      ctx.rotate(turn);
      ctx.scale(2 - tall, tall);
      lay(ctx, made, { ...cell, x: -cell.w / 2, y: -cell.h * 0.9 });
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  };
  const row = (text: string, was: string): Cell[] => rowOn({ ...f, text, was }, s);
  const lift = Math.min((p.lift + p.hop) * s.u, s.free);
  if (one !== null) {
    // One second alone, on his head: it drops there, and he feels it.
    const alone = (n: number) => row(String(n), '');
    const before = f.since >= 90 ? [] : one === 10 ? row(f.was, '') : alone(one + 1);
    for (const cell of before) strike(cell, 0, -lift, 0, 1, 1 - smooth(between(f.since, 12, 90)));
    const fall = unit(f.since / 150);
    // From no higher than the foot of the label, or the screen's upper edge: where that is near, it springs up instead.
    const above = Math.max(0, s.foot - s.tall * s.fills - lift - highest(f, 0.015));
    const drop = Math.min(s.tall * 0.2, above);
    const y = -(1 - fall ** 2) * drop - lift;
    const spring = 1 - 0.3 * (1 - drop / (s.tall * 0.2)) * (1 - fall) ** 2;
    for (const cell of alone(one))
      strike(cell, p.headX * s.u * 0.5, y, p.lean, p.tall * spring, smooth(between(f.since, 5, 80)));
    return;
  }
  // At zero the last second goes, and the whole time comes back.
  const fromOne = f.past !== null && f.since < 420;
  if (fromOne && f.since < 90)
    for (const cell of row('1', '')) strike(cell, 0, -lift, 0, 1, 1 - smooth(between(f.since, 12, 90)));
  const here = row(f.text, f.was).map((cell) => (fromOne ? { ...cell, changed: true, was: '' } : cell));
  const loud = p.shiver;
  here.forEach((cell, i) => {
    const off = (cell.x + cell.w / 2 - s.x) / s.u;
    // The nearer to him, the more it is lifted.
    const near = Math.exp(-((off / 3.4) ** 2));
    const shake = loud * Math.sin(f.t / 17 + i * 2.1);
    const y = -Math.min(lift * near + Math.abs(shake) * 0.06 * s.u, s.free);
    const turn = loud > 0.02 || p.lean !== 0 ? shake * 0.028 + p.lean * near + loud * off * 0.006 : 0;
    if (cell.changed && cell.was !== '' && f.since < 90) {
      const old = { ...cell, ch: cell.was };
      strike(old, 0, y, turn, 1, 1 - smooth(between(f.since, 12, 90)));
    }
    // A new one comes up from behind his back.
    const up = cell.changed && f.since < 420 ? land(f.since / 420) : 1;
    const seen = cell.changed ? smooth(between(f.since, 5, 80)) : 1;
    strike(cell, 0, y + (1 - up) * 0.28 * cell.h, turn, 1, seen);
  });
}

/** What hangs over his bed: from which side and how far in, its thread and its size, by the picture's height. */
const HUNG = [
  ['moon', -1, 0.175, 0.25, 0.135],
  ['star', -1, 0.076, 0.46, 0.09],
  ['star', 1, 0.155, 0.21, 0.1],
  ['star', 1, 0.068, 0.4, 0.078],
] as const;
/** A moon and stars on threads: they swing softly, tremble as he snores, and fly out with his great breath. */
function mobile(ctx: CanvasRenderingContext2D, f: ShowFrame, s: Stage, p: LionPose): void {
  HUNG.forEach(([name, out, far, long, size], i) => {
    // Only where the time leaves room beside it.
    if ((far + size / 2 + 0.015) * f.h > s.side) return;
    const calm = f.t + (f.past === null ? 0 : resting(f.past) - f.past);
    const turn =
      0.05 * Math.sin(calm / (900 + 260 * i) + i) +
      0.02 * p.shiver * Math.sin(f.t / 26 + i) +
      0.55 * p.blow * out * (1 + 0.12 * i);
    const tall = size * f.h;
    ctx.save();
    ctx.translate(out < 0 ? far * f.h : f.w - far * f.h, -0.02 * f.h);
    ctx.rotate(turn);
    ctx.fillStyle = 'rgba(255, 216, 140, 0.55)';
    ctx.fillRect(-0.0011 * f.h, 0, 0.0022 * f.h, long * f.h - tall * 0.36);
    ctx.translate(0, long * f.h - tall * 0.4);
    ctx.rotate(turn * 0.8 + 0.06 * Math.sin(calm / (700 + 150 * i)));
    ctx.drawImage(ART[name], -tall / 2, 0, tall, tall);
    ctx.restore();
  });
}

/** Tufts of dry grass at the foot of the picture, by the share of the half width, their size and which. */
const TUFTS = [
  [-0.97, 0.36, 'grass1'],
  [-0.72, 0.25, 'grass2'],
  [0.7, 0.23, 'grass1'],
  [0.95, 0.38, 'grass2'],
] as const;
/** The ground he sleeps on: a warm light low behind him, and a little grass that his breath moves. */
function ground(ctx: CanvasRenderingContext2D, f: ShowFrame, s: Stage, p: LionPose): void {
  const low = s.floor + 0.25 * s.u;
  ctx.globalAlpha = 0.5;
  ctx.drawImage(light('#e08a2a'), s.x - 6.2 * s.u, low - 3.6 * s.u, 12.4 * s.u, 5.6 * s.u);
  ctx.globalAlpha = 1;
  // Where he fills the width there is no room for it.
  if (f.w < 6.2 * s.u + f.h * 0.3) return;
  TUFTS.forEach(([side, size, name], i) => {
    const tall = size * f.h * 0.6;
    ctx.save();
    ctx.translate(f.w * (0.5 + side / 2), Math.min(f.h * 1.015, low + 0.45 * s.u));
    const sway =
      0.03 * Math.sin(f.t / 1300 + i * 1.7) +
      0.03 * Math.sign(side) * (0.4 - p.breath * 0.5) -
      0.5 * p.blow * Math.sign(side);
    ctx.transform(1, 0, -sway, 1, 0, 0);
    ctx.drawImage(ART[name], (-tall * 5) / 6, -tall * 0.94, (tall * 5) / 3, tall);
    ctx.restore();
  });
}

/** The last breath's glory behind him: a warm light and slow rays. */
function glory(ctx: CanvasRenderingContext2D, f: ShowFrame, s: Stage, past: number): void {
  const a = smooth(between(past, 900, 1250)) * mix(1, 0.72, smooth(between(past, 1500, 2300)));
  if (a <= 0) return;
  const y = s.floor - 1.4 * s.u;
  const gold = metalFor({ ...f, warn: null }, RICH_GOLD);
  const r = f.h * 0.95;
  ctx.globalAlpha = a * (f.message ? 0.25 : 0.55);
  ctx.save();
  ctx.translate(s.x, y);
  ctx.rotate(resting(past) / 5200);
  ctx.drawImage(rays(gold), -r, -r, 2 * r, 2 * r);
  ctx.restore();
  ctx.globalAlpha = 1;
}

export const lion: DrawShow = (ctx, f) => {
  const at = stageOf(ctx, f);
  const p = lionPose(f);
  // Where the time can go no higher, for the label above it, the picture goes up with him: his cushion sinks.
  const sinks = p.follow * Math.max(0, p.lift * at.u - at.free);
  const s = { ...at, floor: at.floor + sinks };
  const past = f.past === null ? null : f.past >= END_MS ? END_MS : f.past;
  const units = (draw: () => void): void => {
    ctx.save();
    ctx.translate(s.x, s.floor);
    ctx.scale(s.u, s.u);
    draw();
    ctx.restore();
  };

  ground(ctx, f, s, p);
  mobile(ctx, f, s, p);
  if (past !== null) {
    glory(ctx, f, s, past);
    units(() => {
      whirl(ctx, s, f, resting(past), false);
    });
    if (f.message) quiet(ctx, f, 0.6 * smooth(between(past, 0, 300)));
    quietLabel(ctx, f, 0.7 * smooth(between(past, 850, 1100)));
  }
  units(() => {
    part(ctx, 'cushion', 6, 1.4, 0, -0.27);
    tail(ctx, p);
    // His back goes up and down with his breath.
    ctx.save();
    ctx.scale(1 - 0.02 * p.breath + p.roll * 0.05, 1 + 0.045 * p.breath + p.swell);
    part(ctx, p.over ? 'over' : 'body', 4.9, 2.6, 0, 1.13);
    ctx.restore();
    ctx.globalAlpha = 0.8;
    ctx.drawImage(shade(), p.headX - 1.75, -(1.1 + p.headY * 0.4) - 1.5, 3.5, 3.1);
    ctx.globalAlpha = 1;
    head(ctx, p);
    for (const side of [-1, 1] as const) {
      const paw = side < 0 ? p.pawLeft : p.pawRight;
      // From lying to held up it goes over softly: two pictures of one paw.
      const up = smooth(between(paw.up, 0.02, 0.2));
      if (paw.up < 0.35) {
        ctx.globalAlpha = 1 - smooth(between(paw.up, 0.12, 0.35));
        part(ctx, side < 0 ? 'pawLeft' : 'pawRight', 1.2, 0.9, side * 0.84, 0.17 + paw.lift);
      }
      ctx.globalAlpha = up;
      if (up > 0) raised(ctx, side, mix(0.45, 1, paw.up), side * paw.turn, p.over ? 0.75 : 0.35);
      ctx.globalAlpha = 1;
    }
    drawBubble(ctx, p);
    sleepSigns(ctx, f, p);
  });
  // The time lies on his mane, before it: whatever he does, it is seen whole.
  time(ctx, f, s, p);
  units(() => {
    if (p.moth.size > 0) butterfly(ctx, p);
    if (p.squeak > 0 && p.squeak < 1) squeak(ctx, p);
  });

  if (past !== null) {
    units(() => {
      whirl(ctx, s, f, resting(past), true);
    });
  }
};

/** All that comes out of him at last: a very small “hic”, seen. */
function squeak(ctx: CanvasRenderingContext2D, p: LionPose): void {
  const nose = noseOf(p);
  const q = settle(p.squeak);
  ctx.lineCap = 'round';
  ctx.lineWidth = 0.07;
  ctx.strokeStyle = clear(tone('#ffd34d', 0.5), 1 - p.squeak ** 2);
  for (const a of [-0.55, 0, 0.55]) {
    const [c, s] = [Math.cos(a - 0.15), Math.sin(a - 0.15)];
    const [x, y] = [nose.x + 0.35, -(nose.z - 0.35)];
    ctx.beginPath();
    ctx.moveTo(x + c * (0.12 + 0.4 * q), y + s * (0.12 + 0.4 * q));
    ctx.lineTo(x + c * (0.36 + 0.55 * q), y + s * (0.36 + 0.55 * q));
    ctx.stroke();
  }
  const r = 0.2 * (1 - 0.3 * p.squeak);
  ctx.globalAlpha = 1 - smooth(between(p.squeak, 0.75, 1));
  ctx.drawImage(bubble(), nose.x + 0.05 + 0.9 * q - r, -(nose.z - 0.32 + 0.5 * q) - r, 2 * r, 2 * r);
  ctx.globalAlpha = 1;
}
