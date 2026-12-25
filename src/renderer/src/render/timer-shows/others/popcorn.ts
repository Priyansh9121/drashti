import { art } from '../art';
import { type Box, type DrawShow, END_MS, type ShowFrame } from '../frame';
import {
  between,
  type Cell,
  cells,
  chance,
  clear,
  glow,
  labelled,
  land,
  lay,
  type Metal,
  metalFor,
  mix,
  picture,
  quiet,
  quietLabel,
  rays,
  RICH_GOLD,
  settle,
  smooth,
  sparkle,
  struck,
  unit,
} from '../kit';
import bits from '../rendered-pictures/popcorn/bits.webp';
import corn from '../rendered-pictures/popcorn/corn.webp';
import fluffy from '../rendered-pictures/popcorn/fluffy.webp';
import heap from '../rendered-pictures/popcorn/heap.webp';
import pot from '../rendered-pictures/popcorn/pot.webp';

/*
 * Popcorn, for children (alpha.31): corn kernels sit in a warm pot as in a bath and can hardly wait to fly. The lid
 * hops and is slapped down again, and now and then one pops and cannot believe how fluffy it is. Each of the last ten seconds one
 * flies out with a trick of its own; at zero the lid goes, and all pop but one, who has slept through everything. The
 * pictures are our own (Blender); here they are moved.
 */

const ART = art('popcorn', { bits, corn, fluffy, heap, pot });
type Ctx = CanvasRenderingContext2D;

// ---- the characters --------------------------------------------------------------------------------

/** The kernels' poses and the popped ones', as they stand in their sheets, six in a row, from the upper left. */
const CORN = [
  'smile',
  'blink',
  'talk',
  'laugh',
  'sun',
  'ready',
  'wings',
  'sleep',
  'look',
  'puff',
  'dance',
  'wake',
] as const;
const FLUFFY = [
  'oh',
  'star',
  'ball',
  'chute',
  'canopy',
  'bow',
  'swim',
  'wave',
  'sit',
  'stare',
  'late',
  'glad',
] as const;
type Pose = (typeof CORN)[number] | (typeof FLUFFY)[number];
/** Where the soles are in a pose's square, from its top. */
const SOLES = 0.93;

/** One pose at the size it is drawn, made once. */
function posed(pose: Pose, size: number): HTMLCanvasElement {
  const s = Math.max(8, Math.round(size));
  return picture(`popcorn|${pose}|${String(s)}`, s, s, (c) => {
    const own = (CORN as readonly string[]).includes(pose);
    const [from, side] = own ? [ART.corn, 260] : [ART.fluffy, 360];
    const i = ((own ? CORN : FLUFFY) as readonly string[]).indexOf(pose);
    c.imageSmoothingQuality = 'high';
    c.drawImage(from, (i % 6) * side, Math.floor(i / 6) * side, side, side, 0, 0, s, s);
  });
}
interface How {
  turn?: number;
  /** Wider and lower at once: above 0 squashed, below it stretched. */
  squash?: number;
  flip?: boolean;
  a?: number;
  /** The size its picture is made at, where it grows as it goes: one picture, not one for every frame. */
  made?: number;
}
/** A character with its soles at `x`, `foot`. */
function stand(ctx: Ctx, pose: Pose, x: number, foot: number, size: number, how: How = {}): void {
  const { turn = 0, squash = 0, flip = false, a = 1, made: large = size } = how;
  if (a <= 0) return;
  const made = posed(pose, large);
  ctx.save();
  ctx.globalAlpha *= unit(a);
  ctx.translate(x, foot);
  ctx.rotate(turn);
  ctx.scale((flip ? -1 : 1) * (1 + squash), 1 - squash);
  ctx.drawImage(made, -size / 2, -size * SOLES, size, size);
  ctx.restore();
}
/** A character in the air, its middle at `x`, `y`; `large` times its size. */
function fly(ctx: Ctx, pose: Pose, x: number, y: number, size: number, how: How = {}, large = 1): void {
  const { turn = 0, squash = 0, flip = false, a = 1 } = how;
  if (a <= 0) return;
  const made = posed(pose, size);
  ctx.save();
  ctx.globalAlpha *= unit(a);
  ctx.translate(x, y);
  ctx.rotate(turn);
  ctx.scale((flip ? -1 : 1) * (1 + squash) * large, (1 - squash) * large);
  ctx.drawImage(made, -size / 2, -size / 2, size, size);
  ctx.restore();
}
/** A soft dark under what stands. */
function shade(ctx: Ctx, x: number, y: number, wide: number, a = 1): void {
  const made = picture('popcorn|shade', 128, 32, (c) => {
    c.scale(1, 0.25);
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(10, 3, 0, 0.75)');
    g.addColorStop(1, 'rgba(10, 3, 0, 0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
  });
  const was = ctx.globalAlpha;
  ctx.globalAlpha = was * unit(a);
  ctx.drawImage(made, x - wide / 2, y - wide * 0.1, wide, wide * 0.2);
  ctx.globalAlpha = was;
}
/** A leap and its fall, 0 at both ends and 1 between, `p` 0 to 1. */
const leap = (p: number): number => (p <= 0 || p >= 1 ? 0 : 4 * p * (1 - p));
/** The squash of a landing, `ms` after it. */
const thud = (ms: number, much = 0.2): number =>
  ms < 0 || ms > 420 ? 0 : much * Math.exp(-ms / 110) * Math.cos(ms / 48);

// ---- the places ------------------------------------------------------------------------------------

/** Where everything stands: the pot at the right and the numbers at the left, or the pot under them in a tall picture. */
interface Place {
  /** The floor's line, and a length of the pot's own: it is about four wide and as high. */
  floor: number;
  u: number;
  /** The same length at the size its pictures are made: another one only while it grows or shrinks. */
  made: number;
  /** The pot's own length without the hours: the light in the room is made to it. */
  full: number;
  /** How high the lid may go, as a share: lower where a label or a long time stands over it. */
  lift: number;
  /** Whether the hours show, and how far the change to or from them has come, 0 to 1. */
  long: boolean;
  come: number;
  /** The pot's middle, and the line its bottom stands on. */
  x: number;
  y: number;
  /** The numbers, and the one number of the last ten seconds. */
  time: Box;
  alone: Box;
  /** The size of a character's square. */
  size: number;
  /** Where the sleeper stands, and the row under the numbers. */
  sleeper: number;
  row: (i: number) => number;
}
/** Whether the hours show: "1:05:00" is wide, and the pot makes room for it. */
const hours = (text: string): boolean => Array.from(text).length > 5;
/** Where its time stands. */
export const popcornTime = (f: ShowFrame): Box => placed(f).time;
function placed(f: ShowFrame): Place {
  const { w, h, numbers: n } = f;
  // A label may take two lines, down to where the numbers' own place begins: no number stands higher than that.
  const under = labelled(f);
  const top = under ? n.y : h * 0.07;
  const long = hours(f.text);
  const come = f.was === '' || hours(f.was) === long ? 1 : settle(unit(f.since / 700));
  if (h > w * 1.05) {
    // They stand before the fire here, all across, the sleeper at the right.
    const u = Math.min(w * 0.215, h * (under ? 0.085 : 0.112));
    const size = Math.min(w * 0.185, h * 0.0963);
    const floor = h * 0.965;
    const bottom = floor - 0.74 * u - 0.62 * size;
    const low = bottom - 3.25 * u;
    const from = under ? 0.06 : 0.22;
    return {
      floor,
      u,
      made: u,
      full: u,
      lift: under ? 0.5 : 1,
      long,
      come,
      x: w * 0.5,
      y: bottom,
      time: { x: w * 0.05, y: top + (low - top) * from, w: w * 0.9, h: (low - top) * (0.84 - from) },
      alone: { x: w * 0.05, y: top, w: w * 0.9, h: (low - top) * 0.92 },
      size,
      sleeper: w * 0.89,
      row: (i) => w * (0.085 + 0.093 * i),
    };
  }
  const floor = h * 0.955;
  const wide = Math.min(h * 0.195, w * 0.103);
  // With the hours the time stands right across, and the pot under it, small.
  const small = Math.min(wide, h * (under ? 0.086 : 0.114));
  const made = long ? small : wide;
  const u = mix(long ? wide : small, made, come);
  const low = h * 0.775;
  const y = under ? n.y : Math.min(n.y, h * 0.5);
  const beside = { x: w * 0.03, w: w - 4.15 * wide - w * 0.055 };
  return {
    floor,
    u,
    made,
    full: wide,
    lift: under || long ? 0.5 : 1,
    long,
    come,
    x: w - 2.03 * wide - w * 0.014,
    y: floor - 0.74 * u,
    time: long
      ? { x: w * 0.03, y: top, w: w * 0.94, h: floor - 3.5 * small - top }
      : { ...beside, y, h: Math.min(n.h, low - y) },
    alone: { ...beside, y: top, h: low - top },
    size: Math.min(h * 0.2, w * 0.1125),
    sleeper: w - 4.42 * wide,
    row: (i) => mix(w * 0.056, w - 5.12 * wide, i / 7),
  };
}

// ---- the pot ---------------------------------------------------------------------------------------

/** The lid: how high it is over its place (in the pot's lengths), and its turn. */
interface Lid {
  up: number;
  turn: number;
  x?: number;
}
/** A layer of the pot at the size it is drawn, made once. */
function layer(name: 'back' | 'front' | 'lid', u: number): HTMLCanvasElement {
  const w = Math.max(8, Math.round(4.4 * u));
  const [y, h] = name === 'back' ? [0, 620] : name === 'front' ? [620, 620] : [1240, 380];
  return picture(`popcorn|${name}|${String(w)}`, w, (w * h) / 820, (c, W, H) => {
    c.imageSmoothingQuality = 'high';
    c.drawImage(ART.pot, 0, y, 820, h, 0, 0, W, H);
  });
}
function drawLayer(ctx: Ctx, name: 'back' | 'front', p: Place): void {
  const made = layer(name, p.made);
  const k = p.u / p.made;
  const [w, h] = [made.width * k, made.height * k];
  ctx.drawImage(made, Math.round(p.x - w / 2), Math.round(p.y - 0.84 * p.u - h / 2), w, h);
}
function drawLid(ctx: Ctx, p: Place, lid: Lid): void {
  const made = layer('lid', p.made);
  ctx.save();
  // It turns about its middle, low down.
  ctx.translate(p.x + (lid.x ?? 0) * p.u, p.y - (2.05 + lid.up) * p.u);
  ctx.rotate(lid.turn);
  ctx.scale(p.u / p.made, p.u / p.made);
  ctx.drawImage(made, -made.width / 2, -made.height * 0.703);
  ctx.restore();
}

/** One of the little flames, its foot at `x`, `y`: it stretches, leans and shrinks, never twice the same. */
function flame(ctx: Ctx, i: number, x: number, y: number, tall: number, t: number): void {
  const made = picture(`popcorn|flame${String(i % 2)}`, 200, 280, (c) => {
    c.drawImage(ART.bits, 1152, (i % 2) * 280, 200, 280, 0, 0, 200, 280);
    // Its foot fades into the floor's light.
    c.globalCompositeOperation = 'destination-in';
    const g = c.createLinearGradient(0, 272, 0, 196);
    g.addColorStop(0, 'rgba(0, 0, 0, 0)');
    g.addColorStop(1, '#000');
    c.fillStyle = g;
    c.fillRect(0, 0, 200, 280);
  });
  const beat = Math.sin(t / (90 + 23 * (i % 3)) + i * 2.1) * 0.13 + Math.sin(t / 211 + i * 1.3) * 0.1;
  const high = tall * (1 + beat);
  const wide = tall * 0.68 * (1 - beat * 0.6);
  ctx.save();
  ctx.translate(x, y);
  ctx.transform(1, 0, Math.sin(t / 170 + i * 1.7) * 0.16, 1, 0, 0);
  ctx.drawImage(made, -wide / 2, -high * 0.97, wide, high);
  ctx.restore();
}

/** One puff of steam, soft all through. */
function puff(ctx: Ctx, x: number, y: number, r: number, a: number): void {
  const made = picture('popcorn|puff', 128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255, 243, 226, 0.62)');
    g.addColorStop(0.35, 'rgba(255, 243, 226, 0.42)');
    g.addColorStop(0.7, 'rgba(255, 243, 226, 0.13)');
    g.addColorStop(1, 'rgba(255, 243, 226, 0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
  });
  const was = ctx.globalAlpha;
  ctx.globalAlpha = was * unit(a);
  ctx.drawImage(made, x - r, y - r, 2 * r, 2 * r);
  ctx.globalAlpha = was;
}
/** Steam: it fills the gap under the lid, rolls out on both sides and curls up; `a` 0 to 1. */
function steam(ctx: Ctx, p: Place, a: number, t: number, up: number): void {
  if (a <= 0.02) return;
  for (let i = 0; i < 7; i++) {
    const x = (i - 3) * 0.42 + 0.08 * Math.sin(t / 230 + i * 2);
    puff(ctx, p.x + x * p.u, p.y - (2.02 + 0.45 * up) * p.u, p.u * (0.36 + 0.34 * up), a * 0.34);
  }
  for (let i = 0; i < 18; i++) {
    const age = (t / 820 + i / 18 + 0.05 * chance(i, 3)) % 1;
    const s = i % 2 === 0 ? -1 : 1;
    const out = 1.3 + 1.05 * settle(age) * (0.7 + 0.45 * chance(i, 4));
    const y = p.y - (2.04 + up * 0.35 + 0.9 * age ** 1.6 * (0.6 + 0.6 * chance(i, 5))) * p.u;
    puff(ctx, p.x + s * out * p.u, y, p.u * (0.26 + 0.52 * age), a * 0.62 * (1 - age) ** 1.2 * unit(age * 9));
  }
}

