import type { Box, ShowFrame } from '../frame';
import {
  type Cell,
  cells,
  clear,
  fontOf,
  lastSecond,
  type Metal,
  metalFill,
  metalFor,
  METALS,
  mix,
  put,
  remembered,
  settle,
  smooth,
  tone,
  underLabel,
  unit,
} from '../kit';

/*
 * The numbers of the lotus and of the mandir (alpha.31): each character cut from thick metal, lit from the upper left,
 * with the dark of the night close around it, so it is read before anything light. Made once for its size and colour.
 */

const made = remembered<HTMLCanvasElement>(24);
/** Room round a character for its thickness and the dark about it, as a share of its height. */
const ROOM = 0.5;

function carved(f: ShowFrame, ch: string, h: number, metal: Metal): HTMLCanvasElement {
  // A picture made before the look's font has come is not the one kept.
  const key = [ch, h, metal[1], f.font, document.fonts.check(fontOf(f, 20))].join('|');
  return made(key, () => carve(f, ch, h, metal));
}
function carve(f: ShowFrame, ch: string, h: number, metal: Metal): HTMLCanvasElement {
  const room = Math.ceil(h * ROOM);
  const at = { x: room, y: room, w: Math.ceil(h * 0.7), h };
  const sheet = (): [HTMLCanvasElement, CanvasRenderingContext2D | null] => {
    const c = document.createElement('canvas');
    c.width = at.w + 2 * room;
    c.height = h + 2 * room;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.font = fontOf(f, h);
      ctx.lineJoin = 'round';
    }
    return [c, ctx];
  };
  const [face, on] = sheet();
  const [whole, ctx] = sheet();
  if (on && ctx) {
    // The face: metal, its upper left edge catching the light, its lower right turned away.
    on.fillStyle = metalFill(on, metal, at.y + h * 0.08, h * 0.84);
    put(on, ch, at);
    on.globalCompositeOperation = 'source-atop';
    const edge = h * 0.013;
    const line = (color: string, by: number): void => {
      on.strokeStyle = color;
      on.lineWidth = edge * 2;
      const size = h * 1.12;
      on.strokeText(ch, at.x + at.w / 2 + by, at.y + h / 2 + size * 0.357 + by);
    };
    line(tone(metal[4], -0.1), -edge * 0.7);
    line(tone(metal[0], 0.35), edge * 0.7);
    // The dark about it, then its thickness, away from the light.
    ctx.shadowColor = 'rgba(18, 7, 3, 0.95)';
    ctx.fillStyle = '#120703';
    for (const soft of [0.32, 0.22, 0.1]) {
      ctx.shadowBlur = h * soft;
      put(ctx, ch, at);
    }
    ctx.shadowColor = 'transparent';
    const deep = Math.max(2, Math.round(h * 0.045));
    for (let i = deep; i > 0; i--) {
      ctx.fillStyle = tone(metal[4], -0.62 + 0.5 * (1 - i / deep));
      put(ctx, ch, { ...at, x: at.x + i * 0.55, y: at.y + i });
    }
    ctx.drawImage(face, 0, 0);
  }
  return whole;
}

const quiet = remembered<HTMLCanvasElement>(4);
/** At zero, the dark that a message in the middle is read on: soft, nothing at its edge; `a` 0 to 1. */
export function drawQuiet(ctx: CanvasRenderingContext2D, f: ShowFrame, ink: string, a: number): void {
  if (a <= 0) return;
  const pic = quiet(ink, () => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const on = c.getContext('2d');
    if (!on) return c;
    const g = on.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (let i = 0; i <= 8; i++) g.addColorStop(i / 8, clear(ink, 1 - smooth(i / 8)));
    on.fillStyle = g;
    on.fillRect(0, 0, 128, 128);
    return c;
  });
  ctx.save();
  ctx.globalAlpha = a;
  ctx.drawImage(pic, 0, f.h * 0.24, f.w, f.h * 0.52);
  ctx.restore();
}

/** How a character comes and how it goes: `come` 0 to 1 as it arrives. */
export type Change = (come: number) => { dy: number; alpha: number; scale: number };

/** A character comes over this long, and the one before it is gone in this: soon, or both lie over each other, ms. */
const COME = 300;
const GO = 110;

/** Room for the time, and how its characters come and go. */
interface Turn {
  box: Box;
  arrive: Change;
  leave: Change;
  gap?: number;
  /** How large its pictures are laid, where they were made smaller. */
  size?: number;
}
/**
 * The time in `box`, each character a picture (`of` its height) about the middle of its place; one that changes goes as
 * `leave` says while the new one comes as `arrive` says. A time that has one digit fewer or more than before (10 to 9,
 * 10:00 to 9:59) stands in new places: it changes as a whole.
 */
