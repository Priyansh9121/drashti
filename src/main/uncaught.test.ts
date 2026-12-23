import { describe, expect, it } from 'vitest';
import { SAME_ERROR_MS, UncaughtErrors } from './uncaught';

function set() {
  let time = 0;
  const said: string[] = [];
  const errors = new UncaughtErrors(
    (error, more) => said.push(`${error instanceof Error ? error.message : String(error)} +${String(more)}`),
    () => time,
  );
  return { said, errors, at: (ms: number) => (time = ms) };
}

describe('the main process’s errors that nothing caught', () => {
  it('says one that comes again and again once a minute, and how often it came', () => {
    const { said, errors, at } = set();
    const again = (n: number) => new Error(`placeholder ${String(n)}`);
    for (let n = 0; n < 6000; n++) {
      at(n * 20);
      errors.came(again(n));
    }
    // Two minutes at 50 a second: said at the start and once a minute later, whatever number its words carry.
    expect(said).toEqual(['placeholder 0 +0', 'placeholder 3000 +2999']);
    at(6000 * 20 + SAME_ERROR_MS);
    errors.came(again(6000));
    expect(said.at(-1)).toBe('placeholder 6000 +2999');
  });

  it('says each error from another place, and one that is no Error at all', () => {
    const { said, errors } = set();
    errors.came(new Error('one'));
    errors.came(new TypeError('two'));
    errors.came('words alone');
    errors.came(Object.assign(new Error('no stack'), { stack: undefined }));
    expect(said).toEqual(['one +0', 'two +0', 'words alone +0', 'no stack +0']);
  });

  it('never fails itself on what cannot be put into words', () => {
    const errors = new UncaughtErrors((error) => {
      throw new Error(`saying it failed: ${String(error)}`);
    });
    expect(() => {
      errors.came(Object.create(null));
      errors.came(undefined);
      errors.came(Symbol('placeholder'));
    }).not.toThrow();
  });
});
