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
/** What a scene holds, in pictures as large as the page: its background, and the parts of it drawn on their own. */
const PAGES_A_SCENE = 1.75;
const BYTES_A_PIXEL = 4;

/**
 * How many scenes are in at once on a page of so many of the screen's own pixels: a group is held twice for a moment,
 * its last drawing on the screen until the next one is whole. One at least, however large the page.
 */
export function warmGroupSize(pixels: number): number {
  const scene = Math.max(1, pixels) * BYTES_A_PIXEL * PAGES_A_SCENE;
  return Math.max(1, Math.floor(WARM_HELD_BYTES / (2 * scene)));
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

/** How many of LIVE's are in at once where a person may be at work in the window meanwhile. */
export const WARM_GIVES_SCENES = 3;
/** How soon it looks again whether they are. */
const LOOK_AGAIN_MS = 250;

/** Once nobody has pressed or typed in this window lately (Chromium's own word: some five seconds) and it is idle. */
export function handsOff(): Promise<void> {
  return new Promise((resolve) => {
    const look = () => {
      // eslint-disable-next-line no-restricted-syntax -- paces the unseen warm-up's drawing: no frame waits on it
      if (navigator.userActivation.isActive) setTimeout(look, LOOK_AGAIN_MS);
      // eslint-disable-next-line no-restricted-syntax -- the same
      else
        requestIdleCallback(() => {
          resolve();
        });
    };
    look();
  });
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
  between,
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
  /** Before each group but the first: takes the last one out and waits for its turn (LIVE's, under a person's hands). */
  between?: () => Promise<void>;
}): Promise<'all' | 'once' | 'ended'> {
  let drew: 'all' | 'once' = 'all';
  for (let n = 0; n < groups; n += 1) {
    if (n > 0) {
      await between?.();
      if (!warming()) return 'ended';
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
