import { expect, it } from 'vitest';
import { completionWords30 } from './stream-completion30';
it('names the real finished file, location and fixed recorded duration without invented progress', () => {
  expect(
    completionWords30({
      id: 'one',
      kind: 'sound',
      elapsedMs: 65000,
      file: 'sabha.wav',
      location: '/recordings',
      canOpen: true,
    }),
  ).toBe('Sound recording saved · 0:01:05 · sabha.wav · /recordings');
  expect(
    completionWords30({ id: 'two', kind: 'stream', elapsedMs: 3600000, location: 'YouTube', canOpen: true }),
  ).toBe('Stream ended · 1:00:00 · YouTube');
});