// ---- what happens in the pot -----------------------------------------------------------------------

/** The bath before the last ten seconds: rounds of 12 s, of 6 in the last minute, each ending with a push at the lid. */
interface Round {
  /** Milliseconds into the round, and into its push (below 0: not yet). */
  at: number;
  push: number;
  /** One pops in this round's push; one from the round before is still about. */
  pops: boolean;
  about: boolean;
  /** How hot it is, 0 to 1. */
  heat: number;
}
/** The push: the lid rises, hangs trembling, and is slapped down at SLAP. */
const PUSH = 3500;
const POP = 1150;
const SLAP = 1750;
function roundOf(f: ShowFrame): Round {
  const { left, t, share } = f;
  if (left === null) {
    const n = Math.floor(t / 12000);
    const at = t % 12000;
    return { at, push: at - 12000 + PUSH, pops: n % 2 === 1, about: n % 2 === 0 && n > 0, heat: 0.3 };
  }
  const long = left > 60_000 ? 12000 : 6000;
  const n = Math.ceil(left / long);
  const at = n * long - left;
  const heat = left > 60_000 ? 0.3 * (1 - share) : mix(0.35, 1, 1 - left / 60_000);
  // Paused, or drawn once: nobody hangs in the air.
  if (!Number.isFinite(f.since)) return { at: 2000, push: -1, pops: false, about: false, heat };
  const before = left + at + (long === 6000 && n === 10 ? 12000 : long);
  const pops = (k: number, l: number): boolean => l === 6000 || k % 2 === 1;
  const first = share > 0 ? left / share : left;
  const last: boolean = long === 6000 && n === 10 ? false : pops(n + 1, long);
  return { at, push: at - long + PUSH, pops: pops(n, long), about: last && before <= first, heat };
}

/** The lid before the last ten seconds: it rattles, and goes up and down with the push. */
function restless(r: Round, t: number, lift: number): Lid {
  const beat = (t % 1500) / 230;
  const small = (0.05 + 0.13 * r.heat) * lift * leap(beat);
  const side = Math.floor(t / 1500) % 2 === 0 ? 1 : -1;
  if (r.push < 0) return { up: small, turn: side * small * 0.32 };
  if (r.push < SLAP) {
    const rise = smooth(unit(r.push / 900)) * 0.36 + (r.pops ? 0.75 * leap((r.push - POP) / 760) : 0);
    const shake = Math.sin(r.push / 21) * 0.022 * unit(r.push / 500);
    const down = unit((r.push - SLAP + 130) / 130) ** 2;
    return {
      up: (rise + Math.abs(shake)) * lift * (1 - down),
      turn: (shake + 0.05 * Math.sin(r.push / 130)) * (1 - down),
    };
  }
  return { up: 0.12 * leap((r.push - SLAP - 60) / 190), turn: 0 };
}

