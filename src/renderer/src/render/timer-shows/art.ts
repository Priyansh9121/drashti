import type { TimerShow } from '../../../../shared/timer-look';

/*
 * The pictures some animated timers are drawn from (alpha.31): our own, rendered in Blender, as WebP files beside the
 * shows. A show is drawn once all of its own are decoded (paint.ts writes the time alone until then), so in a frame they
 * are always there; and those of the shows not drawn for longest are let go, for each is as large as a screen or two.
 */

interface Art {
  files: readonly string[];
  made: readonly ImageBitmap[] | null;
  coming: Promise<void> | null;
}
/** Every show that has pictures, the last one used last. */
const arts = new Map<TimerShow, Art>();
/** As many shows keep theirs: the one that is up, and those made ready for the next (ShowsAhead.tsx). */
const KEPT = 4;
/** What stands for a picture that is not there: nobody ever sees it. */
const NOTHING = { width: 1, height: 1 } as ImageBitmap;

/** The pictures of a show by name, from the addresses of its files (`import body from './pictures/lion/body.webp'`). */
export function art<K extends string>(
  show: TimerShow,
  files: Readonly<Record<K, string>>,
): Readonly<Record<K, ImageBitmap>> {
  const names = Object.keys(files) as K[];
  const own: Art = { files: names.map((name) => files[name]), made: null, coming: null };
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
export const artHere = (show: TimerShow): boolean => used(show)?.made !== null;

async function decoded(file: string): Promise<ImageBitmap> {
  const image = new Image();
  image.src = file;
  await image.decode();
  return createImageBitmap(image);
}

/** Lets go of the pictures over the number kept, those not used for longest first. */
function letGo(): void {
  const here = Array.from(arts.values()).filter((own) => own.made !== null);
  for (const own of here.slice(0, -KEPT)) {
    for (const picture of own.made ?? []) picture.close();
    own.made = own.coming = null;
  }
}

/** A show's pictures, here to be drawn with; or known not to come, and asked for again the next time. */
export function loadArt(show: TimerShow): Promise<void> {
  const own = used(show);
  if (!own) return Promise.resolve();
  own.coming ??= Promise.all(own.files.map(decoded)).then(
    (made) => {
      own.made = made;
      letGo();
    },
    () => {
      own.coming = null;
    },
  );
  return own.coming;
}
