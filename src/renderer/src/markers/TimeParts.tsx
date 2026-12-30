import { useState } from 'react';
import { parseVideoEditTime } from '../../../shared/video-and-sound/video-edit';
import { ChevronDown, ChevronUp } from '../ui/drawing/icons';
import { IconButton } from '../ui/buttons/Button';
import { TextInput } from '../ui/panels/Field';

/** A time in a file, for people: hours only where the file has them, minutes only where it lasts one. */
export function timeParts(ms: number, lengthMs: number): { h: string; m: string; s: string } {
  const [hours, minutes] = [lengthMs >= 3_600_000, lengthMs >= 60_000];
  const h = hours ? Math.floor(ms / 3_600_000) : 0;
  const m = minutes ? Math.floor((ms - h * 3_600_000) / 60_000) : 0;
  const s = (ms - h * 3_600_000 - m * 60_000) / 1000;
  return { h: String(h), m: String(m), s: String(Number(s.toFixed(3))) };
}

/** What the boxes say, in ms, or null while it is no time. A whole time typed as 1:23.5 in the seconds is taken too. Emptied
 * boxes are `emptyMs`: the start of the file for a start, its end for an end. */
export function partsTime({ h, m, s }: { h: string; m: string; s: string }, emptyMs = 0): number | null {
  if (s.trim() === '' && Number(h) === 0 && Number(m) === 0) return emptyMs;
  if (s.includes(':')) return parseVideoEditTime(s);
  const read = (text: string, whole: boolean) => {
    const typed = text.trim();
    if (typed === '') return 0;
    return (whole ? /^\d{1,5}$/u : /^(?:\d{1,5}(?:\.\d{0,3})?|\.\d{1,3})$/u).test(typed)
      ? Number(typed)
      : null;
  };
  const [hours, minutes, seconds] = [read(h, true), read(m, true), read(s, false)];
  if (hours === null || minutes === null || seconds === null) return null;
  return Math.round((hours * 3600 + minutes * 60 + seconds) * 1000);
}

/** A time a step later or earlier, inside the file; one that does not say its length (0) has no end to stop at. */
export const steppedTime = (ms: number, by: number, lengthMs: number) =>
  Math.min(lengthMs > 0 ? lengthMs : Infinity, Math.max(0, ms + by));

type Parts = ReturnType<typeof timeParts>;
type TimeField = Parts & { ms: number; lengthMs: number };
/**
 * The boxes for a time or a length that came from outside: what is typed stays while it says that very time. A new length
 * (the video's own, as it arrives) splits the time anew.
 */
export const timeField = (was: TimeField, ms: number, lengthMs: number, emptyMs = 0): TimeField => ({
  ...(was.lengthMs === lengthMs && partsTime(was, emptyMs) === ms ? was : timeParts(ms, lengthMs)),
  ...{ ms, lengthMs },
});

/**
 * A start or an end in minutes and seconds (alpha.33, the owner: "select time in minutes, or seconds if it is less than a
 * minute"): typed, or a second later and earlier by its two keys and the arrows, always in step with the handles. 110
 * seconds typed become 1 min 50 s as the box is left.
 */
export function TimeParts({
  label,
  ms,
  lengthMs,
  emptyMs = 0,
  onChange,
  'data-testid': testId,
}: {
  label: string;
  ms: number;
  lengthMs: number;
  /** What emptied boxes say. */
  emptyMs?: number;
  /** The new time, or null while what is typed is no time. */
  onChange: (ms: number | null) => void;
  'data-testid'?: string;
}) {
  const [field, setField] = useState(() => ({ ms, lengthMs, ...timeParts(ms, lengthMs) }));
  if (field.ms !== ms || field.lengthMs !== lengthMs) setField(timeField(field, ms, lengthMs, emptyMs));
  const typed = (change: Partial<{ h: string; m: string; s: string }>) => {
    const next = { ...field, ...change };
    setField(next);
    onChange(partsTime(next, emptyMs));
  };
  const step = (by: number) => onChange(steppedTime(ms, by, lengthMs));
  const box = (key: 'h' | 'm' | 's', unit: string, name: string, one: number) => (
    <label className="flex items-center gap-1">
      <TextInput
        value={field[key]}
        inputMode="decimal"
        aria-label={`${label}, ${name}`}
        data-testid={key === 's' ? testId : undefined}
        className={key === 's' ? 'w-20 text-right tabular-nums' : 'w-12 text-right tabular-nums'}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => typed({ [key]: e.currentTarget.value })}
        onBlur={() =>
          setField((f) => (partsTime(f, emptyMs) === ms ? { ...f, ...timeParts(ms, lengthMs) } : f))
        }
        onKeyDown={(e) => {
          if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
          e.preventDefault();
          step(e.key === 'ArrowUp' ? one : -one);
        }}
      />
      <span className="text-sm text-muted">{unit}</span>
    </label>
  );
  return (
    <div role="group" aria-label={label} className="flex items-center gap-2">
      <span className="text-sm font-bold">{label}</span>
      {lengthMs >= 3_600_000 && box('h', 'h', 'hours', 3_600_000)}
      {lengthMs >= 60_000 && box('m', 'min', 'minutes', 60_000)}
      {box('s', 's', 'seconds', 1000)}
      <span className="flex">
        <IconButton icon={ChevronUp} label={`${label} a second later`} size="sm" onClick={() => step(1000)} />
        <IconButton
          icon={ChevronDown}
          label={`${label} a second earlier`}
          size="sm"
          onClick={() => step(-1000)}
        />
      </span>
    </div>
  );
}