/** The bathers: where in the pot, and how large. */
const BATH = [
  { x: -0.55, back: true },
  { x: 0.52, back: true },
  { x: -1.12, back: false },
  { x: -0.02, back: false },
  { x: 1.1, back: false },
] as const;
const COOL: readonly Pose[] = ['smile', 'talk', 'laugh', 'smile', 'look'];
/** The nearer it comes, the gladder they are: goggles on, and arms out for the flight. */
const KEEN: readonly Pose[] = ['ready', 'wings', 'laugh', 'ready', 'look'];
const WILD: readonly Pose[] = ['dance', 'ready', 'wings', 'laugh', 'dance'];

/** What a kernel does now: something new every few seconds, quickly squashed from one pose into the next. */
function mood(i: number, t: number, heat: number): { pose: Pose; squash: number; flip: boolean } {
  const long = mix(4600, 1500, heat ** 2);
  const at = t + i * 1370;
  const n = Math.floor(at / long);
  const ms = at - n * long;
  const list = heat > 0.86 ? WILD : chance(n, 40 + i) < heat * 1.25 - 0.12 ? KEEN : COOL;
  let pose = list[Math.floor(chance(n, 50 + i) * list.length)] ?? 'smile';
  // A smile blinks.
  if (pose === 'smile' && (at % 2300 < 130 || (n % 2 === 0 && at % 2300 > 250 && at % 2300 < 360)))
    pose = 'blink';
  const talking =
    pose === 'talk' || pose === 'laugh' || pose === 'wings'
      ? 0.022 * Math.sin(t / 62)
      : 0.012 * Math.sin(t / 420 + i);
  return { pose, squash: thud(ms, 0.16) + talking, flip: chance(n, 60 + i) < 0.5 };
}

/** Everybody in the pot. `all` gives one pose to them all, `hop` their leap together (in the pot's lengths). */
function bathe(
  ctx: Ctx,
  p: Place,
  t: number,
  heat: number,
  all: Pose | null,
  hop: (i: number) => number,
): void {
  for (const [i, b] of BATH.entries()) {
    const m = mood(i, t, heat);
    const size = p.u * (b.back ? 1.2 : 1.42);
    const foot = p.y - p.u * (b.back ? 0.72 : 0.5);
    // They bounce, the more the nearer it comes.
    const dance = heat > 0.35 ? Math.abs(Math.sin(t / 210 + i * 1.1)) * 0.12 * between(heat, 0.35, 0.8) : 0;
    stand(ctx, all ?? m.pose, p.x + b.x * p.u, foot - (hop(i) + dance) * p.u, size, {
      squash: all === null ? m.squash : 0.02 * Math.sin(t / 60 + i),
      flip: b.x > 0.9 ? true : b.x < -0.9 ? false : m.flip,
      made: (size * p.made) / p.u,
    });
  }
}

