/*
 * A hall screen's and the stream page's warm-up, a few scenes at a time (alpha.31). All of them at once, each as large
 * as the page, asked for many times the tile memory Chromium gives a page (512 MB or a little more): on a Mac's own
 * screen (2940 x 1664, measured) it wanted over 2000 tiles, drew about 600 and left the rest out ("tile memory limits
 * exceeded", over 100 times), for 8 to 9 seconds, sometimes until its cap.
 * So only as many are in at once as fit, by the page's own pixels; each group is drawn as before, part-way, a moment on
 * and at rest, then goes as the next comes in.
 */

/** Which group is in: part-way (`turned`), or as before, beside the group before it at rest. */
export interface WarmGroup {
  n: number;
  turned: boolean;
}

/** The most tile memory its drawing is to hold: half of the least Chromium gives a page. */
export const WARM_HELD_BYTES = 256 * 2 ** 20;
/**
 * And beside the show (the hall's and LIVE's lots): there it is on top of all that the show and the window hold. With 256
 * MB the graphics process came to 1.4 GB for ten seconds of every start, with this to 1.1 GB, and it was over no later.
 */
const WARM_BESIDE_BYTES = 96 * 2 ** 20;
/** What a scene holds, in pictures as large as the page: its background, and the parts of it drawn on their own. */
const PAGES_A_SCENE = 1.75;
const BYTES_A_PIXEL = 4;

/**
 * How many scenes are in at once on a page of so many of the screen's own pixels: a group is held twice for a moment,
 * its last drawing on the screen until the next one is whole. One at least, however large the page.
 */
export const warmGroupSize = (pixels: number): number => fitting(pixels, WARM_HELD_BYTES);
/** The same for a lot beside the show. */
export const warmLotSize = (pixels: number): number => fitting(pixels, WARM_BESIDE_BYTES);
function fitting(pixels: number, held: number): number {
  const scene = Math.max(1, pixels) * BYTES_A_PIXEL * PAGES_A_SCENE;
  return Math.max(1, Math.floor(held / (2 * scene)));
}

/**
 * The scenes in groups of `size` at most, each taken from all through the list: those beside one another there are of a
 * kind, and heavy ones would come together. One that draws several times the page (`large`) comes by itself.
 */
export function warmGroups<Of extends { large?: true }>(scenes: readonly Of[], size: number): Of[][] {
  const some = scenes.filter((scene) => !scene.large);
  const of = Math.ceil(some.length / size);
  return [
    ...Array.from({ length: of }, (_, n) => some.filter((__, i) => i % of === n)),
    ...scenes.filter((scene) => scene.large).map((scene) => [scene]),
  ];
}

/** The scenes in, those part-way (or at rest) first, and how many those are. */
export function inWarmGroup<Of>(
  groups: readonly Of[][],
  { n, turned }: WarmGroup,
): { list: Of[]; turned: number } {
  const group = groups[n] ?? [];
  if (turned) return { list: group, turned: group.length };
  const last = groups[n - 1] ?? [];
  return { list: [...last, ...group], turned: last.length };
}

/** The moments each group is drawn at: part-way, a moment on (drawn again in part), and at rest, its changes over. */
export type WarmMoment = 'part-way' | 'on' | 'rest';

/**
 * Draws the groups one after another, the first being in and part-way already. Each change is painted in a frame of its
 * own, and the page puts no new drawing in the place of one the GPU has not drawn, so none is passed over: part-way, a
 * moment on, then at rest beside the next one as before. `hasty`: a group is drawn part-way only, in one frame (its cap
 * has come, or it would come before the last group). Says whether all of that was drawn, or some groups once only, or that
 * it ended first.
 */
export async function drawWarmGroups({
  groups,
  put,
  moment,
  frame,
  warming,
  hasty,
}: {
  /** How many there are. */
  groups: number;
  put: (group: WarmGroup) => void;
  moment: (moment: WarmMoment) => void;
  /** The next frame, what was changed before it painted. */
  frame: () => Promise<void>;
  warming: () => boolean;
  /** Told how many of them have been drawn. */
  hasty: (drawn: number) => boolean;
}): Promise<'all' | 'once' | 'ended'> {
  let drew: 'all' | 'once' = 'all';
  for (let n = 0; n < groups; n += 1) {
    if (n > 0) {
      moment('part-way');
      put({ n, turned: true });
    }
    await frame();
    if (!warming()) return 'ended';
    const short = hasty(n + 1);
    if (short) drew = 'once';
    else {
      moment('on');
      await frame();
      if (!warming()) return 'ended';
      moment('rest');
    }
    if (n + 1 < groups) put({ n: n + 1, turned: false });
    // A scene that failed as it came in has ended it and let go of the clock, the show's from then: it is not touched.
    if (!warming()) return 'ended';
    if (!short) {
      await frame();
      if (!warming()) return 'ended';
    }
  }
  return drew;
}

