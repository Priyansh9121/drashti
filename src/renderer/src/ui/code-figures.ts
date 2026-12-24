/*
 * What a place for a code reads of what is typed or pasted there, a letter at a time (alpha.31; ui/CodeBoxes.tsx):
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
/** An access token's: capitals, and O, I and L as the figures they are read as (shared/access-protocol.ts). */
export const asTokenLetter: Reads = (letter) => {
  const large = letter.toUpperCase();
  if (large === 'O') return '0';
  return large === 'I' || large === 'L' ? '1' : /^[0-9A-Z]$/u.test(large) ? large : '';
};

export const readTyped = (typed: string, reads: Reads): string => typed.split('').map(reads).join('');
/** Where, in what was typed, the letter at this place in the boxes stands; its end where there is none. */
export function placeOf(typed: string, at: number, reads: Reads): number {
  let seen = 0;
  for (let i = 0; i < typed.length; i++) if (reads(typed.charAt(i)) !== '' && seen++ === at) return i;
  return typed.length;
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