/** The one who sleeps through it all: his breath, his bubble, and the little z's over him. */
function sleep(
  ctx: Ctx,
  x: number,
  foot: number,
  size: number,
  t: number,
  bubble = 1,
  hop = 0,
  made = size,
): void {
  const breath = Math.sin(t / 620);
  shade(ctx, x, foot, size * 0.75);
  stand(ctx, 'sleep', x, foot - hop, size, {
    made,
    squash: -0.022 * breath,
    turn: 0.03 * Math.sin(t / 1240),
  });
  const r = size * (0.045 + 0.075 * (0.5 + 0.5 * breath)) * bubble;
  const [bx, by] = [x - size * 0.02 - r * 0.8, foot - hop - size * 0.44 + r * 0.55];
  ctx.fillStyle = 'rgba(190, 222, 255, 0.3)';
  ctx.strokeStyle = 'rgba(240, 248, 255, 0.85)';
  ctx.lineWidth = Math.max(0.8, size * 0.009);
  ctx.beginPath();
  ctx.arc(bx, by, r, 0, 2 * Math.PI);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.ellipse(bx - r * 0.36, by - r * 0.4, r * 0.22, r * 0.13, -0.7, 0, 2 * Math.PI);
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = Math.max(1, size * 0.028);
  ctx.lineJoin = 'round';
  for (let i = 0; i < 3; i++) {
    const age = (t / 2600 + i / 3) % 1;
    const s = size * (0.04 + 0.075 * age);
    const zx = x + size * (0.28 + 0.16 * age + 0.05 * Math.sin(age * 9 + i));
    const zy = foot - hop - size * (0.86 + 0.5 * age);
    ctx.globalAlpha = Math.sin(age * Math.PI) * 0.95;
    ctx.beginPath();
    ctx.moveTo(zx - s, zy - s);
    ctx.lineTo(zx + s, zy - s);
    ctx.lineTo(zx - s, zy + s);
    ctx.lineTo(zx + s, zy + s);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

// ---- pieces of popcorn -----------------------------------------------------------------------------

/** One piece without a face, of four; `soft` is one so near that it is out of focus. */
const piece = (i: number, soft: boolean): HTMLCanvasElement =>
  picture(`popcorn|piece${String(i % 4)}${soft ? ' soft' : ''}`, 160, 160, (c) => {
    c.imageSmoothingQuality = 'high';
    const [x, y] = [640 + (i % 2) * 256, Math.floor((i % 4) / 2) * 256];
    if (!soft) {
      c.drawImage(ART.bits, x, y, 256, 256, 0, 0, 160, 160);
      return;
    }
    // Out of focus: it is laid down many times round its place, each time faintly.
    c.globalAlpha = 0.09;
    for (let k = 0; k < 40; k++) {
      const [a, far] = [k * 2.4, 13 * Math.sqrt(k / 40)];
      c.drawImage(ART.bits, x, y, 256, 256, 18 + far * Math.cos(a), 18 + far * Math.sin(a), 124, 124);
    }
  });
function drawPiece(
  ctx: Ctx,
  i: number,
  x: number,
  y: number,
  size: number,
  turn: number,
  soft = false,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(turn);
  ctx.drawImage(piece(i, soft), -size / 2, -size / 2, size, size);
  ctx.restore();
}
/** A pop: a ring of light and a few crumbs, `ms` after it. */
function pop(ctx: Ctx, x: number, y: number, size: number, ms: number, salt: number): void {
  if (ms < 0 || ms > 620) return;
  const p = ms / 620;
  glow(ctx, '#fff2cc', x, y, size * (0.5 + 0.9 * settle(p)), 0.7 * (1 - p) ** 2);
  ctx.strokeStyle = clear('#fff6dc', 0.9 * (1 - p) ** 1.6);
  ctx.lineWidth = size * 0.06 * (1 - p);
  ctx.beginPath();
  ctx.arc(x, y, size * (0.25 + 0.75 * settle(p)), 0, 2 * Math.PI);
  ctx.stroke();
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * 2 * Math.PI + chance(i, salt);
    const far = size * (0.3 + 0.8 * settle(p)) * (0.7 + 0.5 * chance(i, salt + 1));
    drawPiece(
      ctx,
      i,
      x + far * Math.cos(a),
      y + far * Math.sin(a) + size * 0.7 * p * p,
      size * 0.2 * (1 - p * 0.7),
      a + p * 5,
    );
  }
}

// ---- the numbers -----------------------------------------------------------------------------------

/** Butter white with a golden edge: neither the corn's colour nor lost among what is popped. */
const BUTTER: Metal = ['#ffffff', '#fff3d6', '#fffdf6', '#ffd98a', '#a8590c'];
function facesOf(f: ShowFrame): [Metal, Metal] {
  return [metalFor(f, BUTTER), metalFor(f, RICH_GOLD)];
}
/** The time or the one number: a new digit jumps up into its place out of the old one's. */
function drawTime(ctx: Ctx, f: ShowFrame, all: readonly Cell[], jolt = 0): void {
  const [face, rim] = facesOf(f);
  for (const cell of all) {
    if (cell.ch.trim() === '') continue;
    if (!cell.changed || f.since > 460) {
      const made = struck(f, cell, face, rim);
      lay(ctx, made, jolt === 0 ? cell : { ...cell, y: cell.y - jolt });
      continue;
    }
    if (cell.was.trim() !== '' && f.since < 90) {
      ctx.globalAlpha = 1 - f.since / 90;
      lay(ctx, struck(f, { ...cell, ch: cell.was }, face, rim), cell);
      ctx.globalAlpha = 1;
    }
    const p = unit((f.since - 20) / 170);
    const made = struck(f, cell, face, rim);
    const q = thud(f.since - 170, 0.1);
    ctx.save();
    ctx.globalAlpha = unit(p * 2.2);
    ctx.translate(cell.x + cell.w / 2, cell.y + cell.h * (1.02 + 0.16 * (1 - settle(p))) - jolt);
    ctx.scale(1 + q, (1 - q) * mix(0.8, 1, settle(p)));
    const room = made.height - cell.h;
    ctx.drawImage(made, -made.width / 2, -cell.h * 1.02 - room / 2);
    ctx.restore();
  }
}
/** The top of a digit where one can stand: flat ones have theirs, the others their round. */
const TOPS: Readonly<Record<string, number>> = { '4': 0.62, '1': 0.6 };
const topOf = (cell: Cell): { x: number; y: number } => ({
  x: cell.x + cell.w * (TOPS[cell.ch] ?? 0.5),
  y: cell.y + cell.h * 0.115,
});

// ---- the last ten seconds --------------------------------------------------------------------------

/** One trick: from where it leaves the pot, `ms` after its second began. */
type Trick = (ctx: Ctx, f: ShowFrame, p: Place, ms: number, digit: Cell) => void;
/** The line that nobody flies over: a label's lower edge, or none. */
const roof = (f: ShowFrame): number => (labelled(f) ? f.numbers.y : -Infinity);
const mouth = (p: Place): { x: number; y: number } => ({ x: p.x, y: p.y - 2.1 * p.u });
/** It stands in the row under the number from then on, and hops with each second: they count along. */
function counting(
  ctx: Ctx,
  f: ShowFrame,
  p: Place,
  spot: number,
  pose: Pose,
  since: number,
  i: number,
): void {
  const hush = f.left !== null && f.left <= 1000;
  const hop = hush ? 0 : 0.17 * p.size * leap((f.since - 30 - i * 18) / 300);
  const x = p.row(spot);
  shade(ctx, x, p.floor, p.size * 0.7);
  stand(ctx, hush ? 'oh' : pose, x, p.floor - hop, p.size, {
    squash: thud(since, 0.26) + (hop > 0 ? -0.04 : thud(f.since - 330 - i * 18, 0.09)),
    flip: i % 2 === 1,
  });
}
/** From the pot to a place in the row, over a height, in `long` ms: then it stands there. */
function toRow(
  ctx: Ctx,
  f: ShowFrame,
  p: Place,
  ms: number,
  spot: number,
  i: number,
  long: number,
  high: number,
  pose: Pose,
  turns: number,
  then: Pose,
  large = 0,
): void {
  const q = ms / long;
  if (q >= 1) {
    counting(ctx, f, p, spot, then, ms - long, i);
    return;
  }
  const from = mouth(p);
  const to = { x: p.row(spot), y: p.floor - p.size * 0.45 };
  const over = labelled(f) ? high * 0.45 : high;
  fly(
    ctx,
    pose,
    mix(from.x, to.x, q),
    Math.max(mix(from.y, to.y, q ** 1.4) - over * leap(q), roof(f) + p.size * 0.45),
    p.size,
    { turn: -turns * 2 * Math.PI * q, squash: -0.16 * (1 - q) ** 3 },
    1 + large * leap(q),
  );
}

const TRICKS: Readonly<Record<number, Trick>> = {
  // A star jump at the audience: ta-da.
  10: (ctx, f, p, ms) => {
    toRow(ctx, f, p, ms, 7, 0, 900, f.h * 0.16, 'star', 0, 'wave', 0.75);
  },
  // Three somersaults, over the number and down on its far side.
  9: (ctx, f, p, ms) => {
    toRow(ctx, f, p, ms, 2, 1, 950, Math.min(f.h * 0.34, f.w * 0.4), 'ball', 3, 'wave');
  },
  // Down it comes on its own fluff, in no hurry, and sits down on the sleeper's cap: he sleeps on.
  8: (ctx, f, p, ms) => {
    const from = mouth(p);
    const high = {
      x: Math.min(f.w - p.size * 0.7, p.x + 2 * p.u * Math.sign(p.sleeper - p.x)),
      y: p.y - 1.85 * p.u,
    };
    const seat = { x: p.sleeper - p.size * 0.03, y: p.floor - p.size * 0.86 };
    if (ms < 380) {
      const q = settle(ms / 380);
      fly(ctx, 'chute', mix(from.x, high.x, q), mix(from.y, high.y, q), p.size, { squash: -0.14 * (1 - q) });
      return;
    }
    const q = unit((ms - 380) / 2320);
    if (q < 1) {
      const swing = Math.sin(ms / 420) * 0.24 * between(ms, 2700, 2100);
      const x = mix(high.x, seat.x, smooth(q)) + Math.sin(ms / 420) * p.size * 0.22 * (1 - q);
      const y = mix(high.y, seat.y - p.size * 0.38, q ** 1.3);
      const open = land(unit((ms - 380) / 300));
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(swing);
      ctx.strokeStyle = 'rgba(255, 236, 200, 0.85)';
      ctx.lineWidth = Math.max(1, p.size * 0.012);
      ctx.beginPath();
      for (const s of [-1, 1])
        for (const wide of [0.5, 0.2]) {
          ctx.moveTo(s * p.size * 0.26, -p.size * 0.36);
          ctx.lineTo(s * p.size * wide * open, -p.size * 0.86);
        }
      ctx.stroke();
      ctx.restore();
      const far = p.size * 1.02;
      fly(
        ctx,
        'canopy',
        x + Math.sin(swing) * far,
        y - Math.cos(swing) * far,
        p.size * 1.15,
        { turn: swing },
        open,
      );
      fly(ctx, 'chute', x, y, p.size, { turn: swing });
      return;
    }
    const hush = f.left !== null && f.left <= 1000;
    const hop = hush ? 0 : p.size * 0.16 * leap(f.since / 280);
    stand(ctx, hush ? 'oh' : 'sit', seat.x, seat.y - hop + p.size * 0.06, p.size * 0.92, {
      squash: thud(ms - 2700, 0.24) + thud(f.since - 290, 0.1),
    });
  },
  // It lands on the flat of the 7 and bows; the 6 is round, and down it slides.
  7: (ctx, f, p, ms, digit) => {
    const top = topOf(digit);
    const from = mouth(p);
    // Under a label it is a small one up there, and grows on its way down: it must not stand before the words.
    const small = labelled(f) ? 0.55 : 1;
    const size = p.size * small;
    if (ms < 420) {
      const q = ms / 420;
      fly(
        ctx,
        'star',
        mix(from.x, top.x, q),
        mix(from.y, top.y - size * 0.45, q) - size * 0.5 * leap(q),
        p.size,
        { turn: -0.5 * leap(q) },
        mix(1, small, q),
      );
      return;
    }
    if (ms < 1000) {
      const pose = ms < 520 ? 'wave' : 'bow';
      stand(ctx, pose, top.x, top.y, size, { squash: thud(ms - 420, 0.26) });
      const s = size * 0.5 * leap((ms - 560) / 400);
      if (s > 0)
        for (const side of [-1, 1])
          ctx.drawImage(sparkle(), top.x + side * size * 0.62 - s / 2, top.y - size * 0.7 - s / 2, s, s);
      return;
    }
    if (ms < 1700) {
      const q = (ms - 1000) / 700;
      const x = digit.x + digit.w * mix(0.55, 1.08, Math.sin(Math.min(1, q * 1.5) * 1.57));
      const y = mix(top.y, p.floor, q ** 2.1);
      const now = mix(small, 1, q);
      fly(
        ctx,
        'oh',
        mix(x, p.row(6), between(q, 0.5, 1)),
        y - p.size * now * 0.45,
        p.size,
        { turn: 0.5 * Math.sin(q * Math.PI) },
        now,
      );
      return;
    }
    counting(ctx, f, p, 6, 'wave', ms - 1700, 3);
  },
  // Two at once, and high five.
  6: (ctx, f, p, ms) => {
    const q = ms / 1050;
    const mid = f.h > f.w ? p.x : p.x - 2.35 * p.u;
    const high = p.y - 2.3 * p.u;
    for (const s of [-1, 1]) {
      const spot = s < 0 ? 3 : 4;
      if (q >= 1) {
        counting(ctx, f, p, spot, 'wave', ms - 1050, 4 + s);
        continue;
      }
      const from = mouth(p);
      const meet = { x: mid + s * p.size * 0.42, y: high };
      const [a, b] = [unit(q / 0.42), unit((q - 0.42) / 0.58)];
      const x = mix(mix(from.x, meet.x, settle(a)), p.row(spot), b);
      const y = b > 0 ? mix(meet.y, p.floor - p.size * 0.45, b ** 2) : mix(from.y, meet.y, settle(a));
      fly(ctx, 'wave', x, y, p.size, {
        flip: s > 0,
        turn: -s * 0.22 * (1 - b),
        squash: thud(ms - 440, 0.12),
      });
    }
    pop(ctx, mid, high - p.size * 0.14, p.size * 0.55, ms - 440, 6);
  },
  // One swims home, past behind the number, in no hurry.
  5: (ctx, _, p, ms, digit) => {
    const q = ms / 2300;
    if (q >= 1) return;
    const from = mouth(p);
    const x = mix(from.x - p.u * 0.4, -p.size, q);
    const y =
      mix(from.y - p.size * 0.6, digit.y + digit.h * 0.52, smooth(unit(q * 2))) +
      Math.sin(ms / 170) * p.size * 0.07;
    fly(ctx, 'swim', x, y, p.size * 1.1, {
      turn: -0.1 * Math.sin(ms / 170),
      squash: 0.05 * Math.sin(ms / 120),
    });
  },
  // The lid itself goes up on somebody's head: he looks left, he looks right, and it is slapped down (see lidOf).
  4: (ctx, _, p, ms) => {
    if (ms > 900) return;
    const up = peeped(ms);
    stand(ctx, 'stare', p.x, p.y - (0.75 + up * 0.72 * peek(p)) * p.u, p.size * 1.25, {
      flip: ms < 480,
      squash: ms > 700 ? 0.2 * unit((ms - 700) / 80) : thud(ms - 480, 0.08),
    });
  },
  // Straight at the audience, and flat on the glass between us; then it slides down it.
  3: (ctx, f, p, ms) => {
    const from = mouth(p);
    const large = Math.min(f.h * (labelled(f) ? 0.5 : 0.62), f.w * 0.8);
    const at = { x: p.x - 0.4 * p.u, y: Math.max(p.y - 1.9 * p.u, roof(f) + large * 0.46) };
    if (ms < 260) {
      const q = (ms / 260) ** 1.6;
      fly(
        ctx,
        'star',
        mix(from.x, at.x, q),
        mix(from.y, at.y, q),
        p.size,
        { turn: 0.5 * (1 - q) },
        mix(0.7, large / p.size, q),
      );
      return;
    }
    const slide = f.h * 1.05 * unit((ms - 900) / 1500) ** 1.8;
    if (ms > 2300) return;
    const made = picture(`popcorn|splat|${String(Math.round(large))}`, large, large, (c, W, H) => {
      c.imageSmoothingQuality = 'high';
      c.drawImage(ART.bits, 0, 0, 640, 640, 0, 0, W, H);
    });
    const s = thud(ms - 260, 0.3);
    ctx.save();
    ctx.translate(at.x + Math.sin(ms / 260) * f.h * 0.004, at.y + slide);
    ctx.rotate(0.06 * Math.sin(ms / 500));
    ctx.scale(1 + s, 1 - s - 0.12 * unit(slide / f.h));
    ctx.drawImage(made, -large / 2, -large / 2);
    ctx.restore();
  },
  // A bouncing ball, along the whole row.
  2: (ctx, f, p, ms) => {
    toRow(ctx, f, p, ms, 5, 6, 620, f.h * 0.2, 'ball', 2, 'wave');
  },
};
/** How high he may lift it, where a label stands over him: his eyes must come out. */
const peek = (p: Place): number => Math.min(1, p.lift * 1.6);
/** How far somebody's head has the lid up at 4, `ms` after it began. */
const peeped = (ms: number): number =>
  (ms < 700 ? settle(ms / 160) : 1 - unit((ms - 700) / 90) ** 2) * (ms > 800 ? 0 : 1);

/** The lid in the last ten seconds: open for each trick, held down with all its might at the last. */
function lidOf(second: number, ms: number, lift: number): Lid {
  if (second === 4)
    return {
      up: lift * (0.62 * peeped(ms) + 0.1 * leap((ms - 810) / 160)),
      turn: ms < 700 ? 0.05 * Math.sin(ms / 70) : 0,
    };
  if (second === 1)
    return {
      up: Math.abs(Math.sin(ms / 23)) * 0.05 * unit(ms / 500),
      turn: Math.sin(ms / 31) * 0.02 * unit(ms / 400),
    };
  const side = second % 2 === 0 ? 1 : -1;
  const up = lift * (0.72 * leap(ms / 560) + 0.14 * leap((ms - 560) / 200));
  return { up, turn: side * 0.36 * leap(ms / 560), x: side * 0.3 * leap(ms / 560) };
}

// ---- zero ------------------------------------------------------------------------------------------

/** The heap's upper edge at `x` (0 to 1 across), as a share of its picture's height from its top. */
const HILL = [0.5, 0.44, 0.4, 0.32, 0.25, 0.2, 0.17, 0.23, 0.28, 0.34, 0.43, 0.52] as const;
const hill = (x: number): number => {
  const at = unit(x) * (HILL.length - 1);
  const i = Math.floor(at);
  return mix(HILL[i] ?? 0.5, HILL[i + 1] ?? HILL[i] ?? 0.5, at - i);
};
/** Those who look out of the heap: where across, how deep in it, when. */
const HEADS = [
  { x: 0.1, deep: 0.28, at: 1200 },
  { x: 0.24, deep: 0.3, at: 1320 },
  { x: 0.39, deep: 0.32, at: 1460 },
  { x: 0.53, deep: 0.32, at: 1260 },
  { x: 0.78, deep: 0.24, at: 1380 },
  { x: 0.92, deep: 0.27, at: 1540 },
] as const;
const LATE = 0.655;
/** The last one wakes, and pops. */
const WAKES = 2080;
const POPS = 2480;

interface Seed {
  x: number;
  y: number;
  size: number;
  turn: number;
  i: number;
  soft: boolean;
}
/** The fountain at one moment: each piece thrown up from the pot by the same law, the near ones past us. */
function fountain(f: ShowFrame, p: Place, past: number): Seed[] {
  const all: Seed[] = [];
  const from = mouth(p);
  const highest = Math.max(roof(f), f.h * 0.02);
  for (let i = 0; i < 190; i++) {
    const near = i % 19 === 0;
    const age = (past - 1250 * chance(i, 21) ** 1.5) / 1000;
    if (age <= 0 || age > 2.6) continue;
    const reach = near
      ? chance(i, 22) < 0.5
        ? mix(-1.05, -0.72, chance(i, 23))
        : mix(0.0, 0.3, chance(i, 23))
      : mix(-0.98, 0.32, chance(i, 23));
    const size = near
      ? f.h * mix(0.2, 0.34, chance(i, 25))
      : f.h * mix(0.035, 0.1, chance(i, 25) ** 1.4) * unit(age * 9);
    const top = mix(highest + size / 2, from.y, near ? 0 : 0.9 * chance(i, 24));
    // Up to its height and down again: the time to the top follows from it.
    const pull = f.h * 3.1;
    const rise = Math.sqrt((2 * Math.max(1, from.y - top)) / pull);
    const y = top + (pull * (age - rise) ** 2) / 2;
    const x = from.x + reach * f.w * (1 - Math.exp(-1.5 * age)) * 1.28;
    if (y > f.h * 1.1) continue;
    all.push({
      x,
      y,
      size: near ? size * unit(age * 3) : size,
      turn: chance(i, 26) * 6 + age * mix(-6, 6, chance(i, 27)),
      i,
      soft: near,
    });
  }
  return all;
}

/** The heap that everything comes down to. */
function laidHeap(f: ShowFrame, dark: boolean): HTMLCanvasElement {
  const w = Math.round(f.w * 1.06);
  const h = Math.round(Math.min(f.h * 0.37, (w * 520) / 1800));
  return picture(`popcorn|heap|${String(w)}|${String(dark)}`, w, h, (c, W, H) => {
    c.imageSmoothingQuality = 'high';
    if (dark) {
      c.translate(W, 0);
      c.scale(-1, 1);
    }
    c.drawImage(ART.heap, 0, 0, 1800, 520, 0, 0, W, H);
    if (!dark) return;
    c.globalCompositeOperation = 'source-atop';
    c.fillStyle = 'rgba(96, 38, 4, 0.4)';
    c.fillRect(0, 0, W, H);
  });
}

/** The pot full of popcorn, over its brim, made once: a piece out of the middle of the heap. */
const brimful = (u: number): HTMLCanvasElement =>
  picture(`popcorn|full|${String(Math.round(u))}`, 2.9 * u, 1.98 * u, (c, W, H) => {
    c.imageSmoothingQuality = 'high';
    c.drawImage(ART.heap, 560, 74, 790, 446, 0, 0, W, H);
    // Round at its shoulders, where the rim is.
    c.globalCompositeOperation = 'destination-in';
    c.beginPath();
    c.roundRect(0, 0, W, H, [W * 0.17, W * 0.17, 0, 0]);
    c.fill();
    // Darker to the bottom and the sides: it lies in the pot.
    c.globalCompositeOperation = 'source-atop';
    const g = c.createRadialGradient(W * 0.45, H * 0.1, 0, W * 0.45, H * 0.1, W * 0.75);
    g.addColorStop(0.35, 'rgba(120, 52, 6, 0)');
    g.addColorStop(1, 'rgba(120, 52, 6, 0.55)');
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);
  });

