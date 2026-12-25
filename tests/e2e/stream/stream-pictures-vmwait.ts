/*
 * stream-pictures:348 on CI's virtual Mac (O22, the lead's ruling of 17 Dec 2026, class 2, on the owner's list). There
 * the stream's page can take past the encoder's 15 s to show the show (GA29i's own STREAM-PICTURES-VM-CAP lines: 15.6
 * and 18.9 s just to open it and begin its warm-up; QM: 4% free memory, load 23 on 3 cores), and capture.ts then gives
 * the encoder the page as it is (armShowWait: waitedOut), its own black until the slide comes: the designed limit on a
 * starting stream's wait, as alpha.28 had (with no restart at the warm-up's end at all). Every red so far is exactly
 * that: black frames, then the slide, then the dissolve right, never a black or part frame after the slide (QM
 * 49871413732: 14 and 15 black frames). Product item: ALPHA30-DEFERRED (sc-warm-2, O22): the slide's picture when the
 * wait ends, never the page's black.
 *
 * So only there, and only when Drashti's log says the encoder took the page as it was, the frames before the first one
 * at the slide's light are not judged; from that frame on every one is, as everywhere else.
 */

/**
 * capture.ts's line when the encoder's wait for the show ran out (armShowWait; from its coming, or from the page's
 * warm-up's end). Video out's own line ("after video out’s port came") is not it; video out is never on in :348.
 */
export const WAIT_RAN_OUT =
  /the show was not on screen \d+ s after (?:the encoder came|the page’s warm-up was over): it takes the page as it is/u;

/** The first line of Drashti's log saying the encoder's wait ran out, or null. */
export function waitRanOutLine(lines: readonly string[]): string | null {
  return lines.find((line) => WAIT_RAN_OUT.test(line)) ?? null;
}

/** A frame the encoder got: when (ms) and its light (0 black .. 1 white). */
export interface Light {
  t: number;
  mean: number;
}

/**
 * The frames in the order they came, split at the first one at the slide's light (`floor` or more): those before it
 * not judged, where `excuse`; every frame judged otherwise, and where no frame ever shows the slide.
 */
export function beforeTheSlide<T extends Light>(
  frames: readonly T[],
  floor: number,
  excuse: boolean,
): { excused: T[]; judged: T[] } {
  const inOrder = [...frames].sort((a, b) => a.t - b.t);
  const first = inOrder.findIndex((f) => f.mean >= floor);
  if (!excuse || first < 0) return { excused: [], judged: inOrder };
  return { excused: inOrder.slice(0, first), judged: inOrder.slice(first) };
}
