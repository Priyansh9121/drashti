import { describe, expect, it } from 'vitest';
import type { TimePart } from './time-wheel';
import {
  partWords,
  quarterOn,
  readTime,
  rowOn,
  rowsApart,
  stepTime,
  typedKey,
  typeTime,
  writeTime,
} from './time-wheel';

const at = (value: string) => readTime(value) ?? { h: -1, m: -1 };
/** Typed key by key, as the field does it; what it shows after each. */
function typing(from: string, keys: string, twelve = true, part: TimePart = 'hour') {
  const shown: string[] = [];
  let typed = '';
  let last = typeTime(at(from), '', part, twelve);
  for (const key of keys) {
    const letter = typedKey(key);
    const now = letter && typeTime(at(from), typed + letter, part, twelve);
    if (now) {
      typed += letter;
      last = now;
    }
    shown.push(last ? writeTime(last.time) : '');
  }
  return { shown, last: shown.at(-1), next: last?.next, whole: last?.whole };
}

describe('a time typed straight in', () => {
  it('“730p” is 7:30 PM, on a computer of 12 hours and on one of 24', () => {
    expect(typing('09:00', '730p')).toEqual({
      shown: ['07:00', '07:03', '07:30', '19:30'],
      last: '19:30',
      next: 'half',
      whole: true,
    });
    expect(typing('09:00', '730p', false).last).toBe('19:30');
  });

  it('takes it as people write it', () => {
    for (const [keys, time] of [
      ['1930', '19:30'],
      ['19:30', '19:30'],
      ['7:30p', '19:30'],
      ['7.30 p', '19:30'],
      ['0730a', '07:30'],
      ['12a', '00:00'],
      ['12p', '12:00'],
      ['1230a', '00:30'],
      ['130p', '13:30'],
      ['1005a', '10:05'],
      ['7:5', '07:05'],
      ['૭૩૦p', '19:30'],
      ['0', '00:00'],
      ['2359', '23:59'],
    ] as const)
      expect(typing('08:00', keys).last, keys).toBe(time);
  });

  it('keeps the half of the day that was there, until it is said or 13 to 23 say it', () => {
    expect(typing('19:00', '745').last).toBe('19:45');
    expect(typing('07:00', '745').last).toBe('07:45');
    // Half-way it looked like 13; whole, it is 1:30 of the same morning.
    expect(typing('07:00', '130').shown).toEqual(['01:00', '13:00', '01:30']);
    expect(typing('07:00', '745', false).last).toBe('07:45');
    expect(typing('19:00', '745', false).last).toBe('07:45');
  });

  it('goes to the next drum by itself, and begins again once nothing can follow', () => {
    expect(typing('09:00', '1')).toMatchObject({ next: 'hour', whole: false });
    expect(typing('09:00', '7')).toMatchObject({ next: 'minute', whole: false });
    expect(typing('09:00', '12')).toMatchObject({ next: 'minute', whole: false });
    expect(typing('09:00', '7:')).toMatchObject({ next: 'minute', last: '07:00' });
    expect(typing('09:00', '730')).toMatchObject({ next: 'half', whole: true });
    expect(typing('09:00', '130')).toMatchObject({ next: 'half', whole: false });
    expect(typing('09:00', '245')).toMatchObject({ whole: true });
    expect(typing('09:00', '730', false)).toMatchObject({ next: 'minute', whole: true });
  });

  it('on the minutes, figures are minutes', () => {
    expect(typing('09:00', '45', true, 'minute')).toMatchObject({ last: '09:45', next: 'half', whole: true });
    expect(typing('09:00', '7', true, 'minute')).toMatchObject({ last: '09:07', whole: true });
    expect(typing('09:20', 'p', true, 'minute').last).toBe('21:20');
  });

  it('a key that would make no time counts for nothing', () => {
    expect(typing('09:00', '1960').last).toBe('19:06');
    expect(typing('09:00', '7x3!0').last).toBe('07:30');
    expect(typing('09:00', 'p7').last).toBe('21:00');
  });
});

describe('the drums', () => {
  it('the hours go on through noon and midnight and take AM and PM with them; the minutes stay in their hour', () => {
    expect(stepTime(at('11:20'), 'hour', 1)).toEqual(at('12:20'));
    expect(stepTime(at('00:20'), 'hour', -1)).toEqual(at('23:20'));
    expect(stepTime(at('09:59'), 'minute', 1)).toEqual(at('09:00'));
    expect(stepTime(at('09:30'), 'half', 1)).toEqual(at('21:30'));
    expect(stepTime(at('21:30'), 'half', 1)).toEqual(at('21:30'));
  });

  it('the minutes turn in fives, from any minute', () => {
    const rows = [-2, -1, 0, 1, 2].map((row) => rowOn(at('09:32'), 'minute', row)?.m);
    expect(rows).toEqual([25, 30, 32, 35, 40]);
    expect(rowOn(at('09:55'), 'minute', 1)?.m).toBe(0);
    expect(rowOn(at('09:00'), 'minute', -1)?.m).toBe(55);
  });

  it('PM lies under AM, with nothing past either', () => {
    expect([-1, 1].map((row) => rowOn(at('09:00'), 'half', row)?.h)).toEqual([undefined, 21]);
    expect([-1, 1].map((row) => rowOn(at('21:00'), 'half', row)?.h)).toEqual([9, undefined]);
  });

  it('a quarter of an hour on or back, over the hour and over midnight', () => {
    const on = (value: string, way: 1 | -1) => writeTime(quarterOn(at(value), way));
    expect([on('09:00', 1), on('09:05', 1), on('09:45', 1), on('23:50', 1)]).toEqual([
      '09:15',
      '09:15',
      '10:00',
      '00:00',
    ]);
    expect([on('09:00', -1), on('09:05', -1), on('00:00', -1)]).toEqual(['08:45', '09:00', '23:45']);
  });

  it('knows how many rows to roll: to 9:15 three, to a time far off none', () => {
    expect(rowsApart(at('09:00'), at('09:15'), 'minute', 1)).toBe(3);
    expect(rowsApart(at('09:45'), at('10:00'), 'minute', 1)).toBe(3);
    expect(rowsApart(at('09:45'), at('10:00'), 'hour', 1)).toBe(1);
    expect(rowsApart(at('11:45'), at('12:00'), 'half', 1)).toBe(1);
    expect(rowsApart(at('23:45'), at('00:00'), 'half', 1)).toBe(-1);
    expect(rowsApart(at('09:00'), at('19:00'), 'hour', 1)).toBe(0);
  });

  it('says each as the computer is set', () => {
    const says = (value: string, twelve: boolean) =>
      (['hour', 'minute', 'half'] as const).map((part) => partWords(at(value), part, twelve));
    expect(says('00:05', true)).toEqual(['12', '05', 'AM']);
    expect(says('19:30', true)).toEqual(['7', '30', 'PM']);
    expect(says('07:30', false)).toEqual(['07', '30', 'AM']);
    expect([readTime('24:00'), readTime(''), readTime('9:5')]).toEqual([null, null, null]);
  });
});
