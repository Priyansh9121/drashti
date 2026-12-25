import { describe, expect, it } from 'vitest';
import { localDate, nextScheduleTime, scheduleTimes } from './schedule';

/* The schedules' times (backups and the like): moved here from the arti's tests when the arti left (Session 44). */

describe('schedule times', () => {
  it('come at the local time on every chosen day, clock changes and all', () => {
    const from = new Date(2026, 0, 1).getTime();
    const times = scheduleTimes(
      { days: [0, 1, 2, 3, 4, 5, 6], date: null, time: '19:30' },
      from,
      from + 366 * 864e5,
    );
    expect(times.length).toBe(366);
    for (const t of times) {
      const d = new Date(t);
      expect([d.getHours(), d.getMinutes()]).toEqual([19, 30]);
    }
    // One a day, in order.
    expect(new Set(times.map((t) => localDate(new Date(t)))).size).toBe(366);
  });

  it('keep to the days of the week, or one date', () => {
    const wednesday = new Date(2026, 5, 17).getTime();
    const week = scheduleTimes({ days: [0, 6], date: null, time: '07:00' }, wednesday, wednesday + 7 * 864e5);
    expect(week.map((t) => new Date(t).getDay())).toEqual([6, 0]);
    expect(
      scheduleTimes({ days: [], date: '2026-06-20', time: '07:00' }, wednesday, wednesday + 30 * 864e5),
    ).toEqual([new Date(2026, 5, 20, 7).getTime()]);
    expect(nextScheduleTime({ days: [], date: '2026-06-16', time: '07:00' }, wednesday)).toBeNull();
    expect(nextScheduleTime({ days: [], date: '2027-01-02', time: '07:00' }, wednesday)).toBe(
      new Date(2027, 0, 2, 7).getTime(),
    );
  });
});
