import { expect, it } from 'vitest';
import { partsTime, steppedTime, timeField, timeParts } from './TimeParts';
import { trimProblem } from './trim-points';

const FOUR_MIN = 281_000;
it('has hours and minutes only where the file has them', () => {
  expect(timeParts(110_000, FOUR_MIN)).toEqual({ h: '0', m: '1', s: '50' });
  expect(timeParts(12_345, 45_000)).toEqual({ h: '0', m: '0', s: '12.345' });
  expect(timeParts(3_723_040, 7_200_000)).toEqual({ h: '1', m: '2', s: '3.04' });
});

it('reads 110 seconds as 1 min 50 s, a whole time in the seconds, and nothing that is no time', () => {
  const typed = partsTime({ h: '0', m: '0', s: '110' });
  expect(typed).toBe(110_000);
  expect(timeParts(typed ?? 0, FOUR_MIN)).toMatchObject({ m: '1', s: '50' });
  expect(partsTime({ h: '0', m: '2', s: '0:01.415' })).toBe(1415);
  expect(partsTime({ h: '', m: '', s: '.5' })).toBe(500);
  for (const s of ['soon', '-1', '1:60', '1e3']) expect(partsTime({ h: '0', m: '0', s }), s).toBeNull();
});

it('takes in the video’s length as it arrives, and splits the time by it: 110 s saved is 1 min 50 s', () => {
  for (const ms of [0, 110_000]) {
    const before = { ...timeParts(ms, 0), ms, lengthMs: 0 };
    const field = timeField(before, ms, FOUR_MIN);
    expect(field).toEqual({ ...timeParts(ms, FOUR_MIN), ms, lengthMs: FOUR_MIN });
  }
  // What is being typed stays as typed.
  const typed = { h: '0', m: '0', s: '110', ms: 0, lengthMs: FOUR_MIN };
  expect(timeField(typed, 110_000, FOUR_MIN)).toMatchObject({ m: '0', s: '110', ms: 110_000 });
});

it('takes emptied boxes as the end of the file for an end, and leaves them empty while they are typed in', () => {
  expect(partsTime({ h: '0', m: '0', s: '' }, 6000)).toBe(6000);
  expect(partsTime({ h: '0', m: '0', s: '' })).toBe(0);
  expect(partsTime({ h: '0', m: '4', s: '' }, FOUR_MIN)).toBe(240_000);
  const emptied = { h: '0', m: '0', s: '', ms: 5000, lengthMs: 6000 };
  expect(timeField(emptied, 6000, 6000, 6000)).toMatchObject({ s: '', ms: 6000 });
});

it('steps on in a video that does not say its length, and never lets a trim to nothing through', () => {
  expect(steppedTime(5000, 1000, 0)).toBe(6000);
  expect(steppedTime(5000, 1000, 5500)).toBe(5500);
  expect(steppedTime(500, -1000, 0)).toBe(0);
  expect(trimProblem({ startMs: null, endMs: null }, null)).toBeNull();
  expect(trimProblem({ startMs: 2000, endMs: 5000 }, null)).toBeNull();
  for (const ends of [
    { startMs: null, endMs: 0 },
    { startMs: 5000, endMs: 5000 },
  ])
    expect(trimProblem(ends, null)).not.toBeNull();
  expect(trimProblem({ startMs: null, endMs: 6000 }, 5980)).toBeNull();
  expect(trimProblem({ startMs: null, endMs: 6100 }, 6000)).not.toBeNull();
  expect(trimProblem({ startMs: 6000, endMs: null }, 6000)).not.toBeNull();
});
