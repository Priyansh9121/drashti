import type { TimerShow } from '../../../../shared/messages-and-timers/timer-look';
import { drawsWithoutChip } from '../lower-third/chipless';

/*
 * What the animated timers' drawings leave on a page (alpha.31): the stores of pictures they make once and keep, and
 * which shows have had each of them. What only shows that have gone had is let go (let-go.ts): together it is as much as
 * twenty full HD screens, on an old computer the memory its slides need.
 */

/** The show that is being drawn: what is taken from a store meanwhile is its own. */
let drawing: TimerShow | null = null;
export function drawnBy(show: TimerShow, draw: () => void): void {
  const before = drawing;
  drawing = show;
  try {
    draw();
    // All of its long pictures are whole and kept: their parts are of no more use.
    if (until < Infinity) for (const [name, { by }] of waiting) if (by === show) waiting.delete(name);
  } finally {
    drawing = before;
  }
}

/**
 * A drawing nobody sees yet (ShowsAhead.tsx) is made a while at a time: once its time is over it stops at the picture it
 * has just made, and drawn again it goes on from there. A long picture stops between its parts, which wait here.
 */
const LATER = Symbol('later');
let until = Infinity;
const waiting = new Map<string, { on: unknown; next: number; by: TimerShow | null }>();
// eslint-disable-next-line no-restricted-properties -- how long the drawing takes: a length of time, not the time
const pageNow = (): number => performance.now();
/** Whether only the pictures of a drawing are wanted: with a graphics chip it is to have drawn the frame itself too. */
export const forPictures = (): boolean => until < Infinity && drawsWithoutChip();
/** What a picture is drawn with: the browser is told of one that will be read each time a drawing may stop. */
export const inkOf = (picture: HTMLCanvasElement): CanvasRenderingContext2D | null =>
  picture.getContext('2d', forPictures() ? { willReadFrequently: true } : undefined);
/**
 * Here a drawing may stop, for what it has made is kept. Without a chip what was drawn `on` a canvas is only written
 * down until it is read: done now, it is in this turn's time.
 */
export function mayStop(on?: CanvasRenderingContext2D | null): void {
  if (on && forPictures()) on.getImageData(0, 0, 1, 1);
  // eslint-disable-next-line @typescript-eslint/only-throw-error -- no error: drawnWithin's caller knows it by isLater
  if (until < Infinity && pageNow() >= until) throw LATER;
}
/** What is made elsewhere (a program for the graphics chip) is not here yet: a drawing nobody sees comes again for it. */
export function waitFor(here: () => boolean): void {
  // eslint-disable-next-line @typescript-eslint/only-throw-error -- as above
  if (until < Infinity && !here()) throw LATER;
}
/** Whether a drawing stopped only because its time was over. */
export const isLater = (error: unknown): boolean => error === LATER;
/** Draws for about `ms`, or as long as one part takes; whether nothing was left to make. */
export function drawnWithin(ms: number, draw: () => boolean): boolean {
  until = pageNow() + ms;
  try {
    return draw();
  } finally {
    until = Infinity;
  }
}
/** What the timer drawn last wants for its coming moments. */
let coming: (() => void) | null = null;
/**
 * Within a drawing: `make` makes what a later moment of it is drawn from. It is done after the frame, a little each time
 * (makeComing), so that the frame that is to have it finds it made; without a graphics chip making.ts has done it.
 */
export function soon(make: () => void): void {
  const by = drawing;
  if (by === null || until < Infinity || drawsWithoutChip()) return;
  coming = () => {
    drawnBy(by, make);
  };
}
/** So long a frame works at that, ms. */
const COMING_MS = 3;
/** Makes a little of it, once the frame itself is drawn; whether nothing is left to make. */
export function makeComing(): boolean {
  const make = coming;
  coming = null;
  if (!make) return true;
  try {
    return drawnWithin(COMING_MS, () => {
      make();
      return true;
    });
  } catch (error) {
    // What is broken fails again in the frame that is to have it, and is told there (paint.ts).
    return !isLater(error);
  }
}
/**
 * What `start` begins and `part` does, one of so many after another; it may tell the canvas it has drawn on. `name` says
 * all it is made from.
 */
