import { readPersisted, writePersisted } from '../../ui/panels/persist';

/*
 * The window's larger movements at half their time (alpha.32, the owner: "shorten the bold movements for older and non
 * faster laptops"): the same movements, over sooner. On an Intel Mac, while the computer is held back (both are Main's
 * word: <html data-brisk>, main/system/strain.ts), and on any computer whose own movements were seen to stutter.
 *
 * What is seen here is only how a movement went that was played anyway, and one alone says nothing, for a capable
 * computer may be busy for a moment. The look itself never changes by it.
 *
 * A computer that shows a movement as a few pictures far apart is not given large ones at all (alpha.33; the owner's iMac
 * of 2019 drew Pro turning into Simple in eight jumps): see plain31.
 */

/** What part of its time a movement takes then. */
const PART = 0.5;
/** A frame longer than this (ms) is late: two were lost, at 60 a second. */
const LATE_MS = 40;
/** A movement stuttered when more than this part of its time went by in late frames. */
const STUTTERS = 0.3;
/** So many of the last SEEN movements stuttered: this computer does not keep up. It stays so until Drashti starts again. */
const OFTEN = 3;
const SEEN = 4;

let last: boolean[] = [];
let felt = false;

/** A movement was played: how long each of its frames took. Its first is its press's own and is left out. */
export function movementSeen31(frames: readonly number[]): void {
  picturesSeen31(frames);
  const own = frames.slice(1);
  const whole = own.reduce((sum, ms) => sum + ms, 0);
  // Ended at once, by a press or something going live: nothing to judge.
  if (whole < 100) return;
  const late = own.reduce((sum, ms) => sum + (ms > LATE_MS ? ms : 0), 0);
  last = [...last, late / whole > STUTTERS].slice(-SEEN);
  if (last.filter(Boolean).length >= OFTEN) felt = true;
}

/** The page, where there is one: a test's may have no root. */
interface Root {
  documentElement?: { dataset?: DOMStringMap };
}
/** This computer is a slow one, or held back. */
export const brisk31 = (): boolean =>
  felt || (globalThis as { document?: Root }).document?.documentElement?.dataset?.['brisk'] === 'true';

/** How long a movement of `ms` takes on this computer now. */
export const paced31 = (ms: number): number => (brisk31() ? ms * PART : ms);

/**
 * Half of a movement's pictures stood this long (ms) or longer: some 22 a second, and what is seen is jumps. The middle one
 * is asked, so that one long wait, which any computer has, says nothing.
 */
const APART_MS = 45;
/**
 * So many in jumps, more than half of the last JUDGED and over at least LONGER_MS, are the computer itself and no busy
 * moment of a quick one.
 */
const JUMPS = 3;
const JUDGED = 8;
const LONGER_MS = 10_000;
/** So many even ones, and none in jumps, are a computer that draws them well. */
const WELL = 5;
/** Seen in so many starts, it is known before the first movement of the next. */
const KNOWN = 2;
/** And tried again after so long: a newer Drashti, or macOS, may draw it, or it was wrongly said. */
const AGAIN_MS = 7 * 86_400_000;
interface Kept {
  starts: number;
  at: number;
}
const KEPT = 'movements-apart';
const isKept = (v: unknown): v is Kept | null =>
  v === null ||
  (typeof v === 'object' &&
    'starts' in v &&
    typeof v.starts === 'number' &&
    'at' in v &&
    typeof v.at === 'number');
const kept = (): Kept | null => readPersisted<Kept | null>(KEPT, null, isKept);

let plain: boolean | null = null;
let judged: { at: number; jumped: boolean }[] = [];
/**
 * This computer was seen to draw its movements as a few pictures far apart: until Drashti starts again it has no large one
 * (showpiece.ts), what is asked for simply stands there, as on a computer without a graphics chip. The small answers stay.
 */
export function plain31(): boolean {
  if (plain === null) {
    const known = kept();
    const ago = Date.now() - (known?.at ?? 0);
    plain = known !== null && known.starts >= KNOWN && ago >= 0 && ago < AGAIN_MS;
    if (plain) say();
  }
  return plain;
}
/** The lights behind a colour rest too (appearance/LookMotion.tsx). */
const say = (): void => {
  const root = (globalThis as { document?: Root }).document?.documentElement;
  if (root?.dataset) root.dataset['plain'] = 'true';
};

/** How long each picture of a movement stood, its first left out (its press's own). */
export function picturesSeen31(frames: readonly number[]): void {
  const own = frames.slice(1).sort((a, b) => a - b);
  if (plain31() || own.length < 3 || own.reduce((sum, ms) => sum + ms, 0) < 100) return;
  const at = performance.now();
  const jumped = (own[(own.length - 1) >> 1] ?? 0) >= APART_MS;
  judged = [...judged, { at, jumped }].slice(-JUDGED);
  const jumps = judged.filter((one) => one.jumped);
  if (jumps.length === 0 && judged.length >= WELL && kept()) writePersisted(KEPT, null);
  if (!jumped || jumps.length < JUMPS || jumps.length * 2 <= judged.length) return;
  if (at - (jumps[0]?.at ?? at) < LONGER_MS) return;
  plain = true;
  say();
  writePersisted(KEPT, { starts: (kept()?.starts ?? 0) + 1, at: Date.now() });
}
/** Looks on while `move` plays. */
export function watchPictures31(move: Pick<Animation, 'playState'>): void {
  const frames: number[] = [];
  let before = performance.now();
  const look = (at: number): void => {
    frames.push(at - before);
    before = at;
    if (move.playState === 'running') requestAnimationFrame(look);
    else picturesSeen31(frames);
  };
  if (!plain31()) requestAnimationFrame(look);
}

/** Tests: as at a new start. */
export function forgetMovements31(): void {
  last = [];
  felt = false;
  plain = null;
  judged = [];
}
