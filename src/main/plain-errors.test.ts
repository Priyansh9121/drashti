import { expect, it } from 'vitest';
import { withoutPath } from './plain-errors';

it.each([
  [
    "ENOENT: no such file or directory, rename '/Users/placeholder/a' -> '/b'",
    'ENOENT: no such file or directory, rename',
  ],
  ['ENOTEMPTY, Directory not empty: /Users/placeholder/Media/x', 'ENOTEMPTY, Directory not empty'],
  ['EBUSY, Resource busy: C:\\Users\\placeholder\\x', 'EBUSY, Resource busy'],
  ['EBUSY: resource busy or locked, rename', 'EBUSY: resource busy or locked, rename'],
])('an error for the log has no path in it, on a Mac or on Windows: %s', (message, said) => {
  expect(withoutPath(new Error(message))).toBe(said);
});
