import { expect, it } from 'vitest';
import { StreamCompletion30 } from './stream-completion30';
it('announces a recording only after the registered worker confirms its real file closed', () => {
  const done = new StreamCompletion30(() => 5000);
  const worker = {};
  done.pending('/recordings/sabha.mkv', worker);
  expect(done.view()).toBeUndefined();
  expect(done.closed('/other/secret.mkv', 1200, worker)).toBe(false);
  expect(done.closed('/recordings/sabha.mkv', 1200, {})).toBe(false);
  expect(done.closed('/recordings/sabha.mkv', 1200, worker)).toBe(true);
  expect(done.view()).toMatchObject({
    kind: 'video',
    elapsedMs: 1200,
    file: 'sabha.mkv',
    location: '/recordings',
  });
  expect(done.closed('/recordings/sabha.mkv', 1200, worker)).toBe(false);
  const id = done.view()?.id;
  expect(done.target('different')).toBeNull();
  expect(done.target(id ?? '')).toEqual({ file: '/recordings/sabha.mkv' });
});
it('rejects failed or invalid completion and never substitutes a later recording for an old Open press', () => {
  const done = new StreamCompletion30(() => 5000),
    worker = {};
  done.pending('/recordings/one.mkv', worker);
  done.failed('/recordings/one.mkv');
  expect(done.closed('/recordings/one.mkv', 1200, worker)).toBe(false);
  done.pending('/recordings/two.mkv', worker);
  expect(done.closed('/recordings/two.mkv', NaN, worker)).toBe(false);
  done.sound('/recordings/a.wav', 1300);
  const before = done.view()?.id;
  done.sound('/recordings/b.wav', 1400);
  expect(done.target(before ?? '')).toBeNull();
});
it('keeps the ended stream time and its trusted watch address apart from a recording path', () => {
  const done = new StreamCompletion30(() => 5000);
  done.stream(120000, 'YouTube', 'https://www.youtube.com/watch?v=sample');
  expect(done.view()).toMatchObject({
    kind: 'stream',
    elapsedMs: 120000,
    location: 'YouTube',
    canOpen: true,
  });
  expect(done.target(done.view()?.id ?? '')).toEqual({ url: 'https://www.youtube.com/watch?v=sample' });
});
