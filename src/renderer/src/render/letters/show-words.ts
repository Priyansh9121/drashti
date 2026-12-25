import type { TimerShow } from '../../../../shared/messages-and-timers/timer-look';

/*
 * The words over an animated timer (alpha.31): its label, and its message at zero. One rule for both: words have a
 * room, and are as large as they fit there, whatever their length and the picture's shape. A label has the room of two
 * lines of its full size, for every show has its numbers under that (timer-shows/moment.ts). A message stands between
 * the label and what a show has to show at zero (the mandir's shikhars: mandir.ts), and has 0.36 of the height there
 * under the longest label. Worked out here from the letters, for the first picture; then measured on the page, for a
 * font with wider ones (AudienceTimer.tsx).
 */

/**
 * Shares of the picture's height: where a label begins, how large it is, how high its lines may be together, and that
 * for one in a glass of its own, whose edge has room above the show's.
 */
export const LABEL = { top: 0.06, size: 0.075, line: 1.2, high: 0.18, inGlass: 0.165 } as const;
/** A message: how large it is, where its room begins without a label, and where it ends. */
export const MESSAGE = { top: 0.045, size: 0.13, line: 1.15, foot: 0.62 } as const;
/** The dark glass that a show has its time in (universes.ts), from top to foot, and the thin light on its edge. */
export const SHOW_GLASS = {
  dark: ['rgba(14, 20, 34, 0.94)', 'rgba(5, 7, 14, 0.94)'],
  rim: ['#dfeaff', '#5d6f92', '#4a4038', '#d9a35e'],
} as const;
/** Between a label and a message, and the shares of the width they may have. */
const [UNDER, LABEL_WIDE, MESSAGE_WIDE] = [0.01, 0.92, 0.84];

/** How wide a letter is in its size: the widest of Drashti's own fonts, bold. */
const LETTERS: readonly (readonly [RegExp, number])[] = [
  [/\p{Mn}/u, 0],
  [/\p{Mc}/u, 0.3],
  [/[ijl.,:;!'’|]/u, 0.31],
  [/[ftr()-]/u, 0.45],
  [/[mwMW]/u, 1],
  [/\p{Lu}/u, 0.68],
  [/[\p{Script=Gujarati}\p{Script=Devanagari}]/u, 0.77],
];
const wideness = (word: string): number =>
  Array.from(word).reduce((sum, ch) => sum + (LETTERS.find(([such]) => such.test(ch))?.[1] ?? 0.61), 0);
const SPACE = 0.26;

/** How many lines words take where a line is so many of their size wide: whole words, and a longer one goes on. */
function linesOf(words: readonly number[], room: number): number {
  let lines = 1;
  let used = 0;
  for (const word of words) {
    if (used > 0 && used + SPACE + word > room) {
      lines++;
      used = 0;
    } else if (used > 0) used += SPACE;
    for (used += word; used > room; used -= room) lines++;
  }
  return lines;
}

interface Room {
  most: number;
  wide: number;
  high: number;
  line: number;
}
/** The largest size, `most` at the most, at which words fit into a room, and how high their lines are together. */
function fitIn(text: string, { most, wide, high, line }: Room): { size: number; high: number } {
  const words = text.split(/\s+/u).filter(Boolean).map(wideness);
  // No word goes on to the next line that has room on one at half the size or more: a web address does.
  const whole = wide / Math.max(...words, 1);
  let size = Math.round(whole >= most / 2 ? Math.min(most, whole) : most);
  const height = () => linesOf(words, wide / size) * size * line;
  while (size > 1 && height() > high) size--;
  return { size, high: height() };
}

/** Where the room of a message lies, in pixels: from under a label that ends at `foot` (null: none) to its foot. */
export function messageRoom(
  foot: number | null,
  show: TimerShow,
  height: number,
): { top: number; high: number } {
  const top = foot === null ? height * MESSAGE.top : foot + height * UNDER;
  // Neither a label nor the mandir there for its words to lie on: it has the whole picture, on some six lines.
  const alone = foot === null && show !== 'mandir';
  return { top, high: alone ? height * 0.96 : height * MESSAGE.foot - top };
}

/** The sizes of a label and a message over an animation, in pixels, and where the message's room begins. */
export function showWords(
  label: string,
  message: string,
  show: TimerShow,
  { width, height }: { width: number; height: number },
): { label: number; message: number; top: number } {
  const over = fitIn(label, {
    most: height * LABEL.size,
    wide: width * LABEL_WIDE,
    high: height * LABEL.high,
    line: LABEL.line,
  });
  const { top, high } = messageRoom(label === '' ? null : height * LABEL.top + over.high, show, height);
  const scale = Math.min(1, Math.sqrt((52 * width) / height / Math.max(1, message.length)));
  const { size } = fitIn(message, {
    most: height * MESSAGE.size * scale,
    wide: width * MESSAGE_WIDE,
    high,
    line: MESSAGE.line,
  });
  return { label: over.size, message: size, top };
}
