// eslint-disable-next-line no-restricted-imports -- only this test: a style sheet comes empty to a unit test any other way
import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { DateInput, monthSheet } from './DateInput';
import { Field } from '../panels/Field';
import { TimeInput } from './TimeInput';

const nothing = () => undefined;

it('a time is a group of spinbuttons, each with its name and what it says', () => {
  const html = renderToStaticMarkup(
    <Field label="Starts at">
      <TimeInput value="19:05" onChange={nothing} data-testid="start" />
    </Field>,
  );
  const [group] = /<span role="group"[^>]*>/u.exec(html) ?? [''];
  const labelled = /aria-labelledby="([^"]+)"/u.exec(group)?.[1] ?? 'none';
  expect(html).toContain(`id="${labelled}"`);
  const spins = [...html.matchAll(/<input[^>]*role="spinbutton"[^>]*>/gu)].map(([tag]) => tag);
  const of = (name: string) => spins.map((tag) => new RegExp(`${name}="([^"]*)"`, 'u').exec(tag)?.[1]);
  expect(of('aria-label')).toEqual(['Hours', 'Minutes', 'AM or PM']);
  expect(of('aria-valuetext')).toEqual(['7 PM', '05', 'PM']);
  expect(of('aria-valuenow')).toEqual(['19', '5', '1']);
  expect(of('data-testid')).toEqual(['start-hour', 'start-minute', 'start-half']);
  // The label takes the keyboard to the first of them, and only they are stops of Tab.
  const hour = /for="([^"]+)"/u.exec(html)?.[1] ?? 'none';
  expect(spins[0]).toContain(`id="${hour}"`);
  expect(html.match(/<button[^>]*tabindex="-1"/gu)).toHaveLength(2);
});

it('a name of its own is the group’s, and the figures the drums draw are never read out', () => {
  const html = renderToStaticMarkup(<TimeInput aria-label="Time of day" value="07:30" onChange={nothing} />);
  expect(html).toContain('role="group" aria-label="Time of day"');
  expect(html.match(/<i aria-hidden="true"/gu)).toHaveLength(15);
});

// Its sheet comes late in the main window, and `data-time` is what a timer in the LIVE picture shows (AudienceTimer.tsx).
it('its sheet touches nothing of a timer that stands on the page already', () => {
  const sheet = readFileSync('src/renderer/src/ui/numbers/time-input.css', 'utf8');
  expect(sheet).toContain('[data-time-field]');
  expect(sheet).not.toContain('[data-time]');
});

it('a date says its day of the week, and the year only when it is another', () => {
  const says = (value: string) =>
    renderToStaticMarkup(<DateInput value={value} onChange={nothing} />).replace(/<[^>]+>/gu, '');
  expect(says('2031-01-05')).toMatch(/^Sunday,? 5 January 2031$/u);
  expect(says(`${String(new Date().getFullYear())}-03-01`)).toMatch(/^\w+day 1 March$/u);
});

it('a month’s sheet is six whole weeks round its first day, whichever day weeks begin on', () => {
  const monday = monthSheet('2026-12-28', 1);
  expect(monday).toHaveLength(42);
  expect([monday[0], monday[1], monday[41]]).toEqual(['2026-11-30', '2026-12-01', '2027-01-10']);
  expect(monthSheet('2026-12-01', 0)[0]).toBe('2026-11-29');
  // A month that begins on the week's own first day begins the sheet.
  expect(monthSheet('2027-02-14', 1)[0]).toBe('2027-02-01');
  expect(new Set(monthSheet('2028-02-29', 6)).size).toBe(42);
});
