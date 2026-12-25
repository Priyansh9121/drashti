import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CalendarDay } from '../../../../shared/calendar/calendar';
import type { OperatorMode } from '../../../../shared/controls/mode';
import { endWindow, freshWindow } from '../../help/fresh-window';

const day: CalendarDay = {
  date: '2026-12-14',
  samvat: 2083,
  month: { en: 'Calendar month' },
  paksha: { en: 'First half' },
  tithi: { en: 'Calendar tithi' },
  festivals: [{ en: 'Calendar festival' }],
};

async function draw(mode: OperatorMode, calendar: CalendarDay | null, label?: string) {
  freshWindow(mode, false);
  vi.doMock('../../engine/engine-store', async (original) => {
    const { create } = await import('zustand');
    const { initialEngineState } = await import('../../../../shared/engine/state');
    const state = initialEngineState();
    state.calendar = calendar;
    return { ...(await original<object>()), useEngine: create(() => ({ state })) };
  });
  const { TodayCalendar } = await import('../notices/StatusBar');
  return renderToStaticMarkup(
    createElement<NonNullable<Parameters<typeof TodayCalendar>[0]>>(TodayCalendar, { label }),
  );
}

afterEach(() => {
  vi.doUnmock('../../engine/engine-store');
  endWindow();
});

describe('the date as the existing Calendar action', () => {
  it('keeps the default 24px placeholder until a calendar gives today', async () => {
    const html = await draw('pro', null);
    expect(html).toContain('data-testid="today-calendar-room"');
    expect(html).toContain('h-6 w-6');
    expect(html).not.toContain('<button');
  });

  it('makes the supplied Header date the Calendar button even before a file gives today', async () => {
    const html = await draw('pro', null, 'Sabha · 14 Dec 2026');
    expect(html).toContain('data-testid="today-calendar"');
    expect(html).toContain('aria-label="Calendar. Sabha · 14 Dec 2026"');
    expect(html).toContain('arrangement-header-day');
    expect(html).not.toContain('disabled=""');
  });

  it('keeps the original calendar and festival words on the Header date', async () => {
    const html = await draw('pro', day, 'Sabha · 14 Dec 2026');
    expect(html).toContain('Calendar. Sabha · 14 Dec 2026');
    expect(html).toContain('Samvat 2083, Calendar month First half Calendar tithi');
    expect(html).toContain('Calendar festival');
    expect(html).toContain('data-festival="true"');
  });

  it('keeps Simple Mode’s original 24px icon and its existing Calendar restriction', async () => {
    const html = await draw('simple', day);
    expect(html).toContain('disabled=""');
    expect(html).toContain('h-6 w-6');
    expect(html).toContain('Calendar festival');
    expect(html).not.toContain('arrangement-header-day');
  });
});
