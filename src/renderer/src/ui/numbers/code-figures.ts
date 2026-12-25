/*
 * What a place for a code reads of what is typed or pasted there, a letter at a time (alpha.31; ui/numbers/CodeBoxes.tsx):
 * the letter as its box shows it, or nothing for a space, a dash or a line's end.
 */
export type Reads = (letter: string) => string;

/** The nought of our figures, and of the Gujarati and Devanagari ones: a phone's keyboard may type any of them. */
const NOUGHTS = [0x30, 0x0ae6, 0x0966];
export const asFigure: Reads = (letter) => {
  const code = letter.charCodeAt(0);
  const nought = NOUGHTS.find((from) => code >= from && code <= from + 9);
  return nought === undefined ? '' : String(code - nought);
};
/** An access token's: capitals, and O, I and L as the figures they are read as (shared/access/access-protocol.ts). */
export const asTokenLetter: Reads = (letter) => {
  const large = letter.toUpperCase();
  if (large === 'O') return '0';
  return large === 'I' || large === 'L' ? '1' : /^[0-9A-Z]$/u.test(large) ? large : '';
};

export const readTyped = (typed: string, reads: Reads): string => typed.split('').map(reads).join('');

/** What is typed or pasted is looked at this far: an email with a code in it is shorter. */
export const MOST_TYPED = 1000;
/** Where, in what was typed, the letter at this place in the boxes stands; its end where there is none. */
export function placeOf(typed: string, at: number, reads: Reads): number {
  let seen = 0;
  for (let i = 0; i < typed.length; i++) if (reads(typed.charAt(i)) !== '' && seen++ === at) return i;
  return typed.length;
}

/**
 * What a place for `boxes` groups of `size` letters keeps of what was put into it, where `had` letters stood before.
 * A code in groups that stands whole among other words is taken out of them, if there is but one ("Token: ABCD-EFGH-…",
 * or its whole email). Else the letters end with the last box; only a longer paste into a place for groups stays as it is:
 * its first letters would be some other code, and whole it is refused for what it is. The next key clears it.
 */
export function keptOf(typed: string, boxes: number, size: number, reads: Reads, had: number): string {
  const near = typed.slice(0, MOST_TYPED);
  if (size > 1) {
    const group = `[0-9A-Za-z]{${String(size)}}`;
    const dash = '[-\\u2010-\\u2015\\u2212]?';
    const code = `(?<![0-9A-Za-z]${dash})${group}(?:${dash}${group}){${String(boxes - 1)}}(?!${dash}[0-9A-Za-z])`;
    const [only, other] = [...new Set(near.match(new RegExp(code, 'gu')))];
    if (only !== undefined && other === undefined) return only;
    const letters = readTyped(near, reads).length;
    if (letters > Math.max(boxes * size, had + 1)) return near;
    if (Math.min(letters, had) > boxes * size) return '';
  }
  return near.slice(0, placeOf(near, boxes * size, reads));
}

/** The tick that says yes, from its middle, and its line. */
export const TICK = [
  [-17, 1],
  [-5, 13],
  [18, -12],
] as const;
export const TICK_WIDE = 6.5;
/** The tick's line round a point. */
export const tickPath = (x = 0, y = 0): string =>
  `M${TICK.map(([dx, dy]) => `${String(x + dx)} ${String(y + dy)}`).join('L')}`;
