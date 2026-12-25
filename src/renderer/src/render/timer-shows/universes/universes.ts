import { drawsWithoutChip } from '../../lower-third/chipless';
import { SHOW_GLASS } from '../../letters/show-words';
import { art } from '../art';
import { type Box, CORNER_NUMBERS, type ShowFrame } from '../frame';
import {
  between,
  type Cell,
  cells,
  fontOf,
  LABEL_FOOT,
  labelled,
  lastSecond,
  type Metal,
  metalFill,
  metalFor,
  mix,
  picture,
  put,
  quiet,
  settle,
  smooth,
  unit,
} from '../kit';
import stills from '../rendered-pictures/universes/stills.webp';
import {
  drawUniverses,
  type Glass,
  holdUniverses,
  letGoUniverses,
  type Place,
  type View,
  type World,
} from './universes-gl';
import { forever, journey, STILL } from './universes-journey';

/*
 * Journey through universes (alpha.31): the hall is flung from one world into the next, each time against a skin of
 * light that gives and lets go, while the time stands still and large in a glass in the middle. Up through the clouds and
 * away from the Earth, then on, about a world a minute; in the last ten seconds a world with every second; and at zero
 * through the last to rest, over the edge of the Earth as the sun comes up.
 */

/** Whether this show holds the worlds now: not where there is no graphics chip to draw them. */
let holds = false;
/** One still of every world, for a computer that cannot draw them. */
const ART = art(
  'universes',
  { stills },
  {
    ready: async () => {
      if (drawsWithoutChip()) return;
      holds = true;
      await holdUniverses();
    },
    letGo: () => {
      if (holds) letGoUniverses();
      holds = false;
    },
  },
);
/** Where each still lies: two across, four down. */
const STILLS: readonly World[] = ['clouds', 'earth', 'tunnel', 'land', 'giant', 'folded', 'drop', 'rest'];

/** Pale metal: it takes no side between gold worlds and blue ones. */
const PALE: Metal = ['#ffffff', '#fcf9f3', '#ffffff', '#e6e7ec', '#bcc2ce'];
/** The thread of the time left when the operator has chosen no colour, in light. */
const THREAD = [1.3, 0.84, 0.4] as const;

/** The glass and the time in it, in pixels: a lens with round ends, its middle's height, how tall the digits are. */
interface Lens {
  y: number;
  digits: number;
  round: number;
  half: number;
}
/** A panel in a corner, over a slide. */
const inCorner = (f: ShowFrame): boolean => Math.abs(f.numbers.h / f.h - CORNER_NUMBERS) < 1e-6;
/** How wide a text is, as a share of its digits' height: as kit's cells have it. */
const across = (text: string): number =>
  Array.from(text).reduce((sum, ch) => sum + (/\d/u.test(ch) ? 0.62 : 0.3), 0);
/** The lens round a text: its corners stay clear of the rim, and the lens of a label above. */
function lensOf(f: ShowFrame, text: string, digits: number, round: number): Lens {
  const n = f.numbers;
  const y = n.y + n.h / 2;
  const most = labelled(f) ? y - f.h * LABEL_FOOT : Infinity;
  // From the middle of a round end to the text's end, so that a digit's corner is well within the rim.
  const room = Math.sqrt((round * 0.86) ** 2 - 0.16);
  const half = Math.max(0, across(text) / 2 - room);
  const size = Math.min(digits, most / round, n.w / 2 / (half + round));
  return { y, digits: size, round: round * size, half: half * size };
}
/** Smaller than it could be, so that much is seen of the worlds; not in a corner, where the panel is small itself. */
const timeLens = (f: ShowFrame, text: string): Lens =>
  lensOf(f, text, f.numbers.h * (inCorner(f) ? 0.78 : 0.62), 0.82);
const aloneLens = (f: ShowFrame, text: string): Lens =>
  lensOf(f, text, Math.min(f.numbers.h * 0.98, f.h * 0.46), 0.76);
const blend = (a: Lens, b: Lens, p: number): Lens => ({
  y: mix(a.y, b.y, p),
  digits: mix(a.digits, b.digits, p),
  round: mix(a.round, b.round, p),
  half: mix(a.half, b.half, p),
});

