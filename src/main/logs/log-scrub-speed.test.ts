import { beforeAll, describe, expect, it } from 'vitest';
import { scrub } from './log';
import { workNow } from '../testing/processes/work-time';

/*
 * scrub() (./log.ts) runs in the main process on every log line, and over the whole of Save Diagnostics (up to
 * 16 MB of logs), so no line may make it slow (the security audit's SEC-4, X09 S1). A pattern that tries a match
 * from every character of a run, or can split one run many ways, takes time that grows with the square of the run,
 * or doubles with each piece of it. Before its patterns were made quick, each shape below took 3.1 to 8.8 s of this
 * thread's work on the shared Mac (200,000 backslashes 5.4 s; 90 characters of "aB_" 8.8 s; 28 names joined by
 * underscores 6.0 s, each more piece about doubling it). Each must now take under 200 ms of this thread's work
 * (testing/processes/work-time.ts): at least ten times what it takes, and at least ten times under what it took. Nothing in
 * these lines is a secret, so each is said back as it is.
 */

const RUN = 80_000;
const BUDGET_MS = 200;
/** The log's own kind of names, camelCase. */
const NAMES = ['goLive', 'slideId', 'nextCue', 'stageDial', 'fadeIn'];

/** Each line, made when the test runs. */
const SHAPES: readonly (readonly [name: string, line: () => string])[] = [
  ['a run of backslashes (JSON escaped again and again)', () => '\\'.repeat(RUN * 2.5)],
  ['a run of letters (an address’s first part)', () => 'a'.repeat(RUN)],
  // D21: an address's first part may have letters outside A–Z, accented or with a combining mark.
  ['a run of accented letters (an address’s first part)', () => '\u00E9'.repeat(RUN)],
  ['letters with combining marks (an address’s first part)', () => 'e\u0301'.repeat(RUN / 2)],
  // logidn: an address's domain may have letters outside A–Z too.
  ['a domain of accented letters (an address’s last part)', () => `a@${'\u00E9'.repeat(RUN)}`],
  ['a domain of accented letters and dots', () => `a@${'\u00E9.'.repeat(RUN / 2)}`],
  // logdots: a domain's parts may be parted by an ideographic or full-width dot.
  ['a domain of letters and ideographic dots', () => `a@${'\u00E9\u3002'.repeat(RUN / 2)}`],
  ['letters and dots (an address’s scheme)', () => 'a.'.repeat(RUN / 2)],
  ['a query of letters and underscores', () => `?${'a_'.repeat(RUN / 2)}`],
  ['camelCase humps', () => 'aB'.repeat(RUN / 2)],
  ['a JSON field whose value never closes', () => `"token":"${'x'.repeat(RUN)}`],
  ['bearer and a long word', () => `bearer ${'a'.repeat(RUN)}`],
  ['camelCase humps joined by underscores (a name split many ways)', () => 'aB_'.repeat(30)],
  [
    'camelCase names joined by underscores (goLive_slideId_…)',
    () => Array.from({ length: 28 }, (_, i) => NAMES[i % NAMES.length]).join('_'),
  ],
];

beforeAll(() => {
  // Its patterns are made as it is loaded; the first line through them is timed like any other.
  scrub('loaded');
});

describe(`scrub() on the worst shapes a line can take (X09 S1): under ${String(BUDGET_MS)} ms of work each`, () => {
  it.each(SHAPES)('%s', (_name, make) => {
    const line = make();
    const start = workNow();
    const said = scrub(line);
    const took = workNow() - start;
    expect(said).toBe(line);
    expect(took, `${String(line.length)} characters took ${took.toFixed(1)} ms`).toBeLessThan(BUDGET_MS);
  });

  it('e-mail addresses glued one to the next (review3 M1): each tried once where the last one ended', () => {
    const glued = `a@${['b', 'co'].join('.')}_`;
    const count = Math.ceil(RUN / glued.length);
    const line = glued.repeat(count);
    const start = workNow();
    const said = scrub(line);
    const took = workNow() - start;
    expect(said).toBe(`${'[email]'.repeat(count)}_`);
    expect(took, `${String(line.length)} characters took ${took.toFixed(1)} ms`).toBeLessThan(BUDGET_MS);
  });
});
