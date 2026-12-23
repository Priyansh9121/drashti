import { describe, expect, it } from 'vitest';
import { comeInOrder31, moreWords31 } from './notice-stack31';

/** The deciding parts of the notices' stack. Its sheet: main/stack31-css.test.ts; the app: tests/e2e/a31-stack.spec.ts. */
describe('which notice stands in front', () => {
  it('is the newest: what came together is drawn newest first, and goes in oldest first', () => {
    expect(comeInOrder31(['c', 'b', 'a'], () => false)).toEqual(['a', 'b', 'c']);
  });

  it('is one that waits for the operator, of several that came together', () => {
    expect(comeInOrder31(['told 2', 'try again', 'told 1'], (one) => one === 'try again')).toEqual([
      'told 1',
      'told 2',
      'try again',
    ]);
    expect(comeInOrder31(['again 2', 'told', 'again 1'], (one) => one !== 'told')).toEqual([
      'told',
      'again 1',
      'again 2',
    ]);
  });

  it('says in plain words how many wait', () => {
    expect(moreWords31(1)).toBe('1 more');
    expect(moreWords31(2)).toBe('2 more');
    expect(moreWords31(1204)).toBe('1,204 more');
  });
});
