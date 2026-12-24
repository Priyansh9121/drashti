/** A time of day, as the time field's drums have it: 0 to 23, and 0 to 59. */
export interface TimeOfDay {
  h: number;
  m: number;
}

export type TimePart = 'hour' | 'minute' | 'half';

const two = (n: number) => String(n).padStart(2, '0');
const round = (n: number, all: number) => ((n % all) + all) % all;
/** The minutes' drum turns in fives, as a sabha's times are said. Any minute can be typed, or reached by arrow key. */
const FIVES = 5;

/** "19:30", as it is kept; null for anything else. */
export function readTime(value: string): TimeOfDay | null {
  const [, h, m] = /^([01]?\d|2[0-3]):([0-5]\d)$/u.exec(value) ?? [];
  return h === undefined ? null : { h: Number(h), m: Number(m) };
}

export const writeTime = ({ h, m }: TimeOfDay): string => `${two(h)}:${two(m)}`;

const inHalf = (h: number, pm: boolean) => (h % 12) + (pm ? 12 : 0);

/** The hour goes on through noon and midnight, and takes AM and PM with it: 11 AM, then 12 PM. */
export function stepTime({ h, m }: TimeOfDay, part: TimePart, by: number): TimeOfDay {
  if (part === 'hour') return { h: round(h + by, 24), m };
  if (part === 'minute') return { h, m: round(m + by, 60) };
  return { h: inHalf(h, by > 0), m };
}

/** To the next quarter of an hour, or the one before: 9:05, 9:15, 9:30, 9:45, 10:00. */
export function quarterOn({ h, m }: TimeOfDay, way: 1 | -1): TimeOfDay {
  const at = (h * 60 + m) / 15;
  const next = round((way > 0 ? Math.floor(at) + 1 : Math.ceil(at) - 1) * 15, 24 * 60);
  return { h: Math.floor(next / 60), m: next % 60 };
}

/** The time `row` rows further on one drum; null where that drum has no such row (after PM, before AM). */
export function rowOn(time: TimeOfDay, part: TimePart, row: number): TimeOfDay | null {
  if (row === 0) return time;
  if (part === 'hour') return stepTime(time, part, row);
  if (part === 'half') return row === (time.h < 12 ? 1 : -1) ? stepTime(time, part, row) : null;
  const at = time.m / FIVES;
  const row5 = (row > 0 ? Math.floor(at) : Math.ceil(at)) + row;
  return { h: time.h, m: round(row5 * FIVES, 60) };
}

/** What a drum says at a time. */
export const partWords = ({ h, m }: TimeOfDay, part: TimePart, twelve: boolean): string =>
  part === 'minute'
    ? two(m)
    : part === 'half'
      ? h < 12
        ? 'AM'
        : 'PM'
      : twelve
        ? String(h % 12 || 12)
        : two(h);

/** How many rows of one drum lie between two times, that way round; 0 where it would be a long way: it is just there. */
export function rowsApart(from: TimeOfDay, to: TimeOfDay, part: TimePart, way: 1 | -1): number {
  const says = (time: TimeOfDay | null) => time && partWords(time, part, false);
  if (says(from) === says(to)) return 0;
  // AM lies above PM, whichever way the hours went to reach it.
  if (part === 'half') return to.h < 12 ? -1 : 1;
  for (let row = way; Math.abs(row) <= 6; row += way)
    if (says(rowOn(from, part, row)) === says(to)) return row;
  return 0;
}

export interface Typed {
  time: TimeOfDay;
  /** The drum the next key is for. */
  next: TimePart;
  /** Nothing more can follow: another digit begins again. */
  whole: boolean;
}

/** Gujarati and Hindi figures are figures too, and a full stop, a space or a dash parts hours from minutes as a colon does. */
export function typedKey(key: string): string | null {
  const code = key.codePointAt(0) ?? 0;
  for (const zero of [0x0ae6, 0x0966]) if (code >= zero && code < zero + 10) return String(code - zero);
  if (/^\d$/u.test(key)) return key;
  if (/^[:.,;\-\sh]$/iu.test(key)) return ':';
  return /^[ap]$/iu.test(key) ? key.toLowerCase() : null;
}

/**
 * What has been typed so far, straight in, over the time that was there: "730p", "7:30", "1930", "19.30", "0730". `typed`
 * is typedKey's own letters. Without a or p the half of the day stays as it was, and 13 to 23 say it themselves. Read
 * whole at every key, so 1, 12, 123 and 1230 are each what they say. Null: that is no time, so the last key counts for
 * nothing.
 */
export function typeTime(from: TimeOfDay, typed: string, part: TimePart, twelve: boolean): Typed | null {
  const [, figures = '', half] = /^([\d:]*)([ap]?)$/u.exec(typed) ?? [];
  if (half === undefined) return null;
  let { h, m } = from;
  let next: TimePart = part;
  let whole = half !== '';
  let pm = half ? half === 'p' : h >= 12;
  if (part === 'minute' && figures && !figures.includes(':')) {
    m = Number(figures);
    if (figures.length > 2) return null;
    whole ||= figures.length === 2 || m > 5;
    if (whole) next = 'half';
  } else if (figures) {
    const read = hoursAndMinutes(figures);
    if (!read) return null;
    h = Number(read.h);
    if (read.m) m = Number(read.m);
    // 1, 2 and 0 may still have a second figure; 130 may go on to 1300, 730 and 245 to nothing.
    next =
      read.m.length > 1 ? 'half' : read.m || read.parted || read.h.length > 1 || h > 2 ? 'minute' : 'hour';
    whole ||=
      read.m.length === 2 &&
      (read.parted || figures.length === 4 || Number(figures.slice(0, 2)) > 23 || Number(figures[2]) > 5);
    // 13 to 23 and 0 say their half themselves, and on a computer of 24 hours every hour does.
    if (h === 0 || h > 12 || !(twelve || half)) pm = h >= 12;
  }
  if (h > 23 || m > 59) return null;
  if (half) next = 'half';
  return {
    time: { h: inHalf(h, pm), m },
    next: next === 'half' && !twelve ? 'minute' : next,
    whole,
  };
}

/** Figures alone: one or two are the hour; of three the first is, unless it must be two; four are two and two. */
function hoursAndMinutes(figures: string): { h: string; m: string; parted: boolean } | null {
  const parted = /^(\d{1,2}):(\d{0,2})$/u.exec(figures);
  if (parted) return { h: parted[1] ?? '', m: parted[2] ?? '', parted: true };
  if (!/^\d{1,4}$/u.test(figures)) return null;
  const long = figures.length;
  const one =
    long === 2
      ? Number(figures) > 23
      : long === 3 && !figures.startsWith('0') && Number(figures.slice(1)) < 60;
  const cut = one ? 1 : 2;
  return { h: figures.slice(0, cut), m: figures.slice(cut), parted: false };
}
