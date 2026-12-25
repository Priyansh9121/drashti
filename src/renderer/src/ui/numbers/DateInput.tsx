import { useContext, useId, useRef, useState } from 'react';
import type { KeyboardEvent, RefObject } from 'react';
import { WEEKDAY_NAMES, WEEKDAY_SHORT } from '../../../../shared/calendar/schedule';
import { Button, IconButton } from '../buttons/Button';
import { cx } from '../drawing/cx';
import './date-input.css';
import { useFocusTrap } from '../dialogs/Dialog';
import { controlClass, FieldContext } from '../panels/Field';
import { CalendarDays, ChevronLeft, ChevronRight } from '../drawing/icons';

const two = (n: number) => String(n).padStart(2, '0');
/** "2026-12-28", as it is kept. */
export const writeDate = (d: Date) =>
  `${String(d.getFullYear())}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
const dayOf = (value: string) => new Date(`${value}T12:00`);
const plusDays = (value: string, days: number) => {
  const d = dayOf(value);
  return writeDate(new Date(d.getFullYear(), d.getMonth(), d.getDate() + days, 12));
};
/** The day `n` of the month `value` is in, or of the next once that has ended. */
const nthDay = (value: string, n: number) => plusDays(value, n - dayOf(value).getDate());
/** A month on from there, the same day of it or its last. */
const plusMonths = (value: string, months: number) => {
  const d = dayOf(value);
  const last = new Date(d.getFullYear(), d.getMonth() + months + 1, 0, 12);
  return writeDate(new Date(last.getFullYear(), last.getMonth(), Math.min(d.getDate(), last.getDate()), 12));
};
const says = (value: string, how: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('en-GB', how).format(dayOf(value));
const WHOLE = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' } as const;

/** The six weeks a month's sheet shows, from the first day of a week (0 Sunday … 6 Saturday). */
export function monthSheet(shown: string, firstDay: number): string[] {
  const first = nthDay(shown, 1);
  const before = (dayOf(first).getDay() - firstDay + 7) % 7;
  return Array.from({ length: 42 }, (_, i) => plusDays(first, i - before));
}

/** The day this computer's weeks begin on (0 Sunday … 6 Saturday). */
function weekBegins(): number {
  const here = new Intl.Locale(navigator.language) as Intl.Locale & { getWeekInfo?(): { firstDay: number } };
  return (here.getWeekInfo?.().firstDay ?? 1) % 7;
}

/** A date ("2026-12-28"), chosen on a month's sheet that opens under it; no day before `min`. */
export function DateInput({
  value,
  onChange,
  min = '',
  ...own
}: {
  value: string;
  onChange: (value: string) => void;
  min?: string;
  'data-testid'?: string;
}) {
  const field = useContext(FieldContext);
  const id = useId();
  const sheet = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const thisYear = value.startsWith(String(new Date().getFullYear()));
  return (
    <>
      <button
        type="button"
        id={field?.id}
        aria-describedby={field?.describedBy}
        aria-haspopup="dialog"
        popoverTarget={id}
        {...own}
        className={cx(controlClass, 'flex h-10 items-center gap-2 px-3 text-left whitespace-nowrap')}
        data-field-box=""
      >
        <CalendarDays size={16} aria-hidden="true" className="shrink-0 text-muted" />
        <span className="truncate font-medium">
          {says(value, { ...WHOLE, year: thisYear ? undefined : 'numeric' })}
        </span>
      </button>
      <div
        ref={sheet}
        id={id}
        popover="auto"
        role="dialog"
        aria-label="Choose the date"
        data-month-sheet=""
        onBeforeToggle={(e) => setOpen(e.newState === 'open')}
      >
        {open && (
          <Month
            sheet={sheet}
            value={value}
            min={min}
            onChoose={(day) => {
              onChange(day);
              sheet.current?.hidePopover();
            }}
          />
        )}
      </div>
    </>
  );
}

function Month({
  sheet,
  value,
  min,
  onChoose,
}: {
  sheet: RefObject<HTMLDivElement | null>;
  value: string;
  min: string;
  onChoose: (day: string) => void;
}) {
  // Esc closes the sheet alone, never the dialog under it, and the keyboard goes back to the date.
  useFocusTrap(sheet, () => sheet.current?.hidePopover());
  const [at, setAt] = useState(value);
  const [firstDay] = useState(weekBegins);
  const today = writeDate(new Date());
  const digits = useRef('');
  const go = (day: string) => {
    const next = day < min ? min : day;
    setAt(next);
    // It may be drawn only now, in another month.
    requestAnimationFrame(() =>
      sheet.current?.querySelector<HTMLElement>('[data-day][tabindex="0"]')?.focus(),
    );
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (by) go(plusDays(at, by));
    else if (/^\d$/u.test(e.key)) {
      // "2", then "28": that day of the month shown.
      const inMonth = (n: number) => dayOf(nthDay(at, n)).getDate() === n;
      const day = [Number(digits.current + e.key), Number(e.key)].find(inMonth) ?? 0;
      digits.current = String(day);
      if (day) go(nthDay(at, day));
    } else return;
    e.preventDefault();
  };
  const quick = [
    ['Today', today],
    ['Tomorrow', plusDays(today, 1)],
    ['Sunday', plusDays(today, 7 - dayOf(today).getDay())],
  ] as const;
  return (
    <>
      <div className="flex items-center justify-between">
        <IconButton
          icon={ChevronLeft}
          label="The month before"
          disabled={nthDay(at, 1) <= min}
          onClick={() => go(plusMonths(at, -1))}
        />
        <strong aria-live="polite" className="text-sm font-semibold">
          {says(at, { month: 'long', year: 'numeric' })}
        </strong>
        <IconButton icon={ChevronRight} label="The next month" onClick={() => go(plusMonths(at, 1))} />
      </div>
      <div data-month-days="" onKeyDown={onKeyDown}>
        {WEEKDAY_NAMES.map((_, i) => (
          <span key={i} aria-hidden="true" className="text-2xs text-muted">
            {WEEKDAY_SHORT[(i + firstDay) % 7]}
          </span>
        ))}
        {monthSheet(at, firstDay).map((day) => (
          <button
            key={day}
            type="button"
            data-day={day}
            data-autofocus={day === at ? '' : undefined}
            tabIndex={day === at ? 0 : -1}
            disabled={day < min}
            data-other-month={nthDay(day, 1) === nthDay(at, 1) ? undefined : ''}
            aria-current={day === today ? 'date' : undefined}
            aria-pressed={day === value}
            aria-label={says(day, WHOLE)}
            onClick={() => onChoose(day)}
          >
            {Number(day.slice(8))}
          </button>
        ))}
      </div>
      <div className="flex gap-2 border-t border-line pt-2">
        {quick.map(([words, day]) => (
          <Button key={words} size="sm" variant="ghost" className="flex-1" onClick={() => onChoose(day)}>
            {words}
          </Button>
        ))}
      </div>
    </>
  );
}
