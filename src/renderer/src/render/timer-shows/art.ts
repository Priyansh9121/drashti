import type { TimerShow } from '../../../../shared/messages-and-timers/timer-look';

/*
 * The pictures some animated timers are drawn from (alpha.31): our own, rendered in Blender, as WebP files beside the
 * shows. A show is drawn once all of its own are decoded (paint.ts writes the time alone until then), so in a frame they
 * are always there; and those of the shows not drawn for longest are let go, for each is as large as a screen or two:
 * never those of one that is up, though it may stand still for an hour (holdArt).
 */

interface Art {
  files: readonly string[];
  /** Those that only the chip draws from: let go once it has them. */
  readonly chips: readonly number[];
  made: readonly ImageBitmap[] | null;
  coming: Promise<void> | null;
  /** Told as the pictures come: every place where the show is up. */
  readonly up: Set<() => void>;
  readonly also: Also | undefined;
  /** How often they were let go; and made ready again under the show, which is so for AGAIN_MS after each time. */
  gone: number;
  anew: number;
  renews: boolean;
}
/** What else a show is drawn with and that takes time to make ready: given its pictures once they are here, in the order of their names; let go with them. */
interface Also {
  ready: (pictures: readonly ImageBitmap[]) => Promise<void>;
  letGo: () => void;
  /** The chip was taken away from it: its driver began anew, or the process that draws for Drashti did. */
  lost?: () => boolean;
}
/** Every show that has pictures, the last one used last. */
const arts = new Map<TimerShow, Art>();
/** As many shows keep theirs: the one that is up, and the one made ready for the next (ShowsAhead.tsx). */
const KEPT = 2;
/** How long after files that did not come (a phone out of reach, a broken file) they are asked for again. */
const AGAIN_MS = 5000;
/** So often on a page a show gets the chip again that was taken from it: more, and it may be the show that the chip fails at. */
const MOST_ANEW = 3;
/** What stands for a picture that is not there: nobody ever sees it. */
const NOTHING = { width: 1, height: 1 } as ImageBitmap;

/**
 * The pictures of a show by name, from the addresses of its files (`import body from './pictures/lion/body.webp'`).
 * `drawn`: the page itself draws these alone, its still and the like; the others are only given to the chip.
 */
export function art<K extends string>(
  show: TimerShow,
  files: Readonly<Record<K, string>>,
  also?: Also,
  drawn?: readonly NoInfer<K>[],
): Readonly<Record<K, ImageBitmap>> {
  const names = Object.keys(files) as K[];
  const own: Art = {
    files: names.map((name) => files[name]),
    chips: drawn ? names.flatMap((name, i) => (drawn.includes(name) ? [] : [i])) : [],
    made: null,
    coming: null,
    up: new Set(),
    also,
    gone: 0,
    anew: 0,
    renews: false,
  };
  arts.set(show, own);
  const pictures = {} as Record<K, ImageBitmap>;
  names.forEach((name, i) =>
    Object.defineProperty(pictures, name, { enumerable: true, get: () => own.made?.[i] ?? NOTHING }),
  );
  return pictures;
}

/** Marks a show's pictures as the last used. */
function used(show: TimerShow): Art | null {
  const own = arts.get(show);
  if (!own) return null;
  arts.delete(show);
  arts.set(show, own);
  return own;
}

/** Whether a show can be drawn: its pictures are here, or it has none. */
export function artHere(show: TimerShow): boolean {
  const own = used(show);
  if (own?.made && own.also?.lost?.()) renew(own);
  return own?.made !== null;
}
/** Its chip was taken away, and what that had is gone with it: all is asked for again, and its still stands until then. */
function renew(own: Art): void {
  if (own.renews || own.anew >= MOST_ANEW) return;
  own.renews = true;
  own.anew++;
  own.coming = load(own);
  // eslint-disable-next-line no-restricted-syntax -- when the chip is asked for again: it decides no frame
  setTimeout(() => {
    own.renews = false;
  }, AGAIN_MS);
}

