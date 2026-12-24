import { plural } from './text';

/** A byte count for people: "512 bytes", "3.4 MB", "1.2 GB". */
export function formatBytes(n: number): string {
  const units = ['bytes', 'KB', 'MB', 'GB', 'TB'];
  let v = n;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return i === 0 ? `${v} bytes` : `${v.toFixed(1)} ${units[i] ?? ''}`;
}

/**
 * A date and time for names people see (backup folders, the diagnostics
 * file), in the computer's own time zone: "2026-09-29 18-30". No colons,
 * which Windows file names cannot hold.
 */
export function fileStamp(date: Date): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${String(date.getFullYear())}-${two(date.getMonth() + 1)}-${two(date.getDate())} ${two(date.getHours())}-${two(date.getMinutes())}`;
}

/**
 * A length as "2:05" (or "1:02:05" past an hour): rounded down to the second, or up (a countdown, so 0:00
 * shows only at the end). Below zero it is 0:00, unless `signed` ("-0:12", a timer run over).
 */
export function formatDuration(ms: number, { roundUp = false, signed = false } = {}): string {
  const negative = ms < 0 && signed;
  const away = negative ? Math.abs(ms) : Math.max(0, ms);
  const whole = roundUp && !negative ? Math.ceil(away / 1000) : Math.floor(away / 1000);
  const h = Math.floor(whole / 3600);
  const m = Math.floor((whole % 3600) / 60);
  const s = String(whole % 60).padStart(2, '0');
  const body = h > 0 ? `${String(h)}:${String(m).padStart(2, '0')}:${s}` : `${String(m)}:${s}`;
  return negative && whole > 0 ? `-${body}` : body;
}

/** About how long a piece of work still takes, in words: "about 40 seconds left", "about 1 hour 10 minutes left". */
export function timeLeft(ms: number): string {
  const seconds = Math.max(0, ms) / 1000;
  if (seconds < 5) return 'almost ready';
  if (seconds <= 50) return `about ${String(Math.ceil(seconds / 10) * 10)} seconds left`;
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes < 60) return `about ${plural(minutes, 'minute')} left`;
  const tens = Math.round(minutes / 10) * 10;
  const rest = tens % 60 === 0 ? '' : ` ${String(tens % 60)} minutes`;
  return `about ${plural(Math.floor(tens / 60), 'hour')}${rest} left`;
}

/**
 * How Drashti's computer writes the time (Sessions 31–36, I18N-8): its locale and time zone, which every
 * output, node, the stream's page, the stage display and the remote write their clocks in.
 */
export interface ClockStyle {
  locale: string;
  timeZone: string;
}

const CLOCK_TIME = { hour: 'numeric', minute: '2-digit' } as const;

/**
 * Each clock style's formatter, made once (Sessions 31–36, PERF-5d): a stage clock writes the time every
 * second, and making the formatter took 30 µs a time, using it 1.5. Only a style's, as it names its time
 * zone: this computer's own way follows a change of the computer's zone, so its text is refreshed each clock tick.
 */
const clockFormats = new Map<string, Intl.DateTimeFormat>();
interface ClockText {
  tick: number;
  text: string;
}
const clockText = new WeakMap<Intl.DateTimeFormat, ClockText>();
let ownClockText: ClockText | undefined;

function clockFormat(style: ClockStyle): Intl.DateTimeFormat {
  const key = `${style.locale}\n${style.timeZone}`;
  let format = clockFormats.get(key);
  if (!format) {
    try {
      format = new Intl.DateTimeFormat(style.locale, { ...CLOCK_TIME, timeZone: style.timeZone });
    } catch {
      // A style this computer cannot write in: its own way, rather than no clock.
      format = new Intl.DateTimeFormat([], CLOCK_TIME);
    }
    clockFormats.set(key, format);
  }
  return format;
}

/** The time of day as a clock style writes it ("7:05 PM", "19:05"); without one, this computer's own way. */
export function formatClock(ms: number, style: ClockStyle | null | undefined): string {
  // A redraw cannot change a clock's words within this second. Do not rebuild Intl work for every slide/box.
  const tick = Math.floor(Math.trunc(ms) / 1000);
  if (style) {
    const format = clockFormat(style);
    const cached = clockText.get(format);
    if (cached?.tick === tick) return cached.text;
    const text = format.format(ms);
    clockText.set(format, { tick, text });
    return text;
  }
  if (ownClockText?.tick === tick) return ownClockText.text;
  const text = new Date(ms).toLocaleTimeString([], CLOCK_TIME);
  ownClockText = { tick, text };
  return text;
}

/** A clock style as given (by Main, or over the network), when it is one this computer can write in. */
export function validClockStyle(raw: unknown): ClockStyle | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { locale, timeZone } = raw as Record<string, unknown>;
  if (typeof locale !== 'string' || typeof timeZone !== 'string') return null;
  if (locale.length > 40 || timeZone.length > 60) return null;
  try {
    new Intl.DateTimeFormat(locale, { timeZone });
    return { locale, timeZone };
  } catch {
    return null;
  }
}

/** This computer's clock style. */
export const ownClockStyle = (locale: string): ClockStyle => ({
  locale,
  timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
});