function ending(ctx: Ctx, f: ShowFrame, p: Place, past: number): void {
  const { w, h, t } = f;
  const calm = f.message || f.text === '';
  const front = laidHeap(f, false);
  const back = laidHeap(f, true);
  const come = settle(between(past, 420, 1750));
  const lift = (1 - come) * front.height * 1.15 - thud(past - 1700, 0.05) * h * 0.1;
  const topY = h - front.height * 0.93 + lift;
  const wide = front.width;
  const at = (x: number): { x: number; y: number } => ({
    x: x * wide - (wide - w) / 2,
    y: topY + hill(x) * front.height,
  });

  // The pot: thrown down by it, then rocking, full to its brim.
  const kick = thud(past, 0.24);
  ctx.save();
  ctx.translate(p.x, p.floor);
  ctx.scale(1 + kick * 0.6, 1 - kick);
  ctx.translate(-p.x, -p.floor);
  // The fire is blown out, and for a blink they are still themselves.
  const fire = 1 - unit(past / 420);
  if (fire > 0) hearth(ctx, p, t, fire);
  drawLayer(ctx, 'back', p);
  if (past < 110) bathe(ctx, p, t, 0.95, 'look', () => past / 500);
  const full = brimful(p.u);
  const grown = settle(unit((past - 30) / 200));
  ctx.drawImage(
    full,
    p.x - full.width / 2,
    p.y - 0.42 * p.u - full.height * grown,
    full.width,
    full.height * grown,
  );
  drawLayer(ctx, 'front', p);
  ctx.restore();

  const seeds = fountain(f, p, past);
  for (const s of seeds) if (!s.soft) drawPiece(ctx, s.i, s.x, s.y, s.size, s.turn);
  pop(ctx, mouth(p).x, mouth(p).y, h * 0.42, past * 0.8, 90);
  // His bubble bursts with it, and he sleeps on.
  pop(ctx, p.sleeper - p.size * 0.2, p.floor - p.size * 0.4, p.size * 0.45, past, 91);
  // A message stands in the middle: what is behind it goes dark, and the heap with its faces comes before that.
  if (calm) quiet(ctx, f, smooth(between(past, 0, 220)));
  if (come > 0) ctx.drawImage(back, Math.round((w - wide) / 2), Math.round(topY - front.height * 0.1));
  // Those in the row leap for joy, the two who only talked pop at last, and the popcorn rises over their heads.
  if (past < 1150)
    for (let i = 0; i < 8; i++) {
      const pops = i < 2 ? 90 + 130 * i : -1;
      const hop = p.size * (i < 2 && !calm ? 1.3 : 0.75) * leap((past - 20 * i - Math.max(0, pops)) / 520);
      const sunk = p.size * 1.05 * smooth(between(past, 560, 1120));
      if (pops > 0) pop(ctx, p.row(i), p.floor - p.size * 0.5, p.size * 0.8, past - pops, 80 + i);
      if (past < pops) stand(ctx, 'puff', p.row(i), p.floor, p.size, { squash: 0.04 * Math.sin(past / 12) });
      else
        stand(ctx, 'star', p.row(i), p.floor - hop + sunk, p.size, {
          squash: thud(past - 520 - 20 * i, 0.2),
        });
    }
  if (come > 0) {
    // Out they come, one after another, and look about; then all at the last one.
    for (const [i, one] of HEADS.entries()) {
      const spot = at(one.x);
      const out = land(unit((past - one.at) / 340));
      if (past < one.at) continue;
      const looks = past > WAKES + 60 + i * 30;
      const turn = 0.05 * Math.sin(t / 500 + i * 2);
      stand(
        ctx,
        looks ? 'stare' : i % 2 === 0 ? 'wave' : 'oh',
        spot.x,
        spot.y + p.size * (one.deep + 0.75 * (1 - out)),
        p.size * 1.12,
        {
          flip: looks ? one.x > LATE : i % 2 === 1,
          turn,
          squash: thud(past - WAKES - 60 - i * 30, 0.1) + 0.012 * Math.sin(t / 380 + i),
        },
      );
    }
    ctx.drawImage(front, Math.round((w - wide) / 2), Math.round(topY));
  }
  // The one who slept: the heap has lifted him up, bubble and all. He wakes; he sees them look; pop.
  const lies = at(LATE);
  const foot = mix(p.floor, lies.y + p.size * (calm ? 0.42 : 0.16), come);
  const x = mix(p.sleeper, lies.x, come);
  const size = p.size * mix(1, 1.18, come);
  if (past < 700 && !calm) {
    const q = past / 700;
    fly(
      ctx,
      'star',
      p.sleeper - p.size * (0.03 + 0.9 * q),
      p.floor - p.size * (1.24 - 2.1 * q ** 2.2) - p.size * 1.3 * leap(q),
      p.size * 0.92,
      { turn: -2.4 * q },
    );
  }
  if (past < WAKES) sleep(ctx, x, foot, size, t, mix(0.25, 1.25, unit(past / 1200)), 0, p.size * 1.18);
  else if (past < POPS) {
    const ms = past - WAKES;
    stand(ctx, 'wake', x + (ms > 300 ? Math.sin(ms / 14) * size * 0.012 : 0), foot, size, {
      squash: thud(ms, -0.16),
    });
  } else {
    const ms = past - POPS;
    pop(ctx, x, foot - size * 0.5, size * (calm ? 0.6 : 0.9), ms, 77);
    const high = size * (calm ? 0.2 : 0.5) * leap(ms / 420);
    stand(ctx, ms < 640 ? 'late' : 'glad', x, foot - high, size * 1.2, {
      squash: ms < 420 ? -0.08 * (1 - ms / 420) : thud(ms - 420, 0.18) + 0.012 * Math.sin(t / 380),
    });
  }
  // Those nearest to us go by last, soft and large.
  for (const s of seeds) if (s.soft && !calm) drawPiece(ctx, s.i, s.x, s.y, s.size, s.turn, true);
  // The lid: gone through the roof, and back at last.
  if (past < 700) drawLid(ctx, p, { up: 9 * (past / 700) ** 0.8, turn: past / 95, x: -0.9 * (past / 700) });
}

