import { humanDate30 } from '../../ui/numbers/human-date';
import type { ReactNode } from 'react';
import { useTimeOfDay } from '../../render/timer/useNow';
import { TodayCalendar } from '../notices/StatusBar';

/** The date is the existing Calendar action; Simple Mode keeps its original icon-only home. */
export function HeaderCalendar({ day }: { day?: ReactNode }) {
  const now = useTimeOfDay(60_000);
  const date = humanDate30(now, now);
  return (
    <TodayCalendar
      label={day ?? `Sabha · ${date.label}`}
      fullLabel={day === undefined ? `Sabha · ${date.full}` : undefined}
    />
  );
}