/**
 * From its bytes a picture is decoded beside the page's own work; from an `<img>` in it, and an old computer's Next waited
 * a third of a second behind the hare. Only one so small that it is written in the script itself comes from an `<img>`:
 * a page may not ask for those bytes.
 */
async function decoded(file: string): Promise<ImageBitmap> {
  if (!file.startsWith('data:')) return createImageBitmap(await (await fetch(file)).blob());
  const image = new Image();
  image.src = file;
  await image.decode();
  return createImageBitmap(image);
}

/** As large as this (pixels), a picture takes the graphics chip some milliseconds to get. */
const LARGE = 1_000_000;
const laid = new WeakSet<ImageBitmap>();
/** Lays on a sheet nobody sees the next large picture of a show that the chip has not had; whether there was one. */
export function layNext(on: CanvasRenderingContext2D, show: TimerShow): boolean {
  const next = arts.get(show)?.made?.find((one) => one.width * one.height >= LARGE && !laid.has(one));
  if (!next) return false;
  laid.add(next);
  on.setTransform(1, 0, 0, 1, 0, 0);
  on.drawImage(next, 0, 0, on.canvas.width, on.canvas.height);
  // Asked for as a picture, the sheet is drawn now, and not with the next one.
  void createImageBitmap(on.canvas).then(
    (made) => {
      made.close();
    },
    () => undefined,
  );
  return true;
}

/** Closes those the page itself draws: the chip's went as it had them. */
const closeDrawn = ({ chips }: Art, made: readonly ImageBitmap[] | null): void =>
  made?.forEach((picture, i) => {
    if (!chips.includes(i)) picture.close();
  });
function close(own: Art): void {
  if (own.made !== null) own.also?.letGo();
  closeDrawn(own, own.made);
  own.gone++;
  own.made = own.coming = null;
}
/** Lets go of the pictures over the number kept, those not used for longest first; none of a show that is up. */
function letGoOldest(): void {
  const here = Array.from(arts.values()).filter((own) => own.made !== null);
  let over = here.length - KEPT;
  for (const own of here) {
    if (over <= 0) return;
    if (own.up.size > 0) continue;
    close(own);
    over--;
  }
}
/** Lets go of the pictures of every show but those that stay (let-go.ts). */
export function letGoArt(stays: (show: TimerShow) => boolean): void {
  for (const [show, own] of arts) if (own.made !== null && own.up.size === 0 && !stays(show)) close(own);
}

async function load(own: Art): Promise<void> {
  const { gone } = own;
  const files = await Promise.allSettled(own.files.map(decoded));
  const made = files.flatMap((file) => (file.status === 'fulfilled' ? [file.value] : []));
  if (made.length === files.length) {
    await own.also?.ready(made);
    // The chip has them now: 20 to 40 MB for each show on every page, and once more on the chip as they were laid ahead.
    for (const i of own.chips) made[i]?.close();
    // Let go while they were made ready again: these are not wanted any more.
    closeDrawn(own, gone === own.gone ? own.made : made);
    if (gone !== own.gone) return;
    own.made = made;
    letGoOldest();
    for (const tell of own.up) tell();
    return;
  }
  for (const picture of made) picture.close();
  // eslint-disable-next-line no-restricted-syntax -- when files are asked for again: it decides no frame
  setTimeout(() => {
    if (gone !== own.gone) return;
    own.coming = null;
    if (own.up.size > 0) own.coming = load(own);
  }, AGAIN_MS);
}

/** A show's pictures, here to be drawn with; or known not to come, and asked for again no sooner than AGAIN_MS later. */
export function loadArt(show: TimerShow): Promise<void> {
  const own = used(show);
  if (!own) return Promise.resolve();
  return (own.coming ??= load(own));
}

/**
 * A show goes up: its pictures are asked for, until they come, and are not let go before what comes back is called.
 * `come`: they are here only now, and what was drawn had none.
 */
export function holdArt(show: TimerShow, come: () => void): () => void {
  const own = arts.get(show);
  if (!own) return () => undefined;
  own.up.add(come);
  void loadArt(show);
  return () => {
    own.up.delete(come);
  };
}
