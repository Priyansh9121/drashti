import { expect, it } from 'vitest';
import { humanDate30 } from './human-date30';
it('uses local calendar days, named neighbours, weekday/date and only a different year', () => {
  const now = new Date(2026, 11, 21, 12);
  expect(humanDate30(new Date(2026, 11, 21, 0), now).label).toBe('Today');
  expect(humanDate30(new Date(2026, 11, 20, 23, 59), now).label).toBe('Yesterday');
  expect(humanDate30(new Date(2026, 11, 22, 0), now).label).toBe('Tomorrow');
  expect(humanDate30(new Date(2026, 11, 18), now).label).toBe('Fri 18 Dec');
  expect(humanDate30(new Date(2025, 11, 21), now).label).toBe('Sun 21 Dec 2025');
  expect(humanDate30('2026-12-21', now).label).toBe('Today');
  expect(humanDate30('2026-02-30', now).label).toBe('');
  expect(humanDate30('bad', now).label).toBe('');
  expect(humanDate30(now, now).full).toContain('21 December 2026');
});
