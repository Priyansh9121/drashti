import type { TimerShow } from '../../../../shared/timer-look';
import { reportAnimation } from '../../ui/render-errors';
import { artHere, layNext, loadArt } from './art';
import type { ShowFrame } from './frame';
import { type Cell, cells, fontOf, metalFill, metalFor, newBenches, put } from './kit';
import { drawnNow } from './let-go';
import { SHOWS, TIMES } from './shows';
import { fontHere, showFont } from './show-font';
import { drawsWithoutChip } from '../chipless';
import { drawnBy, drawnWithin, isLater } from './store';

/** The canvas as new: cleared, and nothing left set by what drew on it before. */
function wipe(ctx: CanvasRenderingContext2D): void {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.filter = 'none';
  ctx.shadowBlur = 0;
  ctx.shadowColor = 'transparent';
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
}

/** A canvas with a side under this (a panel that opens) has no room for a show: parts of its pictures would have none. */
const LEAST = 16;

/** Where a show's time stands; one that cannot say so any more has it in the middle. */
function timeOf(ctx: CanvasRenderingContext2D, f: ShowFrame, show: TimerShow): Cell[] {
  try {
    return TIMES[show]?.(f, ctx) ?? cells(f);
  } catch {
    return cells(f);
  }
}
/**
 * The time alone, in plain metal: the digits of the first font of its list that is here, where they stand in the show
 * (on a canvas with no room for one, in the middle).
 */
function plain(ctx: CanvasRenderingContext2D, f: ShowFrame, show: TimerShow): void {
  for (const cell of Math.min(f.w, f.h) < LEAST ? cells(f) : timeOf(ctx, f, show)) {
    ctx.font = fontOf(f, cell.h);
    ctx.fillStyle = metalFill(ctx, metalFor(f), cell.y, cell.h);
    put(ctx, cell.ch, cell);
  }
}

/** The time alone on a canvas, whatever was on it before: while its font or its pictures are not here. */
export function drawTime(ctx: CanvasRenderingContext2D, show: TimerShow, frame: ShowFrame): void {
  wipe(ctx);
  plain(ctx, frame, show);
}

/** How many saves deep a drawing that failed can have been, at the most: more than any show goes. */
const DEEPEST = 32;

/** The shows that failed on this page. */
const failed = new Set<TimerShow>();

/**
 * One moment of an animated timer on a canvas, whatever was on it before (alpha.31): a screen's, or a small picture.
 * False: it stopped half-way, its time being over (store.ts drawnWithin).
 */
export function drawShow(ctx: CanvasRenderingContext2D, show: TimerShow, wanted: ShowFrame): boolean {
  // Only ever in a font that is here: it keeps pictures of its digits (show-font.ts).
  const frame = { ...wanted, font: fontHere(wanted.font) ?? wanted.font };
  wipe(ctx);
  if (Math.min(frame.w, frame.h) < LEAST) {
    plain(ctx, frame, show);
    return true;
  }
  if (!artHere(show)) {
    // The time is there at once; the show with its pictures.
    void loadArt(show);
    plain(ctx, frame, show);
    return true;
  }
  ctx.save();
  try {
    drawnNow(show);
    drawnBy(show, () => {
      SHOWS[show](ctx, frame);
    });
  } catch (error) {
    // A drawing that fails is the time without its picture: thrown on, it would take the whole screen to black. It is
    // said in the log, or nobody would know that it is broken: once, for it fails in every frame. What it left open (its
    // saves, a clip) goes with the rest.
    const later = isLater(error);
    if (!later && !failed.has(show)) {
      failed.add(show);
      reportAnimation(show, error);
    }
    // One too many does nothing. Not CanvasRenderingContext2D.reset, which Safari has only since 17.
    for (let i = 0; i < DEEPEST; i++) ctx.restore();
    newBenches();
    wipe(ctx);
    if (!later) plain(ctx, frame, show);
    return !later;
  }
  ctx.restore();
  return true;
}

/** How long pictures are made at a time while nobody waits for them: a press is never held up for long. */
const TURN_MS = 15;
/** Makes a few of the pictures a frame is drawn from, on a sheet that nobody sees; whether nothing is left to make. */
export function madeAhead(on: CanvasRenderingContext2D, show: TimerShow, frame: ShowFrame): boolean {
  const { canvas } = on;
  // Without a graphics chip only its pictures are wanted: drawing the frame itself would hold the page for nothing.
  const [w, h] = drawsWithoutChip() ? [1, 1] : [frame.w, frame.h];
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  // One large picture in a turn: every window waits while the chip gets them.
  if (!drawsWithoutChip() && layNext(on, show)) return false;
  return drawnWithin(TURN_MS, () => drawShow(on, show, frame));
}

let aside: CanvasRenderingContext2D | null = null;
/**
 * Makes a few of the pictures a timer that is up is drawn from; whether nothing is left to make. On its own canvas, which
 * is to be drawn on anew after that; without a graphics chip only the pictures are wanted, and its canvas stays as it is.
 */
export const madeHere = (ctx: CanvasRenderingContext2D, show: TimerShow, frame: ShowFrame): boolean => {
  if (Math.min(frame.w, frame.h) < LEAST || !artHere(show)) return false;
  if (drawsWithoutChip() && !aside) {
    aside = document.createElement('canvas').getContext('2d');
    if (aside) aside.canvas.width = aside.canvas.height = 1;
  }
  const on = drawsWithoutChip() && aside ? aside : ctx;
  return drawnWithin(TURN_MS, () => drawShow(on, show, frame));
};

/** The show that has just been drawn comes in over the time alone, `p` of its way: the numbers never fade. */
export function comeIn(ctx: CanvasRenderingContext2D, show: TimerShow, frame: ShowFrame, p: number): void {
  ctx.save();
  ctx.globalCompositeOperation = 'destination-in';
  ctx.globalAlpha = p;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, frame.w, frame.h);
  ctx.globalCompositeOperation = 'destination-over';
  ctx.globalAlpha = Math.min(1, 2 - 2 * p);
  plain(ctx, frame, show);
  ctx.restore();
}

/** All a show is drawn from: its font, then its pictures. */
export const showReady = async (show: TimerShow, font: string): Promise<void> => {
  await showFont(font);
  await loadArt(show);
};

/** Canvas pixels at the most: a 4K screen gets a full HD picture, which nobody tells from 4K across a hall. */
const MOST = 1920 * 1080;
/**
 * And where a page is slow, or draws without a graphics chip: a frame costs half as much there (measured without one:
 * 2.1 times less on average over the shows). What is no larger anyway, a corner's or a small screen's, stays as it is.
 */
const MOST_SMALL = 1280 * 720;
/**
 * The canvas of a show `width` x `height` large in the picture, seen `seen` screen pixels wide: as sharp, no sharper, or
 * `small`. The page draws it over the same place whatever its size.
 */
export function canvasSize(
  seen: number,
  width: number,
  height: number,
  small: boolean,
): { w: number; h: number } {
  const scale = Math.min(seen / width, Math.sqrt((small ? MOST_SMALL : MOST) / (width * height)));
  return { w: Math.max(2, Math.round(width * scale)), h: Math.max(2, Math.round(height * scale)) };
}

/** Nobody can see this page: its window is behind others, minimized or not up. */
export const hidden = (): boolean =>
  document.visibilityState === 'hidden' || document.documentElement.dataset['windowVisible'] === 'no';