// ---- the show --------------------------------------------------------------------------------------

/** What stands still behind it all, made once: warm light, rays, and the floor they stand on. */
function room(f: ShowFrame, p: Place): HTMLCanvasElement {
  const [w, h] = [Math.round(f.w), Math.round(f.h)];
  return picture(
    `popcorn|room|${String(w)}|${String(h)}|${String(Math.round(p.x))}|${String(Math.round(p.full))}`,
    w,
    h,
    (c) => {
      const y = p.y + 0.74 * p.u - 1.94 * p.full;
      c.globalAlpha = 0.34;
      const r = Math.max(w, h) * 0.62;
      c.drawImage(rays(RICH_GOLD), p.x - r, y - r, 2 * r, 2 * r);
      c.globalAlpha = 1;
      glow(c, '#c2560c', p.x, y, p.full * 4.2, 0.6);
      c.save();
      c.translate(w / 2, p.floor - h * 0.01);
      c.scale(1, 0.15);
      // The floor: even light all over it, and the fire's.
      for (const [x, r, hex, a] of [
        [0, w * 0.6, '#a8500f', 0.5],
        [p.x - w / 2, p.full * 3.6, '#ff9a30', 0.7],
      ] as const) {
        const g = c.createRadialGradient(x, 0, 0, x, 0, r);
        g.addColorStop(0, clear(hex, a));
        g.addColorStop(0.45, clear(hex, a * 0.5));
        g.addColorStop(1, clear(hex, 0));
        c.fillStyle = g;
        c.fillRect(x - r, -r, 2 * r, 2 * r);
      }
      c.restore();
      // To nothing at every side.
      c.globalCompositeOperation = 'destination-in';
      for (const [x1, y1] of [
        [w, 0],
        [0, h],
      ] as const) {
        const g = c.createLinearGradient(0, 0, x1, y1);
        g.addColorStop(0, 'rgba(0, 0, 0, 0)');
        g.addColorStop(0.16, '#000');
        g.addColorStop(0.86, '#000');
        g.addColorStop(1, x1 === 0 ? 'rgba(0, 0, 0, 0.3)' : 'rgba(0, 0, 0, 0)');
        c.fillStyle = g;
        c.fillRect(0, 0, w, h);
      }
    },
  );
}

