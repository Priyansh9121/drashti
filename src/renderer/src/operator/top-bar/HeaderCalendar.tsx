import { humanDate30 } from '../../ui/numbers/human-date';
import { useTimeOfDay } from '../../render/timer/useNow';
import { TodayCalendar } from '../notices/StatusBar';

/** The date is the existing Calendar action; Simple Mode keeps its original icon-only home. */
export function HeaderCalendar() {
  const now = useTimeOfDay(60_000);
  const date = humanDate30(now, now);
  return <TodayCalendar label={`Sabha · ${date.label}`} fullLabel={`Sabha · ${date.full}`} />;
}