/** Where the lens is at this moment: it draws together as a digit goes, and once more round the last ten seconds. */
function lensNow(f: ShowFrame): Lens {
  if (f.past !== null) return aloneLens(f, '1');
  const alone = lastSecond(f);
  if (alone !== null && f.left !== null) {
    const small = aloneLens(f, String(alone));
    const p = smooth(between(10_000 - f.left, 0, 520));
    return p < 1 ? blend(timeLens(f, '0:11'), small, p) : small;
  }
  const now = timeLens(f, f.text);
  const p = smooth(unit(f.since / 420));
  return p < 1 && f.was !== '' && f.was.length !== f.text.length ? blend(timeLens(f, f.was), now, p) : now;
}
const boxOf = (f: ShowFrame, lens: Lens): Box => ({
  ...f.numbers,
  y: lens.y - lens.digits / 2,
  h: lens.digits,
});
/** Where the time stands: within the lens; at rest, one that stays is above the Earth, against the sky. */
export function universesTime(f: ShowFrame): Cell[] {
  if (f.past === null) return cells(f, boxOf(f, timeLens(f, f.text)));
  const tall = Math.min(f.numbers.h * 0.62, f.h * 0.34);
  const middle = Math.max(f.h * 0.37, labelled(f) ? f.h * LABEL_FOOT + tall * 0.55 : 0);
  return cells(f, { ...f.numbers, y: middle - tall / 2, h: tall });
}

/** "#rrggbb" as light. */
const lightOf = (hex: string): [number, number, number] => {
  const part = (at: number) => 0.06 + 1.25 * (parseInt(hex.slice(at, at + 2), 16) / 255) ** 2.2;
  return [part(1), part(3), part(5)];
};

/** In a corner the picture has no hard edge: it comes to nothing on every side. */
const soft = (w: number, h: number): HTMLCanvasElement =>
  picture(`universes soft ${String(w)} ${String(h)}`, w / 2, h / 2, (c, cw, ch) => {
    const edge = ch * 0.17;
    // Laid on in many thin coats, each a little further in.
    c.fillStyle = 'rgba(0, 0, 0, 0.12)';
    for (let i = 0; i <= 36; i++) {
      const in_ = (edge * i) / 36;
      c.beginPath();
      c.roundRect(in_, in_, cw - 2 * in_, ch - 2 * in_, edge * 2);
      c.fill();
    }
    c.fillStyle = '#000';
    c.fill();
  });

/** A soft dark, thickest in its middle. */
const shade = (): HTMLCanvasElement =>
  picture('universes shade', 256, 256, (c, w) => {
    const dark = c.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    for (let i = 0; i <= 8; i++)
      dark.addColorStop(i / 8, `rgba(3, 6, 18, ${(0.66 * (1 - smooth(i / 8))).toFixed(3)})`);
    c.fillStyle = dark;
    c.fillRect(0, 0, w, w);
  });

/**
 * The digits: one that changes is gone as the next rises into its place, and that is white from its first frame: at no
 * moment is the time grey or half seen.
 */
function digits(
  ctx: CanvasRenderingContext2D,
  f: ShowFrame,
  all: readonly Cell[],
  metal: Metal,
  there = 1,
): void {
  ctx.globalAlpha = there;
  for (const cell of all) {
    if (cell.ch === '') continue;
    const y = cell.y + (cell.changed ? cell.h * 0.06 * (1 - settle(f.since / 400)) : 0);
    ctx.font = fontOf(f, cell.h);
    ctx.fillStyle = 'rgba(0, 2, 10, 0.55)';
    put(ctx, cell.ch, { ...cell, y: y + cell.h * 0.018 });
    ctx.fillStyle = metalFill(ctx, metal, y + cell.h * 0.08, cell.h * 0.84);
    put(ctx, cell.ch, { ...cell, y });
  }
  ctx.globalAlpha = 1;
}

/** Where the journey is at this moment; a timer that does not move at all stands on one still. */
function viewOf(f: ShowFrame): View {
  const aspect = f.w / f.h;
  if (f.past !== null) return journey(-f.past, 60_000, aspect);
  if (f.t === 0 && !Number.isFinite(f.since)) return STILL;
  if (f.left === null) return forever(f.counted ?? f.t, aspect);
  return journey(f.left, Math.round(f.left / Math.max(f.share, 1e-9) / 1000) * 1000, aspect);
}