export function inParts<T>(
  name: string,
  start: () => T,
  many = 0,
  part: (on: T, i: number) => CanvasRenderingContext2D | null | undefined = () => undefined,
): T {
  let go = waiting.get(name) as { on: T; next: number; by: TimerShow | null } | undefined;
  if (!go) {
    go = { on: start(), next: 0, by: drawing };
    if (until < Infinity) waiting.set(name, go);
    mayStop();
  }
  while (go.next < many) mayStop(part(go.on, go.next++) ?? null);
  return go.on;
}

/** What these steps come to, one after another: as inParts, for what is worked out and not drawn. */
export function wholeOf<T>(name: string, steps: () => Generator<undefined, T>): T {
  const go = (waiting.get(name)?.on as Generator<undefined, T> | undefined) ?? steps();
  for (;;) {
    // One that ends, or fails, is not gone on with.
    waiting.delete(name);
    const step = go.next();
    if (step.done === true) return step.value;
    if (until < Infinity) waiting.set(name, { on: go, next: 0, by: drawing });
    mayStop();
  }
}

/** Every store there is, and what is to be done as something goes from it. */
const stores = new Map<Map<string, unknown>, (made: unknown) => void>();
const users = new WeakMap<object, Set<TimerShow>>();
/** The canvases of what the stores have had since they were last emptied so. */
let whole = new WeakSet<HTMLCanvasElement>();
/**
 * The graphics chip was taken away, by its driver or with the process that draws for Drashti: every canvas is empty from
 * then on, though it can be drawn on again. A time would have no digits until its timer goes: all is made anew.
 */
function emptied(this: HTMLCanvasElement): void {
  // Each of them says so, and what was made meanwhile is whole.
  if (!whole.has(this)) return;
  whole = new WeakSet();
  waiting.clear();
  for (const [store, gone] of stores)
    for (const [key, made] of store) {
      store.delete(key);
      gone(made);
    }
}

/** `made`, which `store` keeps, as one of the show's that is being drawn; `gone`: told of what is let go from it. */
export function ours<T>(store: Map<string, T>, made: T, gone: (made: unknown) => void = () => undefined): T {
  if (drawing === null || typeof made !== 'object' || made === null) return made;
  if (!stores.has(store)) stores.set(store, gone);
  const by = users.get(made);
  if (by) by.add(drawing);
  else {
    users.set(made, new Set([drawing]));
    for (const canvas of canvasesIn(made)) {
      whole.add(canvas);
      // A test's stand-in may hear nothing.
      (canvas as Partial<HTMLCanvasElement>).addEventListener?.('contextlost', emptied);
    }
  }
  return made;
}

/** The canvases in what a store keeps: one picture, or several in lists and parts. */
const canvasesIn = (made: unknown, deep = 3): HTMLCanvasElement[] => {
  if (typeof made !== 'object' || made === null || ArrayBuffer.isView(made)) return [];
  // A canvas, or what draws on one.
  const canvas: unknown = 'canvas' in made ? made.canvas : made;
  if (typeof canvas === 'object' && canvas !== null && 'getContext' in canvas)
    return [canvas as HTMLCanvasElement];
  return deep === 0 ? [] : Object.values(made).flatMap((one) => canvasesIn(one, deep - 1));
};
/** Their pixels. */
export const pixelsIn = (made: unknown, deep = 3): number =>
  canvasesIn(made, deep).reduce((sum, { width, height }) => sum + width * height, 0);

/**
 * Lets go of what no show that `stays` has had, up to `most` canvas pixels of it; whether there may be more. Its canvases
 * give their memory back at once: a page at rest may not be cleared up for hours, and had 170 MB of them (alpha.31).
 */
export function letGoDrawings(stays: (show: TimerShow) => boolean, most: number): boolean {
  const went: HTMLCanvasElement[] = [];
  let pixels = 0;
  waiting.clear();
  for (const [store, gone] of stores)
    for (const [key, made] of store) {
      const by = typeof made === 'object' && made !== null ? users.get(made) : undefined;
      if (!by || pixels >= most) continue;
      for (const show of by) if (!stays(show)) by.delete(show);
      if (by.size > 0) continue;
      store.delete(key);
      gone(made);
      pixels += pixelsIn(made);
      went.push(...canvasesIn(made));
    }
  if (went.length > 0) {
    // One that something still here is made with stays whole.
    const kept = new Set(
      Array.from(stores.keys()).flatMap((store) => canvasesIn(Array.from(store.values()), 4)),
    );
    for (const canvas of went) if (!kept.has(canvas)) canvas.width = canvas.height = 0;
  }
  return pixels >= most;
}
