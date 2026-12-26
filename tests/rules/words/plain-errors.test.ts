import { expect, it } from 'vitest';
import { driveFull, errorLine, fileProblem, isFull, noRoomTo } from '../../../src/main/plain-errors';

const coded = (code: string) => Object.assign(new Error('placeholder'), { code });

it('a full drive is one sentence, whoever says it: the system, a quota or the library (alpha.31)', () => {
  for (const code of ['ENOSPC', 'EDQUOT', 'SQLITE_FULL']) {
    expect(isFull(coded(code)), code).toBe(true);
    expect(fileProblem(coded(code), 'own'), code).toBe(driveFull());
    expect(fileProblem(coded(code)), code).toBe(
      'The drive is full. Free some space on it, or choose another drive.',
    );
  }
  expect(isFull(coded('EIO'))).toBe(false);
  expect(isFull(new Error('placeholder: the disk is full'))).toBe(false);
  expect(driveFull()).toBe('This computer’s drive is full. Free some space on it, then try again.');
  expect(noRoomTo('copy Placeholder.mp4', 2 * 1024 ** 3)).toBe(
    'Not enough free space on the drive to copy Placeholder.mp4. Drashti keeps 2 GB free for the show.',
  );
});

it('what Windows has no word for is a drive that has gone or a file only online, and says what to do for each', () => {
  for (const use of ['read', 'write', 'own'] as const) {
    const words = fileProblem(coded('UNKNOWN'), use);
    expect(words).toMatch(
      /taken out, put it back in; .*only online .*“Always keep on this device”.* Then try again\.$/u,
    );
    expect(words).not.toContain('UNKNOWN');
  }
});

it('the log has the system’s code alone, whose words may name a file; a fault of Drashti’s own, its words and its place', () => {
  expect(errorLine(coded('EIO'))).toBe('EIO');
  expect(errorLine(new TypeError('placeholder is not a function'))).toMatch(
    /^TypeError: placeholder is not a function \(TypeError at .*plain-errors\.test\.ts/u,
  );
});
