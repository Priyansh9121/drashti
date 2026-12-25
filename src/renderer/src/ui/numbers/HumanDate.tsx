import { useTimeOfDay } from '../../render/timer/useNow';
import { humanDate30, type DateValue30 } from './human-date';
export function HumanDate30({
  value,
  now,
  showTime = false,
}: {
  value: DateValue30;
  now?: Date | number;
  showTime?: boolean;
}) {
  const clock = useTimeOfDay(60000),
    date = humanDate30(value, now ?? clock);
  if (!date.label) return null;
  const d = new Date(date.iso),
    time = showTime
      ? ` ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
      : '';
  return (
    <time dateTime={date.iso} title={date.full + time} aria-label={date.full + time} data-human-date30="">
      {date.label + time}
    </time>
  );
}