/** Warm light in the pot's middle, `y` and `r` in the pot's lengths: made at its size and laid on whole pixels, for without a graphics chip a stretched one costs ten times as much. */
function firelight(ctx: Ctx, hex: string, p: Place, y: number, r: number, a: number): void {
  const side = Math.round(2 * r * p.made);
  const made = picture(`popcorn|firelight|${hex}|${String(side)}`, side, side, (c) => {
    glow(c, hex, side / 2, side / 2, side / 2);
  });
  const now = p.u === p.made ? side : 2 * r * p.u;
  ctx.globalAlpha = unit(a);
  ctx.drawImage(made, Math.round(p.x - now / 2), Math.round(p.y + y * p.u - now / 2), now, now);
  ctx.globalAlpha = 1;
}

/** What keeps the pot warm: a glow on the floor and five flames no higher than a finger, the same to the end. */
function hearth(ctx: Ctx, p: Place, t: number, a = 1): void {
  for (let i = 0; i < 5; i++)
    flame(ctx, i, p.x + (i - 2) * 0.4 * p.u, p.y + 0.7 * p.u, p.u * (i % 2 === 0 ? 0.36 : 0.28) * a, t);
}

/** The pot with everybody in it, over its warm glow. */
function kitchen(
  ctx: Ctx,
  f: ShowFrame,
  p: Place,
  heat: number,
  lid: Lid,
  all: Pose | null,
  hop: (i: number) => number,
  swell = 0,
  inside?: () => void,
): void {
  const { t } = f;
  const shake =
    Math.sin(t / 27) * p.u * 0.012 * between(heat, 0.35, 1) + Math.sin(t / 19) * p.u * 0.02 * unit(swell * 8);
  firelight(ctx, '#ff7a1c', p, 0.42, 2.1, 0.5 + 0.06 * Math.sin(t / 330));
  hearth(ctx, p, t);
  ctx.save();
  ctx.translate(p.x + (swell > 0 ? shake : Math.round(shake)), p.floor);
  ctx.scale(1 + swell, 1 + swell * 0.6);
  ctx.translate(-p.x, -p.floor);
  drawLayer(ctx, 'back', p);
  firelight(ctx, '#ffb347', p, -0.95, 1.75, 0.42 + 0.14 * heat);
  bathe(ctx, p, t, heat, all, hop);
  inside?.();
  drawLayer(ctx, 'front', p);
  ctx.restore();
  steam(ctx, p, unit(lid.up * 2.2 + swell * 9) * (0.5 + 0.5 * heat), t, lid.up);
}

export const popcorn: DrawShow = (ctx, f) => {
  const { t, left, since } = f;
  const p = placed(f);
  ctx.drawImage(room(f, p), 0, 0);
  const past = f.past;

  if (past !== null) {
    ending(ctx, f, p, past);
    quietLabel(ctx, f, 0.85 * unit(past / 250));
    if (f.text === '') return;
    // The 1 is blown away; 0:00 comes down when the worst is over, or the time that counts on.
    const [face, rim] = facesOf(f);
    if (past < 170 && f.since === past) {
      const [one] = cells({ ...f, text: '1', was: '', since: Infinity }, p.alone);
      ctx.globalAlpha = 1 - past / 170;
      if (one)
        lay(
          ctx,
          struck(f, one, face, rim),
          { ...one, y: one.y + f.h * (labelled(f) ? 0.05 : -0.3) * (past / 170) ** 2 },
          1 + (labelled(f) ? 0 : 0.25) * (past / 170),
        );
      ctx.globalAlpha = 1;
    }
    const down = settle(between(past, 480, 860));
    if (down > 0) {
      ctx.save();
      ctx.globalAlpha = unit(down * 2);
      ctx.translate(0, (1 - down) * f.h * (labelled(f) ? 0.05 : -0.1));
      drawTime(
        ctx,
        past < END_MS ? { ...f, since: Infinity } : f,
        cells(past < END_MS ? { ...f, since: Infinity } : f, {
          ...p.time,
          y: p.time.y - (labelled(f) ? 0 : f.h * 0.02),
          h: p.time.h * 0.86,
        }),
      );
      ctx.restore();
    }
    return;
  }

  const second = left !== null && left <= 10_000 && f.text !== '' ? Math.ceil(left / 1000) : null;
  if (second !== null && left !== null) {
    const ms = Number.isFinite(since) ? second * 1000 - left : 900;
    const all = { ...f, text: String(second), was: second === 10 ? f.was : String(second + 1) };
    const own = cells(all, p.alone);
    const digit = own[own.length - 1];
    if (!digit) return;
    const hush = second === 1;
    // Those that go by behind the number, then the pot, then the number and what is before it.
    const trick = (n: number): void => {
      const age = n * 1000 - left;
      if (age >= 0) TRICKS[n]?.(ctx, f, p, Number.isFinite(since) ? age : Math.max(age, 3000), digit);
    };
    trick(5);
    const lid = lidOf(second, ms, second === 4 ? peek(p) : p.lift);
    const jump = (i: number): number => (hush ? 0 : 0.16 * leap((ms - i * 25) / 330));
    if (hush) {
      // All hold their breath: time to lay ready what the end needs.
      laidHeap(f, false);
      laidHeap(f, true);
      brimful(p.u);
    }
    const swell = hush ? 0.05 * smooth(unit(ms / 900)) : 0;
    kitchen(ctx, f, p, 0.95, lid, hush ? 'puff' : null, jump, swell, () => {
      if (second === 4) trick(4);
    });
    drawLid(ctx, p, lid);
    pop(ctx, mouth(p).x, mouth(p).y, p.u * 1.5, hush || second === 4 ? -1 : ms, second);
    const given =
      second === 7 && ms > 420
        ? 0.035 * p.alone.h * Math.exp((420 - ms) / 110) * Math.sin((ms - 420) / 38)
        : 0;
    drawTime(ctx, all, own, -given);
    outside(ctx, f, p, 1, hush);
    for (const n of [10, 9, 6, 2, 7]) trick(n);
    sleep(
      ctx,
      p.sleeper,
      p.floor,
      p.size,
      t,
      hush ? 1 + 1.6 * smooth(unit(ms / 900)) : 1,
      hush ? 0 : p.size * 0.05 * leap((ms - 60) / 240),
    );
    trick(8);
    trick(3);
    return;
  }

  const r = roundOf(f);
  const lid = restless(r, t, p.lift);
  const slapped = r.push - SLAP;
  const jump = (i: number): number => 0.3 * leap((slapped - i * 20) / 380);
  const all: Pose | null =
    r.push > 0 && r.push < SLAP ? 'look' : slapped >= 0 && slapped < 1100 ? 'laugh' : null;
  kitchen(ctx, f, p, r.heat, lid, all, jump);
  const own = cells(f, p.time);
  // The one that pops goes up out of the pot, over the top, and down onto the numbers.
  const stage = own[own.length - 1];
  const from = mouth(p);
  const out = r.about ? r.at + PUSH - POP : r.pops ? r.push - POP : -1;
  if (stage && out >= 0 && out < LANDS) popper(ctx, f, p, stage, out);
  drawLid(ctx, p, lid);
  if (r.pops) pop(ctx, from.x, from.y, p.u * 1.3, r.push - POP, 5);
  if (slapped >= 0 && slapped < 420) {
    const s = p.u * 0.7 * leap(slapped / 420);
    for (const side of [-1, 1])
      ctx.drawImage(sparkle(), p.x + side * 1.65 * p.u - s / 2, p.y - 2.2 * p.u - s / 2, s, s);
  }
  // Those on the numbers stand before them, but come and go behind them.
  const [first] = own;
  const moves = p.come < 1;
  if (stage && out >= LANDS && (moves || gone(f, out) > 0)) popper(ctx, f, p, stage, out);
  if (first && (moves || leaving(f) > 0)) bather(ctx, f, p, r.heat, first);
  drawTime(ctx, f, own);
  outside(ctx, f, p, r.heat, false);
  if (stage && out >= LANDS && !moves && gone(f, out) <= 0) popper(ctx, f, p, stage, out);
  if (first && !moves && leaving(f) <= 0) bather(ctx, f, p, r.heat, first);
  sleep(ctx, p.sleeper, p.floor, p.size, t, 1, p.size * 0.12 * leap((slapped - 40) / 300));
};