export function drawTurning(
  ctx: CanvasRenderingContext2D,
  f: ShowFrame,
  { box, arrive, leave, gap = 0.02, size = 1 }: Turn,
  of: (ch: string, h: number) => HTMLCanvasElement,
): void {
  const turning = f.since < 450;
  const whole = turning && f.was !== '' && Array.from(f.was).length !== Array.from(f.text).length;
  const one = (cell: Cell, ch: string, how: { dy: number; alpha: number; scale: number }): void => {
    const h = Math.max(8, Math.round(cell.h));
    if (ch.trim() === '' || how.alpha <= 0) return;
    const pic = of(ch, h);
    ctx.save();
    ctx.globalAlpha *= unit(how.alpha);
    ctx.translate(cell.x + cell.w / 2, cell.y + cell.h / 2 + how.dy * h);
    ctx.scale(how.scale * size, how.scale * size);
    ctx.drawImage(pic, -pic.width / 2, -pic.height / 2);
    ctx.restore();
  };
  if (whole)
    for (const cell of cells({ ...f, text: f.was }, box, gap)) one(cell, cell.ch, leave(unit(f.since / GO)));
  for (const cell of cells(f, box, gap)) {
    if (turning && (whole || cell.changed)) {
      if (!whole) one(cell, cell.was, leave(unit(f.since / GO)));
      one(cell, cell.ch, arrive(unit(f.since / COME)));
    } else one(cell, cell.ch, { dy: 0, alpha: 1, scale: 1 });
  }
}
/** The same, in carved metal. */
export function drawCarved(
  ctx: CanvasRenderingContext2D,
  f: ShowFrame,
  box: Box,
  metal: Metal,
  arrive: Change,
  leave: Change,
  gap = 0.02,
): void {
  drawTurning(ctx, f, { box, arrive, leave, gap }, (ch, h) => carved(f, ch, h, metal));
}

/** When the time comes again after zero, ms: as the last number is gone. */
const BACK = 600;
/** A time to lay down: which, where, how strong, and how far it is on its way out after zero (0 to 1). */
type LayTime = (f: ShowFrame, box: Box, strength: number, out: number) => void;
/**
 * The time in its box; in a countdown's last ten seconds its number alone in the other, `alone`, which goes in the first
 * `away` ms after zero; and then, where one stays, the time again: 0:00, or what it counts on to.
 */
export function layAsItGoes(f: ShowFrame, time: Box, alone: Box, away: number, lay: LayTime): void {
  const n = lastSecond(f);
  const past = f.past ?? 0;
  if (n === 10) {
    // From the whole time to the ten alone.
    const gone = smooth(unit(f.since / GO));
    if (gone < 1) lay({ ...f, text: f.was, since: Infinity }, time, 1 - gone, 0);
    lay({ ...f, text: '10', since: Infinity }, alone, smooth(unit((f.since - 30) / 95)), 0);
  } else if (n !== null) lay({ ...f, text: String(n), was: String(n + 1) }, alone, 1, 0);
  else if (f.past === null) lay(f, time, 1, 0);
  else if (past < away)
    lay({ ...f, text: '1', since: Infinity }, alone, 1 - smooth(past / away), past / away);
  else lay(f, time, smooth(unit((past - BACK) / 450)), 0);
}

/**
 * The digits that are still to come, made before their second (`make`: one, so high): the ten of the time as `boxOf` lays
 * it, with one character fewer too, and near the end the next of the numbers that stand alone.
 */
export function digitsSoon(
  f: ShowFrame,
  boxOf: (f: ShowFrame) => Box,
  alone: Box,
  make: (ch: string, h: number) => unknown,
  gap = 0.02,
): void {
  if (f.left === null || f.past !== null || f.text === '') return;
  const next = Math.ceil(f.left / 1000) - 1;
  const all = (text: string, box: Box, chars = text): void => {
    const [cell] = cells({ ...f, text }, box, gap);
    if (cell) for (const ch of chars) make(ch, Math.max(8, Math.round(cell.h)));
  };
  if (next < 13 && next > 0) all(String(Math.min(10, next)), alone);
  if (next < 10) return;
  for (const text of f.text.length > 4 ? [f.text, f.text.slice(1)] : [f.text])
    all(text, boxOf({ ...f, text }), '0123456789');
}

/**
 * The time carved in gold over a picture (alpha.32): the whole time in its place, a number of the last ten alone in
 * another, on ground that goes quiet once 0:00 stays. `from` and `to`: how large it comes and goes.
 */
export function drawTime(
  ctx: CanvasRenderingContext2D,
  f: ShowFrame,
  time: Box,
  alone: Box,
  { hush, quiet, from, to }: { hush: string; quiet: number; from: number; to: number },
): void {
  const metal = metalFor(f, METALS.gold);
  const arrive = (come: number) => ({
    dy: 0,
    alpha: smooth(unit(come * 3.2 - 0.3)),
    scale: mix(from, 1, settle(come)),
  });
  const leave = (p: number) => ({ dy: 0, alpha: 1 - smooth(p), scale: mix(1, to, p) });
  if (f.past !== null && f.text !== '') drawQuiet(ctx, f, hush, quiet * smooth(unit((f.past - 480) / 600)));
  const { y, h } = underLabel(ctx, f, { y: alone.y + alone.h / 2, h: alone.h }, 0.04, 1.05);
  layAsItGoes(f, time, { ...alone, y: y - h / 2, h }, f.message ? 240 : 420, (one, box, strength) => {
    ctx.globalAlpha = strength;
    drawCarved(ctx, one, box, metal, arrive, leave, 0);
    ctx.globalAlpha = 1;
  });
}