/** One world as a still that slowly comes nearer, over the whole picture. */
function still(ctx: CanvasRenderingContext2D, f: ShowFrame, { world, at }: Place, a: number): void {
  const n = STILLS.indexOf(world);
  const [w, h] = [ART.stills.width / 2, ART.stills.height / 4];
  // As much of it as fills the picture, whatever its shape.
  const size = Math.max(f.w / w, f.h / h) * (1.02 + 0.1 * at);
  const [across, tall] = [f.w / size, f.h / size];
  ctx.globalAlpha = a;
  ctx.drawImage(
    ART.stills,
    (n % 2) * w + (w - across) / 2,
    Math.floor(n / 2) * h + (h - tall) / 2,
    across,
    tall,
    0,
    0,
    f.w,
    f.h,
  );
  ctx.globalAlpha = 1;
}
/** The journey in stills, each melting into the next, and the glass over them. */
function inStills(ctx: CanvasRenderingContext2D, f: ShowFrame, view: View, lens: Lens, here: number): void {
  still(ctx, f, view.from, 1);
  const { to, through } = view;
  if (to && through) still(ctx, f, to, smooth(unit(through.open / 1.4)));
  if (here <= 0) return;
  const [half, tall] = [lens.half + lens.round, lens.round];
  const [top, foot] = [lens.y - tall, lens.y + tall];
  const dark = ctx.createLinearGradient(0, top, 0, foot);
  SHOW_GLASS.dark.forEach((ink, i) => {
    dark.addColorStop(i, ink);
  });
  const rim = ctx.createLinearGradient(0, top, 0, foot);
  SHOW_GLASS.rim.forEach((ink, i) => {
    rim.addColorStop(i / 3, ink);
  });
  ctx.globalAlpha = here;
  ctx.beginPath();
  ctx.roundRect(f.w / 2 - half, top, 2 * half, 2 * tall, tall);
  ctx.fillStyle = dark;
  ctx.fill();
  ctx.lineWidth = Math.max(1, tall * 0.016);
  ctx.strokeStyle = rim;
  ctx.stroke();
  ctx.globalAlpha = 1;
}

export function universes(ctx: CanvasRenderingContext2D, f: ShowFrame): void {
  const { w, h } = f;
  const past = f.past ?? 0;
  const lens = lensNow(f);
  const metal = metalFor(f, PALE);
  const own = f.warn ?? f.color;
  const here = f.past === null ? 1 : 1 - smooth(unit(past / 520));
  const glass: Glass | null =
    here > 0
      ? {
          halfWide: lens.half / h,
          round: lens.round / h,
          up: 0.5 - lens.y / h,
          share: f.left === null ? 1 : f.share,
          here,
          ink: own === null ? THREAD : lightOf(own),
        }
      : null;
  const view = viewOf(f);
  const drawn = drawsWithoutChip() ? null : drawUniverses(w, h, { ...view, glass });
  if (drawn) ctx.drawImage(drawn, 0, 0, w, h, 0, 0, w, h);
  else inStills(ctx, f, view, lens, here);
  if (inCorner(f)) {
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(soft(w, h), 0, 0, w, h);
    ctx.globalCompositeOperation = 'source-over';
  }
  if (f.message && f.past !== null) quiet(ctx, f, 0.8 * smooth(unit(past / 900)));

  const alone = lastSecond(f);
  if (alone !== null && f.left !== null) {
    const [now, before] = [String(alone), alone === 10 ? '' : String(alone + 1)];
    const since = alone * 1000 - f.left;
    const all = cells({ ...f, text: now, was: before, since }, boxOf(f, lens));
    digits(ctx, { ...f, since }, all, metal);
  } else if (f.past === null) digits(ctx, f, universesTime(f), metal);
  else {
    // The last one goes with its glass; a time that stays comes once all is still.
    if (past < 300) {
      const last = cells({ ...f, text: '1', was: '1', since: Infinity }, boxOf(f, lens));
      digits(ctx, f, last, metal, 1 - past / 300);
    }
    const comes = between(past, 900, 1500);
    if (f.text !== '' && comes > 0) {
      const all = universesTime(f);
      // The glow of the sunrise comes near its last digit: behind the time the sky is a little darker.
      const [first, last] = [all[0], all.at(-1)];
      if (first && last) {
        const wide = last.x + last.w - first.x;
        ctx.globalAlpha = comes;
        ctx.drawImage(shade(), first.x - wide * 0.3, first.y - first.h * 0.45, wide * 1.6, first.h * 1.9);
      }
      digits(ctx, { ...f, since: Infinity }, all, metal, comes);
    }
  }
}
