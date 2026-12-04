import type * as Fs from 'node:fs';

/*
 * The access rows' saves, without the wait for the disk (fakeday, the lead's 21:23 ruling). Each access save is
 * writePrivateState's write beside the file, flushed before the move (state-file.ts): on a Mac a full disk flush, and
 * the access rows' fake days make thousands of saves (a clock set back in review-attacks.test.ts, about 1,500 in one
 * row; the 15 days in service.test.ts, about 2,200). Those rows test access logic, not durability:
 * state-file-flush.test.ts pins the flush. A test file that mocks node:fs with `withoutFlush` keeps every step real
 * and on the disk (the old file's removal, the owner-only new file, the move, the reads) except the flush, and
 * records each write that asked for one.
 */

/** Each write asked to flush in this test file, in order (its path): written, never flushed. */
const asked: string[] = [];

/** The real node:fs (vi.mock's importOriginal), but a write asked to flush is written without it, and recorded. */
export async function withoutFlush(importOriginal: <T>() => Promise<T>): Promise<typeof Fs> {
  const real = await importOriginal<typeof Fs>();
  const writeFileSync: typeof Fs.writeFileSync = (file, data, options) => {
    if (typeof options === 'object' && options !== null && options.flush === true) {
      asked.push(String(file));
      real.writeFileSync(file, data, { ...options, flush: false });
      return;
    }
    real.writeFileSync(file, data, options);
  };
  return { ...real, writeFileSync };
}

/** The writes asked to flush so far in this test file, in order: each written without it. */
export function flushesLeftOut(): readonly string[] {
  return asked;
}