/** Those on the numbers jump down before the last ten seconds: how far, 0 to 1. */
const leaving = (f: ShowFrame): number => (f.left === null || f.left > 10_800 ? 0 : (10_800 - f.left) / 700);

/** When the one that popped lands on the numbers, and how far it has jumped down again. */
const LANDS = 900;
const gone = (f: ShowFrame, ms: number): number =>
  ms < LANDS ? 0 : Math.max(0, (ms - LANDS - 5600) / 600, leaving(f));

/** Where one can stand on the numbers; with the hours it is the floor under them (`spot` in the row), and the time stays clear. */
function perch(p: Place, cell: Cell, spot: number): { x: number; y: number } {
  const top = topOf(cell);
  const q = p.long ? 1 - p.come : p.come;
  return { x: mix(p.row(spot), top.x, q), y: mix(p.floor, top.y, q) - p.size * 0.8 * leap(q) };
}

/** One that popped before its time: over it goes, onto the numbers, sees what it has become, is glad, and hops off. */
function popper(ctx: Ctx, f: ShowFrame, p: Place, cell: Cell, ms: number): void {
  const top = perch(p, cell, 4.4);
  const from = mouth(p);
  if (ms < LANDS) {
    const q = ms / LANDS;
    fly(
      ctx,
      'oh',
      mix(from.x, top.x, q),
      // Never up into the label.
      Math.max(mix(from.y, top.y - p.size * 0.45, q) - f.h * 0.16 * leap(q), roof(f) + p.size * 0.4),
      p.size,
      { turn: -2 * Math.PI * settle(q), squash: -0.12 * (1 - q) },
    );
    return;
  }
  const stays = ms - LANDS;
  if (stays > 6200) return;
  const off = gone(f, ms);
  const pose: Pose = stays < 2300 ? 'oh' : stays < 3300 ? 'stare' : 'wave';
  // The digit under it changes each second: it is up in the air for a moment each time.
  const hop = Number.isFinite(f.since) ? p.size * 0.12 * leap(f.since / 260) : 0;
  if (p.long) shade(ctx, top.x, p.floor, p.size * 0.7, 1 - off);
  const change = Math.min(...[0, 2300, 3300].map((at) => (stays >= at ? stays - at : Infinity)));
  stand(
    ctx,
    pose,
    top.x - Math.max(0, off) * p.size * 0.5,
    top.y - hop + (off > 0 ? ((p.long ? 0 : off * 2.2) - leap(off)) * p.size * 0.5 : 0),
    p.size,
    {
      squash: thud(change, 0.2),
      a: 1 - between(off, 0.75, 1),
      flip: pose === 'stare',
    },
  );
}

/** One talks and the other listens, and then the other way about; later they play at flying more and more. */
function chat(turn: number, i: number, heat: number): Pose {
  const talks = (turn + i) % 2 === 0;
  if (heat > 0.55 && chance(turn, 70 + i) < heat) return talks ? 'wings' : 'ready';
  if (talks) return 'talk';
  return turn % 3 === 0 ? 'laugh' : 'smile';
}

/** Two who chat on the floor under the numbers. */
function outside(ctx: Ctx, f: ShowFrame, p: Place, heat: number, hush: boolean): void {
  const { t } = f;
  const turn = Math.floor(t / 2600);
  const hop = (i: number): number =>
    heat >= 1 && !hush ? p.size * 0.17 * leap((f.since - 30 - i * 18) / 300) : 0;
  for (const i of [0, 1]) {
    const pose = hush ? 'puff' : heat >= 1 ? 'dance' : chat(turn, i, heat);
    const x = p.row(i);
    shade(ctx, x, p.floor, p.size * 0.7);
    stand(ctx, pose, x, p.floor - hop(i), p.size, {
      flip: i === 1,
      squash:
        thud(t - turn * 2600, 0.1) +
        (pose === 'talk' || pose === 'laugh' ? 0.025 * Math.sin(t / 60) : 0.01 * Math.sin(t / 400)),
    });
  }
}

/** One lies in the sun on top of the numbers, until it puts its goggles on and bounces with the others. */
function bather(ctx: Ctx, f: ShowFrame, p: Place, heat: number, first: Cell): void {
  if (first.ch.trim() === '') return;
  const top = perch(p, first, 2.7);
  const shaken =
    Number.isFinite(f.since) && first.changed && !p.long ? p.size * 0.2 * leap(f.since / 300) : 0;
  const pose: Pose = heat <= 0.5 ? 'sun' : Math.floor(f.t / 2600) % 2 === 0 ? 'ready' : 'wings';
  const off = leaving(f);
  const bounce = pose === 'sun' ? 0 : 0.07 * Math.abs(Math.sin(f.t / 210));
  // It lies higher on a 1, whose flag it would hide.
  const lies = p.long ? 0.17 : first.ch === '1' ? 0.05 : 0.22;
  const lower = (pose === 'sun' ? lies : -bounce) + (off > 0 ? (off * 2.2 - leap(off)) * 0.5 : 0);
  if (p.long) shade(ctx, top.x, p.floor, p.size * 0.8);
  stand(ctx, pose, top.x - off * p.size * 0.4, top.y - shaken + lower * p.size, p.size, {
    squash: 0.014 * Math.sin(f.t / 700),
    a: 1 - between(off, 0.75, 1),
  });
}
