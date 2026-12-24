import { expect, it } from 'vitest';
import { driveFull, fileProblem, isFull, noRoomTo } from './plain-errors';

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
