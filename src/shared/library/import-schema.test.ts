import { expect, it } from 'vitest';
import { importPathsOf } from './import-schema';

/* What an import is asked for, as the main process takes it: refused in words that say why. */
it('too many files at once are refused for that, not as if none were chosen', () => {
  const files = Array.from({ length: 1001 }, (_, n) => `/placeholder/${String(n)}.png`);
  expect(importPathsOf(files.slice(1))).toEqual({ ok: true, paths: files.slice(1) });
  expect(importPathsOf(files)).toEqual({
    ok: false,
    message:
      'That is more than 1,000 files at once. Import the folder they are in, or fewer files at a time.',
  });
  expect(importPathsOf([])).toEqual({
    ok: false,
    message: 'Choose one or more files or folders to import.',
  });
});
