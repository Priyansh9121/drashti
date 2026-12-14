import type { ReactNode } from 'react';
import { useNow } from '../render/useNow';
import { TodayCalendar } from './StatusBar';

/** The date is the existing Calendar action; Simple Mode keeps its original icon-only home. */
export function HeaderCalendar({ day }: { day?: ReactNode }) {
  const now = useNow(60_000);
  const date = new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(now);
  return <TodayCalendar label={day ?? `Sabha · ${date}`} />;
}