/** The most of LIVE's that are in at once beside the show. */
export const WARM_GIVES_SCENES = 8;

/** Which lot is in beside the show: its changes begun or not yet, and the moment it is made at. */
export interface WarmLot {
  n: number;
  turned: boolean;
  at: number;
}

/** A frame that cost the graphics chip less than this, two frames of a screen, leaves room for a lot twice as large; */
const LOT_LIGHT_MS = 33;
/** more than this, and the next is half as large. */
const LOT_HEAVY_MS = 40;
/** What the chip is left to itself after a frame, by what that cost it; and at the most. */
const ROOM_TIMES = 2;
const ROOM_MOST_MS = 1000;

/** How many scenes the next lot has, by the dearest frame of the last (ms, measured on the chip). */
export function nextLotSize(size: number, dearestMs: number, most: number): number {
  if (dearestMs > LOT_HEAVY_MS) return Math.max(1, Math.floor(size / 2));
  return dearestMs <= LOT_LIGHT_MS ? Math.min(most, size * 2) : Math.min(most, size);
}

/** How long nothing is drawn after a frame that cost the chip so much (ms). */
export const roomAfter = (costMs: number): number =>
  costMs <= LOT_LIGHT_MS ? 0 : Math.min(ROOM_MOST_MS, costMs * ROOM_TIMES);

/**
 * The scenes most likely wanted first are drawn first: the change in use, the simple Fade (words over a picture)
 * and the lower third as it comes from the panel; then the rest, in their order.
 */
export function soonestFirst<Of extends { key: string }>(scenes: readonly Of[], inUse: string | null): Of[] {
  const soon = [
    ...(inUse ? [`${inUse}/`] : []),
    'dissolve/',
    'lower-third-panel/slide-left-steady',
    'lower-third-in/',
  ];
  const rank = ({ key }: Of) => {
    const at = soon.findIndex((begins) => key.startsWith(begins));
    return at < 0 ? soon.length : at;
  };
  return [...scenes].sort((a, b) => rank(a) - rank(b));
}

/** The next lot: the first scenes left, `size` at most; one that draws several times the page comes by itself. */
export function nextLot<Of extends { large?: true }>(left: readonly Of[], size: number): Of[] {
  const large = left.findIndex((scene) => scene.large);
  return left.slice(0, large < 0 ? size : Math.max(1, Math.min(size, large)));
}

/** How long a lot waits for its pictures. */
export const LATE_PICTURES_MS = 2000;

/** Whether these pictures were all decoded (or could not be) in that time. */
export function decodedInTime(images: Iterable<Pick<HTMLImageElement, 'decode'>>): Promise<boolean> {
  return new Promise((resolve) => {
    // eslint-disable-next-line no-restricted-syntax -- paces the unseen warm-up's drawing: no frame waits on it
    const limit = setTimeout(() => {
      resolve(false);
    }, LATE_PICTURES_MS);
    void Promise.all(Array.from(images, (img) => img.decode().catch(() => undefined))).then(() => {
      clearTimeout(limit);
      resolve(true);
    });
  });
}

/**
 * The scenes drawn beside the show, while a person may be at work and the hall looks on (alpha.31 for LIVE, alpha.33 for
 * the hall's screens): each lot in a turn of its own, drawn as before, part-way, a moment on and at rest, then out
 * again. Made at the clock's present moment, which is never touched: the show goes by it. A lot that is cut (`cuts`
 * counts them) goes out at once and is drawn again in a later turn. Says whether all were drawn.
 */
export async function drawWarmLots({
  more,
  turn,
  now,
  put,
  frame,
  warming,
  cuts,
  drew,
  rest,
}: {
  /** Whether any is left. */
  more: () => boolean;
  /** Resolves once nobody is at work and the show stands still. */
  turn: () => Promise<void>;
  now: () => number;
  put: (lot: WarmLot | null) => void;
  /** The next frame, what was changed before it painted, and room after it. */
  frame: () => Promise<void>;
  warming: () => boolean;
  cuts: () => number;
  /** The lot that was in has been drawn at every moment. */
  drew: () => void;
  /** How long after its moment every change is over. */
  rest: number;
}): Promise<boolean> {
  for (let n = 0; more();) {
    await turn();
    if (!warming()) return false;
    const before = cuts();
    const at = now();
    const moments = [
      () => {
        put({ n, turned: false, at });
      },
      () => {
        put({ n, turned: true, at });
      },
      () => undefined,
      () => {
        put({ n, turned: true, at: at - rest });
      },
    ];
    for (const moment of moments) {
      moment();
      // A scene that failed as it came in has ended it.
      if (!warming()) return false;
      await frame();
      if (!warming()) return false;
      if (cuts() !== before) break;
    }
    if (cuts() === before) {
      n += 1;
      drew();
    }
    put(null);
  }
  return true;
}
