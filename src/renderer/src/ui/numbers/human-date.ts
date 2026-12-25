export type DateValue30 = Date | string | number;
/** Display only: never used to name or save a slide, lower third, playlist or file. No fixed time zone. */
export function humanDate30(value: DateValue30, now: Date | number = Date.now()) {
  let date: Date;
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [y, m, d] = value.split('-').map(Number);
    date = new Date(y ?? 0, (m ?? 1) - 1, d ?? 1);
    if (date.getFullYear() !== y || date.getMonth() !== (m ?? 1) - 1 || date.getDate() !== d)
      date = new Date(NaN);
  } else date = value instanceof Date ? value : new Date(value);
  const today = now instanceof Date ? now : new Date(now);
  if (!Number.isFinite(date.getTime()) || !Number.isFinite(today.getTime()))
    return { label: '', full: '', iso: '' };
  const day = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000;
  const delta = day(date) - day(today);
  const weekday = new Intl.DateTimeFormat('en-GB', { weekday: 'short' }).format(date);
  const month = new Intl.DateTimeFormat('en-GB', { month: 'short' }).format(date);
  const short = `${weekday} ${String(date.getDate())} ${month}${date.getFullYear() === today.getFullYear() ? '' : ` ${String(date.getFullYear())}`}`;
  return {
    label: delta === 0 ? 'Today' : delta === -1 ? 'Yesterday' : delta === 1 ? 'Tomorrow' : short,
    full: new Intl.DateTimeFormat('en-GB', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(date),
    iso: typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : date.toISOString(),
  };
}
